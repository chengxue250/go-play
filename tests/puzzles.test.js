import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, CHAPTERS, getLevels, getChapters } from '../src/puzzles/levels.js';
import { PuzzleSession } from '../src/engine/puzzleEngine.js';
import { getAllGroups, parseAsciiBoard, evaluateMove, opponent } from '../src/engine/goEngine.js';

test('all 24 levels exist across 5 chapters with unique IDs in both EN and ZH', () => {
  assert.equal(CHAPTERS.length, 5);
  assert.equal(LEVELS.length, 24);
  const ids = new Set(LEVELS.map((l) => l.id));
  assert.equal(ids.size, LEVELS.length);

  const zhChapters = getChapters('zh');
  const zhLevels = getLevels('zh');
  assert.equal(zhChapters.length, 5);
  assert.equal(zhLevels.length, 24);
  assert.match(zhChapters[0].title, /气/);
  assert.match(zhLevels[0].title, /吃掉/);
  assert.match(zhLevels[23].judgment.question, /刀把五/);
});

test('every puzzle starts with valid board and zero dead initial groups', () => {
  for (const level of LEVELS) {
    const board = parseAsciiBoard(level.board);
    assert.equal(board.length, level.size, `Board size mismatch in ${level.id}`);
    const groups = getAllGroups(board);
    assert.ok(groups.length > 0, `Empty board in ${level.id}`);
    for (const g of groups) {
      assert.ok(
        g.liberties.length > 0,
        `Dead initial group found in puzzle ${level.id} at ${JSON.stringify(g.stones[0])}`
      );
    }
    if (level.judgment) {
      assert.ok(
        level.judgment.correctIndex >= 0 &&
          level.judgment.correctIndex < level.judgment.options.length,
        `Invalid judgment correctIndex in ${level.id}`
      );
    }
  }
});

test('every winning branch in every puzzle is 100% legal and reaches solved state', () => {
  function verifyTree(level, board, node, depth = 0) {
    const keys = Object.keys(node.moves || {});
    assert.ok(keys.length > 0, `No winning moves at depth ${depth} in ${level.id}`);

    for (const key of keys) {
      const [x, y] = key.split(',').map(Number);
      const branch = node.moves[key];
      const evalRes = evaluateMove(board, x, y, level.playerColor);
      assert.equal(
        evalRes.legal,
        true,
        `Illegal winning move (${x},${y}) in ${level.id} at depth ${depth}: ${evalRes.reason}`
      );

      if (branch.solved) {
        // Also check optional reply-before-solve if present (e.g. 5-2)
        if (branch.reply) {
          const [rx, ry] = branch.reply;
          const rEval = evaluateMove(evalRes.board, rx, ry, opponent(level.playerColor));
          assert.equal(
            rEval.legal,
            true,
            `Illegal final reply (${rx},${ry}) in ${level.id}: ${rEval.reason}`
          );
        }
        continue;
      }

      assert.ok(branch.reply, `Non-solved move (${x},${y}) missing reply in ${level.id}`);
      const [rx, ry] = branch.reply;
      const rEval = evaluateMove(evalRes.board, rx, ry, opponent(level.playerColor));
      assert.equal(
        rEval.legal,
        true,
        `Illegal opponent reply (${rx},${ry}) in ${level.id} at depth ${depth}: ${rEval.reason}`
      );
      assert.ok(branch.next, `Missing next node after reply in ${level.id}`);
      verifyTree(level, rEval.board, branch.next, depth + 1);
    }
  }

  for (const level of LEVELS) {
    const initial = parseAsciiBoard(level.board);
    verifyTree(level, initial, level.tree);
  }
});

test('PuzzleSession plays through judgment quiz, multi-move snapback, and capture counts accurately', () => {
  // Test 2-5 Snapback captures 8 stones
  const snapback = LEVELS.find((l) => l.id === '2-5');
  const s = new PuzzleSession(snapback);
  const r1 = s.tryMove(3, 1);
  assert.equal(r1.outcome, 'continue');
  assert.equal(r1.captured.length, 0);
  s.commitReply(r1.pendingReply);
  assert.equal(r1.pendingReply.captured.length, 1); // White captured Black's throw-in stone
  const r2 = s.tryMove(3, 1);
  assert.equal(r2.outcome, 'solved');
  assert.equal(r2.captured.length, 8); // Black recaptured 8 White stones!

  // Test 5-4 Judgment + 2-move finale
  const finale = LEVELS.find((l) => l.id === '5-4');
  const f = new PuzzleSession(finale);
  assert.equal(f.status, 'judgment');
  assert.equal(f.tryMove(1, 0).outcome, 'blocked_judgment');
  assert.equal(f.answerJudgment(0).correct, false);
  assert.equal(f.answerJudgment(1).correct, true);
  assert.equal(f.status, 'playing');

  const fm1 = f.tryMove(1, 0);
  assert.equal(fm1.outcome, 'continue');
  f.commitReply(fm1.pendingReply);
  const fm2 = f.tryMove(0, 1);
  assert.equal(fm2.outcome, 'solved');
  assert.equal(fm2.captured.length, 1);
});
