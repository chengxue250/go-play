/**
 * KataGo PUCT Monte Carlo Tree Search + Kid-Calibrated Difficulty Selector
 *
 * Works with any async NN evaluator `evaluateNN(state)` returning `decodeKataGoOutputs` result.
 * Supports:
 * - 'easy'   (启蒙级): 1 NN eval, warm temperature softmax sampling over top legal moves
 * - 'medium' (进阶级): 8-visit PUCT MCTS (clean amateur kyu tactics & shape)
 * - 'hard'   (高手级): 24-visit PUCT MCTS (strong tactical reading & endgame)
 */

import {
  EMPTY,
  BLACK,
  WHITE,
  opponent,
  evaluateMove,
  boardToKey,
  getGroup,
} from './goEngine.js';
import { isOwnTrueEye } from './aiPlayer.js';

function cloneStateForChild(state, move) {
  const { board, turn, komi, moveHistory = [], consecutivePasses = 0 } = state;
  const nextTurn = opponent(turn);

  if (move.pass) {
    return {
      board,
      turn: nextTurn,
      komi,
      koKey: null,
      koLoc: null,
      moveHistory: [...moveHistory.slice(-5), { x: -1, y: -1, color: turn, pass: true }],
      consecutivePasses: consecutivePasses + 1,
      prevBoard: board,
      prevPrevBoard: state.prevBoard || null,
      mode: state.mode,
      captureGoal: state.captureGoal,
      captures: { ...(state.captures || { [BLACK]: 0, [WHITE]: 0 }) },
    };
  }

  const prevKey = boardToKey(board);
  const ev = evaluateMove(board, move.x, move.y, turn, state.koKey || null);
  if (!ev.legal) return null;

  const placedGroup = getGroup(ev.board, move.x, move.y);
  let koKey = null;
  let koLoc = null;
  if (ev.captured.length === 1 && placedGroup.stones.length === 1 && placedGroup.liberties.length === 1) {
    koKey = prevKey;
    koLoc = ev.captured[0].slice();
  }

  const nextCaps = { ...(state.captures || { [BLACK]: 0, [WHITE]: 0 }) };
  nextCaps[turn] = (nextCaps[turn] || 0) + ev.captured.length;

  return {
    board: ev.board,
    turn: nextTurn,
    komi,
    koKey,
    koLoc,
    moveHistory: [...moveHistory.slice(-5), { x: move.x, y: move.y, color: turn, pass: false }],
    consecutivePasses: 0,
    prevBoard: board,
    prevPrevBoard: state.prevBoard || null,
    mode: state.mode,
    captureGoal: state.captureGoal,
    captures: nextCaps,
  };
}

function combinedUtility(winratePla, scoreMeanPla) {
  // Blend winrate [-1, 1] with smooth score term (standard KataGo utility style)
  const winUtil = 2 * winratePla - 1;
  const scoreUtil = Math.tanh(scoreMeanPla / 20.0) * 0.25;
  return winUtil + scoreUtil;
}

class MctsNode {
  constructor(state, prior = 1.0, move = null, parent = null) {
    this.state = state;
    this.prior = prior;
    this.move = move; // { pass, x, y }
    this.parent = parent;
    this.visits = 0;
    this.valueSum = 0; // from THIS node's `state.turn` perspective
    this.expanded = false;
    this.children = [];
    this.nnOut = null;
  }

  qValueForParent() {
    if (this.visits === 0) return 0;
    // Parent's utility is negative of child's side-to-play utility
    return -(this.valueSum / this.visits);
  }
}

function expandNode(node, nnOut, maxBranch = 16) {
  node.nnOut = nnOut;
  node.expanded = true;

  const size = node.state.board.length;
  const cands = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      if (!nnOut.legalMask[idx]) continue;
      cands.push({ pass: false, x, y, prob: nnOut.policyProbs[idx] });
    }
  }
  cands.push({ pass: true, x: -1, y: -1, prob: nnOut.passProb });
  cands.sort((a, b) => b.prob - a.prob);

  const kept = cands.slice(0, maxBranch);
  let pSum = 0;
  for (const c of kept) pSum += c.prob;
  const norm = pSum > 0 ? pSum : 1;

  node.children = kept.map(
    (c) => new MctsNode(null, c.prob / norm, { pass: c.pass, x: c.x, y: c.y }, node)
  );
}

