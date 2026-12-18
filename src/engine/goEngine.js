/**
 * Core Go Rules Engine (围棋规则引擎)
 * Supports 5x5, 7x7, 9x9, 13x13, 19x19 boards.
 * Implements: groups, liberties, captures, suicide check, simple ko, undo, pass, Chinese area scoring.
 */

export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;

export function opponent(color) {
  return color === BLACK ? WHITE : BLACK;
}

export function createEmptyBoard(size = 9) {
  return Array.from({ length: size }, () => Array(size).fill(EMPTY));
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function boardToKey(board) {
  return board.map((row) => row.join('')).join('|');
}

export function inBounds(size, x, y) {
  return x >= 0 && x < size && y >= 0 && y < size;
}

export function getNeighbors(size, x, y) {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const res = [];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(size, nx, ny)) {
      res.push([nx, ny]);
    }
  }
  return res;
}

/**
 * Flood-fill connected group of same-color stones starting at (x, y).
 * Returns { color, stones: [[x,y], ...], liberties: [[x,y], ...], libertySet: Set<string> }
 */
export function getGroup(board, startX, startY) {
  const size = board.length;
  const color = board[startY][startX];
  if (color === EMPTY) {
    return { color: EMPTY, stones: [], liberties: [], libertySet: new Set() };
  }

  const visited = new Set();
  const libertySet = new Set();
  const stones = [];
  const liberties = [];
  const queue = [[startX, startY]];
  visited.add(`${startX},${startY}`);

  while (queue.length > 0) {
    const [x, y] = queue.shift();
    stones.push([x, y]);

    for (const [nx, ny] of getNeighbors(size, x, y)) {
      const k = `${nx},${ny}`;
      const cell = board[ny][nx];
      if (cell === EMPTY) {
        if (!libertySet.has(k)) {
          libertySet.add(k);
          liberties.push([nx, ny]);
        }
      } else if (cell === color && !visited.has(k)) {
        visited.add(k);
        queue.push([nx, ny]);
      }
    }
  }

  return { color, stones, liberties, libertySet };
}

/**
 * Returns all distinct stone groups on the board with their liberty counts.
 */
export function getAllGroups(board) {
  const size = board.length;
  const seen = new Set();
  const groups = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== EMPTY && !seen.has(`${x},${y}`)) {
        const g = getGroup(board, x, y);
        for (const [sx, sy] of g.stones) {
          seen.add(`${sx},${sy}`);
        }
        groups.push(g);
      }
    }
  }
  return groups;
}

/**
 * Simulates placing a stone of `color` at (x, y) without mutating `board`.
 * Checks bounds, empty cell, captures, suicide, and optional koKey.
 */
export function evaluateMove(board, x, y, color, koKey = null) {
  const size = board.length;
  if (!inBounds(size, x, y)) {
    return { legal: false, reason: 'out_of_bounds', message: 'That spot is outside the board!' };
  }
  if (board[y][x] !== EMPTY) {
    return { legal: false, reason: 'occupied', message: 'There is already a stone there!' };
  }

  const next = cloneBoard(board);
  next[y][x] = color;
  const opp = opponent(color);

  const captured = [];
  const checkedOpp = new Set();

  for (const [nx, ny] of getNeighbors(size, x, y)) {
    if (next[ny][nx] === opp && !checkedOpp.has(`${nx},${ny}`)) {
      const grp = getGroup(next, nx, ny);
      for (const [sx, sy] of grp.stones) {
        checkedOpp.add(`${sx},${sy}`);
      }
      if (grp.liberties.length === 0) {
        for (const [sx, sy] of grp.stones) {
          next[sy][sx] = EMPTY;
          captured.push([sx, sy]);
        }
      }
    }
  }

  const ownGroup = getGroup(next, x, y);
  if (ownGroup.liberties.length === 0) {
    return {
      legal: false,
      reason: 'suicide',
      message: 'No liberties there — self-capture is not allowed (unless it captures enemy stones)!',
    };
  }

  const nextKey = boardToKey(next);
  if (koKey && nextKey === koKey) {
    return {
      legal: false,
      reason: 'ko',
      message: 'Ko rule! You cannot recapture right away — play somewhere else first!',
    };
  }

  return {
    legal: true,
    board: next,
    captured,
    nextKey,
    ownLiberties: ownGroup.liberties.length,
  };
}

/**
 * Stateful Go Game controller for 2-player matches and interactive analysis.
 */
