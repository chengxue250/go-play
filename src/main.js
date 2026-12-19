/**
 * Kids Go Adventure (小棋童围棋乐园) - Entry Point
 */

import { loadStore } from './state/storage.js';
import { sound } from './audio/sound.js';
import { initNativeIos } from './native/iosBridge.js';
import { setLangPreference } from './i18n/i18n.js';
import { renderHomeView } from './ui/homeView.js';
import { renderAdventureView } from './ui/adventureView.js';
import { renderVsView } from './ui/vsView.js';

const store = loadStore();
setLangPreference(store.prefs.lang || 'auto');
sound.setEnabled(store.prefs.sound);
initNativeIos();

const appRoot = document.getElementById('app');
let cleanupCurrentView = null;

function navigate(route, params = {}) {
  if (typeof cleanupCurrentView === 'function') {
    cleanupCurrentView();
    cleanupCurrentView = null;
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
  const ctx = { store, navigate };

  if (route === 'adventure') {
    cleanupCurrentView = renderAdventureView(appRoot, ctx, params) || null;
  } else if (route === 'vs') {
    cleanupCurrentView = renderVsView(appRoot, ctx, params) || null;
  } else {
    cleanupCurrentView = renderHomeView(appRoot, ctx, params) || null;
  }
}

navigate('home');