function selectChild(node, cPuct = 1.35) {
  const sqrtN = Math.sqrt(Math.max(1, node.visits));
  // First-play urgency slightly below parent's mean value
  const parentMean = node.visits > 0 ? node.valueSum / node.visits : 0;
  const fpu = parentMean - 0.18;

  let best = null;
  let bestScore = -Infinity;
  for (const ch of node.children) {
    const q = ch.visits > 0 ? ch.qValueForParent() : fpu;
    const u = cPuct * ch.prior * (sqrtN / (1 + ch.visits));
    const s = q + u;
    if (s > bestScore) {
      bestScore = s;
      best = ch;
    }
  }
  return best;
}

/**
 * Sample a move using temperature-scaled probabilities (used for 'easy' mode).
 */
function sampleWithTemperature(cands, temperature) {
  if (cands.length === 0) return { pass: true };
  if (temperature <= 0.05 || cands.length === 1) return cands[0];

  const weights = cands.map((c) => Math.pow(Math.max(c.prob, 1e-6), 1 / temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < cands.length; i++) {
    r -= weights[i];
    if (r <= 0) return cands[i];
  }
  return cands[0];
}

/**
 * Check for immediate Capture Go winning move (100% tactical priority in Capture Go).
 */
function findCaptureGoInstantWin(state) {
  if (state.mode !== 'capture') return null;
  const size = state.board.length;
  const turn = state.turn;
  const currentCaps = (state.captures && state.captures[turn]) || 0;
  const goal = state.captureGoal || 3;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (state.board[y][x] !== EMPTY) continue;
      const ev = evaluateMove(state.board, x, y, turn, state.koKey || null);
      if (ev.legal && currentCaps + ev.captured.length >= goal) {
        return { pass: false, x, y };
      }
    }
  }
  return null;
}

/**
 * Extract top N move suggestions from an evaluated root node or raw NN output.
 */
function extractTopMoves(root, size, limit = 3) {
  if (root.children.length > 0 && root.visits > 1) {
    const sorted = [...root.children]
      .filter((c) => !c.move.pass && c.visits > 0)
      .sort((a, b) => b.visits - a.visits || b.prior - a.prior)
      .slice(0, limit);
    if (sorted.length > 0) {
      const totalV = sorted.reduce((acc, c) => acc + c.visits, 0);
      return sorted.map((c) => ({
        x: c.move.x,
        y: c.move.y,
        prob: c.visits / Math.max(1, totalV),
        visits: c.visits,
      }));
    }
  }

  const nnOut = root.nnOut;
  const moves = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      if (nnOut.legalMask[idx]) {
        moves.push({ x, y, prob: nnOut.policyProbs[idx], visits: 1 });
      }
    }
  }
  moves.sort((a, b) => b.prob - a.prob);
  return moves.slice(0, limit);
}

/**
 * Run KataGo position analysis (for "局势分析" button or after a move).
 */
export async function analyzePositionWithKataGo(state, evaluateNN, visits = 1) {
  const t0 = performance.now();
  const root = new MctsNode(state);
  const rootOut = await evaluateNN(state);
  expandNode(root, rootOut, 12);
  root.visits = 1;
  root.valueSum = combinedUtility(rootOut.winratePla, rootOut.scoreMeanPla);

  for (let v = 1; v < visits; v++) {
    let node = root;
    while (node.expanded && node.children.length > 0) {
      const next = selectChild(node);
      if (!next) break;
      node = next;
    }
    if (!node.state && node.parent) {
      node.state = cloneStateForChild(node.parent.state, node.move);
      if (!node.state) {
        node.visits += 1;
        node.valueSum -= 1;
        continue;
      }
    }
    const out = await evaluateNN(node.state);
    expandNode(node, out, 10);
    let val = combinedUtility(out.winratePla, out.scoreMeanPla);
    let cur = node;
    while (cur) {
      cur.visits += 1;
      cur.valueSum += val;
      val = -val;
      cur = cur.parent;
    }
  }

  const size = state.board.length;
  return {
    blackWinrate: rootOut.blackWinrate,
    blackLead: rootOut.blackLead,
    ownershipBlack: Array.from(rootOut.ownershipBlack),
    topMoves: extractTopMoves(root, size, 3),
    visits,
    evalMs: Math.round(performance.now() - t0),
  };
}

/**
 * Select the next AI move using KataGo NN (+ MCTS for medium/hard).
 */
