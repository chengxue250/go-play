import test from 'node:test';
import assert from 'node:assert/strict';
import { BLACK, WHITE, GoGame, parseAsciiBoard } from '../src/engine/goEngine.js';
import { encodeKataGoV7, decodeKataGoOutputs, computePassAliveArea } from '../src/engine/katagoFeatures.js';
import {
  selectMoveWithKataGo,
  analyzePositionWithKataGo,
  MctsSearchContext,
  getSearchBudget,
} from '../src/engine/katagoMcts.js';

test('encodeKataGoV7 populates exact spatial channels and global features', () => {
  const game = new GoGame({ size: 9, komi: 5.5 });
  game.play(4, 4); // Black
  game.play(2, 2); // White
  game.pass();     // Black passes -> turn is now White

  const enc = encodeKataGoV7({
    board: game.board,
    turn: game.turn,
    komi: game.komi,
    koLoc: game.koLoc,
    moveHistory: game.moveHistory,
    consecutivePasses: game.consecutivePasses,
  });

  assert.deepEqual(enc.binShape, [1, 22, 9, 9]);
  assert.deepEqual(enc.globalShape, [1, 19]);

  const P = 81;
  // Channel 0: all 1.0 on-board
  assert.equal(enc.binInputs[0 * P + 0], 1.0);
  assert.equal(enc.binInputs[0 * P + 80], 1.0);

  // Turn is WHITE -> channel 1 = White (2,2), channel 2 = Black (4,4)
  assert.equal(enc.binInputs[1 * P + 2 * 9 + 2], 1.0);
  assert.equal(enc.binInputs[2 * P + 4 * 9 + 4], 1.0);

  // History: prev1 was Black pass -> global[0] = 1.0; prev2 was White (2,2) -> channel 10
  assert.equal(enc.globalInputs[0], 1.0);
  assert.equal(enc.binInputs[10 * P + 2 * 9 + 2], 1.0);
  // prev3 was Black (4,4) -> channel 11
  assert.equal(enc.binInputs[11 * P + 4 * 9 + 4], 1.0);

  // Global 5: selfKomi/20 for White with komi 5.5 -> +5.5 / 20
  assert.ok(Math.abs(enc.globalInputs[5] - 5.5 / 20.0) < 1e-6);
  // Global 14: passWouldEndPhase = 1.0 since consecutivePasses == 1
  assert.equal(enc.globalInputs[14], 1.0);
});

test('decodeKataGoOutputs masks illegal moves and converts winrate/lead/ownership to Black perspective', () => {
  const board = parseAsciiBoard([
    '.B...',
    'B.B..',
    '.B...',
    '.....',
    '.....',
  ]);
  const state = { board, turn: WHITE, komi: 5.5 };
  const P = 25;
  const policyBoard = new Float32Array(P);
  policyBoard[1 * 5 + 1] = 10.0; // (1,1) is suicide for White -> MUST be masked out!
  policyBoard[2 * 5 + 3] = 3.0;  // legal preferred move

  const ownership = new Float32Array(P).fill(0.8); // +0.8 from White's perspective

  const out = decodeKataGoOutputs(
    {
      policy_board: policyBoard,
      policy_pass: new Float32Array([-5.0]),
      value_logits: new Float32Array([2.0, 0.0, -5.0]), // White strongly winning
      score_raw: new Float32Array([0.5, 0, 0.4, 0]),     // White leads by 8.0
      ownership,
    },
    state
  );

  // Suicide point (1,1) masked to 0
  assert.equal(out.legalMask[1 * 5 + 1], 0);
  assert.equal(out.policyProbs[1 * 5 + 1], 0);
  // Legal point (3,2) has highest probability
  assert.ok(out.policyProbs[2 * 5 + 3] > 0.3);
  // White winning -> Black winrate < 0.2, Black lead ≈ -8.0, Black ownership ≈ -0.8
  assert.ok(out.blackWinrate < 0.2);
  assert.ok(Math.abs(out.blackLead - -8.0) < 1e-4);
  assert.ok(Math.abs(out.ownershipBlack[0] - -0.8) < 1e-4);
});

