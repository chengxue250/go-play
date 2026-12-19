#!/usr/bin/env python3
"""
MIT-licensed exporter for official KataGo v8 .txt.gz networks (e.g. kata1-b15c192)
to dynamic-spatial Weight-Only FP16->FP32 ONNX matching the exact GobanLens/KidsGo I/O contract:

  Inputs:
    bin_inputs:    float32[B, 22, H, W]
    global_inputs: float32[B, 19]

  Outputs:
    policy_board:  float32[B, H, W]
    policy_pass:   float32[B, 1]
    value_logits:  float32[B, 3]
    score_raw:     float32[B, 4]
    ownership:     float32[B, H, W]
"""

import argparse
import gzip
import hashlib
import os
import sys
import urllib.request

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
import onnxruntime as ort
import torch
import torch.nn as nn
import torch.nn.functional as F


class TokenStream:
    def __init__(self, gz_path):
        print(f"Reading gzipped KataGo v8 text model: {gz_path}", flush=True)
        with gzip.open(gz_path, "rt", encoding="utf-8") as f:
            self.tokens = f.read().split()
        self.idx = 0
        self.n = len(self.tokens)

    def next_str(self):
        tok = self.tokens[self.idx]
        self.idx += 1
        return tok

    def next_int(self):
        return int(self.next_str())

    def next_float(self):
        return float(self.next_str())

    def next_floats(self, count):
        arr = np.array(self.tokens[self.idx : self.idx + count], dtype=np.float32)
        self.idx += count
        return arr


def parse_conv(ts):
    name = ts.next_str()
    ky = ts.next_int()
    kx = ts.next_int()
    ic = ts.next_int()
    oc = ts.next_int()
    dy = ts.next_int()
    dx = ts.next_int()
    w = ts.next_floats(ky * kx * ic * oc)
    # KataGo file order: (ky, kx, ic, oc) -> PyTorch order: (oc, ic, ky, kx)
    w = w.reshape(ky, kx, ic, oc).transpose(3, 2, 0, 1).copy()
    return {
        "name": name,
        "ky": ky,
        "kx": kx,
        "ic": ic,
        "oc": oc,
        "dy": dy,
        "dx": dx,
        "weight": w,
    }


def parse_bn(ts):
    name = ts.next_str()
    c = ts.next_int()
    eps = ts.next_float()
    has_scale = ts.next_int() != 0
    has_bias = ts.next_int() != 0
    mean = ts.next_floats(c)
    var = ts.next_floats(c)
    scale = ts.next_floats(c) if has_scale else np.ones(c, dtype=np.float32)
    bias = ts.next_floats(c) if has_bias else np.zeros(c, dtype=np.float32)
    return {
        "name": name,
        "c": c,
        "eps": eps,
        "mean": mean,
        "var": var,
        "scale": scale,
        "bias": bias,
    }


def parse_act(ts, version):
    name = ts.next_str()
    kind = ts.next_str() if version >= 11 else "ACTIVATION_RELU"
    return {"name": name, "kind": kind}


def parse_matmul(ts):
    name = ts.next_str()
    ic = ts.next_int()
    oc = ts.next_int()
    w = ts.next_floats(ic * oc).reshape(ic, oc)
    # PyTorch nn.Linear expects (oc, ic)
    return {"name": name, "ic": ic, "oc": oc, "weight": w.T.copy()}


def parse_matbias(ts):
    name = ts.next_str()
    c = ts.next_int()
    b = ts.next_floats(c)
    return {"name": name, "c": c, "bias": b}


