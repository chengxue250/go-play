/**
 * KataGo PUCT Monte Carlo Tree Search + 4-Tier Difficulty + Tree Reuse + LRU Cache + Pondering
 *
 * Difficulty tiers:
 * - 'easy'   (启蒙级): 1 NN eval, warm temperature softmax sampling over top legal moves
 * - 'medium' (进阶级): 10 / 8 / 6 visits PUCT MCTS (clean amateur kyu tactics & shape)
 * - 'hard'   (高手级): 36 / 24 / 16 visits PUCT MCTS + tree reuse (strong amateur low-dan)
 * - 'master' (宗师级): Time-budgeted deep PUCT MCTS (up to 90..700 visits) + tree reuse
 *                      + LRU transposition cache + background pondering + zero random dilution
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

export const TIME_BUDGET_PROFILES = {
  fast: {
    ms: 1500,
    masterMaxVisits: { 9: 90, 13: 60, 19: 36 },
    hardScale: 0.85,
  },
  balanced: {
    ms: 3500,
    masterMaxVisits: { 9: 200, 13: 130, 19: 75 },
    hardScale: 1.0,
  },
  deep: {
    ms: 7000,
    masterMaxVisits: { 9: 400, 13: 260, 19: 150 },
    hardScale: 1.35,
  },
  extreme: {
    ms: 12000,
    masterMaxVisits: { 9: 700, 13: 450, 19: 260 },
    hardScale: 1.75,
  },
};

function boardSizeBucket(size) {
  if (size <= 9) return 9;
  if (size <= 13) return 13;
  return 19;
}

export function getSearchBudget(size, difficulty, timeBudget = 'balanced') {
  const bucket = boardSizeBucket(size);
  const profile = TIME_BUDGET_PROFILES[timeBudget] || TIME_BUDGET_PROFILES.balanced;

  if (difficulty === 'easy') {
    return { targetVisits: 1, minVisits: 1, timeBudgetMs: 1000, rootBranch: 12, innerBranch: 10 };
  }
  if (difficulty === 'medium') {
    const visits = bucket === 9 ? 10 : bucket === 13 ? 8 : 6;
    return { targetVisits: visits, minVisits: visits, timeBudgetMs: 2500, rootBranch: 14, innerBranch: 10 };
  }
  if (difficulty === 'hard') {
    const base = bucket === 9 ? 36 : bucket === 13 ? 24 : 16;
    const target = Math.max(12, Math.round(base * profile.hardScale));
    const minV = bucket === 9 ? 18 : bucket === 13 ? 12 : 8;
    return {
      targetVisits: target,
      minVisits: minV,
      timeBudgetMs: Math.max(1500, Math.round(profile.ms * 0.7)),
      rootBranch: 18,
      innerBranch: 12,
    };
  }
  // 'master' (宗师级 / 超级难)
  const target = profile.masterMaxVisits[bucket];
  const minV = bucket === 9 ? 28 : bucket === 13 ? 18 : 12;
  return {
    targetVisits: target,
    minVisits: minV,
    timeBudgetMs: profile.ms,
    rootBranch: 24,
    innerBranch: 14,
  };
}

function stateSignature(state) {
  const bk = boardToKey(state.board);
  const ko = state.koLoc ? `${state.koLoc[0]},${state.koLoc[1]}` : '-';
  const caps = state.captures ? `${state.captures[BLACK] || 0}:${state.captures[WHITE] || 0}` : '0:0';
  return `${bk}|t${state.turn}|k${state.komi}|ko${ko}|p${state.consecutivePasses || 0}|m${state.mode || 'std'}|c${caps}`;
}

function evalCacheKey(state) {
  const bk = boardToKey(state.board);
  const ko = state.koLoc ? `${state.koLoc[0]},${state.koLoc[1]}` : '-';
  const mh = state.moveHistory || [];
  const last1 = mh.length >= 1 ? `${mh[mh.length - 1].x},${mh[mh.length - 1].y}` : '';
  const last2 = mh.length >= 2 ? `${mh[mh.length - 2].x},${mh[mh.length - 2].y}` : '';
  return `${bk}|${state.turn}|${state.komi}|${ko}|${state.consecutivePasses || 0}|${last1}|${last2}`;
}

/**
 * Persistent MCTS search context enabling Tree Reuse, Transposition LRU Cache, and Pondering.
 */
export class MctsSearchContext {
  constructor(maxCacheEntries = 800) {
    this.root = null;
    this.rootSig = null;
    this.modelTag = null;
    this.evalCache = new Map();
    this.maxCacheEntries = maxCacheEntries;
  }

