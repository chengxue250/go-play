/**
 * KataGo Model V7 Input Feature Encoder (fillRowV7) & V8 Output Decoder
 *
 * Matches the exact ONNX I/O contract of KataGo v8 networks (b10c128 & b15c192):
 *   Inputs:
 *     bin_inputs:    float32[1, 22, H, W]
 *     global_inputs: float32[1, 19]
 *   Outputs (from side-to-play `pla` perspective):
 *     policy_board:  float32[1, H, W]
 *     policy_pass:   float32[1, 1]
 *     value_logits:  float32[1, 3]  -> softmax [win_pla, loss_pla, no_result]
 *     score_raw:     float32[1, 4]  -> scoreMean = 20 * [0], lead = 20 * [2]
 *     ownership:     float32[1, H, W] -> tanh territory ownership in [-1, +1]
 */

import {
  EMPTY,
  BLACK,
  WHITE,
  opponent,
  getNeighbors,
  getAllGroups,
  getGroup,
  evaluateMove,
} from './goEngine.js';

const NUM_BIN_CHANNELS = 22;
const NUM_GLOBAL_FEATURES = 19;

/**
 * Benson's Algorithm for Unconditional Pass-Alive Area (exact KataGo V7 channels 18 & 19).
 *
 * Returns a Uint8Array(size * size) containing EMPTY, BLACK, or WHITE for points that are
 * unconditionally pass-alive stones or pass-alive territory under Area Scoring.
 * In opening / midgame positions without two-eyed unconditionally alive groups, this is
 * cleanly all-zero — avoiding false territory inflation that previously weakened neural evals.
 */
export function computePassAliveArea(board) {
  const size = board.length;
  const planeSize = size * size;
  const area = new Uint8Array(planeSize);

  for (const color of [BLACK, WHITE]) {
    // 1. Identify all connected chains of `color`
    const chainIdOf = new Int32Array(planeSize).fill(-1);
    const chains = []; // { id, stones: number[], alive: boolean }

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        if (board[y][x] !== color || chainIdOf[idx] !== -1) continue;
        const cid = chains.length;
        const stones = [];
        const q = [[x, y]];
        chainIdOf[idx] = cid;
        while (q.length > 0) {
          const [cx, cy] = q.pop();
          stones.push(cy * size + cx);
          for (const [nx, ny] of getNeighbors(size, cx, cy)) {
            const nIdx = ny * size + nx;
            if (board[ny][nx] === color && chainIdOf[nIdx] === -1) {
              chainIdOf[nIdx] = cid;
              q.push([nx, ny]);
            }
          }
        }
        chains.push({ id: cid, stones, alive: true });
      }
    }

    if (chains.length === 0) continue;

    // 2. Find all maximal connected regions of non-`color` cells (EMPTY or opponent)
    const visitedReg = new Uint8Array(planeSize);
    const regions = []; // { cells: number[], empties: number[], adjChains: Set<number>, alive: boolean }

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        if (board[y][x] === color || visitedReg[idx]) continue;
        const cells = [];
        const empties = [];
        const adjChains = new Set();
        const q = [[x, y]];
        visitedReg[idx] = 1;
        while (q.length > 0) {
          const [cx, cy] = q.pop();
          const cIdx = cy * size + cx;
          cells.push(cIdx);
          if (board[cy][cx] === EMPTY) empties.push(cIdx);
          for (const [nx, ny] of getNeighbors(size, cx, cy)) {
            const nIdx = ny * size + nx;
            if (board[ny][nx] === color) {
              adjChains.add(chainIdOf[nIdx]);
            } else if (!visitedReg[nIdx]) {
              visitedReg[nIdx] = 1;
              q.push([nx, ny]);
            }
          }
        }
        // Only regions that contain at least one empty point and touch `color` can be vital
        regions.push({
          cells,
          empties,
          adjChains,
          alive: empties.length > 0 && adjChains.size > 0,
        });
      }
    }

    if (regions.length === 0) continue;

    // Precompute for each region which chains are adjacent to ALL empty points of the region
    const regionVitalFor = regions.map((reg) => {
      if (!reg.alive) return new Set();
      let common = null;
      for (const eIdx of reg.empties) {
        const ex = eIdx % size;
        const ey = (eIdx - ex) / size;
        const touching = new Set();
        for (const [nx, ny] of getNeighbors(size, ex, ey)) {
          const cid = chainIdOf[ny * size + nx];
          if (cid !== -1) touching.add(cid);
        }
        if (common === null) {
          common = touching;
        } else {
          for (const cid of common) {
            if (!touching.has(cid)) common.delete(cid);
          }
        }
        if (common.size === 0) break;
      }
      return common || new Set();
    });

    // 3. Benson iterative elimination until fixed point
    let changed = true;
    while (changed) {
      changed = false;

      // Remove regions bordering any dead chain
      for (let r = 0; r < regions.length; r++) {
        const reg = regions[r];
        if (!reg.alive) continue;
        for (const cid of reg.adjChains) {
          if (!chains[cid].alive) {
            reg.alive = false;
            changed = true;
            break;
          }
        }
      }

      // Count vital alive regions per alive chain
      const vitalCounts = new Int32Array(chains.length);
      for (let r = 0; r < regions.length; r++) {
        if (!regions[r].alive) continue;
        for (const cid of regionVitalFor[r]) {
          if (chains[cid].alive) vitalCounts[cid]++;
        }
      }

      // Remove chains with fewer than 2 vital regions
      for (let c = 0; c < chains.length; c++) {
        if (chains[c].alive && vitalCounts[c] < 2) {
          chains[c].alive = false;
          changed = true;
        }
      }
    }

    // 4. Mark unconditionally pass-alive chains and their vital eye regions
    for (const ch of chains) {
      if (!ch.alive) continue;
      for (const idx of ch.stones) {
        area[idx] = color;
      }
    }
    for (let r = 0; r < regions.length; r++) {
      const reg = regions[r];
      if (!reg.alive) continue;
      let isVitalToAlive = false;
      for (const cid of regionVitalFor[r]) {
        if (chains[cid].alive) {
          isVitalToAlive = true;
          break;
        }
      }
      if (!isVitalToAlive) continue;
      for (const idx of reg.cells) {
        area[idx] = color;
      }
    }
  }

  return area;
}