export class GoGame {
  constructor(options = {}) {
    this.size = options.size || 9;
    this.komi = options.komi ?? (this.size === 9 ? 5.5 : this.size === 13 ? 6.5 : 7.5);
    this.mode = options.mode || 'standard'; // 'standard' | 'capture'
    this.captureGoal = options.captureGoal || 3;
    this.reset(options.initialBoard || null, options.firstTurn || BLACK);
  }

  reset(initialBoard = null, firstTurn = BLACK) {
    this.board = initialBoard ? cloneBoard(initialBoard) : createEmptyBoard(this.size);
    this.turn = firstTurn;
    this.captures = { [BLACK]: 0, [WHITE]: 0 };
    this.lastMove = null; // { x, y, color, pass?: boolean }
    this.lastCaptured = [];
    this.consecutivePasses = 0;
    this.moveCount = 0;
    this.koKey = null;
    this.koLoc = null; // [x, y] of single-stone ko ban, or null
    this.moveHistory = []; // [{ x, y, color, pass }]
    this.history = []; // stack of snapshots for undo
    this.finished = false;
    this.result = null;
  }

  snapshot() {
    return {
      board: cloneBoard(this.board),
      turn: this.turn,
      captures: { ...this.captures },
      lastMove: this.lastMove ? { ...this.lastMove } : null,
      lastCaptured: this.lastCaptured.map((p) => p.slice()),
      consecutivePasses: this.consecutivePasses,
      moveCount: this.moveCount,
      koKey: this.koKey,
      koLoc: this.koLoc ? this.koLoc.slice() : null,
      moveHistoryLen: this.moveHistory.length,
      finished: this.finished,
      result: this.result ? { ...this.result } : null,
    };
  }

  restore(snap) {
    this.board = cloneBoard(snap.board);
    this.turn = snap.turn;
    this.captures = { ...snap.captures };
    this.lastMove = snap.lastMove ? { ...snap.lastMove } : null;
    this.lastCaptured = snap.lastCaptured.map((p) => p.slice());
    this.consecutivePasses = snap.consecutivePasses;
    this.moveCount = snap.moveCount;
    this.koKey = snap.koKey;
    this.koLoc = snap.koLoc ? snap.koLoc.slice() : null;
    if (typeof snap.moveHistoryLen === 'number') {
      this.moveHistory.length = snap.moveHistoryLen;
    }
    this.finished = snap.finished;
    this.result = snap.result ? { ...snap.result } : null;
  }

  play(x, y, forceColor = null) {
    if (this.finished) {
      return { legal: false, reason: 'finished', message: 'This game is already finished!' };
    }
    const color = forceColor ?? this.turn;
    const prevKey = boardToKey(this.board);
    const evalRes = evaluateMove(this.board, x, y, color, this.koKey);
    if (!evalRes.legal) {
      return evalRes;
    }

    this.history.push(this.snapshot());
    this.board = evalRes.board;
    this.captures[color] += evalRes.captured.length;
    this.lastMove = { x, y, color, pass: false };
    this.moveHistory.push({ x, y, color, pass: false });
    this.lastCaptured = evalRes.captured;
    this.consecutivePasses = 0;
    this.moveCount += 1;

    // Simple Ko: only possible if exactly 1 stone was captured and placed stone has 1 stone & 1 liberty
    const placedGroup = getGroup(this.board, x, y);
    if (
      evalRes.captured.length === 1 &&
      placedGroup.stones.length === 1 &&
      placedGroup.liberties.length === 1
    ) {
      this.koKey = prevKey;
      this.koLoc = evalRes.captured[0].slice();
    } else {
      this.koKey = null;
      this.koLoc = null;
    }

    this.turn = opponent(color);

    // Check Capture Go win condition
    if (this.mode === 'capture' && this.captures[color] >= this.captureGoal) {
      this.finished = true;
      this.result = {
        type: 'capture',
        winner: color,
        blackCaptures: this.captures[BLACK],
        whiteCaptures: this.captures[WHITE],
        goal: this.captureGoal,
      };
    }

    return {
      legal: true,
      color,
      x,
      y,
      captured: evalRes.captured,
      finished: this.finished,
      result: this.result,
    };
  }

  pass() {
    if (this.finished) {
      return { legal: false, reason: 'finished', message: 'This game is already finished!' };
    }
    this.history.push(this.snapshot());
    const color = this.turn;
    this.lastMove = { color, pass: true };
    this.moveHistory.push({ x: -1, y: -1, color, pass: true });
    this.lastCaptured = [];
    this.consecutivePasses += 1;
    this.moveCount += 1;
    this.koKey = null;
    this.koLoc = null;
    this.turn = opponent(color);

    const bothPassed = this.consecutivePasses >= 2;
    return {
      legal: true,
      color,
      pass: true,
      bothPassed,
    };
  }