test('selectMoveWithKataGo runs PUCT-MCTS and respects Capture Go instant wins', async () => {
  const board = parseAsciiBoard([
    '.....',
    '..B..',
    '.BWB.',
    '.....',
    '.....',
  ]);
  const mockEval = async (st) => {
    const P = st.board.length * st.board.length;
    const pb = new Float32Array(P);
    pb[3 * 5 + 2] = 4.0; // favor (2,3)
    return decodeKataGoOutputs(
      {
        policy_board: pb,
        policy_pass: new Float32Array([-4.0]),
        value_logits: new Float32Array([1.0, 0.0, -4.0]),
        score_raw: new Float32Array([0.2, 0, 0.2, 0]),
        ownership: new Float32Array(P).fill(0.5),
      },
      st
    );
  };

  const capState = {
    board,
    turn: BLACK,
    komi: 0,
    mode: 'capture',
    captureGoal: 1,
    captures: { [BLACK]: 0, [WHITE]: 0 },
  };
  const capRes = await selectMoveWithKataGo(capState, mockEval, 'hard');
  assert.equal(capRes.move.pass, false);
  assert.deepEqual([capRes.move.x, capRes.move.y], [2, 3]);

  const stdState = { board, turn: BLACK, komi: 5.5, mode: 'standard' };
  const hardRes = await selectMoveWithKataGo(stdState, mockEval, 'hard');
  assert.equal(hardRes.move.pass, false);
  assert.equal(hardRes.visits, 36);
  assert.ok(hardRes.topMoves.length > 0);

  const analysis = await analyzePositionWithKataGo(stdState, mockEval, 4);
  assert.equal(analysis.visits, 4);
  assert.equal(analysis.ownershipBlack.length, 25);
});

test('computePassAliveArea returns zero in opening and detects unconditional two-eye Benson life', () => {
  // Opening board with 1 Black stone and 1 White stone: NO group is pass-alive!
  const opening = parseAsciiBoard([
    '.....',
    '.B...',
    '.....',
    '...W.',
    '.....',
  ]);
  const openArea = computePassAliveArea(opening);
  assert.equal(openArea.reduce((a, b) => a + b, 0), 0);

  // Corner Black group with two true unconditional 1-point eyes at (0,0) and (2,0)
  const aliveBoard = parseAsciiBoard([
    '.B.B.',
    'BBBB.',
    '.....',
    '.....',
    '.....',
  ]);
  const aliveArea = computePassAliveArea(aliveBoard);
  assert.equal(aliveArea[0 * 5 + 0], BLACK); // eye 1
  assert.equal(aliveArea[0 * 5 + 2], BLACK); // eye 2
  assert.equal(aliveArea[1 * 5 + 1], BLACK); // stone
  assert.equal(aliveArea[4 * 5 + 4], 0);     // open exterior is NOT pass-alive
});

test('master difficulty supports user time budgets, tree reuse, LRU cache, and early stop', async () => {
  const bFast = getSearchBudget(9, 'master', 'fast');
  const bExtreme = getSearchBudget(9, 'master', 'extreme');
  assert.ok(bExtreme.targetVisits > bFast.targetVisits);
  assert.ok(bExtreme.timeBudgetMs > bFast.timeBudgetMs);

  const game = new GoGame({ size: 5, komi: 5.5 });
  const ctx = new MctsSearchContext(200);
  let evalCalls = 0;

  const mockEval = async (st) => {
    evalCalls++;
    const P = st.board.length * st.board.length;
    const pb = new Float32Array(P);
    pb[2 * 5 + 2] = 3.0;
    return decodeKataGoOutputs(
      {
        policy_board: pb,
        policy_pass: new Float32Array([-4.0]),
        value_logits: new Float32Array([0.5, 0.0, -4.0]),
        score_raw: new Float32Array([0.1, 0, 0.1, 0]),
        ownership: new Float32Array(P).fill(0.2),
      },
      st
    );
  };

  // Early stop via shouldStop() ("Move Now" button)
  let progressTicks = 0;
  const earlyRes = await selectMoveWithKataGo(
    { board: game.board, turn: game.turn, komi: game.komi, mode: 'standard' },
    mockEval,
    'master',
    {
      timeBudget: 'extreme',
      searchCtx: ctx,
      onProgress: () => {
        progressTicks++;
      },
      shouldStop: () => progressTicks >= 1,
    }
  );
  assert.equal(earlyRes.move.pass, false);
  assert.ok(earlyRes.visits >= 2 && earlyRes.visits < bExtreme.targetVisits);

  // Advance game by AI move and verify tree reuse / LRU cache works cleanly
  game.play(earlyRes.move.x, earlyRes.move.y);
  const callsBeforeSecond = evalCalls;
  const secondRes = await selectMoveWithKataGo(
    { board: game.board, turn: game.turn, komi: game.komi, mode: 'standard' },
    mockEval,
    'master',
    {
      timeBudget: 'fast',
      searchCtx: ctx,
    }
  );
  assert.equal(secondRes.move.pass, false);
  assert.ok(secondRes.visits >= 90);
  assert.ok(evalCalls > callsBeforeSecond);
});