/**
 * Fast bounded ladder search to populate KataGo's ladder channels (14..17).
 * Checks whether a 1-liberty group can escape by playing its sole liberty,
 * or whether a 2-liberty group is caught in a working ladder by `attacker`.
 */
function isCaughtInLadder(board, targetX, targetY, depth = 0) {
  if (depth > 22) return false;
  const grp = getGroup(board, targetX, targetY);
  if (grp.stones.length === 0) return true;
  if (grp.liberties.length === 0) return true;
  if (grp.liberties.length >= 2) return false;

  // Target has 1 liberty -> try escaping there
  const defender = grp.color;
  const attacker = opponent(defender);
  const [ex, ey] = grp.liberties[0];
  const esc = evaluateMove(board, ex, ey, defender, null);
  if (!esc.legal) return true;
  if (esc.captured.length > 0) return false; // Escaped by counter-capturing!

  const afterEsc = getGroup(esc.board, ex, ey);
  if (afterEsc.liberties.length <= 1) return true;
  if (afterEsc.liberties.length >= 3) return false;

  // Defender now has 2 liberties; attacker tries each liberty to keep it at 1 liberty
  for (const [ax, ay] of afterEsc.liberties) {
    const atk = evaluateMove(esc.board, ax, ay, attacker, null);
    if (!atk.legal) continue;
    if (isCaughtInLadder(atk.board, ex, ey, depth + 1)) {
      return true;
    }
  }
  return false;
}

function fillLadderPlanes(board, pla, opp, bin, planeSize, channelStones, channelWorking) {
  const groups = getAllGroups(board);
  for (const g of groups) {
    if (g.liberties.length === 1) {
      if (isCaughtInLadder(board, g.stones[0][0], g.stones[0][1], 0)) {
        for (const [sx, sy] of g.stones) {
          bin[channelStones * planeSize + sy * board.length + sx] = 1.0;
        }
      }
    } else if (g.liberties.length === 2 && g.color === opp && channelWorking >= 0) {
      const workingMoves = [];
      for (const [lx, ly] of g.liberties) {
        const atk = evaluateMove(board, lx, ly, pla, null);
        if (!atk.legal) continue;
        if (isCaughtInLadder(atk.board, g.stones[0][0], g.stones[0][1], 0)) {
          workingMoves.push([lx, ly]);
        }
      }
      if (workingMoves.length > 0) {
        for (const [sx, sy] of g.stones) {
          bin[channelStones * planeSize + sy * board.length + sx] = 1.0;
        }
        for (const [wx, wy] of workingMoves) {
          bin[channelWorking * planeSize + wy * board.length + wx] = 1.0;
        }
      }
    }
  }
}

