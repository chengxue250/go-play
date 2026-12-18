/**
 * Kid-friendly Go AI Player (团团 AI 棋手)
 *
 * Supports 3 difficulty levels ('easy' | 'medium' | 'hard') and both
 * Standard Go ('standard') & Capture Go ('capture') rules across 9x9, 13x13, 19x19.
 */

import {
  EMPTY,
  BLACK,
  WHITE,
  opponent,
  getNeighbors,
  getGroup,
  getAllGroups,
  evaluateMove,
  computeAreaScore,
  getStarPoints,
  inBounds,
} from './goEngine.js';

function getDiagonalNeighbors(size, x, y) {
  const dirs = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  const res = [];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(size, nx, ny)) res.push([nx, ny]);
  }
  return res;
}

/**
 * Checks whether empty point (x, y) is a true eye (真眼) of `color`.
 * Prevents the AI from foolishly filling its own eyes!
 */
export function isOwnTrueEye(board, x, y, color) {
  const size = board.length;
  if (board[y][x] !== EMPTY) return false;
  const nbrs = getNeighbors(size, x, y);
  for (const [nx, ny] of nbrs) {
    if (board[ny][nx] !== color) return false;
  }

  // Check diagonals: on edge/corner, ALL diagonals must be own (or friendly);
  // in center, at most 1 enemy/empty diagonal allowed.
  const diags = getDiagonalNeighbors(size, x, y);
  const opp = opponent(color);
  let oppDiags = 0;
  for (const [dx, dy] of diags) {
    if (board[dy][dx] === opp) oppDiags++;
  }
  const onEdge = nbrs.length < 4;
  return onEdge ? oppDiags === 0 : oppDiags <= 1;
}

/**
 * Checks if empty point (x, y) is completely surrounded by opponent's alive wall
 * (i.e. a pure dead point inside opponent's 1-point eye).
 */
function isOpponentSingleEye(board, x, y, color) {
  const opp = opponent(color);
  return isOwnTrueEye(board, x, y, opp);
}

/**
 * Score a candidate legal move heuristically.
 */
