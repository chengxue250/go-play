/**
 * Adventure Mode View (Universal Bilingual zh-Hans / en)
 */

import { getChapters, getLevels, getLevelById, getLevelsByChapter } from '../puzzles/levels.js';
import { PuzzleSession } from '../engine/puzzleEngine.js';
import { GoBoardView } from './boardRenderer.js';
import { renderMascotSVG } from './mascot.js';
import {
  isLevelUnlocked,
  recordLevelWin,
  saveStore,
  getProgressSummary,
} from '../state/storage.js';
import { sound } from '../audio/sound.js';
import { t } from '../i18n/i18n.js';

export function renderAdventureView(root, ctx, params = {}) {
  const mode = params.view || 'map';
  if (mode === 'stage' && params.levelId) {
    renderStage(root, ctx, params.levelId);
  } else {
    renderMap(root, ctx);
  }
}

function renderStarsText(count) {
  const filled = '⭐'.repeat(count);
  const empty = '☆'.repeat(3 - count);
  return `${filled}${empty}`;
}

function renderMap(root, ctx) {
  const { store, navigate } = ctx;
  const summary = getProgressSummary(store);
  const chapters = getChapters();

  const chapterHtml = chapters.map((ch) => {
    const chLevels = getLevelsByChapter(ch.id);
    const chDone = chLevels.filter((l) => (store.stars[l.id] || 0) > 0).length;

    const tilesHtml = chLevels
      .map((lvl) => {
        const unlocked = isLevelUnlocked(store, lvl.id);
        const stars = store.stars[lvl.id] || 0;
        const hasQuiz = Boolean(lvl.judgment);
        return `
          <button
            class="level-tile ${unlocked ? 'unlocked' : 'locked'} ${stars > 0 ? 'completed' : ''}"
            data-level-id="${lvl.id}"
            ${unlocked ? '' : 'disabled'}
          >
            <div class="level-tile-top">
              <span class="level-code">${lvl.code}</span>
              <span class="level-tag">${lvl.tag}</span>
            </div>
            <div class="level-title">${lvl.title}</div>
            <div class="level-tile-bottom">
              <span class="level-stars">${unlocked ? (stars > 0 ? renderStarsText(stars) : '☆☆☆') : t('map.locked')}</span>
              ${hasQuiz ? `<span class="quiz-badge">${t('map.quizBadge')}</span>` : ''}
            </div>
          </button>
        `;
      })
      .join('');

    return `
      <section class="chapter-card card-soft" style="--ch-color:${ch.color}">
        <div class="chapter-header">
          <div class="chapter-badge">${ch.icon}</div>
          <div class="chapter-info">
            <div class="chapter-title-row">
              <h3>${t('map.chapterTitle', { num: ch.number, title: ch.title })}</h3>
              <span class="chapter-count">${t('map.cleared', { done: chDone, total: chLevels.length })}</span>
            </div>
            <p>${ch.subtitle}</p>
          </div>
        </div>
        <div class="level-grid">${tilesHtml}</div>
      </section>
    `;
  }).join('');

  root.innerHTML = `
    <div class="page-shell">
      <header class="top-bar card-soft">
        <div class="top-bar-left">
          <button class="btn btn-ghost" id="btn-back-home">${t('nav.home')}</button>
          <h2 class="top-title">${t('map.title')}</h2>
        </div>
        <div class="top-bar-right">
          <span class="star-pill">⭐ ${summary.totalStars} / ${summary.maxStars}</span>
          <label class="toggle-chip compact" title="${t('map.freeUnlockTip')}">
            <input type="checkbox" id="toggle-free-unlock" ${store.prefs.freeUnlock ? 'checked' : ''} />
            <span>${t('map.freeUnlock')}</span>
          </label>
        </div>
      </header>

      <div class="chapters-stack">
        ${chapterHtml}
      </div>
    </div>
  `;

  root.querySelector('#btn-back-home').addEventListener('click', () => {
    sound.playClick();
    navigate('home');
  });

  root.querySelector('#toggle-free-unlock').addEventListener('change', (e) => {
    store.prefs.freeUnlock = e.target.checked;
    saveStore(store);
    sound.playClick();
    renderMap(root, ctx);
  });

  root.querySelectorAll('.level-tile.unlocked').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.playClick();
      navigate('adventure', { view: 'stage', levelId: btn.dataset.levelId });
    });
  });
}

