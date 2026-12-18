/**
 * Home Landing Screen (首页)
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
            <h1 class="app-title">小棋童围棋乐园</h1>
            <p class="hero-sub">跟着小熊猫棋师「团团」，从数气吃子、真假眼到经典死活闯关，还能挑战 AI 团团或和爸爸妈妈、小伙伴同屏双人对弈！</p>
            <div class="progress-wrap">
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%"></div>
              </div>
              <span class="progress-text">闯关进度：${summary.completed} / ${summary.totalLevels} 关 (${pct}%)</span>
            </div>
          </div>
        </div>
      </header>

      <section class="mode-grid">
        <article class="mode-card mode-adventure">
          <div class="mode-icon-badge">🗺️</div>
          <div class="mode-body">
            <div class="mode-tags">
              <span class="mini-tag green">5大章节</span>
              <span class="mini-tag amber">24道精选关</span>
              <span class="mini-tag purple">判断 + 实战</span>
            </div>
            <h2>围棋闯关大冒险</h2>
            <p>一步步学会「气」与提子、双打吃/征吃/门吃/枷吃/倒扑，再循序渐进挑战真假眼做活与直三、方四、刀把五、梅花五死活判断！</p>
            <div class="mode-actions">
              <button class="btn btn-primary btn-lg" id="btn-continue-adventure">
                ${summary.completed === 0 ? '🚀 开始第 1 关' : `🚀 继续挑战（第 ${nextId} 关）`}
              </button>
              <button class="btn btn-ghost" id="btn-open-map">查看全部关卡</button>
            </div>
          </div>
        </article>

        <article class="mode-card mode-vs">
          <div class="mode-icon-badge">⚔️</div>
          <div class="mode-body">
            <div class="mode-tags">
              <span class="mini-tag blue">9 / 13 / 19 路</span>
              <span class="mini-tag purple">本地 KataGo AI</span>
              <span class="mini-tag coral">吃子大赛</span>
              <span class="mini-tag green">胜率与领地分析</span>
            </div>
            <h2>双人 & 人机对弈</h2>
            <p>支持亲子/好友同屏下棋，更内置纯浏览器本地运行的开源 <strong>KataGo 神经网络 AI</strong>（启蒙/进阶/高手三档 + 实时胜率与选点分析），零费用离线畅玩！</p>
            <div class="mode-actions">
              <button class="btn btn-secondary btn-lg" id="btn-start-vs">
                👥 双人对弈
              </button>
              <button class="btn btn-amber btn-lg" id="btn-start-ai">
                🧠 挑战 KataGo 人机
              </button>
            </div>
          </div>
        </article>
      </section>

      <footer class="home-prefs card-soft">
        <span class="prefs-label">小棋童贴心设置：</span>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-sound" ${store.prefs.sound ? 'checked' : ''} />
          <span>🔊 落子音效</span>
        </label>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-faces" ${store.prefs.cuteFaces ? 'checked' : ''} />
          <span>😊 萌棋表情（叫吃会变紧张脸）</span>
        </label>
        <label class="toggle-chip">
          <input type="checkbox" id="pref-coords" ${store.prefs.showCoords ? 'checked' : ''} />
          <span>🔢 显示棋盘坐标</span>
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
