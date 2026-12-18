/**
 * Two-Player & Human-vs-AI Match Arena (Local KataGo WebGPU/WASM — English Edition)
 *
 * Supports:
 * - 2-Player Local Match & Human-vs-AI (Local KataGo b10c128 NN or Fast Heuristic AI)
 * - 3 Kid-Calibrated Difficulty Levels: Beginner / Intermediate / Master (PUCT-MCTS)
 * - Live KataGo Winrate, Score Lead & On-Demand Board Analysis (Top 3 moves + Ownership Heatmap)
 * - 9x9, 13x13, 19x19 board sizes
 * - Standard Go (Area Scoring + Komi + Dead Stone Marking) & Capture Go (First to 1/3/5 captures)
 */

import {
  BLACK,
  WHITE,
  EMPTY,
  opponent,
  GoGame,
  computeAreaScore,
  getGroup,
} from '../engine/goEngine.js';
import { chooseAiMove } from '../engine/aiPlayer.js';
import { katagoClient } from '../engine/katagoClient.js';
import { isTouchDevice } from '../native/iosBridge.js';
import { GoBoardView } from './boardRenderer.js';
import { renderMascotSVG } from './mascot.js';
import { saveStore } from '../state/storage.js';
import { sound } from '../audio/sound.js';

const AVATARS = ['🐼', '🦊', '🐰', '🦁', '🐱', '🐶', '🐸', '🐻'];

const AI_DIFF_LABELS = {
  easy: { short: 'Easy', full: '🌱 Beginner' },
  medium: { short: 'Medium', full: '⚡ Intermediate' },
  hard: { short: 'Master', full: '🏆 Master' },
};

