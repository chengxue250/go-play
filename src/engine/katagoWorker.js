/**
 * Browser ES Module Web Worker running KataGo b10c128 ONNX locally via WebGPU / WASM
 */

import * as ort from '../../node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs';
import { encodeKataGoV7, decodeKataGoOutputs } from './katagoFeatures.js';
import { selectMoveWithKataGo, analyzePositionWithKataGo } from './katagoMcts.js';
import { createEmptyBoard, BLACK } from './goEngine.js';

const MODEL_URL = new URL('../../models/katago_b10c128_fp16.onnx', import.meta.url).href;
const WASM_DIR = new URL('../../node_modules/onnxruntime-web/dist/', import.meta.url).href;

ort.env.wasm.wasmPaths = WASM_DIR;
ort.env.wasm.numThreads = 1; // Works cleanly without requiring COOP/COEP headers

let session = null;
let activeBackend = null;
let initPromise = null;

async function createSessionWithFallback(modelBytes) {
  // Prefer WebGPU when available (Apple Silicon / modern GPUs), gracefully fall back to WASM
  const hasWebGpu = typeof navigator !== 'undefined' && Boolean(navigator.gpu);
  if (hasWebGpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        const sess = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ['webgpu'],
          graphOptimizationLevel: 'all',
        });
        activeBackend = 'webgpu';
        return sess;
      }
    } catch (err) {
      console.warn('[KataGo Worker] WebGPU init failed, falling back to WASM:', err?.message || err);
    }
  }

  const sess = await ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  activeBackend = 'wasm';
  return sess;
}

async function evaluateNN(state) {
  if (!session) {
    await ensureInitialized();
  }
  const enc = encodeKataGoV7(state);
  const feeds = {
    bin_inputs: new ort.Tensor('float32', enc.binInputs, enc.binShape),
    global_inputs: new ort.Tensor('float32', enc.globalInputs, enc.globalShape),
  };
  const results = await session.run(feeds);
  return decodeKataGoOutputs(
    {
      policy_board: results.policy_board.data,
      policy_pass: results.policy_pass.data,
      value_logits: results.value_logits.data,
      score_raw: results.score_raw.data,
      ownership: results.ownership.data,
    },
    state
  );
}

async function ensureInitialized() {
  if (session) {
    return { backend: activeBackend, modelName: 'kata1-b10c128' };
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const t0 = performance.now();
    self.postMessage({ type: 'status', status: 'loading', message: 'Loading local KataGo neural network weights (5.8 MB)...' });

    const resp = await fetch(MODEL_URL);
    if (!resp.ok) {
      throw new Error(`Failed to fetch model (HTTP ${resp.status})`);
    }
    const modelBytes = new Uint8Array(await resp.arrayBuffer());

    self.postMessage({ type: 'status', status: 'loading', message: 'Initializing WebGPU / WASM inference engine...' });
    session = await createSessionWithFallback(modelBytes);

    // Quick warmup on 9x9 so first real move is fast
    self.postMessage({ type: 'status', status: 'loading', message: 'Warming up KataGo neural network...' });
    await evaluateNN({
      board: createEmptyBoard(9),
      turn: BLACK,
      komi: 5.5,
      koKey: null,
      koLoc: null,
      moveHistory: [],
      consecutivePasses: 0,
    });

    const loadMs = Math.round(performance.now() - t0);
    const info = { backend: activeBackend, modelName: 'kata1-b10c128', loadMs };
    self.postMessage({ type: 'status', status: 'ready', ...info });
    return info;
  })().catch((err) => {
    initPromise = null;
    session = null;
    self.postMessage({
      type: 'status',
      status: 'error',
      message: err?.message || String(err),
    });
    throw err;
  });

  return initPromise;
}

self.addEventListener('message', async (event) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  try {
    if (msg.type === 'init') {
      const info = await ensureInitialized();
      self.postMessage({ type: 'result', id: msg.id, data: info });
    } else if (msg.type === 'selectMove') {
      await ensureInitialized();
      const data = await selectMoveWithKataGo(msg.gameState, evaluateNN, msg.difficulty || 'medium');
      self.postMessage({
        type: 'result',
        id: msg.id,
        data: { ...data, backend: activeBackend, modelName: 'kata1-b10c128' },
      });
    } else if (msg.type === 'analyze') {
      await ensureInitialized();
      const data = await analyzePositionWithKataGo(msg.gameState, evaluateNN, msg.visits || 1);
      self.postMessage({
        type: 'result',
        id: msg.id,
        data: { ...data, backend: activeBackend, modelName: 'kata1-b10c128' },
      });
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      id: msg.id,
      error: err?.message || String(err),
    });
  }
});