/**
 * Encode a Go position into exact KataGo V7 tensors.
 */
export function encodeKataGoV7(state) {
  const board = state.board;
  const size = board.length;
  const planeSize = size * size;
  const pla = state.turn;
  const opp = opponent(pla);
  const komi = typeof state.komi === 'number' ? state.komi : 6.5;
  const moveHistory = state.moveHistory || [];
  const consecutivePasses = state.consecutivePasses || 0;

  const bin = new Float32Array(NUM_BIN_CHANNELS * planeSize);
  const global = new Float32Array(NUM_GLOBAL_FEATURES);

  // Channel 0: on-board mask; Channels 1,2: pla/opp stones
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      bin[0 * planeSize + idx] = 1.0;
      const cell = board[y][x];
      if (cell === pla) bin[1 * planeSize + idx] = 1.0;
      else if (cell === opp) bin[2 * planeSize + idx] = 1.0;
    }
  }

  // Channels 3, 4, 5: 1, 2, 3 liberties
  const groups = getAllGroups(board);
  for (const g of groups) {
    const libs = g.liberties.length;
    if (libs >= 1 && libs <= 3) {
      const ch = 2 + libs; // 1->3, 2->4, 3->5
      const offset = ch * planeSize;
      for (const [sx, sy] of g.stones) {
        bin[offset + sy * size + sx] = 1.0;
      }
    }
  }

  // Channel 6: Ko-ban location
  if (state.koLoc && state.koLoc.length === 2) {
    const [kx, ky] = state.koLoc;
    if (kx >= 0 && kx < size && ky >= 0 && ky < size) {
      bin[6 * planeSize + ky * size + kx] = 1.0;
    }
  }

  // Channels 9..13 & global 0..4: last 5 moves (must alternate opp, pla, opp, pla, opp)
  const expectedColors = [opp, pla, opp, pla, opp];
  const hLen = moveHistory.length;
  let validHistoryTurns = 0;
  for (let i = 0; i < 5; i++) {
    const mIdx = hLen - 1 - i;
    if (mIdx < 0) break;
    const mv = moveHistory[mIdx];
    if (mv.color !== expectedColors[i]) break;
    validHistoryTurns = i + 1;
    if (mv.pass) {
      global[i] = 1.0;
    } else if (mv.x >= 0 && mv.x < size && mv.y >= 0 && mv.y < size) {
      bin[(9 + i) * planeSize + mv.y * size + mv.x] = 1.0;
    }
  }

  // Channels 14..17: ladder planes
  fillLadderPlanes(board, pla, opp, bin, planeSize, 14, 17);
  if (validHistoryTurns >= 1 && state.prevBoard) {
    fillLadderPlanes(state.prevBoard, pla, opp, bin, planeSize, 15, -1);
  } else {
    bin.copyWithin(15 * planeSize, 14 * planeSize, 15 * planeSize);
  }
  if (validHistoryTurns >= 2 && state.prevPrevBoard) {
    fillLadderPlanes(state.prevPrevBoard, pla, opp, bin, planeSize, 16, -1);
  } else {
    bin.copyWithin(16 * planeSize, 15 * planeSize, 16 * planeSize);
  }

  // Channels 18, 19: Benson unconditional pass-alive area (matches KataGo fillRowV7)
  const passAlive = computePassAliveArea(board);
  for (let i = 0; i < planeSize; i++) {
    if (passAlive[i] === pla) bin[18 * planeSize + i] = 1.0;
    else if (passAlive[i] === opp) bin[19 * planeSize + i] = 1.0;
  }

  // Global 5: selfKomi / 20.0 (from pla's perspective)
  const bArea = size * size;
  let selfKomi = pla === WHITE ? komi : -komi;
  const komiCap = bArea + 20.0;
  if (selfKomi > komiCap) selfKomi = komiCap;
  if (selfKomi < -komiCap) selfKomi = -komiCap;
  global[5] = selfKomi / 20.0;

  // Global 6..13: 0.0 (Simple Ko, No Suicide, Area Scoring, No Tax, Encore 0)
  // Global 14: passWouldEndPhase
  global[14] = consecutivePasses >= 1 ? 1.0 : 0.0;

  // Global 18: komi parity triangle wave (period 2)
  const boardAreaIsEven = (size * size) % 2 === 0;
  const komiFloor = boardAreaIsEven
    ? Math.floor(selfKomi / 2.0) * 2.0
    : Math.floor((selfKomi - 1.0) / 2.0) * 2.0 + 1.0;
  let delta = selfKomi - komiFloor;
  if (delta < 0) delta = 0;
  if (delta > 2) delta = 2;
  let wave;
  if (delta < 0.5) wave = delta;
  else if (delta < 1.5) wave = 1.0 - delta;
  else wave = delta - 2.0;
  global[18] = wave;

  return {
    binInputs: bin,
    globalInputs: global,
    binShape: [1, NUM_BIN_CHANNELS, size, size],
    globalShape: [1, NUM_GLOBAL_FEATURES],
  };
}

