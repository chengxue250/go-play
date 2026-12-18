/**
 * Interactive Puzzle Engine (围棋闯关决策树引擎)
 *
 * Supports:
 * - Optional pre-move Judgment Quiz (死活判断选择题)
 * - Single-move & multi-move branching solution trees
 * - Automatic opponent responses with explanations
 * - Specific wrong-move feedback + generic helpful feedback
 * - Progressive hints (text hint -> board coordinate spotlight)
 */

import {
  BLACK,
  WHITE,
  evaluateMove,
  parseAsciiBoard,
  cloneBoard,
  opponent,
} from './goEngine.js';

export function coordKey(x, y) {
  return `${x},${y}`;
}

export class PuzzleSession {
  constructor(level) {
    this.level = level;
    this.size = level.size;
    this.playerColor = level.playerColor || BLACK;
    this.reset();
  }

  reset() {
    this.board = parseAsciiBoard(this.level.board);
    this.node = this.level.tree;
    this.lastMove = null;
    this.lastCaptured = [];
    this.totalCaptured = 0;
    this.koKey = null;
    this.stepIndex = 0;
    this.mistakes = 0;
    this.hintsUsed = 0;
    this.status = this.level.judgment ? 'judgment' : 'playing'; // 'judgment' | 'playing' | 'solved'
    this.judgmentAnswered = !this.level.judgment;
    this.moveLog = [];
  }

  /**
   * Submit answer to optional pre-move life-and-death judgment quiz.
   */
  answerJudgment(optionIndex) {
    if (!this.level.judgment || this.status !== 'judgment') {
      return { ok: false };
    }
    const q = this.level.judgment;
    if (optionIndex === q.correctIndex) {
      this.judgmentAnswered = true;
      this.status = 'playing';
      return {
        correct: true,
        feedback: q.correctFeedback,
      };
    }
    this.mistakes += 1;
    const wrongMsg =
      (q.wrongFeedbacks && q.wrongFeedbacks[optionIndex]) ||
      q.wrongFeedback ||
      'Look closely at the eyes and liberties, and give it another try!';
    return {
      correct: false,
      feedback: wrongMsg,
    };
  }

  /**
   * Optional skip for parents/teachers who want to demonstrate directly on the board.
   */
  skipJudgment() {
    if (this.status === 'judgment') {
      this.judgmentAnswered = true;
      this.status = 'playing';
      return true;
    }
    return false;
  }

