/**
 * Two-Player & Human-vs-AI Match Arena (Universal Bilingual zh-Hans / en)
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
import { t } from '../i18n/i18n.js';

const AVATARS = ['🐼', '🦊', '🐰', '🦁', '🐱', '🐶', '🐸', '🐻'];

function getDiffLabels() {
  return {
    easy: { short: t('vs.diffEasyShort'), full: t('vs.diffEasyFull') },
    medium: { short: t('vs.diffMedShort'), full: t('vs.diffMedFull') },
    hard: { short: t('vs.diffHardShort'), full: t('vs.diffHardFull') },
    master: { short: t('vs.diffMasterShort'), full: t('vs.diffMasterFull') },
  };
}

function getTimeBudgetLabels() {
  return [
    { key: 'fast', label: t('vs.timeFast') },
    { key: 'balanced', label: t('vs.timeBalanced') },
    { key: 'deep', label: t('vs.timeDeep') },
    { key: 'extreme', label: t('vs.timeExtreme') },
  ];
}

export function renderVsView(root, ctx, params = {}) {
  const { store, navigate } = ctx;
  const cfg = store.vsSettings;
  if (!cfg.aiEngine) cfg.aiEngine = 'katago';
  if (!cfg.aiTimeBudget) cfg.aiTimeBudget = 'balanced';
  if (!cfg.aiModelTier) cfg.aiModelTier = 'standard';

  if (params.opponentType === 'ai' || params.opponentType === 'pvp') {
    cfg.opponentType = params.opponentType;
    saveStore(store);
  }

  let showSetup = false;
  let game = createGameFromCfg(cfg);
  let scoringMode = false;
  let estimatePreview = false;
  let deadStones = new Set();
  let pendingMove = null;
  let aiThinking = false;
  let analyzing = false;
  let switchingBrain = false;
  let aiTimer = null;
  let turnEpoch = 0;
  let destroyed = false;
  let refereeMood = 'happy';
  let refereeMsg = '';

  let katagoStatus = { ...katagoClient.status };
  let lastKataEval = null;
  let analysisOverlay = null;
  let thinkProgress = null;

  const unsubKata = katagoClient.subscribe((st) => {
    katagoStatus = { ...st };
    if (destroyed) return;
    const badge = root.querySelector('#katago-status-badge');
    if (badge) {
      badge.outerHTML = renderKataGoStatusBadge(katagoStatus, cfg);
    }
    const brainCard = root.querySelector('#ai-brain-card-slot');
    if (brainCard && isAiMode() && usesKataGo()) {
      brainCard.innerHTML = renderAiBrainCard(cfg, katagoStatus, switchingBrain, aiThinking);
      bindBrainCardEvents();
    }
    if (st.state === 'loading' && (aiThinking || analyzing)) {
      const msgEl = root.querySelector('#vs-msg');
      if (msgEl) msgEl.textContent = t('vs.msgKataLoading');
    }
  });

  const unsubProgress = katagoClient.subscribeProgress((prog) => {
    if (destroyed || !aiThinking) return;
    thinkProgress = prog;
    updateThinkProgressDOM();
  });

  function updateThinkProgressDOM() {
    const wrap = root.querySelector('#ai-think-progress-wrap');
    if (!wrap) return;
    if (!aiThinking || !usesKataGo()) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    const txtEl = wrap.querySelector('#ai-think-progress-text');
    const fillEl = wrap.querySelector('#ai-think-progress-fill');
    if (thinkProgress && txtEl && fillEl) {
      const sec = (thinkProgress.elapsedMs / 1000).toFixed(1);
      const reusedStr =
        thinkProgress.reusedVisits > 1
          ? t('vs.thinkReused', { reused: thinkProgress.reusedVisits })
          : '';
      txtEl.textContent =
        t('vs.thinkProgress', {
          visits: thinkProgress.visits,
          target: thinkProgress.targetVisits,
          sec,
        }) + reusedStr;
      const pctByVisits = (thinkProgress.visits / Math.max(1, thinkProgress.targetVisits)) * 100;
      const pctByTime = (thinkProgress.elapsedMs / Math.max(1, thinkProgress.timeBudgetMs)) * 100;
      const pct = Math.max(8, Math.min(98, Math.round(Math.max(pctByVisits, pctByTime))));
      fillEl.style.width = `${pct}%`;
    }
  }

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
    return isTouchDevice() && cfg.size >= 13;
  }

  function formatCoordLabel(x, y, size) {
    const cols = 'ABCDEFGHJKLMNOPQRST';
    return `${cols[x] || x}${size - y}`;
  }

  function cancelPendingWork() {
    turnEpoch += 1;
    pendingMove = null;
    thinkProgress = null;
    katagoClient.stopThinking();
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

  function isGenericName(name) {
    return (
      !name ||
      name === 'Black Player' ||
      name === 'White Player' ||
      name === '黑方小棋手' ||
      name === '白方小棋手'
    );
  }

  function playerInfo(color) {
    const diffs = getDiffLabels();
    if (isAiMode() && color === aiColor()) {
      const diff = diffs[cfg.aiDifficulty] || diffs.medium;
      const brainTag = usesKataGo()
        ? cfg.aiModelTier === 'pro'
          ? 'KataGo Pro'
          : 'KataGo'
        : t('vs.fastAi');
      return {
        name: `${brainTag} (${diff.short})`,
        avatar: usesKataGo() ? (cfg.aiModelTier === 'pro' ? '👑' : '🧠') : '🤖',
        label: color === BLACK ? t('vs.black') : t('vs.white'),
        isAi: true,
      };
    }
    if (isAiMode()) {
      const rawName = cfg.humanColor === WHITE ? cfg.whiteName : cfg.blackName;
      const humanName = isGenericName(rawName) ? t('vs.defaultHuman') : rawName;
      const humanAvatar =
        (cfg.humanColor === WHITE ? cfg.whiteAvatar : cfg.blackAvatar) || '🐼';
      return {
        name: humanName,
        avatar: humanAvatar,
        label: color === BLACK ? t('vs.black') : t('vs.white'),
        isAi: false,
      };
    }
    return color === BLACK
      ? {
          name: isGenericName(cfg.blackName) ? t('vs.defaultBlack') : cfg.blackName,
          avatar: cfg.blackAvatar || '🐼',
          label: t('vs.black'),
          isAi: false,
        }
      : {
          name: isGenericName(cfg.whiteName) ? t('vs.defaultWhite') : cfg.whiteName,
          avatar: cfg.whiteAvatar || '🦊',
          label: t('vs.white'),
          isAi: false,
        };
  }

  function buildTurnMessage(g, c) {
    const p = playerInfo(g.turn);
    if (p.isAi) {
      if (usesKataGo() && katagoStatus.state !== 'ready') {
        return t('vs.msgKataLoading');
      }
      return t('vs.msgAiThinking', { avatar: p.avatar, name: p.name });
    }
    if (c.mode === 'capture') {
      return t('vs.msgTurnCapture', {
        avatar: p.avatar,
        name: p.name,
        side: p.label,
        goal: c.captureGoal,
        unit: c.captureGoal === 1 ? t('vs.stone') : t('vs.stones'),
      });
    }
    return t('vs.msgTurnStandard', { avatar: p.avatar, name: p.name, side: p.label });
  }

  function canUndoNow() {
    if (scoringMode || aiThinking || analyzing) return false;
    if (!isAiMode()) return game.history.length > 0;
    const hColor = cfg.humanColor || BLACK;
    return game.history.some((snap) => snap.turn === hColor);
  }

  let boardView = null;

  function maybeTriggerAiTurn() {
    if (destroyed || showSetup || !isAiTurn() || aiThinking || switchingBrain) return;
    const myEpoch = ++turnEpoch;
    aiThinking = true;
    thinkProgress = null;
    refereeMood = 'think';
    refereeMsg = buildTurnMessage(game, cfg);

    const msgEl = root.querySelector('#vs-msg');
    const mascotEl = root.querySelector('#vs-mascot');
    if (msgEl) msgEl.textContent = refereeMsg;
    if (mascotEl) mascotEl.innerHTML = renderMascotSVG('think', 72);
    updateThinkProgressDOM();

    if (usesKataGo()) {
      (async () => {
        try {
          const started = performance.now();
          const res = await katagoClient.selectMove(game, cfg.aiDifficulty || 'medium', {
            timeBudget: cfg.aiTimeBudget || 'balanced',
            modelTier: cfg.aiModelTier || 'standard',
            enablePonder: true,
          });
          if (destroyed || myEpoch !== turnEpoch || !isAiTurn()) return;

          const elapsed = performance.now() - started;
          if (elapsed < 260) {
            await new Promise((r) => setTimeout(r, 260 - elapsed));
          }
          if (destroyed || myEpoch !== turnEpoch || !isAiTurn()) return;

          aiThinking = false;
          thinkProgress = null;
          lastKataEval = {
            blackWinrate: res.blackWinrate,
            blackLead: res.blackLead,
            visits: res.visits,
            evalMs: res.evalMs,
            backend: res.backend,
            modelName: res.modelName,
            modelTier: res.modelTier,
          };
          handleAiChosenMove(res.move);
        } catch (err) {
          if (destroyed || myEpoch !== turnEpoch) return;
          console.warn('[KataGo] Falling back to fast heuristic AI:', err);
          aiThinking = false;
          thinkProgress = null;
          refereeMood = 'oops';
          refereeMsg = t('vs.msgFallback');
          const fallbackDiff = cfg.aiDifficulty === 'master' ? 'hard' : cfg.aiDifficulty || 'medium';
          const fallbackMove = chooseAiMove(game, fallbackDiff);
          handleAiChosenMove(fallbackMove);
        }
      })();
      return;
    }

    const delay = cfg.aiDifficulty === 'hard' || cfg.aiDifficulty === 'master' ? 480 : 380;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (destroyed || myEpoch !== turnEpoch || !isAiTurn()) {
        aiThinking = false;
        return;
      }
      const fastDiff = cfg.aiDifficulty === 'master' ? 'hard' : cfg.aiDifficulty || 'medium';
      const move = chooseAiMove(game, fastDiff);
      aiThinking = false;
      handleAiChosenMove(move);
    }, delay);
  }

  async function handleBrainSwitch(targetTier) {
    if (switchingBrain || aiThinking || analyzing) return;
    const tier = targetTier === 'pro' ? 'pro' : 'standard';
    if (tier === cfg.aiModelTier && katagoStatus.modelTier === tier && katagoStatus.state === 'ready') {
      return;
    }
    switchingBrain = true;
    sound.playClick();
    refereeMood = 'think';
    refereeMsg = tier === 'pro' ? t('vs.btnSwitchingBrain') : t('vs.btnSwitchingBrain');
    renderFrame();

    try {
      const info = await katagoClient.switchModel(tier);
      if (destroyed) return;
      cfg.aiModelTier = info.modelTier || tier;
      saveStore(store);
      switchingBrain = false;
      sound.playSuccess();
      refereeMood = 'cheer';
      refereeMsg =
        cfg.aiModelTier === 'pro' ? t('vs.msgProReady') : t('vs.msgStdReady');
      renderFrame();
      maybeTriggerAiTurn();
    } catch (err) {
      if (destroyed) return;
      switchingBrain = false;
      cfg.aiModelTier = katagoClient.status.modelTier || 'standard';
      saveStore(store);
      sound.playWrong();
      refereeMood = 'oops';
      refereeMsg = t('vs.msgProError', { err: err?.message || err });
      renderFrame();
      maybeTriggerAiTurn();
    }
  }

  async function handleClearProCache() {
    if (switchingBrain || aiThinking || analyzing) return;
    switchingBrain = true;
    sound.playClick();
    renderFrame();
    try {
      await katagoClient.clearProCache();
      if (destroyed) return;
      cfg.aiModelTier = 'standard';
      saveStore(store);
      switchingBrain = false;
      refereeMood = 'happy';
      refereeMsg = t('vs.msgCacheCleared');
      renderFrame();
    } catch {
      if (destroyed) return;
      switchingBrain = false;
      renderFrame();
    }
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
        refereeMsg = t('vs.msgAiPassScore', { avatar: aiPlayer.avatar, name: aiPlayer.name });
      } else {
        refereeMood = 'think';
        refereeMsg =
          t('vs.msgAiPass', { avatar: aiPlayer.avatar, name: aiPlayer.name }) +
          buildTurnMessage(game, cfg);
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
        ? t('vs.msgCaptureWin', { avatar: mover.avatar, name: mover.name, goal: cfg.captureGoal })
        : t('vs.msgCaptureMove', {
            avatar: mover.avatar,
            name: mover.name,
            n,
            unit: n === 1 ? t('vs.stone') : t('vs.stones'),
          }) + buildTurnMessage(game, cfg);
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
    refereeMsg = katagoStatus.state === 'ready' ? t('vs.msgAnalyzing') : t('vs.msgFirstLoad');
    renderFrame();

    try {
      const visits = game.size <= 9 ? 8 : game.size <= 13 ? 5 : 3;
      const res = await katagoClient.analyze(game, visits, cfg.aiModelTier || 'standard');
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
          ? t('vs.leadEven')
          : res.blackLead > 0
            ? t('vs.leadBlack', { pts: res.blackLead.toFixed(1) })
            : t('vs.leadWhite', { pts: Math.abs(res.blackLead).toFixed(1) });
      refereeMood = 'cheer';
      refereeMsg = t('vs.msgAnalysisDone', {
        ms: res.evalMs,
        backend: String(res.backend || 'wasm').toUpperCase(),
        lead: leadStr,
      });
      renderFrame();
    } catch (err) {
      if (destroyed || myEpoch !== turnEpoch) return;
      analyzing = false;
      refereeMood = 'oops';
      refereeMsg = t('vs.msgAnalysisErr', { err: err?.message || err });
      renderFrame();
    }
  }

  function renderFrame() {
    const bp = playerInfo(BLACK);
    const wp = playerInfo(WHITE);
    const diffs = getDiffLabels();
    const diffInfo = diffs[cfg.aiDifficulty] || diffs.medium;
    const score =
      scoringMode || estimatePreview
        ? computeAreaScore(game.board, game.komi, scoringMode ? deadStones : new Set())
        : null;

    root.innerHTML = `
      <div class="page-shell vs-page">
        <header class="top-bar card-soft">
          <div class="top-bar-left">
            <button class="btn btn-ghost" id="btn-vs-home">${t('nav.home')}</button>
            <h2 class="top-title">${isAiMode() ? t('vs.titleAi') : t('vs.titlePvp')}</h2>
            <span class="mini-tag purple">${isAiMode() ? `${usesKataGo() ? 'KataGo' : t('vs.fastAi')} · ${diffInfo.full}` : t('vs.localPvp')}</span>
            <span class="mini-tag blue">${cfg.size}×${cfg.size}</span>
            <span class="mini-tag ${cfg.mode === 'capture' ? 'coral' : 'green'}">
              ${cfg.mode === 'capture' ? t('vs.captureTag', { goal: cfg.captureGoal }) : t('vs.standardTag', { komi: cfg.komi })}
            </span>
            ${renderKataGoStatusBadge(katagoStatus, cfg)}
          </div>
          <div class="top-bar-right">
            <button class="btn btn-ghost btn-sm" id="btn-quick-switch-opponent">
              ${isAiMode() ? t('vs.switchPvp') : t('vs.switchAi')}
            </button>
            <button class="btn btn-ghost btn-sm" id="btn-open-setup">${t('vs.settings')}</button>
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
                        ? `<span class="turn-chip">${bp.isAi ? t('vs.thinking') : t('vs.yourTurn')}</span>`
                        : ''
                    }
                  </div>
                  <div class="player-stat">
                    ${t('vs.captures')} <strong>${game.captures[BLACK]}</strong>${cfg.mode === 'capture' ? ` / ${cfg.captureGoal}` : ''}
                  </div>
                </div>
              </div>

              <div class="vs-center-pill">
                <div class="vs-badge">VS</div>
                <div class="move-count-pill">${t('vs.moveCount', { n: game.moveCount })}</div>
              </div>

              <div class="player-card white-card ${!game.finished && !scoringMode && game.turn === WHITE ? 'active-turn' : ''}">
                <div class="player-avatar">${wp.avatar}</div>
                <div class="player-meta">
                  <div class="player-name-row">
                    <span class="stone-dot white"></span>
                    <strong>${wp.name}</strong>
                    ${
                      !game.finished && !scoringMode && game.turn === WHITE
                        ? `<span class="turn-chip">${wp.isAi ? t('vs.thinking') : t('vs.yourTurn')}</span>`
                        : ''
                    }
                  </div>
                  <div class="player-stat">
                    ${t('vs.captures')} <strong>${game.captures[WHITE]}</strong>${cfg.mode === 'capture' ? ` / ${cfg.captureGoal}` : ''}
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
                <span>${t('vs.previewBar', { coord: formatCoordLabel(pendingMove.x, pendingMove.y, game.size) })}</span>
                <div class="confirm-move-btns">
                  <button class="btn btn-primary btn-sm" id="btn-confirm-place">${t('vs.placeStone')}</button>
                  <button class="btn btn-ghost btn-sm" id="btn-cancel-place">${t('vs.cancel')}</button>
                </div>
              </div>
            `
                : ''
            }

            <div class="board-toolbar card-soft">
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-lib" ${cfg.showLiberties ? 'checked' : ''} />
                <span>${t('vs.chkLib')}</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-confirm" ${isConfirmMoveEnabled() ? 'checked' : ''} />
                <span>${t('vs.chkConfirm')}</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-faces" ${store.prefs.cuteFaces ? 'checked' : ''} />
                <span>${t('vs.chkFaces')}</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-coords" ${store.prefs.showCoords ? 'checked' : ''} />
                <span>${t('vs.chkCoords')}</span>
              </label>
              <label class="toggle-chip compact">
                <input type="checkbox" id="vs-chk-sound" ${store.prefs.sound ? 'checked' : ''} />
                <span>${t('vs.chkSound')}</span>
              </label>
            </div>
          </div>

          <aside class="coach-column">
            <div class="coach-card card-soft">
              <div class="coach-header">
                <div id="vs-mascot">${renderMascotSVG(refereeMood, 72)}</div>
                <div class="coach-meta">
                  <span class="coach-name">${isAiMode() ? t('vs.coachAi') : t('vs.coachPvp')}</span>
                  <span class="difficulty-stars">
                    ${scoringMode ? t('vs.statusScoring') : game.finished ? t('vs.statusOver') : aiThinking ? t('vs.statusThinking') : analyzing ? t('vs.statusAnalyzing') : t('vs.statusReady')}
                  </span>
                </div>
              </div>
              <div class="speech-bubble" id="vs-msg">${refereeMsg}</div>
              <div class="ai-think-progress ${aiThinking && usesKataGo() ? '' : 'hidden'}" id="ai-think-progress-wrap">
                <div class="ai-think-progress-row">
                  <span id="ai-think-progress-text">${t('vs.statusThinking')}</span>
                  <button class="btn btn-amber btn-xs" id="btn-move-now">${t('vs.moveNow')}</button>
                </div>
                <div class="ai-think-bar"><div class="ai-think-fill" id="ai-think-progress-fill" style="width:12%"></div></div>
              </div>
            </div>

            ${lastKataEval ? renderKataGoWinrateCard(lastKataEval) : ''}

            ${
              isAiMode() && usesKataGo()
                ? `<div id="ai-brain-card-slot">${renderAiBrainCard(cfg, katagoStatus, switchingBrain, aiThinking)}</div>`
                : ''
            }

            ${
              scoringMode && score
                ? `
              <div class="scoring-card card-soft">
                <h3>${t('vs.scoreTitle')}</h3>
                <p class="scoring-tip">${t('vs.scoreTip')}</p>
                <div class="score-grid">
                  <div class="score-box black">
                    <div class="score-title">⚫ ${bp.name}</div>
                    <div class="score-num">${t('vs.scorePts', { n: score.blackTotal })}</div>
                    <div class="score-detail">${t('vs.scoreDetailB', { s: score.blackStones, t: score.blackTerritory })}</div>
                  </div>
                  <div class="score-box white">
                    <div class="score-title">⚪ ${wp.name}</div>
                    <div class="score-num">${t('vs.scorePts', { n: score.whiteTotal })}</div>
                    <div class="score-detail">${t('vs.scoreDetailW', { s: score.whiteStones, t: score.whiteTerritory, k: score.komi })}</div>
                  </div>
                </div>
                <div class="scoring-actions">
                  <button class="btn btn-primary btn-lg" id="btn-confirm-score">${t('vs.scoreConfirm')}</button>
                  <button class="btn btn-ghost" id="btn-cancel-score">${t('vs.scoreResume')}</button>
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
                  <button class="btn btn-ghost" id="btn-undo" ${!canUndoNow() ? 'disabled' : ''}>${t('vs.btnUndo')}</button>
                  <button class="btn btn-ghost" id="btn-pass" ${scoringMode || isAiTurn() || aiThinking ? 'disabled' : ''}>${t('vs.btnPass')}</button>
                  <button class="btn ${analysisOverlay ? 'btn-primary' : 'btn-amber'}" id="btn-katago-analyze" ${scoringMode || aiThinking || analyzing ? 'disabled' : ''}>
                    🧠 ${analyzing ? t('vs.btnAnalyzing') : analysisOverlay ? t('vs.btnHideAnalyze') : t('vs.btnAnalyze')}
                  </button>
                  ${
                    cfg.mode === 'standard'
                      ? `<button class="btn btn-secondary" id="btn-score" ${scoringMode || aiThinking || analyzing ? 'disabled' : ''}>${t('vs.btnScore')}</button>`
                      : `<button class="btn btn-ghost" id="btn-restart">${t('vs.btnRestart')}</button>`
                  }
                  <button class="btn btn-danger-soft" id="btn-resign" ${scoringMode || aiThinking ? 'disabled' : ''}>${t('vs.btnResign')}</button>
                  ${cfg.mode === 'standard' ? `<button class="btn btn-ghost" id="btn-restart">${t('vs.btnRestart')}</button>` : ''}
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

  function restartGame(opts = {}) {
    cancelPendingWork();
    sound.playClick();
    katagoClient.resetSearch();
    game = createGameFromCfg(cfg);
    scoringMode = false;
    estimatePreview = false;
    analysisOverlay = null;
    lastKataEval = null;
    deadStones = new Set();
    refereeMood = isAiTurn() ? 'think' : 'happy';
    refereeMsg = buildTurnMessage(game, cfg);
    renderFrame();
    if (opts.skipInitAndAi) return;
    if (isAiMode() && usesKataGo() && katagoStatus.state === 'idle') {
      katagoClient.init(cfg.aiModelTier || 'standard').catch(() => {});
    }
    maybeTriggerAiTurn();
  }

  function bindBrainCardEvents() {
    const slot = root.querySelector('#ai-brain-card-slot');
    if (!slot) return;

    slot.querySelectorAll('.diff-pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (aiThinking || switchingBrain) return;
        const nextDiff = btn.dataset.diff;
        if (!nextDiff || nextDiff === cfg.aiDifficulty) return;
        cfg.aiDifficulty = nextDiff;
        saveStore(store);
        sound.playClick();
        renderFrame();
      });
    });

    slot.querySelectorAll('.time-pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (aiThinking || switchingBrain) return;
        const nextBudget = btn.dataset.budget;
        if (!nextBudget || nextBudget === cfg.aiTimeBudget) return;
        cfg.aiTimeBudget = nextBudget;
        saveStore(store);
        sound.playClick();
        renderFrame();
      });
    });

    const btnToggleBrain = slot.querySelector('#btn-toggle-brain');
    if (btnToggleBrain) {
      btnToggleBrain.addEventListener('click', () => {
        const nextTier = btnToggleBrain.dataset.targetTier || 'pro';
        handleBrainSwitch(nextTier);
      });
    }

    const btnClearCache = slot.querySelector('#btn-clear-pro-cache');
    if (btnClearCache) {
      btnClearCache.addEventListener('click', () => {
        handleClearProCache();
      });
    }
  }

  function bindEvents() {
    bindBrainCardEvents();

    const btnMoveNow = root.querySelector('#btn-move-now');
    if (btnMoveNow) {
      btnMoveNow.addEventListener('click', () => {
        if (!aiThinking) return;
        sound.playClick();
        katagoClient.stopThinking();
      });
    }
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
          katagoClient.resetSearch();
          sound.playClick();
          estimatePreview = false;
          analysisOverlay = null;
          refereeMood = 'think';
          refereeMsg = t('vs.msgUndone') + buildTurnMessage(game, cfg);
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
          refereeMsg = t('vs.msgBothPassed');
        } else {
          refereeMood = 'think';
          refereeMsg =
            t('vs.msgPassed', { avatar: passingPlayer.avatar, name: passingPlayer.name }) +
            buildTurnMessage(game, cfg);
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
        refereeMsg = t('vs.msgScoringPrompt');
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
            ? t('vs.msgDraw')
            : t('vs.msgScoreWin', {
                avatar: playerInfo(finalScore.winner).avatar,
                name: playerInfo(finalScore.winner).name,
                diff: finalScore.diff,
              });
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
        refereeMsg = t('vs.msgResign', {
          loserAvatar: loser.avatar,
          loserName: loser.name,
          winAvatar: winner.avatar,
          winName: winner.name,
        });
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
        blackSetupLabel.textContent = isAiSelected ? t('setup.yourProfile') : t('setup.blackProfile');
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
        const aiTimeBudget = modal.querySelector('input[name="vs-ai-time"]:checked')?.value || 'balanced';
        const aiModelTier = modal.querySelector('input[name="vs-ai-brain"]:checked')?.value || 'standard';
        const humanColor = Number(modal.querySelector('input[name="vs-human-color"]:checked')?.value || BLACK);
        const size = Number(modal.querySelector('input[name="vs-size"]:checked').value);
        const mode = modal.querySelector('input[name="vs-mode"]:checked').value;
        const komi = Number(modal.querySelector('#setup-komi').value);
        const captureGoal = Number(modal.querySelector('#setup-goal').value);
        const blackName = modal.querySelector('#setup-black-name').value.trim();
        const whiteName = modal.querySelector('#setup-white-name').value.trim();
        const blackAvatar =
          modal.querySelector('#picker-black .avatar-btn.selected')?.dataset.avatar || '🐼';
        const whiteAvatar =
          modal.querySelector('#picker-white .avatar-btn.selected')?.dataset.avatar || '🦊';

        const prevTier = cfg.aiModelTier || 'standard';
        Object.assign(cfg, {
          opponentType,
          aiEngine,
          aiDifficulty,
          aiTimeBudget,
          aiModelTier,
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
        const needBrainSwitch =
          opponentType === 'ai' &&
          aiEngine === 'katago' &&
          (aiModelTier !== prevTier || katagoStatus.modelTier !== aiModelTier || katagoStatus.state !== 'ready');
        if (needBrainSwitch) {
          restartGame({ skipInitAndAi: true });
          handleBrainSwitch(aiModelTier);
        } else {
          restartGame();
        }
      });
    }
  }

  if (isAiMode() && usesKataGo()) {
    katagoClient.checkCache().catch(() => {});
    if (katagoStatus.state === 'idle') {
      katagoClient.init(cfg.aiModelTier || 'standard').catch(() => {});
    }
  }

  refereeMood = isAiTurn() ? 'think' : 'happy';
  refereeMsg = buildTurnMessage(game, cfg);
  renderFrame();
  maybeTriggerAiTurn();

  return () => {
    destroyed = true;
    cancelPendingWork();
    katagoClient.stopPonder();
    unsubKata();
    unsubProgress();
  };
}

function renderKataGoStatusBadge(status, cfg) {
  if (cfg.opponentType === 'ai' && cfg.aiEngine === 'fast') {
    return `<span class="mini-tag amber" id="katago-status-badge">${t('vs.badgeFast')}</span>`;
  }
  if (status.state === 'downloading') {
    return `<span class="mini-tag amber" id="katago-status-badge">${t('vs.badgeDownloading', { pct: status.downloadPct || 0 })}</span>`;
  }
  if (status.state === 'ready') {
    const backendLabel = status.backend === 'webgpu' ? 'WebGPU' : 'WASM';
    const modelLabel = status.modelTier === 'pro' ? 'KataGo Pro' : 'KataGo';
    return `<span class="mini-tag ${status.modelTier === 'pro' ? 'purple' : 'green'}" id="katago-status-badge">${t('vs.badgeReady', { model: modelLabel, backend: backendLabel })}</span>`;
  }
  if (status.state === 'loading') {
    return `<span class="mini-tag amber" id="katago-status-badge">${t('vs.badgeLoading')}</span>`;
  }
  if (status.state === 'error') {
    return `<span class="mini-tag coral" id="katago-status-badge" title="${status.message}">${t('vs.badgeError')}</span>`;
  }
  return `<span class="mini-tag purple" id="katago-status-badge">${t('vs.badgeStandby')}</span>`;
}

function renderAiBrainCard(cfg, status, switchingBrain, aiThinking) {
  const diffs = getDiffLabels();
  const diffKeys = ['easy', 'medium', 'hard', 'master'];
  const budgets = getTimeBudgetLabels();
  const isPro = cfg.aiModelTier === 'pro';
  const isDownloading = status.state === 'downloading';
  const isBusy = switchingBrain || aiThinking || isDownloading;
  const showTimeRow = cfg.aiDifficulty === 'hard' || cfg.aiDifficulty === 'master';

  let brainBtnText = '';
  let targetTier = 'pro';
  if (isDownloading) {
    brainBtnText = t('vs.btnDownloadingPro', {
      pct: status.downloadPct || 0,
      dl: status.downloadedMB || 0,
      total: status.totalMB || 19.1,
    });
  } else if (switchingBrain) {
    brainBtnText = t('vs.btnSwitchingBrain');
  } else if (isPro) {
    brainBtnText = t('vs.btnSwitchToStd');
    targetTier = 'standard';
  } else if (status.proCached) {
    brainBtnText = t('vs.btnSwitchToPro');
    targetTier = 'pro';
  } else {
    brainBtnText = t('vs.btnUpgradePro');
    targetTier = 'pro';
  }

  return `
    <div class="ai-brain-card card-soft ${isPro ? 'is-pro' : ''}">
      <div class="ai-control-group">
        <div class="ai-control-label">${t('vs.panelStrength')}</div>
        <div class="pill-segment four-col">
          ${diffKeys
            .map(
              (k) => `
            <button type="button" class="pill-btn diff-pill-btn ${cfg.aiDifficulty === k ? 'active' : ''} ${k === 'master' ? 'master-pill' : ''}" data-diff="${k}" ${isBusy ? 'disabled' : ''}>
              ${diffs[k].full}
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      ${
        showTimeRow
          ? `
        <div class="ai-control-group">
          <div class="ai-control-label">${t('vs.panelTime')}</div>
          <div class="pill-segment four-col compact">
            ${budgets
              .map(
                (b) => `
              <button type="button" class="pill-btn time-pill-btn ${(cfg.aiTimeBudget || 'balanced') === b.key ? 'active' : ''}" data-budget="${b.key}" ${isBusy ? 'disabled' : ''}>
                ${b.label}
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      `
          : ''
      }

      <div class="pro-brain-callout ${isPro ? 'active-pro' : ''}">
        <div class="pro-brain-header">
          <span class="pro-brain-title">⚡ ${t('vs.brainTitle')}</span>
          <span class="mini-tag ${isPro ? 'purple' : 'blue'}">${isPro ? t('vs.brainActivePro') : t('vs.brainActiveStd')}</span>
        </div>
        <p class="pro-brain-guide">${isPro ? t('vs.brainGuidePro') : t('vs.brainGuideStd')}</p>
        ${
          isDownloading
            ? `<div class="pro-dl-bar"><div class="pro-dl-fill" style="width:${status.downloadPct || 5}%"></div></div>`
            : ''
        }
        <div class="pro-brain-actions">
          <button
            type="button"
            class="btn ${isPro ? 'btn-ghost' : 'btn-pro'} btn-sm pro-switch-btn"
            id="btn-toggle-brain"
            data-target-tier="${targetTier}"
            ${isBusy ? 'disabled' : ''}
          >
            ${brainBtnText}
          </button>
          ${
            status.proCached && !isBusy
              ? `<button type="button" class="btn-link-subtle" id="btn-clear-pro-cache">${t('vs.btnClearCache')}</button>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}

function renderKataGoWinrateCard(ev) {
  const bPct = Math.max(1, Math.min(99, Math.round(ev.blackWinrate * 100)));
  const wPct = 100 - bPct;
  const leadText =
    Math.abs(ev.blackLead) < 0.2
      ? t('vs.leadShortEven')
      : ev.blackLead > 0
        ? t('vs.leadShortBlack', { pts: ev.blackLead.toFixed(1) })
        : t('vs.leadShortWhite', { pts: Math.abs(ev.blackLead).toFixed(1) });
  const backend = (ev.backend || 'wasm').toUpperCase();

  return `
    <div class="winrate-card card-soft">
      <div class="winrate-header">
        <span class="winrate-title">${t('vs.winrateTitle')}</span>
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
  let headline = t('vs.resDraw');
  let detail = '';

  if (result.type === 'capture') {
    headline = t('vs.resWin', { avatar: winnerInfo.avatar, name: winnerInfo.name });
    detail = t('vs.resCapDetail', {
      goal: result.goal,
      bc: result.blackCaptures,
      wc: result.whiteCaptures,
    });
  } else if (result.type === 'resign') {
    const loser = result.resignedBy === BLACK ? bp : wp;
    headline = t('vs.resResignWin', { avatar: winnerInfo.avatar, name: winnerInfo.name });
    detail = t('vs.resResignDetail', { avatar: loser.avatar, name: loser.name });
  } else if (result.type === 'score') {
    const s = result.score;
    headline = winnerInfo
      ? t('vs.resScoreWin', { avatar: winnerInfo.avatar, name: winnerInfo.name, diff: s.diff })
      : t('vs.resDraw');
    detail = t('vs.resScoreDetail', {
      bt: s.blackTotal,
      bs: s.blackStones,
      ba: s.blackTerritory,
      wt: s.whiteTotal,
      ws: s.whiteStones,
      wa: s.whiteTerritory,
      k: s.komi,
    });
  }

  return `
    <div class="victory-card card-soft">
      <div class="victory-banner">
        <div class="victory-stars">🎉🏆🎉</div>
        <h3>${headline}</h3>
      </div>
      <p class="result-detail">${detail}</p>
      <div class="victory-actions">
        <button class="btn btn-primary btn-lg" id="btn-rematch">${t('vs.btnRematch')}</button>
        <button class="btn btn-ghost" id="btn-result-setup">${t('vs.btnMatchSettings')}</button>
      </div>
    </div>
  `;
}

function renderSetupModal(cfg) {
  const isAi = cfg.opponentType === 'ai';
  const isKata = cfg.aiEngine !== 'fast';
  const blackDisplay = cfg.blackName || t('vs.defaultBlack');
  const whiteDisplay = cfg.whiteName || t('vs.defaultWhite');
  const avatarBtns = (selected) =>
    AVATARS.map(
      (av) =>
        `<button type="button" class="avatar-btn ${av === selected ? 'selected' : ''}" data-avatar="${av}">${av}</button>`
    ).join('');

  return `
    <div class="modal-backdrop" id="setup-modal">
      <div class="modal-card card-soft">
        <div class="modal-header">
          <h3>${t('setup.title')}</h3>
          <button class="btn btn-ghost btn-sm" id="btn-close-setup">✕</button>
        </div>

        <div class="setup-section">
          <label class="setup-label">${t('setup.sec1')}</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-opp" value="pvp" ${!isAi ? 'checked' : ''} />
              <span><strong>${t('setup.pvpTitle')}</strong><small>${t('setup.pvpSub')}</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-opp" value="ai" ${isAi ? 'checked' : ''} />
              <span><strong>${t('setup.aiTitle')}</strong><small>${t('setup.aiSub')}</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section ${isAi ? '' : 'hidden'}" id="setup-ai-options">
          <label class="setup-label">${t('setup.aiEngine')}</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-ai-engine" value="katago" ${isKata ? 'checked' : ''} />
              <span><strong>${t('setup.kataTitle')}</strong><small>${t('setup.kataSub')}</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-engine" value="fast" ${!isKata ? 'checked' : ''} />
              <span><strong>${t('setup.fastTitle')}</strong><small>${t('setup.fastSub')}</small></span>
            </label>
          </div>

          <label class="setup-label">${t('setup.aiDiffColor')}</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="easy" ${cfg.aiDifficulty === 'easy' ? 'checked' : ''} />
              <span><strong>${t('vs.diffEasyFull')}</strong><small>${t('setup.easySub')}</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="medium" ${cfg.aiDifficulty === 'medium' ? 'checked' : ''} />
              <span><strong>${t('vs.diffMedFull')}</strong><small>${t('setup.medSub')}</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-ai-diff" value="hard" ${cfg.aiDifficulty === 'hard' ? 'checked' : ''} />
              <span><strong>${t('vs.diffHardFull')}</strong><small>${t('setup.hardSub')}</small></span>
            </label>
            <label class="radio-card master-radio-card">
              <input type="radio" name="vs-ai-diff" value="master" ${cfg.aiDifficulty === 'master' ? 'checked' : ''} />
              <span><strong>${t('vs.diffMasterFull')}</strong><small>${t('setup.masterSub')}</small></span>
            </label>
          </div>

          <label class="setup-label">${t('setup.aiTimeLabel')}</label>
          <div class="radio-cards four-col">
            ${getTimeBudgetLabels()
              .map(
                (b) => `
              <label class="radio-card compact-radio">
                <input type="radio" name="vs-ai-time" value="${b.key}" ${(cfg.aiTimeBudget || 'balanced') === b.key ? 'checked' : ''} />
                <span><strong>${b.label}</strong></span>
              </label>
            `
              )
              .join('')}
          </div>

          <label class="setup-label">${t('setup.aiBrainLabel')}</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-ai-brain" value="standard" ${(cfg.aiModelTier || 'standard') !== 'pro' ? 'checked' : ''} />
              <span><strong>${t('setup.brainStdTitle')}</strong><small>${t('setup.brainStdSub')}</small></span>
            </label>
            <label class="radio-card master-radio-card">
              <input type="radio" name="vs-ai-brain" value="pro" ${cfg.aiModelTier === 'pro' ? 'checked' : ''} />
              <span><strong>${t('setup.brainProTitle')}</strong><small>${t('setup.brainProSub')}</small></span>
            </label>
          </div>

          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-human-color" value="${BLACK}" ${(cfg.humanColor || BLACK) === BLACK ? 'checked' : ''} />
              <span><strong>${t('setup.playBlack')}</strong><small>${t('setup.playBlackSub')}</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-human-color" value="${WHITE}" ${cfg.humanColor === WHITE ? 'checked' : ''} />
              <span><strong>${t('setup.playWhite')}</strong><small>${t('setup.playWhiteSub')}</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section">
          <label class="setup-label">${t('setup.sec2')}</label>
          <div class="radio-cards">
            <label class="radio-card">
              <input type="radio" name="vs-size" value="9" ${cfg.size === 9 ? 'checked' : ''} />
              <span><strong>${t('setup.size9')}</strong><small>${t('setup.size9Sub')}</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-size" value="13" ${cfg.size === 13 ? 'checked' : ''} />
              <span><strong>${t('setup.size13')}</strong><small>${t('setup.size13Sub')}</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-size" value="19" ${cfg.size === 19 ? 'checked' : ''} />
              <span><strong>${t('setup.size19')}</strong><small>${t('setup.size19Sub')}</small></span>
            </label>
          </div>
        </div>

        <div class="setup-section">
          <label class="setup-label">${t('setup.sec3')}</label>
          <div class="radio-cards two-col">
            <label class="radio-card">
              <input type="radio" name="vs-mode" value="standard" ${cfg.mode === 'standard' ? 'checked' : ''} />
              <span><strong>${t('setup.stdTitle')}</strong><small>${t('setup.stdSub')}</small></span>
            </label>
            <label class="radio-card">
              <input type="radio" name="vs-mode" value="capture" ${cfg.mode === 'capture' ? 'checked' : ''} />
              <span><strong>${t('setup.capTitle')}</strong><small>${t('setup.capSub')}</small></span>
            </label>
          </div>

          <div class="sub-rule-row ${cfg.mode === 'capture' ? 'hidden' : ''}" id="setup-komi-group">
            <span>${t('setup.komiLabel')}</span>
            <select id="setup-komi" class="select-input">
              <option value="0" ${cfg.komi === 0 ? 'selected' : ''}>${t('setup.komi0')}</option>
              <option value="5.5" ${cfg.komi === 5.5 ? 'selected' : ''}>${t('setup.komi55')}</option>
              <option value="6.5" ${cfg.komi === 6.5 ? 'selected' : ''}>${t('setup.komi65')}</option>
              <option value="7.5" ${cfg.komi === 7.5 ? 'selected' : ''}>${t('setup.komi75')}</option>
            </select>
          </div>

          <div class="sub-rule-row ${cfg.mode === 'capture' ? '' : 'hidden'}" id="setup-goal-group">
            <span>${t('setup.goalLabel')}</span>
            <select id="setup-goal" class="select-input">
              <option value="1" ${cfg.captureGoal === 1 ? 'selected' : ''}>${t('setup.goal1')}</option>
              <option value="3" ${cfg.captureGoal === 3 ? 'selected' : ''}>${t('setup.goal3')}</option>
              <option value="5" ${cfg.captureGoal === 5 ? 'selected' : ''}>${t('setup.goal5')}</option>
            </select>
          </div>
        </div>

        <div class="setup-section players-setup-grid">
          <div class="player-setup-box">
            <label class="setup-label" id="setup-black-label">${isAi ? t('setup.yourProfile') : t('setup.blackProfile')}</label>
            <input type="text" id="setup-black-name" class="text-input" maxlength="16" value="${blackDisplay}" />
            <div class="avatar-picker" id="picker-black">${avatarBtns(cfg.blackAvatar)}</div>
          </div>
          <div class="player-setup-box ${isAi ? 'hidden' : ''}" id="setup-white-box">
            <label class="setup-label">${t('setup.whiteProfile')}</label>
            <input type="text" id="setup-white-name" class="text-input" maxlength="16" value="${whiteDisplay}" />
            <div class="avatar-picker" id="picker-white">${avatarBtns(cfg.whiteAvatar)}</div>
          </div>
        </div>

        <div class="modal-footer">
          <button class="btn btn-primary btn-lg" id="btn-apply-setup">${t('setup.startBtn')}</button>
        </div>
      </div>
    </div>
  `;
}