function renderStage(root, ctx, levelId) {
  const { store, navigate } = ctx;
  const allLevels = getLevels();
  const chapters = getChapters();
  const level = getLevelById(levelId);
  const chapter = chapters.find((c) => c.id === level.chapterId);
  const levelIdx = allLevels.findIndex((l) => l.id === level.id);
  const nextLevel = allLevels[levelIdx + 1] || null;
  const prevLevel = allLevels[levelIdx - 1] || null;

  const session = new PuzzleSession(level);
  let showLiberties = level.defaultShowLiberties;
  let hintStep = 0;
  let hintTargets = [];
  let isWaitingReply = false;
  let mascotMood = 'happy';
  let dialogueText = level.judgment ? t('stage.quizPromptInit') : level.prompt;

  root.innerHTML = `
    <div class="page-shell stage-page">
      <header class="top-bar card-soft">
        <div class="top-bar-left">
          <button class="btn btn-ghost" id="btn-to-map">${t('nav.levelMap')}</button>
          <div class="stage-crumb">
            <span class="chapter-pill" style="background:${chapter.color}1a;color:${chapter.color}">
              ${chapter.icon} ${t('stage.chapterPill', { num: chapter.number })}
            </span>
            <h2 class="top-title">${level.code} ${level.title}</h2>
            <span class="mini-tag amber">${level.tag}</span>
          </div>
        </div>
        <div class="top-bar-right">
          ${prevLevel ? `<button class="btn btn-ghost btn-sm" id="btn-prev-lvl">${t('nav.prev')}</button>` : ''}
          ${
            nextLevel && isLevelUnlocked(store, nextLevel.id)
              ? `<button class="btn btn-ghost btn-sm" id="btn-next-lvl-top">${t('nav.next')}</button>`
              : ''
          }
        </div>
      </header>

      <div class="stage-layout">
        <div class="board-column">
          <div class="board-lock-banner card-soft hidden" id="board-lock-banner">
            <span>${t('stage.lockBanner')}</span>
            <button class="btn btn-ghost btn-sm" id="btn-skip-judgment">${t('stage.skipQuiz')}</button>
          </div>
          <div class="board-frame card-soft">
            <div class="board-mount" id="puzzle-board-mount"></div>
          </div>
          <div class="board-toolbar card-soft">
            <label class="toggle-chip compact">
              <input type="checkbox" id="chk-liberties" ${showLiberties ? 'checked' : ''} />
              <span>${t('stage.showLib')}</span>
            </label>
            <label class="toggle-chip compact">
              <input type="checkbox" id="chk-faces" ${store.prefs.cuteFaces ? 'checked' : ''} />
              <span>${t('stage.cuteFaces')}</span>
            </label>
            <label class="toggle-chip compact">
              <input type="checkbox" id="chk-coords" ${store.prefs.showCoords ? 'checked' : ''} />
              <span>${t('stage.coords')}</span>
            </label>
            <button class="btn btn-ghost btn-sm" id="btn-reset-lvl">${t('stage.reset')}</button>
          </div>
        </div>

        <aside class="coach-column">
          <div class="coach-card card-soft">
            <div class="coach-header">
              <div id="mascot-slot">${renderMascotSVG(mascotMood, 78)}</div>
              <div class="coach-meta">
                <span class="coach-name">${t('stage.coachName')}</span>
                <span class="difficulty-stars">${t('stage.difficulty')}${'★'.repeat(level.difficulty)}${'☆'.repeat(5 - level.difficulty)}</span>
              </div>
            </div>
            <div class="speech-bubble" id="dialogue-bubble">${dialogueText}</div>
          </div>

          <div id="judgment-slot"></div>

          <div class="task-card card-soft">
            <div class="task-label">${t('stage.goal')}</div>
            <p class="task-prompt">${level.prompt}</p>
          </div>

          <div class="hint-card card-soft" id="hint-card">
            <div class="hint-actions">
              <button class="btn btn-amber" id="btn-hint">${t('stage.hintBtn')}</button>
            </div>
            <div class="hint-box hidden" id="hint-box"></div>
          </div>

          <div class="victory-card card-soft hidden" id="victory-card">
            <div class="victory-banner">
              <div class="victory-stars" id="victory-stars">⭐⭐⭐</div>
              <h3>${t('stage.winTitle')}</h3>
            </div>
            <div class="lesson-box">
              <div class="lesson-title">${t('stage.lessonTitle')}</div>
              <p id="lesson-text">${level.lesson}</p>
            </div>
            <div class="victory-actions">
              ${
                nextLevel
                  ? `<button class="btn btn-primary btn-lg" id="btn-go-next">${t('stage.nextLevel', { code: nextLevel.code, title: nextLevel.title })}</button>`
                  : `<button class="btn btn-primary btn-lg" id="btn-finish-all">${t('stage.finishAll')}</button>`
              }
              <button class="btn btn-ghost" id="btn-replay-lvl">${t('stage.playAgain')}</button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  `;

  const boardMount = root.querySelector('#puzzle-board-mount');
  const boardLockBanner = root.querySelector('#board-lock-banner');
  const btnSkipJudgment = root.querySelector('#btn-skip-judgment');
  const mascotSlot = root.querySelector('#mascot-slot');
  const dialogueBubble = root.querySelector('#dialogue-bubble');
  const judgmentSlot = root.querySelector('#judgment-slot');
  const hintCard = root.querySelector('#hint-card');
  const hintBox = root.querySelector('#hint-box');
  const btnHint = root.querySelector('#btn-hint');
  const victoryCard = root.querySelector('#victory-card');
  const victoryStars = root.querySelector('#victory-stars');

  const boardView = new GoBoardView(boardMount, {
    onIntersectionClick: (x, y) => handleBoardClick(x, y),
  });

  boardMount.addEventListener('click', () => {
    if (session.status === 'judgment') {
      sound.playWrong();
      setCoach('think', t('stage.quizBlockedClick'));
      const card = judgmentSlot.querySelector('.judgment-card');
      if (card) {
        card.classList.remove('pulse-attention');
        void card.offsetWidth;
        card.classList.add('pulse-attention');
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  });

  btnSkipJudgment.addEventListener('click', () => {
    if (session.skipJudgment()) {
      sound.playClick();
      setCoach('happy', t('stage.quizSkipped'));
      renderJudgmentCard();
      redrawBoard();
    }
  });

  function setCoach(mood, text) {
    mascotMood = mood;
    dialogueText = text;
    mascotSlot.innerHTML = renderMascotSVG(mood, 78);
    dialogueBubble.textContent = text;
    dialogueBubble.classList.remove('pop-in');
    void dialogueBubble.offsetWidth;
    dialogueBubble.classList.add('pop-in');
  }

  function renderJudgmentCard() {
    boardLockBanner.classList.toggle('hidden', session.status !== 'judgment');
    if (!level.judgment) {
      judgmentSlot.innerHTML = '';
      return;
    }
    if (session.judgmentAnswered) {
      judgmentSlot.innerHTML = `
        <div class="judgment-card done card-soft">
          <div class="judgment-header">${t('stage.quizDoneHeader')}</div>
          <p class="judgment-done-note">${t('stage.quizDoneNote')}</p>
        </div>
      `;
      return;
    }

    const q = level.judgment;
    const optsHtml = q.options
      .map(
        (opt, i) => `
          <button class="judgment-opt" data-idx="${i}">
            <span class="opt-letter">${String.fromCharCode(65 + i)}</span>
            <span class="opt-text">${opt}</span>
          </button>
        `
      )
      .join('');

    judgmentSlot.innerHTML = `
      <div class="judgment-card card-soft">
        <div class="judgment-header">${t('stage.quizStep1')}</div>
        <p class="judgment-question">${q.question}</p>
        <div class="judgment-options">${optsHtml}</div>
      </div>
    `;

    judgmentSlot.querySelectorAll('.judgment-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        const res = session.answerJudgment(idx);
        if (res.correct) {
          sound.playCapture(2);
          setCoach('cheer', res.feedback);
          renderJudgmentCard();
          redrawBoard();
        } else {
          sound.playWrong();
          btn.classList.add('opt-wrong');
          setCoach('oops', res.feedback);
        }
      });
    });
  }

  function redrawBoard() {
    boardView.render({
      board: session.board,
      turn: session.playerColor,
      lastMove: session.lastMove,
      koKey: session.koKey,
      showLiberties,
      cuteFaces: store.prefs.cuteFaces,
      showCoords: store.prefs.showCoords,
      hintTargets,
      interactive: session.status === 'playing' && !isWaitingReply,
      scoringMode: false,
      territoryMap: null,
      deadStones: null,
    });
  }

  function showVictory(stars, message) {
    sound.playSuccess();
    recordLevelWin(store, level.id, stars);
    setCoach('cheer', message);
    hintCard.classList.add('hidden');
    victoryCard.classList.remove('hidden');
    victoryStars.textContent = renderStarsText(stars);
    hintTargets = [];
    redrawBoard();
  }

  function handleBoardClick(x, y) {
    if (isWaitingReply) return;

    const res = session.tryMove(x, y);

    if (res.outcome === 'blocked_judgment') {
      sound.playWrong();
      setCoach('think', res.message);
      return;
    }

    if (res.outcome === 'already_solved') return;

    if (res.outcome === 'illegal' || res.outcome === 'wrong') {
      sound.playWrong();
      boardView.flashWrong(x, y);
      setCoach('oops', res.message);
      return;
    }

    hintStep = 0;
    hintTargets = [];
    hintBox.classList.add('hidden');
    btnHint.textContent = t('stage.hintBtn');

    if (res.captured && res.captured.length > 0) {
      sound.playCapture(res.captured.length);
      boardView.triggerCaptures(res.captured);
    } else {
      sound.playPlace();
    }

    if (res.outcome === 'solved') {
      showVictory(res.stars, res.message);
      return;
    }

    if (res.outcome === 'continue' && res.pendingReply) {
      isWaitingReply = true;
      setCoach('happy', res.playerFeedback);
      redrawBoard();

      setTimeout(() => {
        const replyOutcome = session.commitReply(res.pendingReply);
        isWaitingReply = false;
        if (res.pendingReply.captured && res.pendingReply.captured.length > 0) {
          sound.playCapture(res.pendingReply.captured.length);
          boardView.triggerCaptures(res.pendingReply.captured);
        } else {
          sound.playPlace();
        }
        if (replyOutcome.solved) {
          showVictory(replyOutcome.stars, replyOutcome.message);
        } else {
          setCoach('think', res.pendingReply.replyMessage);
          redrawBoard();
        }
      }, 540);
      return;
    }

    redrawBoard();
  }

  root.querySelector('#btn-to-map').addEventListener('click', () => {
    sound.playClick();
    navigate('adventure', { view: 'map' });
  });

  if (prevLevel) {
    root.querySelector('#btn-prev-lvl').addEventListener('click', () => {
      sound.playClick();
      navigate('adventure', { view: 'stage', levelId: prevLevel.id });
    });
  }

  const topNextBtn = root.querySelector('#btn-next-lvl-top');
  if (topNextBtn && nextLevel) {
    topNextBtn.addEventListener('click', () => {
      sound.playClick();
      navigate('adventure', { view: 'stage', levelId: nextLevel.id });
    });
  }

  root.querySelector('#chk-liberties').addEventListener('change', (e) => {
    showLiberties = e.target.checked;
    sound.playClick();
    redrawBoard();
  });

  root.querySelector('#chk-faces').addEventListener('change', (e) => {
    store.prefs.cuteFaces = e.target.checked;
    saveStore(store);
    sound.playClick();
    redrawBoard();
  });

  root.querySelector('#chk-coords').addEventListener('change', (e) => {
    store.prefs.showCoords = e.target.checked;
    saveStore(store);
    sound.playClick();
    redrawBoard();
  });

  const resetCurrentLevel = () => {
    sound.playClick();
    isWaitingReply = false;
    session.reset();
    hintStep = 0;
    hintTargets = [];
    hintBox.classList.add('hidden');
    hintCard.classList.remove('hidden');
    victoryCard.classList.add('hidden');
    btnHint.textContent = t('stage.hintBtn');
    setCoach('happy', level.judgment ? t('stage.quizPromptInit') : level.prompt);
    renderJudgmentCard();
    redrawBoard();
  };

  root.querySelector('#btn-reset-lvl').addEventListener('click', resetCurrentLevel);
  root.querySelector('#btn-replay-lvl').addEventListener('click', resetCurrentLevel);

  btnHint.addEventListener('click', () => {
    if (session.status === 'judgment') {
      sound.playHint();
      setCoach('think', t('stage.hintQuizTip'));
      return;
    }
    if (session.status !== 'playing' || isWaitingReply) return;
    sound.playHint();
    hintStep = Math.min(2, hintStep + 1);
    const h = session.getHint(hintStep);
    hintBox.textContent = h.text;
    hintBox.classList.remove('hidden');
    setCoach('think', h.text);
    if (hintStep >= 2) {
      hintTargets = h.targets;
      btnHint.textContent = t('stage.hintDoneBtn');
      redrawBoard();
    } else {
      btnHint.textContent = t('stage.hintMoreBtn');
    }
  });

  const goNextBtn = root.querySelector('#btn-go-next');
  if (goNextBtn && nextLevel) {
    goNextBtn.addEventListener('click', () => {
      sound.playClick();
      navigate('adventure', { view: 'stage', levelId: nextLevel.id });
    });
  }

  const finishAllBtn = root.querySelector('#btn-finish-all');
  if (finishAllBtn) {
    finishAllBtn.addEventListener('click', () => {
      sound.playClick();
      navigate('adventure', { view: 'map' });
    });
  }

  renderJudgmentCard();
  redrawBoard();
}
