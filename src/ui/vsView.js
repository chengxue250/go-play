/**
 * Two-Player & Human-vs-AI Match Arena (双人对弈 & 人机对战 · 本地 KataGo WASM/WebGPU)
 *
 * Supports:
 * - PvP (双人同屏) & PvE (人机对战：本地 KataGo b10c128 神经网络 或 轻量规则引擎)
 * - 3 Kid-Calibrated Difficulty Levels: 萌新 / 进阶 / 高手 (PUCT-MCTS)
 * - Live KataGo Winrate, Score Lead & On-Demand Board Analysis (Top 3 moves + Territory Heatmap)
 * - 9x9, 13x13, 19x19 board sizes
 * - Standard Go (围地数子 + 贴目 + 死子标记 + 自动点目) & Capture Go (吃子大赛：先吃满 1/3/5 子胜)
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
import { GoBoardView } from './boardRenderer.js';
import { renderMascotSVG } from './mascot.js';
import { saveStore } from '../state/storage.js';
import { sound } from '../audio/sound.js';

const AVATARS = ['🐼', '🦊', '🐰', '🦁', '🐱', '🐶', '🐸', '🐻'];

const AI_DIFF_LABELS = {
  easy: { short: '启蒙AI', full: '🌱 启蒙级' },
  medium: { short: '进阶AI', full: '⚡ 进阶级' },
  hard: { short: '高手AI', full: '🏆 高手级' },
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
  let aiThinking = false;
  let analyzing = false;
  let aiTimer = null;
  let turnEpoch = 0; // Guards against stale async KataGo responses
  let destroyed = false;
  let refereeMood = 'happy';
  let refereeMsg = '';

  // KataGo live status & last neural-net evaluation
  let katagoStatus = { ...katagoClient.status };
  let lastKataEval = null; // { blackWinrate, blackLead, visits, evalMs, backend, modelName }
  let analysisOverlay = null; // { ownershipBlack, topMoves, blackWinrate, blackLead, visits, evalMs, backend }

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

  function cancelPendingWork() {
    turnEpoch += 1;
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
      const engineTag = usesKataGo() ? 'KataGo' : '团团AI';
      return {
        name: `${engineTag} (${diff.short})`,
        avatar: usesKataGo() ? '🧠' : '🤖',
        label: color === BLACK ? '黑方' : '白方',
        isAi: true,
      };
    }
    if (isAiMode()) {
      const rawName = cfg.humanColor === WHITE ? cfg.whiteName : cfg.blackName;
      const humanName =
        !rawName || rawName === '黑方小棋手' || rawName === '白方小棋手' ? '小棋手' : rawName;
      const humanAvatar =
        (cfg.humanColor === WHITE ? cfg.whiteAvatar : cfg.blackAvatar) || '🐼';
      return {
        name: humanName,
        avatar: humanAvatar,
        label: color === BLACK ? '黑方' : '白方',
        isAi: false,
      };
    }
    return color === BLACK
      ? { name: cfg.blackName || '黑方小棋手', avatar: cfg.blackAvatar || '🐼', label: '黑方', isAi: false }
      : { name: cfg.whiteName || '白方小棋手', avatar: cfg.whiteAvatar || '🦊', label: '白方', isAi: false };
  }

  function buildTurnMessage(g, c) {
    const p = playerInfo(g.turn);
    if (p.isAi) {
      if (usesKataGo() && katagoStatus.state !== 'ready') {
        return '🧠 正在加载本地 KataGo 神经网络（首次约 1–3 秒），请稍等……';
      }
      return `${p.avatar} ${p.name} 正在认真算棋……`;
    }
    if (c.mode === 'capture') {
      return `轮到 ${p.avatar} ${p.name}（${p.label}）落子！先提满 ${c.captureGoal} 颗子就获胜！`;
    }
    return `轮到 ${p.avatar} ${p.name}（${p.label}）落子！请点击棋盘交叉点。`;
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
      // Run real KataGo ONNX neural network in local Web Worker (WebGPU / WASM)
      (async () => {
        try {
          const started = performance.now();
          const res = await katagoClient.selectMove(game, cfg.aiDifficulty || 'medium');
          if (destroyed || myEpoch !== turnEpoch || !isAiTurn()) return;

          // Keep a gentle minimum pause so the kid can visually follow the board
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
          refereeMsg = 'KataGo 加载受限，已自动切换轻量规则 AI 继续陪伴！';
          const fallbackMove = chooseAiMove(game, cfg.aiDifficulty || 'medium');
          handleAiChosenMove(fallbackMove);
        }
      })();
      return;
    }

    // Fast heuristic AI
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
        refereeMsg = `${aiPlayer.avatar} ${aiPlayer.name} 也选择了停一手，进入终局数子点目！点击死子可标记移除。`;
      } else {
        refereeMood = 'think';
        refereeMsg = `${aiPlayer.avatar} ${aiPlayer.name} 选择了停一手。` + buildTurnMessage(game, cfg);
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
      refereeMood = 'cheer';
      refereeMsg = res.finished
        ? `🎉 ${mover.avatar} ${mover.name} 率先提满 ${cfg.captureGoal} 子，赢得吃子大赛！`
        : `哇！${mover.avatar} ${mover.name} 提掉了 ${res.captured.length} 颗棋子！` + buildTurnMessage(game, cfg);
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
        ? '🧠 KataGo 正在分析当前盘面与推荐最佳着法……'
        : '🧠 首次使用正在加载本地 KataGo 模型 (5.8 MB)，请稍等……';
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
          ? '局势非常接近'
          : res.blackLead > 0
            ? `黑方预计领先 ${res.blackLead.toFixed(1)} 目`
            : `白方预计领先 ${Math.abs(res.blackLead).toFixed(1)} 目`;
      refereeMood = 'cheer';
      refereeMsg = `🧠 KataGo 分析完成（${res.evalMs}ms · ${String(res.backend || 'wasm').toUpperCase()}）：${leadStr}！棋盘上的 1/2/3 是推荐选点，黑白方块是领地预测。`;
      renderFrame();
    } catch (err) {
      if (destroyed || myEpoch !== turnEpoch) return;
      analyzing = false;
      refereeMood = 'oops';
      refereeMsg = `KataGo 分析暂时不可用：${err?.message || err}`;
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
            <button class="btn btn-ghost" id="btn-vs-home">← 返回首页</button>
            <h2 class="top-title">${isAiMode() ? '🤖 人机对战' : '👥 双人对弈'}</h2>
            <span class="mini-tag purple">${isAiMode() ? `${usesKataGo() ? 'KataGo' : '轻量AI'} · ${diffInfo.full}` : '同屏双人'}</span>
            <span class="mini-tag blue">${cfg.size}×${cfg.size} 路</span>
            <span class="mini-tag ${cfg.mode === 'capture' ? 'coral' : 'green'}">
              ${cfg.mode === 'capture' ? `⚡ 吃子大赛（先提${cfg.captureGoal}子胜）` : `🏆 标准对弈（贴${cfg.komi}目）`}
            </span>
            ${renderKataGoStatusBadge(katagoStatus, cfg)}
          </div>
          <div class="top-bar-right">
            <button class="btn btn-ghost btn-sm" id="btn-quick-switch-opponent">
              ${isAiMode() ? '👥 切换双人对弈' : '🤖 切换人机对战'}
            </button>
            <button class="btn btn-ghost btn-sm" id="btn-open-setup">⚙️ 对局设置</button>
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
                        ? `<span class="turn-chip">${bp.isAi ? '算棋中…' : '下棋中'}</span>`
                        : ''
                    }
                  </div>
                  <div class="player-stat">
                    已提白子：<strong>${game.captures[BLACK]}</strong>${cfg.mode === 'capture' ? ` / ${cfg.captureGoal}` : ' 颗'}
                  </div>
                </div>
              </div>

              <div class="vs-center-pill">
                <div class="vs-badge">VS</div>
                <div class="move-count-pill">第 ${game.moveCount} 手</div>
              </div>

              <div class="player-card white-card ${!game.finished && !scoringMode && game.turn === WHITE ? 'active-turn' : ''}">
                <div class="player-avatar">${wp.avatar}</div>
                <div class="player-meta">
                  <div class="player-name-row">
                    <span class="stone-dot white"></span>
                    <strong>${wp.name}</strong>
                    ${
                      !game.finished && !scoringMode && game.turn === WHITE
                        ? `<span class="turn-chip">${wp.isAi ? '算棋中…' : '下棋中'}</span>`
                        : ''
                    }
                  </div>
                  <div class="player-stat">
                    已提黑子：<strong>${game.captures[WHITE]}</strong>${cfg.mode === 'capture' ? ` / ${cfg.captureGoal}` : ' 颗'}
                  </div>
                </div>
              </div>
            </div>

            <div class="board-frame card-soft">
              <div class="board-mount" id="vs-board-mount"></div>
            </div>

            <div class="board-toolbar card-soft">
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-lib" ${cfg.showLiberties ? 'checked' : ''} />
                <span>🫧 显示「气」</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-faces" ${store.prefs.cuteFaces ? 'checked' : ''} />
                <span>😊 萌棋表情</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-coords" ${store.prefs.showCoords ? 'checked' : ''} />
                <span>🔢 坐标</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-sound" ${store.prefs.sound ? 'checked' : ''} />
                <span>🔊 音效</span>
              </label>
            </div>
          </div>

          <aside class="coach-column">
            <div class="coach-card card-soft">
              <div class="coach-header">
                <div id="vs-mascot">${renderMascotSVG(refereeMood, 72)}</div>
                <div class="coach-meta">
                  <span class="coach-name">${isAiMode() ? '小熊猫陪练 · 团团' : '小熊猫裁判 · 团团'}</span>
                  <span class="difficulty-stars">
                    ${scoringMode ? '点目结算阶段' : game.finished ? '对局已结束' : aiThinking ? '神经网络算棋中……' : analyzing ? 'KataGo 局势分析中……' : '公正执裁中'}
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
                <h3>🏁 终局数子点目</h3>
                <p class="scoring-tip">点击棋盘上双方公认的「死子」可标记移除（再点一次恢复）。确认后宣布胜负！</p>
                <div class="score-grid">
                  <div class="score-box black">
                    <div class="score-title">⚫ ${bp.name}</div>
                    <div class="score-num">${score.blackTotal} 子</div>
                    <div class="score-detail">棋子 ${score.blackStones} + 空 ${score.blackTerritory}</div>
                  </div>
                  <div class="score-box white">
                    <div class="score-title">⚪ ${wp.name}</div>
                    <div class="score-num">${score.whiteTotal} 子</div>
                    <div class="score-detail">棋子 ${score.whiteStones} + 空 ${score.whiteTerritory} + 贴${score.komi}</div>
                  </div>
                </div>
                <div class="scoring-actions">
                  <button class="btn btn-primary btn-lg" id="btn-confirm-score">🏆 确认结果并宣布胜负</button>
                  <button class="btn btn-ghost" id="btn-cancel-score">继续下棋</button>
                </div>
              </div>
            `
                : ''
            }

            ${
              estimatePreview && score && !scoringMode
                ? `
              <div class="estimate-card card-soft">
                <div class="estimate-title">📊 当前围地估算（未计死子）</div>
                <div class="estimate-row">
                  <span>⚫ 黑方：<strong>${score.blackTotal}</strong> 子</span>
                  <span>⚪ 白方：<strong>${score.whiteTotal}</strong> 子</span>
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
                  <button class="btn btn-ghost" id="btn-undo" ${!canUndoNow() ? 'disabled' : ''}>↩️ 悔棋</button>
                  <button class="btn btn-ghost" id="btn-pass" ${scoringMode || isAiTurn() || aiThinking ? 'disabled' : ''}>⏭️ 停一手</button>
                  <button class="btn ${analysisOverlay ? 'btn-primary' : 'btn-amber'}" id="btn-katago-analyze" ${scoringMode || aiThinking || analyzing ? 'disabled' : ''}>
                    🧠 ${analyzing ? '分析中…' : analysisOverlay ? '关闭 AI 分析' : 'KataGo 分析'}
                  </button>
                  ${
                    cfg.mode === 'standard'
                      ? `
                    <button class="btn btn-secondary" id="btn-score" ${scoringMode || aiThinking || analyzing ? 'disabled' : ''}>🏁 终局点目</button>
                  `
                      : `
                    <button class="btn btn-ghost" id="btn-restart">🔄 重新开始</button>
                  `
                  }
                  <button class="btn btn-danger-soft" id="btn-resign" ${scoringMode || aiThinking ? 'disabled' : ''}>🏳️ 认输</button>
                  ${
                    cfg.mode === 'standard'
                      ? `<button class="btn btn-ghost" id="btn-restart">🔄 重新开始</button>`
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

    // Mount SVG board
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
          refereeMsg = '已悔棋！' + buildTurnMessage(game, cfg);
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
          refereeMsg = '双方连续停一手，进入终局数子点目阶段！点击棋盘死子可标记移除。';
        } else {
          refereeMood = 'think';
          refereeMsg = `${passingPlayer.avatar} ${passingPlayer.name} 选择了停一手。` + buildTurnMessage(game, cfg);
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
        refereeMsg = '请点击棋盘上已经死掉的棋子来标记死子，确认无误后点击「宣布胜负」！';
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
            ? '双方平局！真是势均力敌的精彩对局！'
            : `恭喜 ${playerInfo(finalScore.winner).avatar} ${playerInfo(finalScore.winner).name} 胜出 ${finalScore.diff} 子！`;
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
        refereeMsg = `${loser.avatar} ${loser.name} 认输，恭喜 ${winner.avatar} ${winner.name} 获胜！`;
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

    // Setup modal bindings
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
        blackSetupLabel.textContent = isAiSelected ? '🧒 小朋友昵称与头像' : '⚫ 黑方（先手）';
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
        const blackName = modal.querySelector('#setup-black-name').value.trim() || '黑方小棋手';
        const whiteName = modal.querySelector('#setup-white-name').value.trim() || '白方小棋手';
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

  // Preload KataGo immediately when entering AI mode with KataGo selected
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
    return `<span class="mini-tag amber" id="katago-status-badge">⚡ 轻量规则引擎</span>`;
  }
  if (status.state === 'ready') {
    const backendLabel = status.backend === 'webgpu' ? 'WebGPU' : 'WASM';
    return `<span class="mini-tag green" id="katago-status-badge" title="浏览器本地运行 kata1-b10c128 神经网络">🧠 KataGo 就绪 · ${backendLabel}</span>`;
  }
  if (status.state === 'loading') {
    return `<span class="mini-tag amber" id="katago-status-badge">⏳ 加载 KataGo 中…</span>`;
  }
  if (status.state === 'error') {
    return `<span class="mini-tag coral" id="katago-status-badge" title="${status.message}">⚠️ KataGo 回退模式</span>`;
  }
  return `<span class="mini-tag purple" id="katago-status-badge">🧠 KataGo 本地待命</span>`;
}

function renderKataGoWinrateCard(ev) {
  const bPct = Math.max(1, Math.min(99, Math.round(ev.blackWinrate * 100)));
  const wPct = 100 - bPct;
  const leadText =
    Math.abs(ev.blackLead) < 0.2
      ? '目数接近'
      : ev.blackLead > 0
        ? `黑领先 ${ev.blackLead.toFixed(1)} 目`
        : `白领先 ${Math.abs(ev.blackLead).toFixed(1)} 目`;
  const backend = (ev.backend || 'wasm').toUpperCase();

  return `
    <div class="winrate-card card-soft">
      <div class="winrate-header">
        <span class="winrate-title">🧠 KataGo 实时胜率</span>
        <span class="winrate-meta">${leadText} · ${backend} · ${ev.visits}次 · ${ev.evalMs}ms</span>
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
  let headline = '🤝 和棋平局！';
  let detail = '';

  if (result.type === 'capture') {
    headline = `🏆 ${winnerInfo.avatar} ${winnerInfo.name} 获胜！`;
    detail = `吃子大赛达成目标（先提满 ${result.goal} 子）！黑方提 ${result.blackCaptures} 子，白方提 ${result.whiteCaptures} 子。`;
  } else if (result.type === 'resign') {
    const loser = result.resignedBy === BLACK ? bp : wp;
    headline = `🏆 ${winnerInfo.avatar} ${winnerInfo.name} 中盘获胜！`;
    detail = `${loser.avatar} ${loser.name} 主动认输。`;
  } else if (result.type === 'score') {
    const s = result.score;
    headline = winnerInfo
      ? `🏆 ${winnerInfo.avatar} ${winnerInfo.name} 胜 ${s.diff} 子！`
      : '🤝 双方平局！';
    detail = `黑方 ${s.blackTotal} 子（子${s.blackStones}+空${s.blackTerritory}） vs 白方 ${s.whiteTotal} 子（子${s.whiteStones}+空${s.whiteTerritory}+贴${s.komi}）`;
  }

  return `
    <div class="victory-card card-soft">
      <div class="victory-banner">
        <div class="victory-stars">🎉🏆🎉</div>
        <h3>${headline}</h3>
      </div>
      <p class="result-detail">${detail}</p>
      <div class="victory-actions">
        <button class="btn btn-primary btn-lg" id="btn-rematch">🔄 再来一局</button>
        <button class="btn btn-ghost" id="btn-result-setup">⚙️ 调整规则</button>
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
          <h3>⚙️ 对弈模式设置</h3>
          <button class="btn btn-ghost btn-sm" id="btn-close-setup">✕</button>
        </div>

        <div class="setup-section">
          <label class="setup-label">1. 选择对战方式</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-opp" value="pvp" ${!isAi ? 'checked' : ''} />
              <span><strong>👥 双人同屏对弈</strong><small>亲子/好友面对面下棋</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-opp" value="ai" ${isAi ? 'checked' : ''} />
              <span><strong>🤖 人机对战</strong><small>本地 KataGo 神经网络陪练</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section ${isAi ? '' : 'hidden'}" id="setup-ai-options">
          <label class="setup-label">AI 引擎（纯浏览器本地运行，零费用）</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-ai-engine" value="katago" ${isKata ? 'checked' : ''} />
              <span><strong>🧠 KataGo 神经网络（推荐）</strong><small>官方 b10c128 模型 · WebGPU/WASM 本地推理</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-engine" value="fast" ${!isKata ? 'checked' : ''} />
              <span><strong>⚡ 轻量规则 AI</strong><small>无需加载权重 · 瞬间响应</small></span>
            </label>
          </div>

          <label class="setup-label">AI 棋力与执子颜色</label>
          <div class="radio-cards">
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="easy" ${cfg.aiDifficulty === 'easy' ? 'checked' : ''} />
              <span><strong>🌱 启蒙级</strong><small>温和让步 · 适合初学</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="medium" ${cfg.aiDifficulty === 'medium' ? 'checked' : ''} />
              <span><strong>⚡ 进阶级</strong><small>浅搜索 · 棋形扎实</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="hard" ${cfg.aiDifficulty === 'hard' ? 'checked' : ''} />
              <span><strong>🏆 高手级</strong><small>深度 MCTS · 强力对决</small></span>
            </label>
          </div>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-human-color" value="${BLACK}" ${(cfg.humanColor || BLACK) === BLACK ? 'checked' : ''} />
              <span><strong>⚫ 小朋友执黑先行</strong><small>你先落子，AI 执白</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-human-color" value="${WHITE}" ${cfg.humanColor === WHITE ? 'checked' : ''} />
              <span><strong>⚪ 小朋友执白后行</strong><small>AI 执黑先落子</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section">
          <label class="setup-label">2. 选择棋盘大小</label>
          <div class="radio-cards">
            <label class="radio-card">
              <input type="radio" name="vs-size" value="9" ${cfg.size === 9 ? 'checked' : ''} />
              <span><strong>9×9 路</strong><small>启蒙推荐 · 10分钟一盘</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-size" value="13" ${cfg.size === 13 ? 'checked' : ''} />
              <span><strong>13×13 路</strong><small>进阶实战 · 攻防有趣</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-size" value="19" ${cfg.size === 19 ? 'checked' : ''} />
              <span><strong>19×19 路</strong><small>标准大盘 · 高手对决</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section">
          <label class="setup-label">3. 选择胜负规则</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-mode" value="standard" ${cfg.mode === 'standard' ? 'checked' : ''} />
              <span><strong>🏆 标准围地赛</strong><small>围地数子定胜负</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-mode" value="capture" ${cfg.mode === 'capture' ? 'checked' : ''} />
              <span><strong>⚡ 吃子大赛</strong><small>适合初学者，先吃满指定颗数获胜</small></span>
            </label>
          </div>

          <div class="sub-rule-row ${cfg.mode === 'capture' ? 'hidden' : ''}" id="setup-komi-group">
            <span>白方贴目：</span>
            <select id="setup-komi" class="select-input">
              <option value="0" ${cfg.komi === 0 ? 'selected' : ''}>0 目（启蒙不贴目）</option>
              <option value="5.5" ${cfg.komi === 5.5 ? 'selected' : ''}>5.5 目（9路推荐）</option>
              <option value="6.5" ${cfg.komi === 6.5 ? 'selected' : ''}>6.5 目（13路推荐）</option>
              <option value="7.5" ${cfg.komi === 7.5 ? 'selected' : ''}>7.5 目（19路标准）</option>
            </select>
          </div>

          <div class="sub-rule-row ${cfg.mode === 'capture' ? '' : 'hidden'}" id="setup-goal-group">
            <span>获胜目标：</span>
            <select id="setup-goal" class="select-input">
              <option value="1" ${cfg.captureGoal === 1 ? 'selected' : ''}>先吃掉 1 颗子获胜（一子胜）</option>
              <option value="3" ${cfg.captureGoal === 3 ? 'selected' : ''}>先吃掉 3 颗子获胜（三子胜）</option>
              <option value="5" ${cfg.captureGoal === 5 ? 'selected' : ''}>先吃掉 5 颗子获胜（五子胜）</option>
            </select>
          </div>
        </div>

        <div class="setup-section players-setup-grid">
          <div class="player-setup-box">
            <label class="setup-label" id="setup-black-label">${isAi ? '🧒 小朋友昵称与头像' : '⚫ 黑方（先手）'}</label>
            <input type="text" id="setup-black-name" class="text-input" maxlength="12" value="${cfg.blackName}" />
            <div class="avatar-picker" id="picker-black">${avatarBtns(cfg.blackAvatar)}</div>
          </div>
          <div class="player-setup-box ${isAi ? 'hidden' : ''}" id="setup-white-box">
            <label class="setup-label">⚪ 白方（后手）</label>
            <input type="text" id="setup-white-name" class="text-input" maxlength="12" value="${cfg.whiteName}" />
            <div class="avatar-picker" id="picker-white">${avatarBtns(cfg.whiteAvatar)}</div>
          </div>
        </div>

        <div class="modal-footer">
          <button class="btn btn-primary btn-lg" id="btn-apply-setup">🚀 开始新对局</button>
        </div>
      </div>
    </div>
  `;
}