def parse_katago_v8(gz_path):
    ts = TokenStream(gz_path)
    model_name = ts.next_str()
    version = ts.next_int()
    if version != 8:
        raise ValueError(f"Expected KataGo model version 8, got {version}")
    num_bin = ts.next_int()
    num_global = ts.next_int()
    assert num_bin == 22 and num_global == 19, f"Unexpected inputs: {num_bin}, {num_global}"

    trunk_name = ts.next_str()
    num_blocks = ts.next_int()
    c_trunk = ts.next_int()
    c_mid = ts.next_int()
    c_reg = ts.next_int()
    c_dil = ts.next_int()
    c_gpool = ts.next_int()
    print(
        f"Parsed header: {model_name} v{version} | blocks={num_blocks} c_trunk={c_trunk} c_gpool={c_gpool}",
        flush=True,
    )

    init_conv = parse_conv(ts)
    init_matmul = parse_matmul(ts)

    blocks = []
    for _ in range(num_blocks):
        kind = ts.next_str()
        if kind == "ordinary_block":
            bname = ts.next_str()
            blocks.append(
                {
                    "kind": kind,
                    "name": bname,
                    "pre_bn": parse_bn(ts),
                    "pre_act": parse_act(ts, version),
                    "reg_conv": parse_conv(ts),
                    "mid_bn": parse_bn(ts),
                    "mid_act": parse_act(ts, version),
                    "final_conv": parse_conv(ts),
                }
            )
        elif kind == "gpool_block":
            bname = ts.next_str()
            blocks.append(
                {
                    "kind": kind,
                    "name": bname,
                    "pre_bn": parse_bn(ts),
                    "pre_act": parse_act(ts, version),
                    "reg_conv": parse_conv(ts),
                    "gpool_conv": parse_conv(ts),
                    "gpool_bn": parse_bn(ts),
                    "gpool_act": parse_act(ts, version),
                    "gpool_mul": parse_matmul(ts),
                    "mid_bn": parse_bn(ts),
                    "mid_act": parse_act(ts, version),
                    "final_conv": parse_conv(ts),
                }
            )
        else:
            raise ValueError(f"Unsupported block kind in v8: {kind}")

    trunk_tip_bn = parse_bn(ts)
    trunk_tip_act = parse_act(ts, version)

    # Policy head
    p_name = ts.next_str()
    policy = {
        "name": p_name,
        "p1_conv": parse_conv(ts),
        "g1_conv": parse_conv(ts),
        "g1_bn": parse_bn(ts),
        "g1_act": parse_act(ts, version),
        "gpool_bias_mul": parse_matmul(ts),
        "p1_bn": parse_bn(ts),
        "p1_act": parse_act(ts, version),
        "p2_conv": parse_conv(ts),
        "gpool_pass_mul": parse_matmul(ts),
    }

    # Value head
    v_name = ts.next_str()
    value = {
        "name": v_name,
        "v1_conv": parse_conv(ts),
        "v1_bn": parse_bn(ts),
        "v1_act": parse_act(ts, version),
        "v2_mul": parse_matmul(ts),
        "v2_bias": parse_matbias(ts),
        "v2_act": parse_act(ts, version),
        "v3_mul": parse_matmul(ts),
        "v3_bias": parse_matbias(ts),
        "sv3_mul": parse_matmul(ts),
        "sv3_bias": parse_matbias(ts),
        "own_conv": parse_conv(ts),
    }

    remaining = ts.n - ts.idx
    print(f"Finished parsing all layers. Remaining tokens: {remaining}", flush=True)
    if remaining != 0:
        raise RuntimeError(f"Expected 0 remaining tokens, got {remaining}")

    return {
        "model_name": model_name,
        "version": version,
        "trunk_name": trunk_name,
        "init_conv": init_conv,
        "init_matmul": init_matmul,
        "blocks": blocks,
        "trunk_tip_bn": trunk_tip_bn,
        "trunk_tip_act": trunk_tip_act,
        "policy": policy,
        "value": value,
    }


