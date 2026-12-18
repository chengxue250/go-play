import test from 'node:test';
import assert from 'node:assert/strict';
import { BLACK, WHITE, GoGame, parseAsciiBoard, evaluateMove } from '../src/engine/goEngine.js';
import { chooseAiMove, isOwnTrueEye } from '../src/engine/aiPlayer.js';

test('AI captures an opponent stone in atari immediately', () => {
  const board = parseAsciiBoard([
    '.....',
    '..W..',
    '.WBW.',
    '.....',
    '.....',
  ]);
  const game = new GoGame({ size: 5, initialBoard: board, firstTurn: WHITE, mode: 'capture', captureGoal: 1 });
  for (const diff of ['easy', 'medium', 'hard']) {
    const move = chooseAiMove(game, diff);
    assert.equal(move.pass, false);
    assert.deepEqual([move.x, move.y], [2, 3], `Expected ${diff} AI to capture at (2,3)`);
  }
});

test('AI saves its own group in atari when possible (medium & hard)', () => {
  const board = parseAsciiBoard([
    '.......',
    '..B....',
    '.BWB...',
    '.......',
    '.......',
    '.......',
    '.......',
  ]);
  const game = new GoGame({ size: 7, initialBoard: board, firstTurn: WHITE });
  for (const diff of ['medium', 'hard']) {
    const move = chooseAiMove(game, diff);
    assert.equal(move.pass, false);
    assert.deepEqual([move.x, move.y], [2, 3], `Expected ${diff} AI to save stone at (2,3)`);
  }
});

test('AI recognizes own true eyes and passes instead of filling them', () => {
  const board = parseAsciiBoard([
    '.WWWW',
    'WWWWW',
    'WWWWW',
    'WWWWW',
    'WW.WW',
  ]);
  assert.equal(isOwnTrueEye(board, 0, 0, WHITE), true);
  assert.equal(isOwnTrueEye(board, 2, 4, WHITE), true);

  const game = new GoGame({ size: 5, initialBoard: board, firstTurn: WHITE });
  for (const diff of ['easy', 'medium', 'hard']) {
    const move = chooseAiMove(game, diff);
    assert.equal(move.pass, true, `Expected ${diff} AI to pass instead of filling own true eyes`);
  }
});

test('AI obeys simple Ko rule and never returns an illegal move across full playouts', () => {
  const koBoard = parseAsciiBoard([
    '.BW..',
    'B.BW.',
    '.BW..',
    '.....',
    '.....',
  ]);
  const koGame = new GoGame({ size: 5, initialBoard: koBoard, firstTurn: WHITE });
  koGame.play(1, 1); // captures B(2,1), sets koKey preventing immediate B(2,1)
  const move = chooseAiMove(koGame, 'hard');
  if (!move.pass) {
    assert.notDeepEqual([move.x, move.y], [2, 1]);
    assert.equal(evaluateMove(koGame.board, move.x, move.y, BLACK, koGame.koKey).legal, true);
  }

  // Simulated 20-ply self-play on 9x9 across all difficulties
  const game = new GoGame({ size: 9 });
  const diffs = ['easy', 'medium', 'hard'];
  for (let i = 0; i < 20; i++) {
    const m = chooseAiMove(game, diffs[i % 3]);
    if (m.pass) {
      game.pass();
    } else {
      const res = game.play(m.x, m.y);
      assert.equal(res.legal, true, `AI produced illegal move at ply ${i}`);
    }
  }
  assert.ok(game.moveCount >= 10);
});