function scoreMoveHeuristic(game, x, y, color, evalRes, preInfo, difficulty) {
  const board = game.board;
  const nextBoard = evalRes.board;
  const size = board.length;
  const opp = opponent(color);
  const isCaptureMode = game.mode === 'capture';

  let score = 0;

  // 1. Capturing opponent stones!
  if (evalRes.captured.length > 0) {
    const capCount = evalRes.captured.length;
    if (isCaptureMode && game.captures[color] + capCount >= game.captureGoal) {
      return 100000; // Instant win!
    }
    score += isCaptureMode ? 450 * capCount : 180 * capCount;
    // Easy mode occasionally overlooks non-lethal captures? Still prefer them mostly, handled via noise
  }

  // 2. Own true eye penalty (never fill own true eyes unless it captures!)
  if (evalRes.captured.length === 0 && isOwnTrueEye(board, x, y, color)) {
    return -5000;
  }

  // 3. Check own newly formed group liberties (avoid self-atari!)
  const placedGroup = getGroup(nextBoard, x, y);
  const ownLibs = placedGroup.liberties.length;
  if (ownLibs === 1) {
    // Self-atari! Heavily penalized unless it's a big capture or snapback
    score -= isCaptureMode ? 420 : 190;
  } else if (ownLibs === 2) {
    score += 6;
  } else {
    score += Math.min(ownLibs, 5) * 4;
  }

  // 4. Saving own groups currently in atari (1 liberty)
  const key = `${x},${y}`;
  if (preInfo.ownAtariLibs.has(key)) {
    const savedStones = preInfo.ownAtariLibs.get(key);
    if (ownLibs >= 2) {
      score += (isCaptureMode ? 380 : 165) * Math.min(savedStones, 4);
    } else {
      // Extending into another 1-liberty self-atari usually wastes a stone
      score -= 80;
    }
  }

  // 5. Putting opponent groups into atari (叫吃) or reducing low-liberty opponent groups
  const checkedOpp = new Set();
  let oppGroupsInAtari = 0;
  for (const [nx, ny] of getNeighbors(size, x, y)) {
    if (nextBoard[ny][nx] === opp && !checkedOpp.has(`${nx},${ny}`)) {
      const og = getGroup(nextBoard, nx, ny);
      for (const [sx, sy] of og.stones) checkedOpp.add(`${sx},${sy}`);
      if (og.liberties.length === 1) {
        oppGroupsInAtari++;
        score += (isCaptureMode ? 210 : 95) * Math.min(og.stones.length, 3);
      } else if (og.liberties.length === 2) {
        score += isCaptureMode ? 48 : 26;
      } else if (og.liberties.length === 3) {
        score += 10;
      }
    }
  }
  // Double atari bonus!
  if (oppGroupsInAtari >= 2) {
    score += isCaptureMode ? 240 : 120;
  }

  // 6. Don't throw stones blindly into opponent's completed single eye
  if (evalRes.captured.length === 0 && isOpponentSingleEye(board, x, y, color)) {
    score -= 300;
  }

  // 7. Positional & opening shape heuristics
  const distEdge = Math.min(x, y, size - 1 - x, size - 1 - y);
  const starSet = preInfo.starSet;

  if (game.moveCount < (size <= 9 ? 10 : 18)) {
    if (starSet.has(key)) {
      score += 36;
    }
    // Prefer 3rd/4th line on larger boards, 2nd/3rd line on 9x9
    if (size === 9) {
      if (distEdge === 2 || distEdge === 3) score += 20;
      else if (distEdge === 1) score += 4;
      else if (distEdge === 0) score -= 24;
    } else {
      if (distEdge === 2 || distEdge === 3) score += 22;
      else if (distEdge === 1) score -= 6;
      else if (distEdge === 0) score -= 28;
    }
  } else {
    if (distEdge === 0 && evalRes.captured.length === 0 && oppGroupsInAtari === 0) {
      score -= 10;
    }
  }

  // 8. Local engagement (contact / diagonal / jump near existing stones)
  let adjOwn = 0;
  let adjOpp = 0;
  for (const [nx, ny] of getNeighbors(size, x, y)) {
    if (board[ny][nx] === color) adjOwn++;
    else if (board[ny][nx] === opp) adjOpp++;
  }
  let diagOwn = 0;
  let diagOpp = 0;
  for (const [dx, dy] of getDiagonalNeighbors(size, x, y)) {
    if (board[dy][dx] === color) diagOwn++;
    else if (board[dy][dx] === opp) diagOpp++;
  }

  if (adjOpp > 0) score += 16 + adjOpp * 5;
  if (diagOpp > 0) score += 10 + diagOpp * 3;
  if (diagOwn > 0) score += 9;
  if (adjOwn === 1) score += 8;
  // Avoid clunky empty-triangle clumping unless fighting
  if (adjOwn >= 3 && adjOpp === 0 && evalRes.captured.length === 0) {
    score -= 22;
  }

  // 9. Cut / connect patterns
  if (adjOwn >= 2 && diagOpp >= 1) {
    // Connecting two friendly groups under opponent diagonal pressure!
    score += 32;
  }
  if (adjOpp >= 2 && ownLibs >= 2) {
    // Cutting / wedging between opponent stones!
    score += 24;
  }

  // 10. Prefer playing near the opponent's last move (keeps game lively & responsive)
  if (game.lastMove && !game.lastMove.pass) {
    const d = Math.abs(game.lastMove.x - x) + Math.abs(game.lastMove.y - y);
    if (d === 1) score += 14;
    else if (d === 2) score += 10;
    else if (d === 3) score += 5;
  }

  // Slight natural variety based on difficulty
  const jitter = difficulty === 'easy' ? 58 : difficulty === 'medium' ? 14 : 3;
  score += Math.random() * jitter;

  return score;
}

/**
 * 1-ply opponent reply check for 'hard' mode:
 * Penalizes moves where opponent can immediately capture big groups or make huge territory gain.
 */