export function renderVsView(root, ctx, params = {}) {
  const { store, navigate } = ctx;
  const cfg = store.vsSettings;
  if (!cfg.aiEngine) cfg.aiEngine = 'katago';

  if (params.opponentType === 'ai' || params.opponentType === 'pvp') {
    cfg.opponentType = params.opponentType;
    saveStore(store);
  }

  let showSetup = false;
  let game = createGameFromCfg(cfg);
  let scoringMode = false;
  let estimatePreview = false;
  let deadStones = new Set();
  let pendingMove = null; // { x, y } when touch confirm-move mode is active
  let aiThinking = false;
  let analyzing = false;
  let aiTimer = null;
  let turnEpoch = 0;
  let destroyed = false;
  let refereeMood = 'happy';
  let refereeMsg = '';

  let katagoStatus = { ...katagoClient.status };
  let lastKataEval = null;
  let analysisOverlay = null;

  const unsubKata = katagoClient.subscribe((st) => {
    katagoStatus = { ...st };
    if (destroyed) return;
    const badge = root.querySelector('#katago-status-badge');
    if (badge) {
      badge.outerHTML = renderKataGoStatusBadge(katagoStatus, cfg);
    }
    if (st.state === 'loading' && (aiThinking || analyzing)) {
      const msgEl = root.querySelector('#vs-msg');
      if (msgEl && st.message) msgEl.textContent = `🧠 ${st.message}`;
    }
  });

  function isAiMode() {
    return cfg.opponentType === 'ai';
  }

  function usesKataGo() {
    return cfg.aiEngine !== 'fast';
  }

  function aiColor() {
    return opponent(cfg.humanColor || BLACK);
  }

  function isAiTurn() {
    return isAiMode() && !game.finished && !scoringMode && game.turn === aiColor();
  }

  function isConfirmMoveEnabled() {
    if (cfg.confirmMove === true) return true;
    if (cfg.confirmMove === false) return false;
    // Auto-enable on touch devices (iPhone / iPad) for denser 13x13 & 19x19 boards
    return isTouchDevice() && cfg.size >= 13;
  }

  function formatCoordLabel(x, y, size) {
    const cols = 'ABCDEFGHJKLMNOPQRST';
    return `${cols[x] || x}${size - y}`;
  }

  function cancelPendingWork() {
    turnEpoch += 1;
    pendingMove = null;
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiThinking = false;
    analyzing = false;
  }

  function createGameFromCfg(c) {
    return new GoGame({
      size: c.size,
      mode: c.mode,
      captureGoal: c.captureGoal,
      komi: c.komi,
    });
  }

  function playerInfo(color) {
    if (isAiMode() && color === aiColor()) {
      const diff = AI_DIFF_LABELS[cfg.aiDifficulty] || AI_DIFF_LABELS.medium;
      const engineTag = usesKataGo() ? 'KataGo' : 'Fast AI';
      return {
        name: `${engineTag} (${diff.short})`,
        avatar: usesKataGo() ? '🧠' : '🤖',
        label: color === BLACK ? 'Black' : 'White',
        isAi: true,
      };
    }
    if (isAiMode()) {
      const rawName = cfg.humanColor === WHITE ? cfg.whiteName : cfg.blackName;
      const humanName =
        !rawName || rawName === 'Black Player' || rawName === 'White Player' ? 'Player' : rawName;
      const humanAvatar =
        (cfg.humanColor === WHITE ? cfg.whiteAvatar : cfg.blackAvatar) || '🐼';
      return {
        name: humanName,
        avatar: humanAvatar,
        label: color === BLACK ? 'Black' : 'White',
        isAi: false,
      };
    }
    return color === BLACK
      ? { name: cfg.blackName || 'Black Player', avatar: cfg.blackAvatar || '🐼', label: 'Black', isAi: false }
      : { name: cfg.whiteName || 'White Player', avatar: cfg.whiteAvatar || '🦊', label: 'White', isAi: false };
  }

  function buildTurnMessage(g, c) {
    const p = playerInfo(g.turn);
    if (p.isAi) {
      if (usesKataGo() && katagoStatus.state !== 'ready') {
        return '🧠 Loading local KataGo neural network (5.8 MB, first load takes 1–3s)...';
      }
      return `${p.avatar} ${p.name} is thinking...`;
    }
    if (c.mode === 'capture') {
      return `${p.avatar} ${p.name} (${p.label}) to play! First to capture ${c.captureGoal} ${c.captureGoal === 1 ? 'stone' : 'stones'} wins!`;
    }
    return `${p.avatar} ${p.name} (${p.label}) to play! Click any intersection on the board.`;
  }

  function canUndoNow() {
    if (scoringMode || aiThinking || analyzing) return false;
    if (!isAiMode()) return game.history.length > 0;
    const hColor = cfg.humanColor || BLACK;
    return game.history.some((snap) => snap.turn === hColor);
  }

  let boardView = null;

  function maybeTriggerAiTurn() {
    if (destroyed || showSetup || !isAiTurn() || aiThinking) return;
    const myEpoch = ++turnEpoch;
    aiThinking = true;
    refereeMood = 'think';
    refereeMsg = buildTurnMessage(game, cfg);

    const msgEl = root.querySelector('#vs-msg');
    const mascotEl = root.querySelector('#vs-mascot');
    if (msgEl) msgEl.textContent = refereeMsg;
    if (mascotEl) mascotEl.innerHTML = renderMascotSVG('think', 72);

    if (usesKataGo()) {
      (async () => {
        try {
          const started = performance.now();
          const res = await katagoClient.selectMove(game, cfg.aiDifficulty || 'medium');
          if (destroyed || myEpoch !== turnEpoch || !isAiTurn()) return;

          const elapsed = performance.now() - started;
          if (elapsed < 260) {
            await new Promise((r) => setTimeout(r, 260 - elapsed));
          }
          if (destroyed || myEpoch !== turnEpoch || !isAiTurn()) return;

          aiThinking = false;
          lastKataEval = {
            blackWinrate: res.blackWinrate,
            blackLead: res.blackLead,
            visits: res.visits,
            evalMs: res.evalMs,
            backend: res.backend,
            modelName: res.modelName,
          };
          handleAiChosenMove(res.move);
        } catch (err) {
          if (destroyed || myEpoch !== turnEpoch) return;
          console.warn('[KataGo] Falling back to fast heuristic AI:', err);
          aiThinking = false;
          refereeMood = 'oops';
          refereeMsg = 'KataGo could not load on this browser — switched smoothly to Fast AI!';
          const fallbackMove = chooseAiMove(game, cfg.aiDifficulty || 'medium');
          handleAiChosenMove(fallbackMove);
        }
      })();
      return;
    }

    const delay = cfg.aiDifficulty === 'hard' ? 480 : 380;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (destroyed || myEpoch !== turnEpoch || !isAiTurn()) {
        aiThinking = false;
        return;
      }
      const move = chooseAiMove(game, cfg.aiDifficulty || 'medium');
      aiThinking = false;
      handleAiChosenMove(move);
    }, delay);
  }

  function handleAiChosenMove(move) {
    if (move.pass) {
      const aiPlayer = playerInfo(game.turn);
      const res = game.pass();
      sound.playClick();
      if (res.bothPassed && cfg.mode === 'standard') {
        scoringMode = true;
        deadStones = new Set();
        analysisOverlay = null;
        refereeMood = 'cheer';
        refereeMsg = `${aiPlayer.avatar} ${aiPlayer.name} passed too! Entering scoring mode — click dead stones to mark them.`;
      } else {
        refereeMood = 'think';
        refereeMsg = `${aiPlayer.avatar} ${aiPlayer.name} passed. ` + buildTurnMessage(game, cfg);
      }
      renderFrame();
      return;
    }

    applyMoveAndRender(move.x, move.y);
  }

  function applyMoveAndRender(x, y) {
    const res = game.play(x, y);
    if (!res.legal) {
      sound.playWrong();
      if (boardView) boardView.flashWrong(x, y);
      refereeMood = 'oops';
      refereeMsg = res.message;
      const msgEl = root.querySelector('#vs-msg');
      const mascotEl = root.querySelector('#vs-mascot');
      if (msgEl) msgEl.textContent = refereeMsg;
      if (mascotEl) mascotEl.innerHTML = renderMascotSVG('oops', 72);
      return;
    }

    estimatePreview = false;
    analysisOverlay = null;

    if (res.captured && res.captured.length > 0) {
      sound.playCapture(res.captured.length);
      const mover = playerInfo(res.color);
      const n = res.captured.length;
      refereeMood = 'cheer';
      refereeMsg = res.finished
        ? `🎉 ${mover.avatar} ${mover.name} reached ${cfg.captureGoal} captures and won Capture Go!`
        : `Whoa! ${mover.avatar} ${mover.name} captured ${n} ${n === 1 ? 'stone' : 'stones'}! ` + buildTurnMessage(game, cfg);
    } else {
      sound.playPlace();
      refereeMood = isAiTurn() ? 'think' : 'happy';
      refereeMsg = buildTurnMessage(game, cfg);
    }

    if (res.finished) {
      sound.playSuccess();
    }

    renderFrame();
    if (res.captured && res.captured.length > 0 && boardView) {
      boardView.triggerCaptures(res.captured);
    }
    maybeTriggerAiTurn();
  }

  async function runOnDemandAnalysis() {
    if (scoringMode || aiThinking || analyzing) return;
    if (analysisOverlay) {
      sound.playClick();
      analysisOverlay = null;
      refereeMood = 'happy';
      refereeMsg = buildTurnMessage(game, cfg);
      renderFrame();
      return;
    }

    const myEpoch = ++turnEpoch;
    analyzing = true;
    estimatePreview = false;
    sound.playHint();
    refereeMood = 'think';
    refereeMsg =
      katagoStatus.state === 'ready'
        ? '🧠 KataGo is analyzing the position and finding the best moves...'
        : '🧠 First-time load: fetching local KataGo model (5.8 MB)...';
    renderFrame();

    try {
      const visits = game.size <= 9 ? 6 : 3;
      const res = await katagoClient.analyze(game, visits);
      if (destroyed || myEpoch !== turnEpoch) return;
      analyzing = false;
      analysisOverlay = res;
      lastKataEval = {
        blackWinrate: res.blackWinrate,
        blackLead: res.blackLead,
        visits: res.visits,
        evalMs: res.evalMs,
        backend: res.backend,
        modelName: res.modelName,
      };
      const leadStr =
        Math.abs(res.blackLead) < 0.2
          ? 'Even game'
          : res.blackLead > 0
            ? `Black leads by ${res.blackLead.toFixed(1)} pts`
            : `White leads by ${Math.abs(res.blackLead).toFixed(1)} pts`;
      refereeMood = 'cheer';
      refereeMsg = `🧠 KataGo Analysis (${res.evalMs}ms · ${String(res.backend || 'wasm').toUpperCase()}): ${leadStr}! Circles 1/2/3 show top moves, and squares show predicted territory.`;
      renderFrame();
    } catch (err) {
      if (destroyed || myEpoch !== turnEpoch) return;
      analyzing = false;
      refereeMood = 'oops';
      refereeMsg = `KataGo analysis unavailable: ${err?.message || err}`;
      renderFrame();
    }
  }

  function renderFrame() {
    const bp = playerInfo(BLACK);
    const wp = playerInfo(WHITE);
    const diffInfo = AI_DIFF_LABELS[cfg.aiDifficulty] || AI_DIFF_LABELS.medium;
    const score =
      scoringMode || estimatePreview
        ? computeAreaScore(game.board, game.komi, scoringMode ? deadStones : new Set())
        : null;

    root.innerHTML = `
      <div class="page-shell vs-page">
        <header class="top-bar card-soft">
          <div class="top-bar-left">
            <button class="btn btn-ghost" id="btn-vs-home">← Home</button>
            <h2 class="top-title">${isAiMode() ? '🤖 Play vs AI' : '👥 2-Player Match'}</h2>
            <span class="mini-tag purple">${isAiMode() ? `${usesKataGo() ? 'KataGo' : 'Fast AI'} · ${diffInfo.full}` : 'Local PvP'}</span>
            <span class="mini-tag blue">${cfg.size}×${cfg.size}</span>
            <span class="mini-tag ${cfg.mode === 'capture' ? 'coral' : 'green'}">
              ${cfg.mode === 'capture' ? `⚡ Capture Go (${cfg.captureGoal} to win)` : `🏆 Standard (Komi ${cfg.komi})`}
            </span>
            ${renderKataGoStatusBadge(katagoStatus, cfg)}
          </div>
          <div class="top-bar-right">
            <button class="btn btn-ghost btn-sm" id="btn-quick-switch-opponent">
              ${isAiMode() ? '👥 Switch to 2-Player' : '🤖 Switch to AI'}
            </button>
            <button class="btn btn-ghost btn-sm" id="btn-open-setup">⚙️ Settings</button>
          </div>
        </header>

        <div class="vs-layout">
          <div class="board-column">
            <div class="players-strip">
              <div class="player-card black-card ${!game.finished && !scoringMode && game.turn === BLACK ? 'active-turn' : ''}">
                <div class="player-avatar">${bp.avatar}</div>
                <div class="player-meta">
                  <div class="player-name-row">
                    <span class="stone-dot black"></span>
                    <strong>${bp.name}</strong>
                    ${
                      !game.finished && !scoringMode && game.turn === BLACK
                        ? `<span class="turn-chip">${bp.isAi ? 'Thinking…' : 'Your Turn'}</span>`
                        : ''
                    }
                  </div>
                  <div class="player-stat">
                    Captures: <strong>${game.captures[BLACK]}</strong>${cfg.mode === 'capture' ? ` / ${cfg.captureGoal}` : ''}
                  </div>
                </div>
              </div>

              <div class="vs-center-pill">
                <div class="vs-badge">VS</div>
                <div class="move-count-pill">Move ${game.moveCount}</div>
              </div>

              <div class="player-card white-card ${!game.finished && !scoringMode && game.turn === WHITE ? 'active-turn' : ''}">
                <div class="player-avatar">${wp.avatar}</div>
                <div class="player-meta">
                  <div class="player-name-row">
                    <span class="stone-dot white"></span>
                    <strong>${wp.name}</strong>
                    ${
                      !game.finished && !scoringMode && game.turn === WHITE
                        ? `<span class="turn-chip">${wp.isAi ? 'Thinking…' : 'Your Turn'}</span>`
                        : ''
                    }
                  </div>
                  <div class="player-stat">
                    Captures: <strong>${game.captures[WHITE]}</strong>${cfg.mode === 'capture' ? ` / ${cfg.captureGoal}` : ''}
                  </div>
                </div>
              </div>
            </div>

            <div class="board-frame card-soft">
              <div class="board-mount" id="vs-board-mount"></div>
            </div>

            ${
              pendingMove && !game.finished && !scoringMode
                ? `
              <div class="confirm-move-bar card-soft" id="confirm-move-bar">
                <span>🎯 Preview at <strong>${formatCoordLabel(pendingMove.x, pendingMove.y, game.size)}</strong> — tap again or confirm:</span>
                <div class="confirm-move-btns">
                  <button class="btn btn-primary btn-sm" id="btn-confirm-place">✅ Place Stone</button>
                  <button class="btn btn-ghost btn-sm" id="btn-cancel-place">✕ Cancel</button>
                </div>
              </div>
            `
                : ''
            }

            <div class="board-toolbar card-soft">
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-lib" ${cfg.showLiberties ? 'checked' : ''} />
                <span>🫧 Liberties</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-confirm" ${isConfirmMoveEnabled() ? 'checked' : ''} />
                <span>👆 Confirm Move</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-faces" ${store.prefs.cuteFaces ? 'checked' : ''} />
                <span>😊 Cute Faces</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-coords" ${store.prefs.showCoords ? 'checked' : ''} />
                <span>🔢 Coords</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-sound" ${store.prefs.sound ? 'checked' : ''} />
                <span>🔊 Sound</span>
              </label>
            </div>
          </div>

          <aside class="coach-column">
            <div class="coach-card card-soft">
              <div class="coach-header">
                <div id="vs-mascot">${renderMascotSVG(refereeMood, 72)}</div>
                <div class="coach-meta">
                  <span class="coach-name">${isAiMode() ? 'Panda Coach · TuanTuan' : 'Panda Referee · TuanTuan'}</span>
                  <span class="difficulty-stars">
                    ${scoringMode ? 'Scoring Phase' : game.finished ? 'Game Over' : aiThinking ? 'Neural Net Thinking…' : analyzing ? 'Analyzing Board…' : 'Ready to Play'}
                  </span>
                </div>
              </div>
              <div class="speech-bubble" id="vs-msg">${refereeMsg}</div>
            </div>

            ${lastKataEval ? renderKataGoWinrateCard(lastKataEval) : ''}

            ${
              scoringMode && score
                ? `
              <div class="scoring-card card-soft">
                <h3>🏁 Final Area Scoring</h3>
                <p class="scoring-tip">Click any dead stone group on the board to mark it removed (click again to restore). Confirm when ready!</p>
                <div class="score-grid">
                  <div class="score-box black">
                    <div class="score-title">⚫ ${bp.name}</div>
                    <div class="score-num">${score.blackTotal} pts</div>
                    <div class="score-detail">Stones ${score.blackStones} + Area ${score.blackTerritory}</div>
                  </div>
                  <div class="score-box white">
                    <div class="score-title">⚪ ${wp.name}</div>
                    <div class="score-num">${score.whiteTotal} pts</div>
                    <div class="score-detail">Stones ${score.whiteStones} + Area ${score.whiteTerritory} + Komi ${score.komi}</div>
                  </div>
                </div>
                <div class="scoring-actions">
                  <button class="btn btn-primary btn-lg" id="btn-confirm-score">🏆 Confirm &amp; Declare Winner</button>
                  <button class="btn btn-ghost" id="btn-cancel-score">Resume Playing</button>
                </div>
              </div>
            `
                : ''
            }

            ${
              game.finished && game.result
                ? renderResultCard(game.result, bp, wp)
                : `
              <div class="vs-actions-card card-soft">
                <div class="vs-action-grid">
                  <button class="btn btn-ghost" id="btn-undo" ${!canUndoNow() ? 'disabled' : ''}>↩️ Undo</button>
                  <button class="btn btn-ghost" id="btn-pass" ${scoringMode || isAiTurn() || aiThinking ? 'disabled' : ''}>⏭️ Pass</button>
                  <button class="btn ${analysisOverlay ? 'btn-primary' : 'btn-amber'}" id="btn-katago-analyze" ${scoringMode || aiThinking || analyzing ? 'disabled' : ''}>
                    🧠 ${analyzing ? 'Analyzing…' : analysisOverlay ? 'Hide AI Analysis' : 'KataGo Analysis'}
                  </button>
                  ${
                    cfg.mode === 'standard'
                      ? `
                    <button class="btn btn-secondary" id="btn-score" ${scoringMode || aiThinking || analyzing ? 'disabled' : ''}>🏁 Score Game</button>
                  `
                      : `
                    <button class="btn btn-ghost" id="btn-restart">🔄 Restart</button>
                  `
                  }
                  <button class="btn btn-danger-soft" id="btn-resign" ${scoringMode || aiThinking ? 'disabled' : ''}>🏳️ Resign</button>
                  ${
                    cfg.mode === 'standard'
                      ? `<button class="btn btn-ghost" id="btn-restart">🔄 Restart</button>`
                      : ''
                  }
                </div>
              </div>
            `
            }
          </aside>
        </div>

        ${showSetup ? renderSetupModal(cfg) : ''}
      </div>
    `;

    const boardMount = root.querySelector('#vs-board-mount');
    boardView = new GoBoardView(boardMount, {
      onIntersectionClick: (x, y) => handleCellClick(x, y),
    });

    boardView.render({
      board: game.board,
      turn: game.turn,
      lastMove: game.lastMove,
      koKey: game.koKey,
      showLiberties: cfg.showLiberties,
      cuteFaces: store.prefs.cuteFaces,
      showCoords: store.prefs.showCoords,
      hintTargets: [],
      interactive: !game.finished && !scoringMode && !isAiTurn() && !aiThinking,
      scoringMode,
      territoryMap: score ? score.territoryMap : null,
      deadStones: scoringMode ? deadStones : null,
      ownershipBlack: analysisOverlay ? analysisOverlay.ownershipBlack : null,
      aiTopMoves: analysisOverlay ? analysisOverlay.topMoves : null,
      pendingMove,
    });

    bindEvents();
  }

  function handleCellClick(x, y) {
    if (scoringMode) {
      const cell = game.board[y][x];
      if (cell === EMPTY) return;
      sound.playClick();
      const grp = getGroup(game.board, x, y);
      const firstKey = `${x},${y}`;
      const markingDead = !deadStones.has(firstKey);
      for (const [sx, sy] of grp.stones) {
        if (markingDead) deadStones.add(`${sx},${sy}`);
        else deadStones.delete(`${sx},${sy}`);
      }
      renderFrame();
      return;
    }

    if (game.finished || isAiTurn() || aiThinking || analyzing) return;

    if (isConfirmMoveEnabled()) {
      if (pendingMove && pendingMove.x === x && pendingMove.y === y) {
        pendingMove = null;
        applyMoveAndRender(x, y);
        return;
      }
      if (game.board[y][x] !== EMPTY) {
        sound.playWrong();
        return;
      }
      pendingMove = { x, y };
      sound.playClick();
      renderFrame();
      return;
    }

    pendingMove = null;
    applyMoveAndRender(x, y);
  }

  function restartGame() {
    cancelPendingWork();
    sound.playClick();
    game = createGameFromCfg(cfg);
    scoringMode = false;
    estimatePreview = false;
    analysisOverlay = null;
    lastKataEval = null;
    deadStones = new Set();
    refereeMood = isAiTurn() ? 'think' : 'happy';
    refereeMsg = buildTurnMessage(game, cfg);
    renderFrame();
    if (isAiMode() && usesKataGo() && katagoStatus.state === 'idle') {
      katagoClient.init().catch(() => {});
    }
    maybeTriggerAiTurn();
  }

  function bindEvents() {
    root.querySelector('#btn-vs-home').addEventListener('click', () => {
      cancelPendingWork();
      sound.playClick();
      navigate('home');
    });

    root.querySelector('#btn-quick-switch-opponent').addEventListener('click', () => {
      cfg.opponentType = isAiMode() ? 'pvp' : 'ai';
      saveStore(store);
      restartGame();
    });

    root.querySelector('#btn-open-setup').addEventListener('click', () => {
      cancelPendingWork();
      sound.playClick();
      showSetup = true;
      renderFrame();
    });

    root.querySelector('#vs-chk-lib').addEventListener('change', (e) => {
      cfg.showLiberties = e.target.checked;
      saveStore(store);
      sound.playClick();
      renderFrame();
    });

    root.querySelector('#vs-chk-confirm').addEventListener('change', (e) => {
      cfg.confirmMove = e.target.checked;
      if (!e.target.checked) pendingMove = null;
      saveStore(store);
      sound.playClick();
      renderFrame();
    });

    const btnConfirmPlace = root.querySelector('#btn-confirm-place');
    if (btnConfirmPlace) {
      btnConfirmPlace.addEventListener('click', () => {
        if (!pendingMove) return;
        const { x, y } = pendingMove;
        pendingMove = null;
        applyMoveAndRender(x, y);
      });
    }

    const btnCancelPlace = root.querySelector('#btn-cancel-place');
    if (btnCancelPlace) {
      btnCancelPlace.addEventListener('click', () => {
        pendingMove = null;
        sound.playClick();
        renderFrame();
      });
    }

    root.querySelector('#vs-chk-faces').addEventListener('change', (e) => {
      store.prefs.cuteFaces = e.target.checked;
      saveStore(store);
      sound.playClick();
      renderFrame();
    });

    root.querySelector('#vs-chk-coords').addEventListener('change', (e) => {
      store.prefs.showCoords = e.target.checked;
      saveStore(store);
      sound.playClick();
      renderFrame();
    });

    root.querySelector('#vs-chk-sound').addEventListener('change', (e) => {
      store.prefs.sound = e.target.checked;
      sound.setEnabled(e.target.checked);
      saveStore(store);
      sound.playClick();
    });

    const btnUndo = root.querySelector('#btn-undo');
    if (btnUndo) {
      btnUndo.addEventListener('click', () => {
        if (!canUndoNow()) return;
        cancelPendingWork();
        let undone = false;
        if (isAiMode()) {
          const hColor = cfg.humanColor || BLACK;
          while (game.history.length > 0) {
            game.undo();
            undone = true;
            if (game.turn === hColor) break;
          }
        } else {
          undone = game.undo();
        }
        if (undone) {
          sound.playClick();
          estimatePreview = false;
          analysisOverlay = null;
          refereeMood = 'think';
          refereeMsg = 'Move undone! ' + buildTurnMessage(game, cfg);
          renderFrame();
        }
      });
    }

    const btnPass = root.querySelector('#btn-pass');
    if (btnPass) {
      btnPass.addEventListener('click', () => {
        if (isAiTurn() || aiThinking || analyzing) return;
        const passingPlayer = playerInfo(game.turn);
        const res = game.pass();
        if (!res.legal) return;
        sound.playClick();
        analysisOverlay = null;
        if (res.bothPassed && cfg.mode === 'standard') {
          scoringMode = true;
          deadStones = new Set();
          refereeMood = 'cheer';
          refereeMsg = 'Both players passed! Entering final scoring — click dead stones to mark them.';
        } else {
          refereeMood = 'think';
          refereeMsg = `${passingPlayer.avatar} ${passingPlayer.name} passed. ` + buildTurnMessage(game, cfg);
        }
        renderFrame();
        maybeTriggerAiTurn();
      });
    }

    const btnAnalyze = root.querySelector('#btn-katago-analyze');
    if (btnAnalyze) {
      btnAnalyze.addEventListener('click', runOnDemandAnalysis);
    }

    const btnScore = root.querySelector('#btn-score');
    if (btnScore) {
      btnScore.addEventListener('click', () => {
        cancelPendingWork();
        sound.playClick();
        scoringMode = true;
        estimatePreview = false;
        analysisOverlay = null;
        deadStones = new Set();
        refereeMood = 'think';
        refereeMsg = 'Click any dead stone groups on the board to mark them, then click Confirm!';
        renderFrame();
      });
    }

    const btnCancelScore = root.querySelector('#btn-cancel-score');
    if (btnCancelScore) {
      btnCancelScore.addEventListener('click', () => {
        sound.playClick();
        scoringMode = false;
        deadStones = new Set();
        refereeMood = 'happy';
        refereeMsg = buildTurnMessage(game, cfg);
        renderFrame();
        maybeTriggerAiTurn();
      });
    }

    const btnConfirmScore = root.querySelector('#btn-confirm-score');
    if (btnConfirmScore) {
      btnConfirmScore.addEventListener('click', () => {
        const finalScore = computeAreaScore(game.board, game.komi, deadStones);
        game.finished = true;
        game.result = {
          type: 'score',
          winner: finalScore.winner,
          score: finalScore,
        };
        scoringMode = false;
        sound.playSuccess();
        const winText =
          finalScore.winner === EMPTY
            ? 'It’s a draw! What a close match!'
            : `Congrats to ${playerInfo(finalScore.winner).avatar} ${playerInfo(finalScore.winner).name} — won by ${finalScore.diff} points!`;
        refereeMood = 'cheer';
        refereeMsg = winText;
        renderFrame();
      });
    }

    const btnResign = root.querySelector('#btn-resign');
    if (btnResign) {
      btnResign.addEventListener('click', () => {
        cancelPendingWork();
        const resignColor = isAiMode() ? cfg.humanColor || BLACK : game.turn;
        const loser = playerInfo(resignColor);
        const res = game.resign(resignColor);
        const winner = playerInfo(res.winner);
        sound.playSuccess();
        refereeMood = 'cheer';
        refereeMsg = `${loser.avatar} ${loser.name} resigned. ${winner.avatar} ${winner.name} wins!`;
        renderFrame();
      });
    }

    const btnRestart = root.querySelector('#btn-restart');
    if (btnRestart) btnRestart.addEventListener('click', restartGame);

    const btnRematch = root.querySelector('#btn-rematch');
    if (btnRematch) btnRematch.addEventListener('click', restartGame);

    const btnNewSetup = root.querySelector('#btn-result-setup');
    if (btnNewSetup) {
      btnNewSetup.addEventListener('click', () => {
        cancelPendingWork();
        sound.playClick();
        showSetup = true;
        renderFrame();
      });
    }

    const modal = root.querySelector('#setup-modal');
    if (modal) {
      modal.querySelector('#btn-close-setup').addEventListener('click', () => {
        sound.playClick();
        showSetup = false;
        renderFrame();
        maybeTriggerAiTurn();
      });

      const oppRadios = modal.querySelectorAll('input[name="vs-opp"]');
      const aiOptionsSection = modal.querySelector('#setup-ai-options');
      const whiteSetupBox = modal.querySelector('#setup-white-box');
      const blackSetupLabel = modal.querySelector('#setup-black-label');

      const syncOpponentUI = () => {
        const isAiSelected = modal.querySelector('input[name="vs-opp"]:checked').value === 'ai';
        aiOptionsSection.classList.toggle('hidden', !isAiSelected);
        whiteSetupBox.classList.toggle('hidden', isAiSelected);
        blackSetupLabel.textContent = isAiSelected ? '🧒 Your Name & Avatar' : '⚫ Black (First)';
      };
      oppRadios.forEach((r) => r.addEventListener('change', syncOpponentUI));

      const modeRadios = modal.querySelectorAll('input[name="vs-mode"]');
      const komiGroup = modal.querySelector('#setup-komi-group');
      const goalGroup = modal.querySelector('#setup-goal-group');
      modeRadios.forEach((r) => {
        r.addEventListener('change', () => {
          const isCapture = modal.querySelector('input[name="vs-mode"]:checked').value === 'capture';
          komiGroup.classList.toggle('hidden', isCapture);
          goalGroup.classList.toggle('hidden', !isCapture);
        });
      });

      modal.querySelectorAll('.avatar-picker').forEach((picker) => {
        picker.querySelectorAll('.avatar-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            picker.querySelectorAll('.avatar-btn').forEach((b) => b.classList.remove('selected'));
            btn.classList.add('selected');
            sound.playClick();
          });
        });
      });

      modal.querySelector('#btn-apply-setup').addEventListener('click', () => {
        const opponentType = modal.querySelector('input[name="vs-opp"]:checked').value;
        const aiEngine = modal.querySelector('input[name="vs-ai-engine"]:checked')?.value || 'katago';
        const aiDifficulty = modal.querySelector('input[name="vs-ai-diff"]:checked')?.value || 'medium';
        const humanColor = Number(modal.querySelector('input[name="vs-human-color"]:checked')?.value || BLACK);
        const size = Number(modal.querySelector('input[name="vs-size"]:checked').value);
        const mode = modal.querySelector('input[name="vs-mode"]:checked').value;
        const komi = Number(modal.querySelector('#setup-komi').value);
        const captureGoal = Number(modal.querySelector('#setup-goal').value);
        const blackName = modal.querySelector('#setup-black-name').value.trim() || 'Black Player';
        const whiteName = modal.querySelector('#setup-white-name').value.trim() || 'White Player';
        const blackAvatar =
          modal.querySelector('#picker-black .avatar-btn.selected')?.dataset.avatar || '🐼';
        const whiteAvatar =
          modal.querySelector('#picker-white .avatar-btn.selected')?.dataset.avatar || '🦊';

        Object.assign(cfg, {
          opponentType,
          aiEngine,
          aiDifficulty,
          humanColor,
          size,
          mode,
          komi,
          captureGoal,
          blackName,
          whiteName: opponentType === 'ai' && humanColor === WHITE ? blackName : whiteName,
          blackAvatar,
          whiteAvatar: opponentType === 'ai' && humanColor === WHITE ? blackAvatar : whiteAvatar,
        });
        saveStore(store);

        showSetup = false;
        restartGame();
      });
    }
  }

  if (isAiMode() && usesKataGo() && katagoStatus.state === 'idle') {
    katagoClient.init().catch(() => {});
  }

  refereeMood = isAiTurn() ? 'think' : 'happy';
  refereeMsg = buildTurnMessage(game, cfg);
  renderFrame();
  maybeTriggerAiTurn();

  return () => {
    destroyed = true;
    cancelPendingWork();
    unsubKata();
  };
}