  reset(modelTag = null) {
    this.root = null;
    this.rootSig = null;
    if (modelTag !== null && modelTag !== this.modelTag) {
      this.modelTag = modelTag;
      this.evalCache.clear();
    }
  }

  clearAll(modelTag = null) {
    this.root = null;
    this.rootSig = null;
    this.modelTag = modelTag;
    this.evalCache.clear();
  }

  getCachedEval(state) {
    const key = evalCacheKey(state);
    const hit = this.evalCache.get(key);
    if (!hit) return null;
    // Refresh LRU order
    this.evalCache.delete(key);
    this.evalCache.set(key, hit);
    return hit;
  }

  putCachedEval(state, nnOut) {
    const key = evalCacheKey(state);
    if (this.evalCache.has(key)) {
      this.evalCache.delete(key);
    } else if (this.evalCache.size >= this.maxCacheEntries) {
      const oldestKey = this.evalCache.keys().next().value;
      if (oldestKey !== undefined) this.evalCache.delete(oldestKey);
    }
    this.evalCache.set(key, nnOut);
  }

  /**
   * Attempt to reuse an existing root / child / grandchild subtree matching `state`.
   */
  tryReuseSubtree(state) {
    if (!this.root) return null;
    const targetSig = stateSignature(state);
    if (this.rootSig === targetSig && this.root.expanded) {
      this.root.state = state;
      return this.root;
    }

    // Check direct children (depth 1: after human move when root was already advanced to AI's move)
    for (const ch of this.root.children) {
      if (!ch.expanded || !ch.state) continue;
      if (stateSignature(ch.state) === targetSig) {
        ch.parent = null;
        ch.state = state;
        this.root = ch;
        this.rootSig = targetSig;
        return ch;
      }
    }

    // Check grandchildren (depth 2: AI move + human reply)
    for (const ch of this.root.children) {
      if (!ch.expanded) continue;
      for (const gc of ch.children) {
        if (!gc.expanded || !gc.state) continue;
        if (stateSignature(gc.state) === targetSig) {
          gc.parent = null;
          gc.state = state;
          this.root = gc;
          this.rootSig = targetSig;
          return gc;
        }
      }
    }

    return null;
  }

  setRoot(node, state) {
    node.parent = null;
    node.state = state;
    this.root = node;
    this.rootSig = stateSignature(state);
  }
}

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