function evaluateHardLookahead(game, cand, color) {
  const opp = opponent(color);
  const nextBoard = cand.evalRes.board;
  const size = nextBoard.length;
  const isCaptureMode = game.mode === 'capture';

  let bonus = 0;

  // Check if opponent can immediately capture our newly placed stone or any adjacent own group
  const groupsAfter = getAllGroups(nextBoard);
  let worstOppCapture = 0;
  let ourTotalAtari = 0;
  let oppTotalAtari = 0;

  for (const g of groupsAfter) {
    if (g.color === color && g.liberties.length === 1) {
      ourTotalAtari += g.stones.length;
      const [lx, ly] = g.liberties[0];
      const oppCap = evaluateMove(nextBoard, lx, ly, opp, null);
      if (oppCap.legal && oppCap.captured.length > worstOppCapture) {
        worstOppCapture = oppCap.captured.length;
      }
    } else if (g.color === opp && g.liberties.length === 1) {
      oppTotalAtari += g.stones.length;
      // Check if opponent can escape or if it's trapped!
      const [lx, ly] = g.liberties[0];
      const oppEsc = evaluateMove(nextBoard, lx, ly, opp, null);
      if (!oppEsc.legal) {
        // Opponent group is dead in place!
        bonus += isCaptureMode ? 300 : 120;
      } else {
        const escGroup = getGroup(oppEsc.board, lx, ly);
        if (escGroup.liberties.length === 1 && oppEsc.captured.length === 0) {
          // Escaping still leaves opponent in 1 liberty (forced capture / ladder / snapback)!
          bonus += isCaptureMode ? 220 : 85;
        }
      }
    }
  }

  if (worstOppCapture > 0) {
    if (isCaptureMode && game.captures[opp] + worstOppCapture >= game.captureGoal) {
      bonus -= 50000; // Avoid handing opponent instant Capture Go victory!
    } else {
      bonus -= (isCaptureMode ? 280 : 110) * worstOppCapture;
    }
  }

  // Slight area/territory advantage check in standard Go
  if (!isCaptureMode && size <= 13) {
    const areaBefore = computeAreaScore(game.board, game.komi);
    const areaAfter = computeAreaScore(nextBoard, game.komi);
    const delta =
      color === BLACK
        ? areaAfter.blackTotal - areaBefore.blackTotal - (areaAfter.whiteTotal - areaBefore.whiteTotal)
        : areaAfter.whiteTotal - areaBefore.whiteTotal - (areaAfter.blackTotal - areaBefore.blackTotal);
    bonus += delta * 6;
  }

  // Small extra credit for keeping pressure on opponent while staying safe
  bonus += oppTotalAtari * 10 - ourTotalAtari * 15;

  return cand.score + bonus;
}

/**
 * Choose the next AI move for `game`.
 * Returns `{ pass: true }` or `{ pass: false, x, y }`.
 */
export function chooseAiMove(game, difficulty = 'medium') {
  const color = game.turn;
  const board = game.board;
  const size = board.length;
  const groups = getAllGroups(board);

  // Precompute own groups in atari (libertyKey -> total endangered stone count)
  const ownAtariLibs = new Map();
  for (const g of groups) {
    if (g.color === color && g.liberties.length === 1) {
      const [lx, ly] = g.liberties[0];
      const k = `${lx},${ly}`;
      ownAtariLibs.set(k, (ownAtariLibs.get(k) || 0) + g.stones.length);
    }
  }

  const starSet = new Set(getStarPoints(size).map(([sx, sy]) => `${sx},${sy}`));
  const preInfo = { ownAtariLibs, starSet };

  const candidates = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== EMPTY) continue;
      const evalRes = evaluateMove(board, x, y, color, game.koKey);
      if (!evalRes.legal) continue;

      const score = scoreMoveHeuristic(game, x, y, color, evalRes, preInfo, difficulty);
      candidates.push({ x, y, score, evalRes });
    }
  }

  if (candidates.length === 0) {
    return { pass: true };
  }

  candidates.sort((a, b) => b.score - a.score);

  // Easy mode: sometimes picks among top 4 decent moves (still avoiding eye-filling / instant blunders)
  if (difficulty === 'easy') {
    const viable = candidates.filter((c) => c.score > -100);
    if (viable.length === 0) return { pass: true };
    // If opponent just passed in late standard game and best move has low value, pass too
    if (shouldPassEndgame(game, viable[0], color)) {
      return { pass: true };
    }
    const poolSize = Math.min(viable.length, viable[0].score > 300 ? 1 : 4);
    const chosen = viable[Math.floor(Math.random() * poolSize)];
    return { pass: false, x: chosen.x, y: chosen.y };
  }

  // Hard mode: run 1-ply tactical lookahead on top 18 candidates
  let best = candidates[0];
  if (difficulty === 'hard') {
    const topK = candidates.slice(0, Math.min(18, candidates.length));
    let bestVal = -Infinity;
    for (const c of topK) {
      const val = evaluateHardLookahead(game, c, color);
      if (val > bestVal) {
        bestVal = val;
        best = { ...c, score: val };
      }
    }
  }

  if (best.score < -150 || shouldPassEndgame(game, best, color)) {
    return { pass: true };
  }

  return { pass: false, x: best.x, y: best.y };
}

function shouldPassEndgame(game, bestCand, color) {
  if (game.mode === 'capture') return false;
  const size = game.board.length;
  const minMovesForPass = Math.floor(size * size * 0.45);

  // If opponent just passed and no strong tactical move exists, pass to finish cleanly
  if (game.consecutivePasses >= 1 && bestCand.score < 22) {
    return true;
  }

  // Late game: if best move is essentially useless (< 5) after enough moves, pass
  if (game.moveCount >= minMovesForPass && bestCand.score < 4) {
    // Also check if already ahead or settled
    const s = computeAreaScore(game.board, game.komi);
    if (s.neutral <= 2 || s.winner === color) {
      return true;
    }
  }

  return false;
}