function renderKataGoStatusBadge(status, cfg) {
  if (cfg.opponentType === 'ai' && cfg.aiEngine === 'fast') {
    return `<span class="mini-tag amber" id="katago-status-badge">⚡ Fast Rule Engine</span>`;
  }
  if (status.state === 'ready') {
    const backendLabel = status.backend === 'webgpu' ? 'WebGPU' : 'WASM';
    return `<span class="mini-tag green" id="katago-status-badge" title="Local browser KataGo kata1-b10c128 neural net">🧠 KataGo Ready · ${backendLabel}</span>`;
  }
  if (status.state === 'loading') {
    return `<span class="mini-tag amber" id="katago-status-badge">⏳ Loading KataGo…</span>`;
  }
  if (status.state === 'error') {
    return `<span class="mini-tag coral" id="katago-status-badge" title="${status.message}">⚠️ KataGo Fallback</span>`;
  }
  return `<span class="mini-tag purple" id="katago-status-badge">🧠 KataGo Standby</span>`;
}

function renderKataGoWinrateCard(ev) {
  const bPct = Math.max(1, Math.min(99, Math.round(ev.blackWinrate * 100)));
  const wPct = 100 - bPct;
  const leadText =
    Math.abs(ev.blackLead) < 0.2
      ? 'Even'
      : ev.blackLead > 0
        ? `Black +${ev.blackLead.toFixed(1)}`
        : `White +${Math.abs(ev.blackLead).toFixed(1)}`;
  const backend = (ev.backend || 'wasm').toUpperCase();

  return `
    <div class="winrate-card card-soft">
      <div class="winrate-header">
        <span class="winrate-title">🧠 KataGo Live Winrate</span>
        <span class="winrate-meta">${leadText} · ${backend} · ${ev.visits}v · ${ev.evalMs}ms</span>
      </div>
      <div class="winrate-bar">
        <div class="winrate-black" style="width:${bPct}%">⚫ ${bPct}%</div>
        <div class="winrate-white" style="width:${wPct}%">${wPct}% ⚪</div>
      </div>
    </div>
  `;
}