/**
 * Decode raw KataGo ONNX outputs into clean probabilities, winrates, score lead, and ownership.
 */
export function decodeKataGoOutputs(rawOutputs, state) {
  const size = state.board.length;
  const planeSize = size * size;
  const pla = state.turn;

  const policyBoard = rawOutputs.policy_board; // Float32Array(H*W)
  const policyPass = rawOutputs.policy_pass[0]; // scalar
  const valueLogits = rawOutputs.value_logits; // Float32Array(3)
  const scoreRaw = rawOutputs.score_raw; // Float32Array(4)
  const ownershipRaw = rawOutputs.ownership; // Float32Array(H*W) in [-1, +1] for pla

  // 1. Value softmax -> [win_pla, loss_pla, no_result]
  const vMax = Math.max(valueLogits[0], valueLogits[1], valueLogits[2]);
  const e0 = Math.exp(valueLogits[0] - vMax);
  const e1 = Math.exp(valueLogits[1] - vMax);
  const e2 = Math.exp(valueLogits[2] - vMax);
  const vSum = e0 + e1 + e2;
  const winratePla = (e0 + 0.5 * e2) / vSum;
  const blackWinrate = pla === BLACK ? winratePla : 1 - winratePla;

  // 2. Score mean & lead (from pla perspective -> convert to Black perspective)
  const scoreMeanPla = 20.0 * scoreRaw[0];
  const leadPla = 20.0 * scoreRaw[2];
  const blackLead = pla === BLACK ? leadPla : -leadPla;

  // 3. Legal policy softmax (board moves + pass)
  const legalMask = new Uint8Array(planeSize);
  let maxLogit = policyPass;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (state.board[y][x] !== EMPTY) continue;
      const ev = evaluateMove(state.board, x, y, pla, state.koKey || null);
      if (ev.legal) {
        const idx = y * size + x;
        legalMask[idx] = 1;
        if (policyBoard[idx] > maxLogit) maxLogit = policyBoard[idx];
      }
    }
  }

  const policyProbs = new Float32Array(planeSize);
  let sumExp = Math.exp(policyPass - maxLogit);
  for (let i = 0; i < planeSize; i++) {
    if (legalMask[i]) {
      const e = Math.exp(policyBoard[i] - maxLogit);
      policyProbs[i] = e;
      sumExp += e;
    }
  }
  for (let i = 0; i < planeSize; i++) {
    if (legalMask[i]) policyProbs[i] /= sumExp;
  }
  const passProb = Math.exp(policyPass - maxLogit) / sumExp;

  // 4. Ownership from Black's perspective in [-1, +1] (+1 = Black, -1 = White)
  const ownershipBlack = new Float32Array(planeSize);
  const sign = pla === BLACK ? 1 : -1;
  for (let i = 0; i < planeSize; i++) {
    ownershipBlack[i] = ownershipRaw[i] * sign;
  }

  return {
    winratePla,
    blackWinrate,
    scoreMeanPla,
    leadPla,
    blackLead,
    policyProbs,
    passProb,
    legalMask,
    ownershipBlack,
  };
}
