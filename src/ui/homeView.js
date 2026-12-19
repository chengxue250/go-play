/**
 * Home Landing Screen (Universal Bilingual zh-Hans / en)
 */

import { renderMascotSVG } from './mascot.js';
import { getProgressSummary, getNextPlayableLevelId, saveStore } from '../state/storage.js';
import { sound } from '../audio/sound.js';
import { t, getLang, setLangPreference } from '../i18n/i18n.js';

export function renderHomeView(root, ctx) {
  const { store, navigate } = ctx;
  const summary = getProgressSummary(store);
  const pct = Math.round((summary.completed / summary.totalLevels) * 100);
  const nextId = getNextPlayableLevelId(store);
  const activeLang = getLang();

  root.innerHTML = `
    <div class="home-shell">
      <header class="home-hero card-soft">
        <div class="hero-left">
          <div class="hero-mascot-wrap">
            ${renderMascotSVG('happy', 104)}
          </div>
          <div class="hero-copy">
            <div class="pill-row">
              <span class="rank-pill">${summary.rank.badge} ${summary.rank.title}</span>
              <span class="star-pill">⭐ ${summary.totalStars} / ${summary.maxStars}</span>
              <div class="lang-switch" role="group" aria-label="Language">
                <button class="lang-btn ${activeLang === 'zh' ? 'active' : ''}" data-lang="zh">中文</button>
                <button class="lang-btn ${activeLang === 'en' ? 'active' : ''}" data-lang="en">EN</button>
              </div>
            </div>
            <h1 class="app-title">${t('app.title')}</h1>
            <p class="hero-sub">${t('app.heroSub')}</p>
            <div class="progress-wrap">
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%"></div>
              </div>
              <span class="progress-text">${t('app.questProgress', { completed: summary.completed, total: summary.totalLevels, pct })}</span>
            </div>
          </div>
        </div>
      </header>

      <section class="mode-grid">
        <article class="mode-card mode-adventure">
          <div class="mode-icon-badge">🗺️</div>
          <div class="mode-body">
            <div class="mode-tags">
              <span class="mini-tag green">${t('home.tag.chapters')}</span>
              <span class="mini-tag amber">${t('home.tag.levels')}</span>
              <span class="mini-tag purple">${t('home.tag.quiz')}</span>
            </div>
            <h2>${t('home.quest.title')}</h2>
            <p>${t('home.quest.desc')}</p>
            <div class="mode-actions">
              <button class="btn btn-primary btn-lg" id="btn-continue-adventure">
                ${summary.completed === 0 ? t('home.quest.start') : t('home.quest.continue', { id: nextId })}
              </button>
              <button class="btn btn-ghost" id="btn-open-map">${t('home.quest.map')}</button>
            </div>
          </div>
        </article>

        <article class="mode-card mode-vs">
          <div class="mode-icon-badge">⚔️</div>
          <div class="mode-body">
            <div class="mode-tags">
              <span class="mini-tag blue">${t('home.vs.tag.board')}</span>
              <span class="mini-tag purple">${t('home.vs.tag.ai')}</span>
              <span class="mini-tag coral">${t('home.vs.tag.capture')}</span>
              <span class="mini-tag green">${t('home.vs.tag.analysis')}</span>
            </div>
            <h2>${t('home.vs.title')}</h2>
            <p>${t('home.vs.desc')}</p>
            <div class="mode-actions">
              <button class="btn btn-secondary btn-lg" id="btn-start-vs">
                ${t('home.vs.pvp')}
              </button>
              <button class="btn btn-amber btn-lg" id="btn-start-ai">
                ${t('home.vs.ai')}
              </button>
            </div>
          </div>
        </article>
      </section>

      <footer class="home-prefs card-soft">
        <span class="prefs-label">${t('app.prefsLabel')}</span>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-sound" ${store.prefs.sound ? 'checked' : ''} />
          <span>${t('pref.sound')}</span>
        </label>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-faces" ${store.prefs.cuteFaces ? 'checked' : ''} />
          <span>${t('pref.faces')}</span>
        </label>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-coords" ${store.prefs.showCoords ? 'checked' : ''} />
          <span>${t('pref.coords')}</span>
        </label>
      </footer>
    </div>
  `;

  root.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextLang = btn.dataset.lang;
      if (nextLang === activeLang) return;
      store.prefs.lang = nextLang;
      setLangPreference(nextLang);
      saveStore(store);
      sound.playClick();
      renderHomeView(root, ctx);
    });
  });

  root.querySelector('#btn-continue-adventure').addEventListener('click', () => {
    sound.playClick();
    navigate('adventure', { view: 'stage', levelId: nextId });
  });

  root.querySelector('#btn-open-map').addEventListener('click', () => {
    sound.playClick();
    navigate('adventure', { view: 'map' });
  });

  root.querySelector('#btn-start-vs').addEventListener('click', () => {
    sound.playClick();
    navigate('vs', { opponentType: 'pvp' });
  });

  root.querySelector('#btn-start-ai').addEventListener('click', () => {
    sound.playClick();
    navigate('vs', { opponentType: 'ai' });
  });

  const bindPref = (id, key) => {
    root.querySelector(id).addEventListener('change', (e) => {
      store.prefs[key] = e.target.checked;
      if (key === 'sound') sound.setEnabled(e.target.checked);
      saveStore(store);
      sound.playClick();
    });
  };
  bindPref('#pref-sound', 'sound');
  bindPref('#pref-faces', 'cuteFaces');
  bindPref('#pref-coords', 'showCoords');
}