export async function selectMoveWithKataGo(state, evaluateNN, difficulty = 'medium') {
  const t0 = performance.now();
  const size = state.board.length;

  // 1. Always evaluate root so UI gets fresh winrate/lead/ownership
  const root = new MctsNode(state);
  const rootOut = await evaluateNN(state);
  expandNode(root, rootOut, difficulty === 'hard' ? 16 : 12);
  root.visits = 1;
  root.valueSum = combinedUtility(rootOut.winratePla, rootOut.scoreMeanPla);

  // Instant Capture Go win check
  const instantWin = findCaptureGoInstantWin(state);
  if (instantWin) {
    return {
      move: instantWin,
      blackWinrate: rootOut.blackWinrate,
      blackLead: rootOut.blackLead,
      ownershipBlack: Array.from(rootOut.ownershipBlack),
      topMoves: [{ x: instantWin.x, y: instantWin.y, prob: 1, visits: 1 }],
      visits: 1,
      evalMs: Math.round(performance.now() - t0),
    };
  }

  // Easy mode: 1-visit warm-temperature policy sampling (avoids filling own true eyes)
  if (difficulty === 'easy') {
    const cands = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        if (!rootOut.legalMask[idx]) continue;
        if (isOwnTrueEye(state.board, x, y, state.turn)) continue;
        cands.push({ pass: false, x, y, prob: rootOut.policyProbs[idx] });
      }
    }
    if (state.mode !== 'capture' && (rootOut.passProb > 0.35 || cands.length === 0)) {
      cands.push({ pass: true, x: -1, y: -1, prob: rootOut.passProb });
    }
    cands.sort((a, b) => b.prob - a.prob);
    const pool = cands.slice(0, Math.min(8, cands.length));
    const picked = sampleWithTemperature(pool, 1.55);

    return {
      move: picked.pass ? { pass: true } : { pass: false, x: picked.x, y: picked.y },
      blackWinrate: rootOut.blackWinrate,
      blackLead: rootOut.blackLead,
      ownershipBlack: Array.from(rootOut.ownershipBlack),
      topMoves: extractTopMoves(root, size, 3),
      visits: 1,
      evalMs: Math.round(performance.now() - t0),
    };
  }

  // Medium (8 visits) / Hard (24 visits on 9x9, 18 on 13x13, 12 on 19x19 for snappy UX)
  const targetVisits =
    difficulty === 'hard'
      ? size <= 9
        ? 24
        : size <= 13
          ? 16
          : 10
      : size <= 9
        ? 8
        : size <= 13
          ? 6
          : 4;

  for (let v = 1; v < targetVisits; v++) {
    let node = root;
    while (node.expanded && node.children.length > 0) {
      const next = selectChild(node, 1.35);
      if (!next) break;
      node = next;
    }

    // Two consecutive passes -> terminal scoring node
    if (node.parent && node.move.pass && node.parent.state.consecutivePasses >= 1) {
      let val = combinedUtility(node.parent.nnOut.winratePla, node.parent.nnOut.scoreMeanPla);
      // Negate since we're stepping into child
      val = -val;
      let cur = node;
      while (cur) {
        cur.visits += 1;
        cur.valueSum += val;
        val = -val;
        cur = cur.parent;
      }
      continue;
    }

    if (!node.state && node.parent) {
      node.state = cloneStateForChild(node.parent.state, node.move);
      if (!node.state) {
        node.visits += 1;
        node.valueSum -= 1;
        continue;
      }
    }

    const out = await evaluateNN(node.state);
    expandNode(node, out, 10);
    let val = combinedUtility(out.winratePla, out.scoreMeanPla);
    let cur = node;
    while (cur) {
      cur.visits += 1;
      cur.valueSum += val;
      val = -val;
      cur = cur.parent;
    }
  }

  // Choose best child (avoid passing in Capture Go unless forced)
  let validChildren = root.children;
  if (state.mode === 'capture') {
    const nonPass = validChildren.filter((c) => !c.move.pass);
    if (nonPass.length > 0) validChildren = nonPass;
  }

  validChildren.sort((a, b) => {
    if (b.visits !== a.visits) return b.visits - a.visits;
    return b.qValueForParent() - a.qValueForParent();
  });

  // In medium mode, allow slight natural choice among top-2 if very close
  let chosen = validChildren[0];
  if (
    difficulty === 'medium' &&
    validChildren.length >= 2 &&
    validChildren[1].visits >= validChildren[0].visits * 0.7 &&
    !validChildren[1].move.pass &&
    Math.random() < 0.35
  ) {
    chosen = validChildren[1];
  }

  const move = chosen
    ? chosen.move.pass
      ? { pass: true }
      : { pass: false, x: chosen.move.x, y: chosen.move.y }
    : { pass: true };

  return {
    move,
    blackWinrate: rootOut.blackWinrate,
    blackLead: rootOut.blackLead,
    ownershipBlack: Array.from(rootOut.ownershipBlack),
    topMoves: extractTopMoves(root, size, 3),
    visits: targetVisits,
    evalMs: Math.round(performance.now() - t0),
  };
}