function renderResultCard(result, bp, wp) {
  const winnerInfo = result.winner === BLACK ? bp : result.winner === WHITE ? wp : null;
  let headline = '🤝 Draw Game!';
  let detail = '';

  if (result.type === 'capture') {
    headline = `🏆 ${winnerInfo.avatar} ${winnerInfo.name} Wins!`;
    detail = `Capture Go goal reached (first to ${result.goal})! Black captured ${result.blackCaptures}, White captured ${result.whiteCaptures}.`;
  } else if (result.type === 'resign') {
    const loser = result.resignedBy === BLACK ? bp : wp;
    headline = `🏆 ${winnerInfo.avatar} ${winnerInfo.name} Wins by Resignation!`;
    detail = `${loser.avatar} ${loser.name} resigned.`;
  } else if (result.type === 'score') {
    const s = result.score;
    headline = winnerInfo
      ? `🏆 ${winnerInfo.avatar} ${winnerInfo.name} Wins by ${s.diff} pts!`
      : '🤝 It’s a Draw!';
    detail = `Black ${s.blackTotal} (Stones ${s.blackStones} + Area ${s.blackTerritory}) vs White ${s.whiteTotal} (Stones ${s.whiteStones} + Area ${s.whiteTerritory} + Komi ${s.komi})`;
  }

  return `
    <div class="victory-card card-soft">
      <div class="victory-banner">
        <div class="victory-stars">🎉🏆🎉</div>
        <h3>${headline}</h3>
      </div>
      <p class="result-detail">${detail}</p>
      <div class="victory-actions">
        <button class="btn btn-primary btn-lg" id="btn-rematch">🔄 Play Again</button>
        <button class="btn btn-ghost" id="btn-result-setup">⚙️ Match Settings</button>
      </div>
    </div>
  `;
}