  /**
   * Attempt a player move at (x, y).
   * Returns rich result describing legality, correctness, opponent response, and completion.
   */
  tryMove(x, y) {
    if (this.status === 'judgment') {
      return {
        outcome: 'blocked_judgment',
        message: 'Answer the Life & Death Quiz first, then play your move on the board to prove it!',
      };
    }
    if (this.status === 'solved') {
      return {
        outcome: 'already_solved',
        message: 'You already solved this level!',
      };
    }

    const evalRes = evaluateMove(this.board, x, y, this.playerColor, this.koKey);
    if (!evalRes.legal) {
      return {
        outcome: 'illegal',
        reason: evalRes.reason,
        message: evalRes.message,
      };
    }

    const key = coordKey(x, y);
    const matches = this.node.moves || {};
    const branch = matches[key];

    if (!branch) {
      this.mistakes += 1;
      const specificWrong = this.node.wrongMoves && this.node.wrongMoves[key];
      return {
        outcome: 'wrong',
        x,
        y,
        message:
          specificWrong ||
          this.node.defaultWrong ||
          'Not quite the best move! Count the liberties and look for the vital point!',
      };
    }

    // Valid correct move! Apply player's move
    this.board = evalRes.board;
    this.lastMove = { x, y, color: this.playerColor };
    this.lastCaptured = evalRes.captured;
    this.totalCaptured += evalRes.captured.length;
    this.stepIndex += 1;
    this.moveLog.push({ x, y, color: this.playerColor, captured: evalRes.captured.length });

    // Solved immediately (optionally after showing opponent's forced concession reply)?
    if (branch.solved) {
      if (branch.reply) {
        const [rx, ry] = branch.reply;
        const oppColor = opponent(this.playerColor);
        const replyEval = evaluateMove(this.board, rx, ry, oppColor, null);
        if (!replyEval.legal) {
          throw new Error(
            `Puzzle "${this.level.id}" has illegal final reply at (${rx},${ry}): ${replyEval.reason}`
          );
        }
        return {
          outcome: 'continue',
          x,
          y,
          captured: evalRes.captured,
          playerFeedback: branch.feedback || 'Great move! Watch how your opponent is forced to respond...',
          pendingReply: {
            x: rx,
            y: ry,
            color: oppColor,
            board: replyEval.board,
            captured: replyEval.captured,
            replyMessage: branch.replyMessage || this.level.winMessage || 'Opponent was forced to fill their own eye — level complete!',
            nextNode: null,
            solveAfterReply: true,
            stars: this.computeStars(),
          },
        };
      }
      this.status = 'solved';
      return {
        outcome: 'solved',
        x,
        y,
        captured: evalRes.captured,
        message: branch.feedback || this.level.winMessage || 'Awesome job! Level cleared!',
        stars: this.computeStars(),
      };
    }

    // Otherwise, opponent responds!
    if (branch.reply) {
      const [rx, ry] = branch.reply;
      const oppColor = opponent(this.playerColor);
      const prevBoard = cloneBoard(this.board);
      const replyEval = evaluateMove(this.board, rx, ry, oppColor, null);
      if (!replyEval.legal) {
        throw new Error(
          `Puzzle "${this.level.id}" has illegal opponent reply at (${rx},${ry}): ${replyEval.reason}`
        );
      }

      // Compute opponent response payload (UI can animate the delay cleanly,
      // while engine state advances when commitReply() is called OR immediately).
      return {
        outcome: 'continue',
        x,
        y,
        captured: evalRes.captured,
        playerFeedback: branch.feedback || 'Nice move! Watch how White responds...',
        pendingReply: {
          x: rx,
          y: ry,
          color: oppColor,
          board: replyEval.board,
          captured: replyEval.captured,
          replyMessage: branch.replyMessage || 'White answered — find the winning follow-up!',
          nextNode: branch.next,
          prevBoard,
        },
      };
    }

    // Multi-move without opponent reply (rare, e.g., free follow-up)
    this.node = branch.next;
    return {
      outcome: 'continue_no_reply',
      x,
      y,
      captured: evalRes.captured,
      playerFeedback: branch.feedback || 'Well done! Keep going!',
    };
  }

  /**
   * Commit the pending opponent reply returned by `tryMove`.
   */
  commitReply(pendingReply) {
    this.board = pendingReply.board;
    this.lastMove = { x: pendingReply.x, y: pendingReply.y, color: pendingReply.color };
    this.lastCaptured = pendingReply.captured;
    this.moveLog.push({
      x: pendingReply.x,
      y: pendingReply.y,
      color: pendingReply.color,
      captured: pendingReply.captured.length,
    });
    if (pendingReply.solveAfterReply) {
      this.status = 'solved';
      return {
        solved: true,
        message: pendingReply.replyMessage,
        stars: pendingReply.stars ?? this.computeStars(),
      };
    }
    this.node = pendingReply.nextNode;
    return { solved: false };
  }

  /**
   * Progressive hint:
   * Level 1 -> conceptual text hint
   * Level 2 -> exact board target coordinate(s)
   */
  getHint(level = 1) {
    this.hintsUsed = Math.max(this.hintsUsed, level);
    const targets = Object.keys(this.node.moves || {}).map((k) => {
      const [x, y] = k.split(',').map(Number);
      return [x, y];
    });
    return {
      level,
      text: this.node.hint || this.level.hint || 'Count the liberties carefully and look for the vital point!',
      targets: level >= 2 ? targets : [],
    };
  }

  computeStars() {
    if (this.hintsUsed >= 2) return 1;
    if (this.mistakes === 0 && this.hintsUsed === 0) return 3;
    if (this.mistakes <= 2) return 2;
    return 1;
  }
}
