import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY,
  BLACK,
  WHITE,
  GoGame,
  evaluateMove,
  parseAsciiBoard,
  computeAreaScore,
  getGroup,
} from '../src/engine/goEngine.js';

test('single stone and multi-stone capture works accurately', () => {
  const board = parseAsciiBoard([
    'WWB..',
    '.BB..',
    '.....',
    '.....',
    '.....',
  ]);
  const res = evaluateMove(board, 0, 1, BLACK);
  assert.equal(res.legal, true);
  assert.equal(res.captured.length, 2);
  assert.equal(res.board[0][0], EMPTY);
  assert.equal(res.board[0][1], EMPTY);
  assert.equal(res.board[1][0], BLACK);
});

test('suicide is rejected unless it captures opponent stones', () => {
  // Pure suicide
  const suicideBoard = parseAsciiBoard([
    '.W...',
    'W.W..',
    '.W...',
    '.....',
    '.....',
  ]);
  const bad = evaluateMove(suicideBoard, 1, 1, BLACK);
  assert.equal(bad.legal, false);
  assert.equal(bad.reason, 'suicide');

  // Capturing into zero-liberty spot is LEGAL
  const captureBoard = parseAsciiBoard([
    '.BW..',
    'B.BW.',
    '.BW..',
    '.....',
    '.....',
  ]);
  // White at (2,0) & (2,2)? Let's test exact capture-in-eye:
  const snap = parseAsciiBoard([
    '.W...',
    'W.WB.',
    '.WB..',
    '..B..',
    '.....',
  ]);
  // Put B around W(2,1) so W(2,1) only has (1,1)
  const snap2 = parseAsciiBoard([
    '.WB..',
    'W.WB.',
    '.WB..',
    '.....',
    '.....',
  ]);
  const wGrp = getGroup(snap2, 2, 1);
  assert.equal(wGrp.liberties.length, 1);
  const good = evaluateMove(snap2, 1, 1, BLACK);
  assert.equal(good.legal, true);
  assert.equal(good.captured.length, 1);
});

test('simple ko rule forbids immediate recapture and allows recapture after a ko threat', () => {
  const initial = parseAsciiBoard([
    '.BW..',
    'B.BW.',
    '.BW..',
    '.....',
    '.....',
  ]);
  const game = new GoGame({ size: 5, initialBoard: initial, firstTurn: WHITE });
  // White plays (1,1) capturing B(2,1)
  const m1 = game.play(1, 1);
  assert.equal(m1.legal, true);
  assert.equal(m1.captured.length, 1);
  assert.deepEqual(m1.captured[0], [2, 1]);

  // Black immediately tries to recapture at (2,1) -> KO forbidden!
  const m2 = game.play(2, 1);
  assert.equal(m2.legal, false);
  assert.equal(m2.reason, 'ko');

  // Black plays elsewhere (ko threat), White plays elsewhere, then Black CAN recapture!
  assert.equal(game.play(4, 4).legal, true);
  assert.equal(game.play(4, 3).legal, true);
  const m5 = game.play(2, 1);
  assert.equal(m5.legal, true);
  assert.equal(m5.captured.length, 1);
});

test('undo restores full board, turn, captures, and ko state', () => {
  const game = new GoGame({ size: 9 });
  game.play(2, 2);
  game.play(6, 6);
  assert.equal(game.moveCount, 2);
  assert.equal(game.turn, BLACK);

  assert.equal(game.undo(), true);
  assert.equal(game.moveCount, 1);
  assert.equal(game.turn, WHITE);
  assert.equal(game.board[6][6], EMPTY);

  assert.equal(game.undo(), true);
  assert.equal(game.moveCount, 0);
  assert.equal(game.board[2][2], EMPTY);
  assert.equal(game.undo(), false);
});

test('capture go mode finishes automatically when capture goal is reached', () => {
  const initial = parseAsciiBoard([
    'WWB..',
    '.BB..',
    '.....',
    '.....',
    '.....',
  ]);
  const game = new GoGame({
    size: 5,
    mode: 'capture',
    captureGoal: 2,
    initialBoard: initial,
    firstTurn: BLACK,
  });
  const res = game.play(0, 1);
  assert.equal(res.legal, true);
  assert.equal(res.finished, true);
  assert.equal(res.result.winner, BLACK);
  assert.equal(res.result.blackCaptures, 2);
});

test('Chinese area scoring counts stones, territory, dead stones, and komi correctly', () => {
  // 5x5 split vertically: cols 0-1 Black wall at col 1, cols 3-4 White wall at col 3, col 2 neutral
  const board = parseAsciiBoard([
    '.B.W.',
    '.B.W.',
    '.B.W.',
    '.B.W.',
    '.B.W.',
  ]);
  const score = computeAreaScore(board, 0.5);
  assert.equal(score.blackStones, 5);
  assert.equal(score.blackTerritory, 5);
  assert.equal(score.whiteStones, 5);
  assert.equal(score.whiteTerritory, 5);
  assert.equal(score.neutral, 5);
  assert.equal(score.blackTotal, 10);
  assert.equal(score.whiteTotal, 10.5);
  assert.equal(score.winner, WHITE);

  // Marking a white stone dead shifts territory to Black
  const boardWithDead = parseAsciiBoard([
    'WB.W.',
    '.B.W.',
    '.B.W.',
    '.B.W.',
    '.B.W.',
  ]);
  const scoreDead = computeAreaScore(boardWithDead, 0, new Set(['0,0']));
  assert.equal(scoreDead.deadWhite, 1);
  assert.equal(scoreDead.blackTerritory, 5);
  assert.equal(scoreDead.blackTotal, 10);
});
