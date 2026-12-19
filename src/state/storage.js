/**
 * Persistent progress and preferences storage (English Edition)
 */

import { LEVELS } from '../puzzles/levels.js';
import { t } from '../i18n/i18n.js';

const STORAGE_KEY = 'kids_go_adventure_universal_v1';

const DEFAULT_STATE = {
  prefsVersion: 2,
  stars: {}, // { [levelId]: 1 | 2 | 3 }
  prefs: {
    lang: 'auto', // 'auto' | 'zh' | 'en'
    sound: true,
    cuteFaces: false,
    showCoords: false,
    freeUnlock: false,
  },
  vsSettings: {
    opponentType: 'pvp', // 'pvp' | 'ai'
    aiEngine: 'katago', // 'katago' | 'fast'
    aiDifficulty: 'medium', // 'easy' | 'medium' | 'hard' | 'master'
    aiTimeBudget: 'balanced', // 'fast' | 'balanced' | 'deep' | 'extreme'
    aiModelTier: 'standard', // 'standard' (b10c128) | 'pro' (b15c192)
    humanColor: 1, // 1 = BLACK, 2 = WHITE
    size: 9,
    mode: 'standard', // 'standard' | 'capture'
    captureGoal: 3,
    komi: 5.5,
    blackName: '',
    whiteName: '',
    blackAvatar: '🐼',
    whiteAvatar: '🦊',
    showLiberties: true,
    confirmMove: null, // null = auto on touch for >=13x13, true = always, false = off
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

  let rank = { title: t('rank.1'), badge: '🌱' };
  if (completed >= 24) rank = { title: t('rank.5'), badge: '👑' };
  else if (completed >= 18) rank = { title: t('rank.4'), badge: '🏆' };
  else if (completed >= 12) rank = { title: t('rank.3'), badge: '🌟' };
  else if (completed >= 5) rank = { title: t('rank.2'), badge: '⚡' };

  return { completed, totalLevels, totalStars, maxStars, rank };
}
