/**
 * Main-thread singleton client for the local KataGo WASM/WebGPU Web Worker
 * Supports Standard (b10c128) & Pro (b15c192) hot-swap, download progress,
 * live MCTS thinking progress, early-stop ("Move Now"), and background pondering.
 */

class KataGoClient {
  constructor() {
    this.worker = null;
    this.nextId = 1;
    this.pending = new Map();
    this.status = {
      state: 'idle',
      backend: null,
      modelTier: 'standard',
      modelName: 'kata1-b10c128',
      proCached: false,
      downloadPct: 0,
      downloadedMB: 0,
      totalMB: 20.0,
      message: '',
    };
    this.listeners = new Set();
    this.progressListeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  subscribeProgress(fn) {
    this.progressListeners.add(fn);
    return () => this.progressListeners.delete(fn);
  }

  emitStatus(next) {
    this.status = { ...this.status, ...next };
    for (const fn of this.listeners) {
      try {
        fn(this.status);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  emitProgress(prog) {
    for (const fn of this.progressListeners) {
      try {
        fn(prog);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  ensureWorker() {
    if (this.worker) return this.worker;
    const url = new URL('./katagoWorker.js', import.meta.url);
    this.worker = new Worker(url, { type: 'module' });
    this.worker.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'status') {
        this.emitStatus({
          state: msg.status,
          backend: msg.backend ?? this.status.backend,
          modelTier: msg.modelTier ?? this.status.modelTier,
          modelName: msg.modelName ?? this.status.modelName,
          proCached: msg.proCached ?? this.status.proCached,
          downloadPct: msg.downloadPct ?? (msg.status === 'ready' ? 100 : this.status.downloadPct),
          downloadedMB: msg.downloadedMB ?? this.status.downloadedMB,
          totalMB: msg.totalMB ?? this.status.totalMB,
          loadMs: msg.loadMs ?? this.status.loadMs,
          message: msg.message || '',
        });
        return;
      }
      if (msg.type === 'progress') {
        this.emitProgress(msg);
        return;
      }
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.type === 'error') {
        entry.reject(new Error(msg.error || 'KataGo worker error'));
      } else {
        entry.resolve(msg.data);
      }
    });
    this.worker.addEventListener('error', (err) => {
      this.emitStatus({ state: 'error', message: err.message || 'Worker failed to start' });
      for (const [, entry] of this.pending) {
        entry.reject(new Error(err.message || 'Worker failed to start'));
      }
      this.pending.clear();
    });
    return this.worker;
  }

  resetWorkerOnTimeout(reason) {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.emitStatus({ state: 'idle', message: reason });
    for (const [, entry] of this.pending) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    this.pending.clear();
  }

  request(type, payload = {}, timeoutMs = 0) {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      let timer = null;
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (!this.pending.has(id)) return;
          this.resetWorkerOnTimeout(`KataGo worker watchdog timeout (${Math.round(timeoutMs / 1000)}s)`);
        }, timeoutMs);
      }
      this.pending.set(id, {
        resolve: (val) => {
          if (timer) clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          if (timer) clearTimeout(timer);
          reject(err);
        },
        timer,
      });
      worker.postMessage({ type, id, ...payload });
    });
  }

  serializeGame(game) {
    const prevSnap = game.history.length >= 1 ? game.history[game.history.length - 1] : null;
    const prevPrevSnap = game.history.length >= 2 ? game.history[game.history.length - 2] : null;
    return {
      board: game.board,
      turn: game.turn,
      komi: game.komi,
      koKey: game.koKey,
      koLoc: game.koLoc,
      moveHistory: game.moveHistory ? game.moveHistory.slice(-6) : [],
      consecutivePasses: game.consecutivePasses,
      prevBoard: prevSnap ? prevSnap.board : null,
      prevPrevBoard: prevPrevSnap ? prevPrevSnap.board : null,
      mode: game.mode,
      captureGoal: game.captureGoal,
      captures: { ...game.captures },
    };
  }

  async checkCache() {
    const res = await this.request('checkCache');
    this.emitStatus({
      proCached: Boolean(res.proCached),
      modelTier: res.modelTier ?? this.status.modelTier,
      modelName: res.modelName ?? this.status.modelName,
    });
    return res;
  }

  async init(modelTier = 'standard') {
    if (this.status.state === 'ready' && this.status.modelTier === modelTier) {
      return this.status;
    }
    return this.request('init', { modelTier });
  }

  async switchModel(modelTier) {
    return this.request('switchModel', { modelTier });
  }

  async clearProCache() {
    return this.request('clearProCache');
  }

  stopThinking() {
    if (this.worker) {
      this.worker.postMessage({ type: 'stopThinking' });
    }
  }

  stopPonder() {
    if (this.worker) {
      this.worker.postMessage({ type: 'stopPonder' });
    }
  }

  resetSearch() {
    if (this.worker) {
      this.worker.postMessage({ type: 'resetSearch' });
    }
  }

  async selectMove(game, difficulty = 'medium', options = {}) {
    const budgetMap = { fast: 1500, balanced: 3500, deep: 7000, extreme: 12000 };
    const budgetMs = budgetMap[options.timeBudget || 'balanced'] || 3500;
    const isColdStart = this.status.state !== 'ready';
    const timeoutMs = (isColdStart ? 45000 : 20000) + budgetMs;
    return this.request(
      'selectMove',
      {
        gameState: this.serializeGame(game),
        difficulty,
        timeBudget: options.timeBudget || 'balanced',
        modelTier: options.modelTier || this.status.modelTier || 'standard',
        enablePonder: options.enablePonder !== false,
      },
      timeoutMs
    );
  }

  async analyze(game, visits = 1, modelTier = null) {
    return this.request('analyze', {
      gameState: this.serializeGame(game),
      visits,
      modelTier: modelTier || this.status.modelTier || 'standard',
    });
  }
}

export const katagoClient = new KataGoClient();