function renderSetupModal(cfg) {
  const isAi = cfg.opponentType === 'ai';
  const isKata = cfg.aiEngine !== 'fast';
  const avatarBtns = (selected) =>
    AVATARS.map(
      (av) =>
        `<button type="button" class="avatar-btn ${av === selected ? 'selected' : ''}" data-avatar="${av}">${av}</button>`
    ).join('');

  return `
    <div class="modal-backdrop" id="setup-modal">
      <div class="modal-card card-soft">
        <div class="modal-header">
          <h3>⚙️ Match Settings</h3>
          <button class="btn btn-ghost btn-sm" id="btn-close-setup">✕</button>
        </div>

        <div class="setup-section">
          <label class="setup-label">1. Opponent Mode</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-opp" value="pvp" ${!isAi ? 'checked' : ''} />
              <span><strong>👥 2-Player Local</strong><small>Play side-by-side on one screen</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-opp" value="ai" ${isAi ? 'checked' : ''} />
              <span><strong>🤖 Play vs AI</strong><small>Local KataGo neural network</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section ${isAi ? '' : 'hidden'}" id="setup-ai-options">
          <label class="setup-label">AI Engine (100% Free, Runs Locally in Browser)</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-ai-engine" value="katago" ${isKata ? 'checked' : ''} />
              <span><strong>🧠 KataGo Neural Net (Recommended)</strong><small>Official b10c128 · WebGPU / WASM</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-engine" value="fast" ${!isKata ? 'checked' : ''} />
              <span><strong>⚡ Fast Rule AI</strong><small>Instant zero-download heuristic AI</small></span>
            </label>
          </div>

          <label class="setup-label">AI Strength &amp; Your Stone Color</label>
          <div class="radio-cards">
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="easy" ${cfg.aiDifficulty === 'easy' ? 'checked' : ''} />
              <span><strong>🌱 Beginner</strong><small>Gentle &amp; winnable for new kids</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="medium" ${cfg.aiDifficulty === 'medium' ? 'checked' : ''} />
              <span><strong>⚡ Intermediate</strong><small>Solid shapes · shallow MCTS</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="hard" ${cfg.aiDifficulty === 'hard' ? 'checked' : ''} />
              <span><strong>🏆 Master</strong><small>Deep PUCT-MCTS · strong tactics</small></span>
            </label>
          </div>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-human-color" value="${BLACK}" ${(cfg.humanColor || BLACK) === BLACK ? 'checked' : ''} />
              <span><strong>⚫ Play as Black (First)</strong><small>You move first, AI plays White</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-human-color" value="${WHITE}" ${cfg.humanColor === WHITE ? 'checked' : ''} />
              <span><strong>⚪ Play as White (Second)</strong><small>AI opens as Black</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section">
          <label class="setup-label">2. Board Size</label>
          <div class="radio-cards">
            <label class="radio-card">
              <input type="radio" name="vs-size" value="9" ${cfg.size === 9 ? 'checked' : ''} />
              <span><strong>9×9 Board</strong><small>Best for kids · ~10 min game</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-size" value="13" ${cfg.size === 13 ? 'checked' : ''} />
              <span><strong>13×13 Board</strong><small>Intermediate tactical play</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-size" value="19" ${cfg.size === 19 ? 'checked' : ''} />
              <span><strong>19×19 Board</strong><small>Full standard tournament board</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section">
          <label class="setup-label">3. Game Rules</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-mode" value="standard" ${cfg.mode === 'standard' ? 'checked' : ''} />
              <span><strong>🏆 Standard Go</strong><small>Surround territory &amp; area scoring</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-mode" value="capture" ${cfg.mode === 'capture' ? 'checked' : ''} />
              <span><strong>⚡ Capture Go</strong><small>Great for beginners: first to N captures wins</small></span>
            </label>
          </div>

          <div class="sub-rule-row ${cfg.mode === 'capture' ? 'hidden' : ''}" id="setup-komi-group">
            <span>White Komi:</span>
            <select id="setup-komi" class="select-input">
              <option value="0" ${cfg.komi === 0 ? 'selected' : ''}>0 pts (No Komi)</option>
              <option value="5.5" ${cfg.komi === 5.5 ? 'selected' : ''}>5.5 pts (Recommended for 9×9)</option>
              <option value="6.5" ${cfg.komi === 6.5 ? 'selected' : ''}>6.5 pts (Recommended for 13×13)</option>
              <option value="7.5" ${cfg.komi === 7.5 ? 'selected' : ''}>7.5 pts (Standard 19×19)</option>
            </select>
          </div>

          <div class="sub-rule-row ${cfg.mode === 'capture' ? '' : 'hidden'}" id="setup-goal-group">
            <span>Win Goal:</span>
            <select id="setup-goal" class="select-input">
              <option value="1" ${cfg.captureGoal === 1 ? 'selected' : ''}>First to capture 1 stone</option>
              <option value="3" ${cfg.captureGoal === 3 ? 'selected' : ''}>First to capture 3 stones</option>
              <option value="5" ${cfg.captureGoal === 5 ? 'selected' : ''}>First to capture 5 stones</option>
            </select>
          </div>
        </div>

        <div class="setup-section players-setup-grid">
          <div class="player-setup-box">
            <label class="setup-label" id="setup-black-label">${isAi ? '🧒 Your Name & Avatar' : '⚫ Black (First)'}</label>
            <input type="text" id="setup-black-name" class="text-input" maxlength="16" value="${cfg.blackName}" />
            <div class="avatar-picker" id="picker-black">${avatarBtns(cfg.blackAvatar)}</div>
          </div>
          <div class="player-setup-box ${isAi ? 'hidden' : ''}" id="setup-white-box">
            <label class="setup-label">⚪ White (Second)</label>
            <input type="text" id="setup-white-name" class="text-input" maxlength="16" value="${cfg.whiteName}" />
            <div class="avatar-picker" id="picker-white">${avatarBtns(cfg.whiteAvatar)}</div>
          </div>
        </div>

        <div class="modal-footer">
          <button class="btn btn-primary btn-lg" id="btn-apply-setup">🚀 Start New Match</button>
        </div>
      </div>
    </div>
  `;
}
