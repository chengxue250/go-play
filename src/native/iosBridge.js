/**
 * Native iOS / Capacitor Bridge (Zero-bundler safe via window.Capacitor.Plugins)
 *
 * Provides native Haptic feedback, StatusBar styling, and SplashScreen hide
 * when running inside the Capacitor iOS WKWebView, with graceful no-ops on web.
 */

function getCap() {
  if (typeof window === 'undefined') return null;
  return window.Capacitor || null;
}

export function isNativeIos() {
  const cap = getCap();
  if (!cap) return false;
  try {
    return Boolean(cap.isNativePlatform?.() && cap.getPlatform?.() === 'ios');
  } catch {
    return false;
  }
}

export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  try {
    return (
      isNativeIos() ||
      window.matchMedia?.('(pointer: coarse)')?.matches ||
      navigator.maxTouchPoints > 0
    );
  } catch {
    return false;
  }
}

function getPlugins() {
  return getCap()?.Plugins || null;
}

export async function initNativeIos() {
  const plugins = getPlugins();
  if (!plugins) return;

  try {
    if (plugins.StatusBar) {
      // Dark text/icons on our warm cream (#FFF8EC) background
      await plugins.StatusBar.setStyle({ style: 'LIGHT' });
    }
  } catch {
    // Ignore if unavailable
  }

  try {
    if (plugins.SplashScreen) {
      await plugins.SplashScreen.hide({ fadeOutDuration: 260 });
    }
  } catch {
    // Ignore if unavailable
  }
}

export const haptics = {
  place() {
    try {
      getPlugins()?.Haptics?.impact?.({ style: 'LIGHT' });
    } catch {}
  },
  capture(count = 1) {
    try {
      const style = count >= 3 ? 'HEAVY' : 'MEDIUM';
      getPlugins()?.Haptics?.impact?.({ style });
    } catch {}
  },
  success() {
    try {
      getPlugins()?.Haptics?.notification?.({ type: 'SUCCESS' });
    } catch {}
  },
  warning() {
    try {
      getPlugins()?.Haptics?.notification?.({ type: 'WARNING' });
    } catch {}
  },
  select() {
    try {
      getPlugins()?.Haptics?.selectionChanged?.();
    } catch {}
  },
};
