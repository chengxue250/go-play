/**
 * Main-thread singleton client for the local KataGo WASM/WebGPU Web Worker
 */

class KataGoClient {
  constructor() {
    this.worker = null;
    this.nextId = 1;
    this.pending = new Map();
    this.status = { state: 'idle', backend: null, modelName: 'kata1-b10c128', message: '' };
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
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
          modelName: msg.modelName ?? this.status.modelName,
          loadMs: msg.loadMs ?? this.status.loadMs,
          message: msg.message || '',
        });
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

  request(type, payload = {}) {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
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

  async init() {
    if (this.status.state === 'ready') return this.status;
    return this.request('init');
  }

  async selectMove(game, difficulty = 'medium') {
    return this.request('selectMove', {
      gameState: this.serializeGame(game),
      difficulty,
    });
  }

  async analyze(game, visits = 1) {
    return this.request('analyze', {
      gameState: this.serializeGame(game),
      visits,
    });
  }
}

export const katagoClient = new KataGoClient();