def make_conv(d):
    pad_y = (d["ky"] // 2) * d["dy"]
    pad_x = (d["kx"] // 2) * d["dx"]
    layer = nn.Conv2d(
        d["ic"],
        d["oc"],
        kernel_size=(d["ky"], d["kx"]),
        padding=(pad_y, pad_x),
        dilation=(d["dy"], d["dx"]),
        bias=False,
    )
    with torch.no_grad():
        layer.weight.copy_(torch.from_numpy(d["weight"]))
    return layer


def make_bn(d):
    layer = nn.BatchNorm2d(d["c"], eps=d["eps"], affine=True)
    with torch.no_grad():
        layer.running_mean.copy_(torch.from_numpy(d["mean"]))
        layer.running_var.copy_(torch.from_numpy(d["var"]))
        layer.weight.copy_(torch.from_numpy(d["scale"]))
        layer.bias.copy_(torch.from_numpy(d["bias"]))
    return layer


def make_linear(mul_d, bias_d=None):
    layer = nn.Linear(mul_d["ic"], mul_d["oc"], bias=(bias_d is not None))
    with torch.no_grad():
        layer.weight.copy_(torch.from_numpy(mul_d["weight"]))
        if bias_d is not None:
            layer.bias.copy_(torch.from_numpy(bias_d["bias"]))
    return layer


def kata_gpool(x, mask, mask_sum_hw):
    # x: [B, C, H, W], mask: [B, 1, H, W], mask_sum_hw: [B, 1, 1, 1]
    sqrt_off = torch.sqrt(mask_sum_hw) - 14.0
    mean = torch.sum(x, dim=(2, 3), keepdim=True) / mask_sum_hw
    # Off-board positions get -1.0 (activations >= 0) so max ignores off-board
    x_masked = x + (mask - 1.0)
    mx = torch.amax(x_masked, dim=(2, 3), keepdim=True)
    out = torch.cat([mean, mean * (sqrt_off / 10.0), mx], dim=1)
    return out.flatten(1)


def kata_value_gpool(x, mask_sum_hw):
    sqrt_off = torch.sqrt(mask_sum_hw) - 14.0
    mean = torch.sum(x, dim=(2, 3), keepdim=True) / mask_sum_hw
    p1 = mean
    p2 = mean * (sqrt_off / 10.0)
    p3 = mean * ((sqrt_off * sqrt_off) / 100.0 - 0.1)
    return torch.cat([p1, p2, p3], dim=1).flatten(1)


class OrdinaryBlock(nn.Module):
    def __init__(self, d):
        super().__init__()
        self.pre_bn = make_bn(d["pre_bn"])
        self.reg_conv = make_conv(d["reg_conv"])
        self.mid_bn = make_bn(d["mid_bn"])
        self.final_conv = make_conv(d["final_conv"])

    def forward(self, x, mask, mask_sum_hw):
        out = F.relu(self.pre_bn(x)) * mask
        out = self.reg_conv(out)
        out = F.relu(self.mid_bn(out)) * mask
        out = self.final_conv(out)
        return (x + out) * mask


class GPoolBlock(nn.Module):
    def __init__(self, d):
        super().__init__()
        self.pre_bn = make_bn(d["pre_bn"])
        self.reg_conv = make_conv(d["reg_conv"])
        self.gpool_conv = make_conv(d["gpool_conv"])
        self.gpool_bn = make_bn(d["gpool_bn"])
        self.gpool_mul = make_linear(d["gpool_mul"])
        self.mid_bn = make_bn(d["mid_bn"])
        self.final_conv = make_conv(d["final_conv"])

    def forward(self, x, mask, mask_sum_hw):
        h = F.relu(self.pre_bn(x)) * mask
        r = self.reg_conv(h)
        g = F.relu(self.gpool_bn(self.gpool_conv(h))) * mask
        gp = kata_gpool(g, mask, mask_sum_hw)
        gb = self.gpool_mul(gp).unsqueeze(-1).unsqueeze(-1)
        out = r + gb
        out = F.relu(self.mid_bn(out)) * mask
        out = self.final_conv(out)
        return (x + out) * mask


class KataGoV8Net(nn.Module):
    def __init__(self, spec):
        super().__init__()
        self.init_conv = make_conv(spec["init_conv"])
        self.init_matmul = make_linear(spec["init_matmul"])
        self.blocks = nn.ModuleList(
            OrdinaryBlock(b) if b["kind"] == "ordinary_block" else GPoolBlock(b)
            for b in spec["blocks"]
        )
        self.trunk_tip_bn = make_bn(spec["trunk_tip_bn"])

        p = spec["policy"]
        self.p1_conv = make_conv(p["p1_conv"])
        self.g1_conv = make_conv(p["g1_conv"])
        self.g1_bn = make_bn(p["g1_bn"])
        self.gpool_bias_mul = make_linear(p["gpool_bias_mul"])
        self.p1_bn = make_bn(p["p1_bn"])
        self.p2_conv = make_conv(p["p2_conv"])
        self.gpool_pass_mul = make_linear(p["gpool_pass_mul"])

        v = spec["value"]
        self.v1_conv = make_conv(v["v1_conv"])
        self.v1_bn = make_bn(v["v1_bn"])
        self.v2_lin = make_linear(v["v2_mul"], v["v2_bias"])
        self.v3_lin = make_linear(v["v3_mul"], v["v3_bias"])
        self.sv3_lin = make_linear(v["sv3_mul"], v["sv3_bias"])
        self.own_conv = make_conv(v["own_conv"])

    def forward(self, bin_inputs, global_inputs):
        mask = bin_inputs[:, 0:1, :, :]
        mask_sum_hw = torch.sum(mask, dim=(2, 3), keepdim=True)

        x = self.init_conv(bin_inputs) + self.init_matmul(global_inputs).unsqueeze(-1).unsqueeze(-1)
        x = x * mask
        for blk in self.blocks:
            x = blk(x, mask, mask_sum_hw)
        trunk = F.relu(self.trunk_tip_bn(x)) * mask

        # Policy head
        p1 = self.p1_conv(trunk)
        g1 = F.relu(self.g1_bn(self.g1_conv(trunk))) * mask
        gp = kata_gpool(g1, mask, mask_sum_hw)
        p1 = p1 + self.gpool_bias_mul(gp).unsqueeze(-1).unsqueeze(-1)
        p1 = F.relu(self.p1_bn(p1)) * mask
        policy_board = self.p2_conv(p1).squeeze(1)
        policy_pass = self.gpool_pass_mul(gp)

        # Value head
        v1 = F.relu(self.v1_bn(self.v1_conv(trunk))) * mask
        vp = kata_value_gpool(v1, mask_sum_hw)
        v2 = F.relu(self.v2_lin(vp))
        value_logits = self.v3_lin(v2)
        score_raw = self.sv3_lin(v2)
        ownership = torch.tanh(self.own_conv(v1).squeeze(1))

        return policy_board, policy_pass, value_logits, score_raw, ownership


def convert_weights_to_fp16_cast(onnx_path, out_path, min_elements=1024):
    """Weight-only FP16 compression with Cast(FP16->FP32) nodes for universal WebGPU + WASM parity."""
    model = onnx.load(onnx_path)
    graph = model.graph

    # Find initializers used by Conv / MatMul / Gemm
    weight_consumers = set()
    for node in graph.node:
        if node.op_type in ("Conv", "MatMul", "Gemm"):
            if len(node.input) >= 2:
                weight_consumers.add(node.input[1])

    converted = 0
    cast_nodes = []
    name_map = {}

    for init in graph.initializer:
        if init.data_type != TensorProto.FLOAT:
            continue
        if init.name not in weight_consumers:
            continue
        arr = numpy_helper.to_array(init)
        if arr.size < min_elements:
            continue

        fp16_name = init.name + "_fp16"
        fp16_arr = arr.astype(np.float16)
        fp16_init = numpy_helper.from_array(fp16_arr, name=fp16_name)
        name_map[init.name] = (fp16_name, fp16_init)
        cast_nodes.append(
            helper.make_node(
                "Cast",
                inputs=[fp16_name],
                outputs=[init.name],
                to=TensorProto.FLOAT,
                name=f"Cast_{init.name}",
            )
        )
        converted += 1

    new_inits = []
    for init in graph.initializer:
        if init.name in name_map:
            new_inits.append(name_map[init.name][1])
        else:
            new_inits.append(init)

    del graph.initializer[:]
    graph.initializer.extend(new_inits)

    # Prepend Cast nodes so they execute before consumers
    existing_nodes = list(graph.node)
    del graph.node[:]
    graph.node.extend(cast_nodes)
    graph.node.extend(existing_nodes)

    model.ir_version = min(model.ir_version, 9)
    onnx.checker.check_model(model)
    onnx.save(model, out_path)
    print(f"Converted {converted} weight tensors to FP16->FP32 Cast -> {out_path}", flush=True)


def verify_parity(pt_model, onnx_path):
    sess = ort.InferenceSession(onnx_path, providers=["CPUExecutionProvider"])
    max_diff = 0.0
    for size in (9, 13, 19):
        rng = np.random.default_rng(42 + size)
        b_in = np.zeros((1, 22, size, size), dtype=np.float32)
        b_in[:, 0, :, :] = 1.0  # on-board mask
        # Put a few realistic stones
        b_in[0, 1, 2, 2] = 1.0
        b_in[0, 2, size - 3, size - 3] = 1.0
        g_in = np.zeros((1, 19), dtype=np.float32)
        g_in[0, 5] = -5.5 / 20.0

        with torch.no_grad():
            pt_outs = [o.numpy() for o in pt_model(torch.from_numpy(b_in), torch.from_numpy(g_in))]

        ort_outs = sess.run(None, {"bin_inputs": b_in, "global_inputs": g_in})
        names = ["policy_board", "policy_pass", "value_logits", "score_raw", "ownership"]
        diffs = [float(np.max(np.abs(a - b))) for a, b in zip(pt_outs, ort_outs)]
        max_diff = max(max_diff, max(diffs))

        # Softmax winrate sanity check
        vl = ort_outs[2][0]
        e = np.exp(vl - np.max(vl))
        wr = (e[0] + 0.5 * e[2]) / np.sum(e)
        print(
            f"Parity {size}x{size}: "
            + ", ".join(f"{n}={d:.6f}" for n, d in zip(names, diffs))
            + f" | winrate={wr:.4f}",
            flush=True,
        )
        assert np.all(np.isfinite(ort_outs[0])), f"Non-finite policy on {size}x{size}"
        assert 0.01 < wr < 0.99, f"Unexpected winrate {wr} on {size}x{size}"

    assert max_diff < 0.02, f"FP16 parity diff too large: {max_diff}"
    print(f"ALL PARITY CHECKS PASSED! max_diff={max_diff:.6f}", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--url",
        default="https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-b15c192-s1672170752-d466197061.txt.gz",
    )
    ap.add_argument("--input", default="")
    ap.add_argument("--output", default="katago_b15c192_fp16.onnx")
    args = ap.parse_args()

    gz_path = args.input or "/tmp/katago_v8.txt.gz"
    if not args.input:
        print(f"Downloading {args.url} ...", flush=True)
        urllib.request.urlretrieve(args.url, gz_path)

    spec = parse_katago_v8(gz_path)
    model = KataGoV8Net(spec).eval()

    tmp_fp32 = "/tmp/katago_v8_fp32.onnx"
    dummy_bin = torch.zeros(1, 22, 9, 9, dtype=torch.float32)
    dummy_bin[:, 0, :, :] = 1.0
    dummy_global = torch.zeros(1, 19, dtype=torch.float32)

    print("Exporting FP32 dynamic-axis ONNX...", flush=True)
    torch.onnx.export(
        model,
        (dummy_bin, dummy_global),
        tmp_fp32,
        input_names=["bin_inputs", "global_inputs"],
        output_names=["policy_board", "policy_pass", "value_logits", "score_raw", "ownership"],
        dynamic_axes={
            "bin_inputs": {0: "batch", 2: "height", 3: "width"},
            "global_inputs": {0: "batch"},
            "policy_board": {0: "batch", 1: "height", 2: "width"},
            "policy_pass": {0: "batch"},
            "value_logits": {0: "batch"},
            "score_raw": {0: "batch"},
            "ownership": {0: "batch", 1: "height", 2: "width"},
        },
        opset_version=17,
        do_constant_folding=False,
        dynamo=False,
    )

    convert_weights_to_fp16_cast(tmp_fp32, args.output)
    verify_parity(model, args.output)

    size_mb = os.path.getsize(args.output) / (1024 * 1024)
    h = hashlib.sha256()
    with open(args.output, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    print(f"Final file: {args.output} | Size: {size_mb:.2f} MB | SHA-256: {h.hexdigest()}", flush=True)


if __name__ == "__main__":
    main()
