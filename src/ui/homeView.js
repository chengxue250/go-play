/**
 * Home Landing Screen (English Edition)
 */

import { renderMascotSVG } from './mascot.js';
import { getProgressSummary, getNextPlayableLevelId, saveStore } from '../state/storage.js';
import { sound } from '../audio/sound.js';

export function renderHomeView(root, ctx) {
  const { store, navigate } = ctx;
  const summary = getProgressSummary(store);
  const pct = Math.round((summary.completed / summary.totalLevels) * 100);
  const nextId = getNextPlayableLevelId(store);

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
            </div>
            <h1 class="app-title">Kids Go Adventure</h1>
            <p class="hero-sub">Learn Go step by step with Panda Coach TuanTuan — from counting liberties and classic captures to Life &amp; Death puzzles, then play 2-Player or local KataGo AI right in your browser!</p>
            <div class="progress-wrap">
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%"></div>
              </div>
              <span class="progress-text">Quest Progress: ${summary.completed} / ${summary.totalLevels} Levels (${pct}%)</span>
            </div>
          </div>
        </div>
      </header>

      <section class="mode-grid">
        <article class="mode-card mode-adventure">
          <div class="mode-icon-badge">🗺️</div>
          <div class="mode-body">
            <div class="mode-tags">
              <span class="mini-tag green">5 Chapters</span>
              <span class="mini-tag amber">24 Handcrafted Levels</span>
              <span class="mini-tag purple">Quiz + Board Play</span>
            </div>
            <h2>Go Quest Adventure</h2>
            <p>Step-by-step quests covering Liberties, Double Atari, Ladder, Door, Net, Snapback, True &amp; False Eyes, and classic Life &amp; Death shapes (Straight 3, Square 4, Bulky 5, Crossed 5)!</p>
            <div class="mode-actions">
              <button class="btn btn-primary btn-lg" id="btn-continue-adventure">
                ${summary.completed === 0 ? '🚀 Start Level 1-1' : `🚀 Continue (Level ${nextId})`}
              </button>
              <button class="btn btn-ghost" id="btn-open-map">View All Levels</button>
            </div>
          </div>
        </article>

        <article class="mode-card mode-vs">
          <div class="mode-icon-badge">⚔️</div>
          <div class="mode-body">
            <div class="mode-tags">
              <span class="mini-tag blue">9 / 13 / 19 Board</span>
              <span class="mini-tag purple">Local KataGo AI</span>
              <span class="mini-tag coral">Capture Go</span>
              <span class="mini-tag green">Winrate &amp; Analysis</span>
            </div>
            <h2>2-Player &amp; KataGo AI Arena</h2>
            <p>Play side-by-side with family or challenge the open-source <strong>KataGo Neural Network AI</strong> running 100% locally in your browser (3 kid-friendly levels, live winrate &amp; territory analysis)!</p>
            <div class="mode-actions">
              <button class="btn btn-secondary btn-lg" id="btn-start-vs">
                👥 2-Player Match
              </button>
              <button class="btn btn-amber btn-lg" id="btn-start-ai">
                🧠 Play KataGo AI
              </button>
            </div>
          </div>
        </article>
      </section>

      <footer class="home-prefs card-soft">
        <span class="prefs-label">Kid-Friendly Preferences:</span>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-sound" ${store.prefs.sound ? 'checked' : ''} />
          <span>🔊 Sound Effects</span>
        </label>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-faces" ${store.prefs.cuteFaces ? 'checked' : ''} />
          <span>😊 Cute Stone Faces (Worried in Atari!)</span>
        </label>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-coords" ${store.prefs.showCoords ? 'checked' : ''} />
          <span>🔢 Board Coordinates</span>
        </label>
      </footer>
    </div>
  `;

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
