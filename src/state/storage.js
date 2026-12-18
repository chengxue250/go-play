/**
 * Persistent progress and preferences storage
 */

import { LEVELS } from '../puzzles/levels.js';

const STORAGE_KEY = 'kids_go_adventure_v1';

const DEFAULT_STATE = {
  prefsVersion: 2,
  stars: {}, // { [levelId]: 1 | 2 | 3 }
  prefs: {
    sound: true,
    cuteFaces: false,
    showCoords: false,
    freeUnlock: false,
  },
  vsSettings: {
    opponentType: 'pvp', // 'pvp' | 'ai'
    aiEngine: 'katago', // 'katago' | 'fast'
    aiDifficulty: 'medium', // 'easy' | 'medium' | 'hard'
    humanColor: 1, // 1 = BLACK, 2 = WHITE
    size: 9,
    mode: 'standard', // 'standard' | 'capture'
    captureGoal: 3,
    komi: 5.5,
    blackName: '黑方小棋手',
    whiteName: '白方小棋手',
    blackAvatar: '🐼',
    whiteAvatar: '🦊',
    showLiberties: true,
  },
};

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return deepClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    const state = {
      prefsVersion: parsed.prefsVersion || 1,
      stars: { ...(parsed.stars || {}) },
      prefs: { ...DEFAULT_STATE.prefs, ...(parsed.prefs || {}) },
      vsSettings: { ...DEFAULT_STATE.vsSettings, ...(parsed.vsSettings || {}) },
    };
    if (state.prefsVersion < 2) {
      state.prefs.cuteFaces = false;
      state.prefsVersion = 2;
      saveStore(state);
    }
    return state;
  } catch {
    return deepClone(DEFAULT_STATE);
  }
}

export function saveStore(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordLevelWin(state, levelId, starsEarned) {
  const prev = state.stars[levelId] || 0;
  if (starsEarned > prev) {
    state.stars[levelId] = starsEarned;
    saveStore(state);
  }
}

export function isLevelUnlocked(state, levelId) {
  if (state.prefs.freeUnlock) return true;
  const idx = LEVELS.findIndex((l) => l.id === levelId);
  if (idx <= 0) return true;
  const prevId = LEVELS[idx - 1].id;
  return Boolean(state.stars[prevId]);
}

export function getNextPlayableLevelId(state) {
  for (const lvl of LEVELS) {
    if (!state.stars[lvl.id]) return lvl.id;
  }
  return LEVELS[LEVELS.length - 1].id;
}

export function getProgressSummary(state) {
  const totalLevels = LEVELS.length;
  const maxStars = totalLevels * 3;
  let completed = 0;
  let totalStars = 0;
  for (const lvl of LEVELS) {
    const s = state.stars[lvl.id] || 0;
    if (s > 0) completed++;
    totalStars += s;
  }

  let rank = { title: '萌新小棋童', badge: '🌱' };
  if (completed >= 24) rank = { title: '围棋小冠军', badge: '👑' };
  else if (completed >= 18) rank = { title: '死活小大师', badge: '🏆' };
  else if (completed >= 12) rank = { title: '破眼小神童', badge: '🌟' };
  else if (completed >= 5) rank = { title: '吃子小能手', badge: '⚡' };

  return { completed, totalLevels, totalStars, maxStars, rank };
}