function combinedUtility(winratePla, scoreMeanPla, state = null) {
  // Blend winrate [-1, 1] with smooth score term (standard KataGo utility style)
  const winUtil = 2 * winratePla - 1;
  const scoreUtil = Math.tanh(scoreMeanPla / 20.0) * 0.25;
  let util = winUtil + scoreUtil;

  // Capture Go tactical utility: strongly reward approaching captureGoal & penalize falling behind
  if (state && state.mode === 'capture') {
    const goal = Math.max(1, state.captureGoal || 3);
    const myCaps = (state.captures && state.captures[state.turn]) || 0;
    const oppCaps = (state.captures && state.captures[opponent(state.turn)]) || 0;
    if (myCaps >= goal) return 1.5;
    if (oppCaps >= goal) return -1.5;
    const capLead = (myCaps - oppCaps) / goal;
    util = util * 0.55 + Math.tanh(capLead * 1.8) * 0.9;
  }

  return util;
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
    this.terminal = false;
    this.terminalValue = 0;
    this.children = [];
    this.nnOut = null;
  }

  qValueForParent() {
    if (this.visits === 0) return 0;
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

function selectChild(node, cPuct = 1.25) {
  const sqrtN = Math.sqrt(Math.max(1, node.visits));
  const parentMean = node.visits > 0 ? node.valueSum / node.visits : 0;
  const fpu = parentMean - 0.22;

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

function extractTopMoves(root, size, limit = 3) {
  if (root.children.length > 0 && root.visits > 1) {
    const sorted = [...root.children]
      .filter((c) => !c.move.pass && c.visits > 0)
      .sort((a, b) => b.visits - a.visits || b.qValueForParent() - a.qValueForParent() || b.prior - a.prior)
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

function backprop(node, val) {
  let cur = node;
  let v = val;
  while (cur) {
    cur.visits += 1;
    cur.valueSum += v;
    v = -v;
    cur = cur.parent;
  }
}

async function cachedEvaluate(state, evaluateNN, searchCtx) {
  if (searchCtx) {
    const hit = searchCtx.getCachedEval(state);
    if (hit) return hit;
  }
  const out = await evaluateNN(state);
  if (searchCtx) {
    searchCtx.putCachedEval(state, out);
  }
  return out;
}

/**
 * Execute one single MCTS simulation from `root`.
 */
export async function runOneSimulation(root, evaluateNN, searchCtx = null, innerBranch = 12, cPuct = 1.25) {
  let node = root;
  while (node.expanded && !node.terminal && node.children.length > 0) {
    const next = selectChild(node, cPuct);
    if (!next) break;
    node = next;
  }

  // Already-determined terminal node (e.g. Capture Go win or double pass)
  if (node.terminal) {
    backprop(node, node.terminalValue);
    return;
  }

  // Two consecutive passes -> terminal scoring node
  if (node.parent && node.move && node.move.pass && node.parent.state.consecutivePasses >= 1) {
    const val = -combinedUtility(
      node.parent.nnOut.winratePla,
      node.parent.nnOut.scoreMeanPla,
      node.parent.state
    );
    node.terminal = true;
    node.terminalValue = val;
    backprop(node, val);
    return;
  }

  if (!node.state && node.parent) {
    node.state = cloneStateForChild(node.parent.state, node.move);
    if (!node.state) {
      node.terminal = true;
      node.terminalValue = -1.5;
      backprop(node, -1.5);
      return;
    }
  }

  // Capture Go terminal win detection inside the tree!
  if (node.state.mode === 'capture') {
    const goal = Math.max(1, node.state.captureGoal || 3);
    const prevPlayer = opponent(node.state.turn);
    const prevCaps = (node.state.captures && node.state.captures[prevPlayer]) || 0;
    if (prevCaps >= goal) {
      // Previous player just hit capture goal -> terrible (-1.5) for current side-to-play
      node.terminal = true;
      node.terminalValue = -1.5;
      backprop(node, -1.5);
      return;
    }
  }

  const out = await cachedEvaluate(node.state, evaluateNN, searchCtx);
  expandNode(node, out, innerBranch);
  const val = combinedUtility(out.winratePla, out.scoreMeanPla, node.state);
  backprop(node, val);
}

/**
 * Run KataGo position analysis (for "局势分析" button).
 */
export async function analyzePositionWithKataGo(state, evaluateNN, visits = 1, searchCtx = null) {
  const t0 = performance.now();
  const root = new MctsNode(state);
  const rootOut = await cachedEvaluate(state, evaluateNN, searchCtx);
  expandNode(root, rootOut, 16);
  root.visits = 1;
  root.valueSum = combinedUtility(rootOut.winratePla, rootOut.scoreMeanPla, state);

  for (let v = 1; v < visits; v++) {
    await runOneSimulation(root, evaluateNN, searchCtx, 12, 1.25);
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
 * Select the next AI move using KataGo NN + PUCT MCTS.
 *
 * @param {object} state - serialized game state
 * @param {function} evaluateNN - async (state) => decodedKataGoOutput
 * @param {'easy'|'medium'|'hard'|'master'} [difficulty='medium']
 * @param {object} [options]
 * @param {'fast'|'balanced'|'deep'|'extreme'} [options.timeBudget='balanced']
 * @param {MctsSearchContext|null} [options.searchCtx=null]
 * @param {function|null} [options.onProgress=null]
 * @param {function|null} [options.shouldStop=null]
 */
export async function selectMoveWithKataGo(
  state,
  evaluateNN,
  difficulty = 'medium',
  options = {}
) {
  const t0 = performance.now();
  const size = state.board.length;
  const {
    timeBudget = 'balanced',
    searchCtx = null,
    onProgress = null,
    shouldStop = null,
  } = options;

  const budget = getSearchBudget(size, difficulty, timeBudget);

  // Instant Capture Go win check (still evaluate root once for winrate/ownership)
  const instantWin = findCaptureGoInstantWin(state);
  if (instantWin) {
    const rootOut = await cachedEvaluate(state, evaluateNN, searchCtx);
    return {
      move: instantWin,
      blackWinrate: rootOut.blackWinrate,
      blackLead: rootOut.blackLead,
      ownershipBlack: Array.from(rootOut.ownershipBlack),
      topMoves: [{ x: instantWin.x, y: instantWin.y, prob: 1, visits: 1 }],
      visits: 1,
      reusedVisits: 0,
      evalMs: Math.round(performance.now() - t0),
    };
  }

  // Easy mode: 1-visit warm-temperature policy sampling (avoids filling own true eyes)
  if (difficulty === 'easy') {
    const rootOut = await cachedEvaluate(state, evaluateNN, searchCtx);
    const root = new MctsNode(state);
    expandNode(root, rootOut, 12);
    root.visits = 1;
    root.valueSum = combinedUtility(rootOut.winratePla, rootOut.scoreMeanPla, state);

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

    if (searchCtx) searchCtx.reset();

    return {
      move: picked.pass ? { pass: true } : { pass: false, x: picked.x, y: picked.y },
      blackWinrate: rootOut.blackWinrate,
      blackLead: rootOut.blackLead,
      ownershipBlack: Array.from(rootOut.ownershipBlack),
      topMoves: extractTopMoves(root, size, 3),
      visits: 1,
      reusedVisits: 0,
      evalMs: Math.round(performance.now() - t0),
    };
  }

  // Try to reuse subtree from previous move or background pondering (hard / master)
  let root = null;
  let reusedVisits = 0;
  if (searchCtx && (difficulty === 'hard' || difficulty === 'master')) {
    const reused = searchCtx.tryReuseSubtree(state);
    if (reused) {
      root = reused;
      reusedVisits = reused.visits;
    }
  }

  if (!root) {
    root = new MctsNode(state);
    const rootOut = await cachedEvaluate(state, evaluateNN, searchCtx);
    expandNode(root, rootOut, budget.rootBranch);
    root.visits = 1;
    root.valueSum = combinedUtility(rootOut.winratePla, rootOut.scoreMeanPla, state);
    if (searchCtx) searchCtx.setRoot(root, state);
  }

  const rootOut = root.nnOut;
  const cPuct = difficulty === 'master' ? 1.25 : 1.35;
  let lastProgressAt = t0;
  let newSimulations = 0;

  // Run MCTS until hitting targetVisits OR timeBudgetMs OR shouldStop()
  const hardTimeoutMs = budget.timeBudgetMs + 2500;
  while (root.visits < budget.targetVisits) {
    if (shouldStop && shouldStop() && root.visits >= 2) {
      break;
    }
    const elapsed = performance.now() - t0;
    if (elapsed >= hardTimeoutMs && root.visits >= 2) {
      break;
    }
    if (
      (difficulty === 'master' || difficulty === 'hard') &&
      elapsed >= budget.timeBudgetMs &&
      (root.visits >= budget.minVisits || newSimulations >= 4)
    ) {
      break;
    }

    await runOneSimulation(root, evaluateNN, searchCtx, budget.innerBranch, cPuct);
    newSimulations++;

    if (onProgress) {
      const now = performance.now();
      if (now - lastProgressAt >= 90 || newSimulations === 1) {
        lastProgressAt = now;
        onProgress({
          visits: root.visits,
          targetVisits: budget.targetVisits,
          reusedVisits,
          elapsedMs: Math.round(now - t0),
          timeBudgetMs: budget.timeBudgetMs,
          blackWinrate: rootOut.blackWinrate,
          blackLead: rootOut.blackLead,
        });
      }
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
    const qa = a.qValueForParent();
    const qb = b.qValueForParent();
    if (qb !== qa) return qb - qa;
    return b.prior - a.prior;
  });

  // Only medium mode allows slight natural choice among top-2; hard & master play full strength
  let chosen = validChildren[0];
  if (
    difficulty === 'medium' &&
    validChildren.length >= 2 &&
    validChildren[1].visits >= validChildren[0].visits * 0.72 &&
    !validChildren[1].move.pass &&
    Math.random() < 0.35
  ) {
    chosen = validChildren[1];
  }

  // Advance searchCtx root to chosen child so pondering & next turn reuse this subtree!
  if (searchCtx && chosen && chosen.expanded && chosen.state) {
    searchCtx.setRoot(chosen, chosen.state);
  } else if (searchCtx) {
    searchCtx.reset();
  }

  // Compute refined root winrate from MCTS Q-value when visits are substantial
  let refinedBlackWinrate = rootOut.blackWinrate;
  if (chosen && chosen.visits >= 8) {
    // Convert parent Q-value back to approximate winrate while keeping bounds safe
    const qPla = chosen.qValueForParent();
    const estWrPla = Math.min(0.995, Math.max(0.005, (qPla + 1) * 0.5));
    const estBlack = state.turn === BLACK ? estWrPla : 1 - estWrPla;
    refinedBlackWinrate = rootOut.blackWinrate * 0.4 + estBlack * 0.6;
  }

  const move = chosen
    ? chosen.move.pass
      ? { pass: true }
      : { pass: false, x: chosen.move.x, y: chosen.move.y }
    : { pass: true };

  return {
    move,
    blackWinrate: refinedBlackWinrate,
    blackLead: rootOut.blackLead,
    ownershipBlack: Array.from(rootOut.ownershipBlack),
    topMoves: extractTopMoves(root, size, 3),
    visits: root.visits,
    reusedVisits,
    evalMs: Math.round(performance.now() - t0),
  };
}