  undo() {
    if (this.history.length === 0) return false;
    const prev = this.history.pop();
    this.restore(prev);
    return true;
  }

  resign(color = this.turn) {
    if (this.finished) return this.result;
    this.history.push(this.snapshot());
    this.finished = true;
    this.result = {
      type: 'resign',
      winner: opponent(color),
      resignedBy: color,
    };
    return this.result;
  }
}

/**
 * Chinese Area Scoring (中国数子法) with optional set of dead stone coordinates ("x,y").
 * Stones marked as dead are removed before flood-filling territories.
 */
export function computeAreaScore(board, komi = 5.5, deadStoneKeys = new Set()) {
  const size = board.length;
  const effective = cloneBoard(board);
  let deadBlack = 0;
  let deadWhite = 0;

  for (const key of deadStoneKeys) {
    const [sx, sy] = key.split(',').map(Number);
    if (inBounds(size, sx, sy)) {
      if (effective[sy][sx] === BLACK) deadBlack++;
      else if (effective[sy][sx] === WHITE) deadWhite++;
      effective[sy][sx] = EMPTY;
    }
  }

  let blackStones = 0;
  let whiteStones = 0;
  let blackTerritory = 0;
  let whiteTerritory = 0;
  let neutral = 0;

  const territoryMap = createEmptyBoard(size); // BLACK / WHITE / EMPTY (neutral or occupied)
  const visitedEmpty = new Set();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cell = effective[y][x];
      if (cell === BLACK) {
        blackStones++;
      } else if (cell === WHITE) {
        whiteStones++;
      } else if (!visitedEmpty.has(`${x},${y}`)) {
        // BFS empty region
        const region = [];
        const borders = new Set();
        const q = [[x, y]];
        visitedEmpty.add(`${x},${y}`);

        while (q.length > 0) {
          const [cx, cy] = q.shift();
          region.push([cx, cy]);
          for (const [nx, ny] of getNeighbors(size, cx, cy)) {
            const nc = effective[ny][nx];
            if (nc === EMPTY) {
              const nk = `${nx},${ny}`;
              if (!visitedEmpty.has(nk)) {
                visitedEmpty.add(nk);
                q.push([nx, ny]);
              }
            } else {
              borders.add(nc);
            }
          }
        }

        if (borders.size === 1) {
          const owner = borders.has(BLACK) ? BLACK : WHITE;
          for (const [rx, ry] of region) {
            territoryMap[ry][rx] = owner;
          }
          if (owner === BLACK) blackTerritory += region.length;
          else whiteTerritory += region.length;
        } else {
          neutral += region.length;
        }
      }
    }
  }

  const blackTotal = blackStones + blackTerritory;
  const whiteTotal = whiteStones + whiteTerritory + komi;
  const diff = Number((blackTotal - whiteTotal).toFixed(1));
  const winner = diff > 0 ? BLACK : diff < 0 ? WHITE : EMPTY;

  return {
    blackStones,
    whiteStones,
    blackTerritory,
    whiteTerritory,
    neutral,
    deadBlack,
    deadWhite,
    komi,
    blackTotal,
    whiteTotal,
    diff: Math.abs(diff),
    winner,
    territoryMap,
  };
}

/**
 * Helper to build a board from ASCII rows:
 * '.' = EMPTY, 'B' = BLACK, 'W' = WHITE
 */
export function parseAsciiBoard(rows) {
  const size = rows.length;
  const board = createEmptyBoard(size);
  for (let y = 0; y < size; y++) {
    const clean = rows[y].replace(/\s+/g, '');
    if (clean.length !== size) {
      throw new Error(`Invalid row length at y=${y}: expected ${size}, got ${clean.length}`);
    }
    for (let x = 0; x < size; x++) {
      const ch = clean[x];
      if (ch === 'B' || ch === 'X') board[y][x] = BLACK;
      else if (ch === 'W' || ch === 'O') board[y][x] = WHITE;
      else board[y][x] = EMPTY;
    }
  }
  return board;
}

export function getStarPoints(size) {
  if (size === 5) return [[2, 2]];
  if (size === 7) return [[3, 3]];
  if (size === 9) {
    return [
      [2, 2],
      [6, 2],
      [4, 4],
      [2, 6],
      [6, 6],
    ];
  }
  if (size === 13) {
    return [
      [3, 3],
      [9, 3],
      [6, 6],
      [3, 9],
      [9, 9],
    ];
  }
  if (size === 19) {
    const pts = [];
    for (const y of [3, 9, 15]) {
      for (const x of [3, 9, 15]) {
        pts.push([x, y]);
      }
    }
    return pts;
  }
  return [];
}
