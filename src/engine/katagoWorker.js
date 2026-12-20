/**
 * Browser ES Module Web Worker running KataGo ONNX locally via WebGPU / WASM
 *
 * Supports dual-brain hot-swap:
 * - 'standard': Built-in kata1-b10c128 (~5.8 MB, instant 100% offline)
 * - 'pro':      On-demand kata1-b15c192 (~20 MB, streamed once with progress & cached permanently offline)
 *
 * Also supports:
 * - Persistent MCTS Tree Reuse & LRU Transposition Cache
 * - Live thinking progress callbacks
 * - Instant early-stop ("Move Now")
 * - Polite background Pondering while the human thinks
 */

import * as ort from '../../node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs';
import { encodeKataGoV7, decodeKataGoOutputs } from './katagoFeatures.js';
import {
  selectMoveWithKataGo,
  analyzePositionWithKataGo,
  MctsSearchContext,
  runOneSimulation,
} from './katagoMcts.js';
import { createEmptyBoard, BLACK } from './goEngine.js';

const STANDARD_MODEL_URL = new URL('../../models/katago_b10c128_fp16.onnx', import.meta.url).href;
const PRO_MODEL_URLS = [
  'https://go.danielsgarden.work/models/katago_b15c192_fp16.onnx',
  'https://github.com/chengxue250/go-play/releases/download/models-v1/katago_b15c192_fp16.onnx',
];
const PRO_CACHE_NAME = 'kids-go-katago-models-v1';
const PRO_CACHE_KEY = 'https://kids-go-local-cache/katago_b15c192_fp16.onnx';
const PRO_IDB_NAME = 'kids-go-katago-models-idb';
const PRO_IDB_STORE = 'models';
const PRO_IDB_KEY = 'katago_b15c192_fp16';

const MODEL_META = {
  standard: {
    tier: 'standard',
    name: 'kata1-b10c128',
    approxMB: 5.8,
  },
  pro: {
    tier: 'pro',
    name: 'kata1-b15c192',
    approxMB: 20.0,
  },
};

const WASM_DIR = new URL('../../node_modules/onnxruntime-web/dist/', import.meta.url).href;
ort.env.wasm.wasmPaths = WASM_DIR;
ort.env.wasm.numThreads = 1; // Works cleanly without requiring COOP/COEP headers

let session = null;
let activeBackend = null;
let activeTier = 'standard';
let activeModelName = MODEL_META.standard.name;
let initPromise = null;
let proCached = false;

const searchCtx = new MctsSearchContext(800);
let stopRequested = false;
let busy = false;

// Background pondering & strict single-flight WebGPU serialization state
let ponderActive = false;
let ponderToken = 0;
let ponderTimer = null;
let ponderInFlight = null;
let sessionRunChain = Promise.resolve();
let opQueue = Promise.resolve();
const MAX_PONDER_VISITS = 140;

function openModelIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(PRO_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PRO_IDB_STORE)) {
        db.createObjectStore(PRO_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function idbHasProModel() {
  try {
    const db = await openModelIdb();
    try {
      return await new Promise((resolve) => {
        const tx = db.transaction(PRO_IDB_STORE, 'readonly');
        const req = tx.objectStore(PRO_IDB_STORE).count(PRO_IDB_KEY);
        req.onsuccess = () => resolve((req.result || 0) > 0);
        req.onerror = () => resolve(false);
      });
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

async function idbReadProModel() {
  try {
    const db = await openModelIdb();
    try {
      const data = await new Promise((resolve, reject) => {
        const tx = db.transaction(PRO_IDB_STORE, 'readonly');
        const req = tx.objectStore(PRO_IDB_STORE).get(PRO_IDB_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      if (!data) return null;
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      return bytes.byteLength >= 5 * 1024 * 1024 ? bytes : null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

async function idbWriteProModel(bytes) {
  const db = await openModelIdb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(PRO_IDB_STORE, 'readwrite');
      tx.objectStore(PRO_IDB_STORE).put(bytes, PRO_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function idbDeleteProModel() {
  try {
    const db = await openModelIdb();
    try {
      await new Promise((resolve) => {
        const tx = db.transaction(PRO_IDB_STORE, 'readwrite');
        tx.objectStore(PRO_IDB_STORE).delete(PRO_IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      db.close();
    }
  } catch {
    // ignore
  }
}

async function isProModelCached() {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(PRO_CACHE_NAME);
      const match = await cache.match(PRO_CACHE_KEY);
      if (match) return true;
    } catch {
      // fall through to IndexedDB (required on iOS WKWebView capacitor://localhost)
    }
  }
  return idbHasProModel();
}

async function readProModelFromCache() {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(PRO_CACHE_NAME);
      const match = await cache.match(PRO_CACHE_KEY);
      if (match) {
        const buf = await match.arrayBuffer();
        if (buf.byteLength >= 5 * 1024 * 1024) {
          return new Uint8Array(buf);
        }
      }
    } catch {
      // fall through to IndexedDB
    }
  }
  return idbReadProModel();
}

async function writeProModelToCache(bytes) {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(PRO_CACHE_NAME);
      await cache.put(
        PRO_CACHE_KEY,
        new Response(bytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Length': String(bytes.byteLength),
          },
        })
      );
      proCached = true;
      return;
    } catch (err) {
      console.warn('[KataGo Worker] Cache API unavailable, falling back to IndexedDB:', err?.message || err);
    }
  }
  try {
    await idbWriteProModel(bytes);
    proCached = true;
  } catch (err) {
    console.warn('[KataGo Worker] Failed to persist Pro model in IndexedDB:', err?.message || err);
  }
}

async function deleteProModelCache() {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(PRO_CACHE_NAME);
      await cache.delete(PRO_CACHE_KEY);
    } catch {
      // ignore
    }
  }
  await idbDeleteProModel();
  proCached = false;
}

async function fetchWithProgress(url, onProgress) {
  const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const contentLength = Number(resp.headers.get('content-length')) || 20 * 1024 * 1024;
  if (!resp.body || typeof resp.body.getReader !== 'function') {
    const buf = new Uint8Array(await resp.arrayBuffer());
    onProgress(buf.byteLength, buf.byteLength);
    return buf;
  }

  const reader = resp.body.getReader();
  const chunks = [];
  let received = 0;
  let lastEmit = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    const now = performance.now();
    if (now - lastEmit >= 120) {
      lastEmit = now;
      onProgress(received, Math.max(contentLength, received));
    }
  }
  onProgress(received, received);

  const out = new Uint8Array(received);
  let offset = 0;
  for (const ch of chunks) {
    out.set(ch, offset);
    offset += ch.byteLength;
  }
  return out;
}

async function loadModelBytes(tier) {
  if (tier === 'standard') {
    self.postMessage({
      type: 'status',
      status: 'loading',
      modelTier: 'standard',
      modelName: MODEL_META.standard.name,
      proCached,
      message: 'Loading built-in KataGo standard neural network (5.8 MB)...',
    });
    const resp = await fetch(STANDARD_MODEL_URL);
    if (!resp.ok) {
      throw new Error(`Failed to fetch standard model (HTTP ${resp.status})`);
    }
    return new Uint8Array(await resp.arrayBuffer());
  }

  // 'pro' tier: check local offline cache first
  const cachedBytes = await readProModelFromCache();
  if (cachedBytes) {
    proCached = true;
    self.postMessage({
      type: 'status',
      status: 'loading',
      modelTier: 'pro',
      modelName: MODEL_META.pro.name,
      proCached: true,
      message: 'Loading cached Pro neural network (kata1-b15c192)...',
    });
    return cachedBytes;
  }

  // Stream download with live percentage progress & automatic mirror fallback
  let lastErr = null;
  for (const url of PRO_MODEL_URLS) {
    try {
      const bytes = await fetchWithProgress(url, (loaded, total) => {
        const pct = Math.min(100, Math.round((loaded / Math.max(1, total)) * 100));
        self.postMessage({
          type: 'status',
          status: 'downloading',
          modelTier: 'pro',
          modelName: MODEL_META.pro.name,
          proCached: false,
          downloadPct: pct,
          downloadedMB: Number((loaded / (1024 * 1024)).toFixed(1)),
          totalMB: Number((total / (1024 * 1024)).toFixed(1)),
          message: `Downloading Pro Brain (${pct}%)...`,
        });
      });
      if (bytes.byteLength < 10 * 1024 * 1024) {
        throw new Error('Downloaded Pro model file appears incomplete');
      }
      await writeProModelToCache(bytes);
      return bytes;
    } catch (err) {
      lastErr = err;
      console.warn(`[KataGo Worker] Pro model fetch failed from ${url}:`, err?.message || err);
    }
  }
  throw new Error(
    `Failed to download Pro Brain (b15c192): ${lastErr?.message || 'network unavailable'}`
  );
}

async function createSessionWithFallback(modelBytes) {
  const hasWebGpu = typeof navigator !== 'undefined' && Boolean(navigator.gpu);
  if (hasWebGpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        const sess = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ['webgpu'],
          graphOptimizationLevel: 'all',
        });
        activeBackend = 'webgpu';
        return sess;
      }
    } catch (err) {
      console.warn('[KataGo Worker] WebGPU init failed, falling back to WASM:', err?.message || err);
    }
  }

  const sess = await ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  activeBackend = 'wasm';
  return sess;
}

async function evaluateNN(state) {
  if (!session) {
    await ensureInitialized(activeTier);
  }
  const enc = encodeKataGoV7(state);

  // Strictly serialize every WebGPU/WASM session.run() call (ORT sessions are non-reentrant)
  // and explicitly dispose all input/output tensors to prevent GPU VRAM exhaustion.
  const runTask = sessionRunChain.then(async () => {
    if (!session) {
      throw new Error('KataGo session not initialized');
    }
    const binTensor = new ort.Tensor('float32', enc.binInputs, enc.binShape);
    const globalTensor = new ort.Tensor('float32', enc.globalInputs, enc.globalShape);
    let results = null;
    try {
      results = await session.run({
        bin_inputs: binTensor,
        global_inputs: globalTensor,
      });
      // Copy typed array data out before disposing ORT output tensors
      const raw = {
        policy_board: new Float32Array(results.policy_board.data),
        policy_pass: new Float32Array(results.policy_pass.data),
        value_logits: new Float32Array(results.value_logits.data),
        score_raw: new Float32Array(results.score_raw.data),
        ownership: new Float32Array(results.ownership.data),
      };
      return decodeKataGoOutputs(raw, state);
    } finally {
      try {
        binTensor.dispose();
      } catch {
        // ignore
      }
      try {
        globalTensor.dispose();
      } catch {
        // ignore
      }
      if (results) {
        for (const tensor of Object.values(results)) {
          try {
            if (tensor && typeof tensor.dispose === 'function') {
              tensor.dispose();
            }
          } catch {
            // ignore
          }
        }
      }
    }
  });

  // Keep chain alive even if one call throws
  sessionRunChain = runTask.catch(() => {});
  return runTask;
}

function stopPondering() {
  ponderActive = false;
  ponderToken += 1;
  if (ponderTimer) {
    clearTimeout(ponderTimer);
    ponderTimer = null;
  }
}

async function stopPonderingAndWait() {
  stopPondering();
  if (ponderInFlight) {
    try {
      await ponderInFlight;
    } catch {
      // ignore
    }
  }
  try {
    await sessionRunChain;
  } catch {
    // ignore
  }
}

function schedulePonderLoop(token) {
  if (!ponderActive || token !== ponderToken || busy || !session || !searchCtx.root) {
    return;
  }
  if (searchCtx.root.visits >= MAX_PONDER_VISITS) {
    ponderActive = false;
    return;
  }

  ponderTimer = setTimeout(() => {
    ponderTimer = null;
    if (!ponderActive || token !== ponderToken || busy || !session || !searchCtx.root) {
      return;
    }
    ponderInFlight = (async () => {
      try {
        await runOneSimulation(searchCtx.root, evaluateNN, searchCtx, 12, 1.25);
      } catch {
        ponderActive = false;
      }
    })();
    ponderInFlight.finally(() => {
      ponderInFlight = null;
      if (ponderActive && token === ponderToken && !busy) {
        schedulePonderLoop(token);
      }
    });
  }, 35);
}

function startPondering(gameState) {
  stopPondering();
  if (!session || busy) return;
  if (gameState) {
    const matched = searchCtx.tryReuseSubtree(gameState);
    if (!matched) {
      // Only ponder if we already have an active root or we'll build one lazily on first tick
      return;
    }
  }
  if (!searchCtx.root || searchCtx.root.visits >= MAX_PONDER_VISITS) return;
  ponderActive = true;
  const myToken = ++ponderToken;
  schedulePonderLoop(myToken);
}

async function loadTierSession(targetTier) {
  const tier = targetTier === 'pro' ? 'pro' : 'standard';
  const meta = MODEL_META[tier];
  const t0 = performance.now();
  proCached = await isProModelCached();

  const modelBytes = await loadModelBytes(tier);

  self.postMessage({
    type: 'status',
    status: 'loading',
    modelTier: tier,
    modelName: meta.name,
    proCached,
    message: 'Initializing WebGPU / WASM inference engine...',
  });

  const nextSession = await createSessionWithFallback(modelBytes);

  // Release previous session cleanly if present
  if (session && typeof session.release === 'function') {
    try {
      await session.release();
    } catch {
      // ignore release errors
    }
  }

  session = nextSession;
  activeTier = tier;
  activeModelName = meta.name;
  searchCtx.clearAll(meta.name);

  // Warmup on 9x9 so first real move is snappy
  self.postMessage({
    type: 'status',
    status: 'loading',
    modelTier: tier,
    modelName: meta.name,
    proCached,
    message: `Warming up ${meta.name}...`,
  });

  await evaluateNN({
    board: createEmptyBoard(9),
    turn: BLACK,
    komi: 5.5,
    koKey: null,
    koLoc: null,
    moveHistory: [],
    consecutivePasses: 0,
  });

  const loadMs = Math.round(performance.now() - t0);
  const info = {
    backend: activeBackend,
    modelTier: activeTier,
    modelName: activeModelName,
    proCached,
    loadMs,
  };
  self.postMessage({ type: 'status', status: 'ready', ...info });
  return info;
}

async function ensureInitialized(requestedTier = null) {
  const desired = requestedTier || activeTier || 'standard';
  if (session && activeTier === desired) {
    return {
      backend: activeBackend,
      modelTier: activeTier,
      modelName: activeModelName,
      proCached,
    };
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      return await loadTierSession(desired);
    } catch (err) {
      // If Pro failed (e.g., offline) and we have no session yet, fall back to built-in standard!
      if (desired === 'pro' && !session) {
        console.warn('[KataGo Worker] Pro init failed, falling back to standard:', err?.message || err);
        const fallbackInfo = await loadTierSession('standard');
        return { ...fallbackInfo, fallbackReason: err?.message || String(err) };
      }
      // If we already have a working session (e.g. standard), keep it ready and rethrow for UI notice
      if (session) {
        self.postMessage({
          type: 'status',
          status: 'ready',
          backend: activeBackend,
          modelTier: activeTier,
          modelName: activeModelName,
          proCached,
        });
      } else {
        self.postMessage({
          type: 'status',
          status: 'error',
          modelTier: activeTier,
          modelName: activeModelName,
          proCached,
          message: err?.message || String(err),
        });
      }
      throw err;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

self.addEventListener('message', async (event) => {
  const msg = event.data;
  if (!msg || !msg.type) return;

  // Immediate control messages (handled without waiting for a response)
  if (msg.type === 'stopThinking') {
    stopRequested = true;
    stopPondering();
    return;
  }
  if (msg.type === 'stopPonder') {
    stopPondering();
    return;
  }
  if (msg.type === 'startPonder') {
    startPondering(msg.gameState || null);
    return;
  }
  if (msg.type === 'resetSearch') {
    stopPondering();
    searchCtx.reset();
    return;
  }

  // Queue all heavyweight operations sequentially so sessions/models never race
  opQueue = opQueue
    .catch(() => {})
    .then(async () => {
      try {
        if (msg.type === 'checkCache') {
          proCached = await isProModelCached();
          self.postMessage({
            type: 'result',
            id: msg.id,
            data: { proCached, modelTier: activeTier, modelName: activeModelName },
          });
          return;
        }

        if (msg.type === 'clearProCache') {
          await stopPonderingAndWait();
          await deleteProModelCache();
          let info = {
            backend: activeBackend,
            modelTier: activeTier,
            modelName: activeModelName,
            proCached: false,
          };
          if (activeTier === 'pro') {
            busy = true;
            try {
              info = await loadTierSession('standard');
            } finally {
              busy = false;
            }
          } else {
            self.postMessage({ type: 'status', status: session ? 'ready' : 'idle', ...info });
          }
          self.postMessage({ type: 'result', id: msg.id, data: info });
          return;
        }

        if (msg.type === 'init') {
          await stopPonderingAndWait();
          busy = true;
          try {
            const targetTier = msg.modelTier || activeTier || 'standard';
            const info = await ensureInitialized(targetTier);
            self.postMessage({ type: 'result', id: msg.id, data: info });
          } finally {
            busy = false;
          }
          return;
        }

        if (msg.type === 'switchModel') {
          await stopPonderingAndWait();
          busy = true;
          try {
            const targetTier = msg.modelTier === 'pro' ? 'pro' : 'standard';
            const info = await ensureInitialized(targetTier);
            self.postMessage({ type: 'result', id: msg.id, data: info });
          } finally {
            busy = false;
          }
          return;
        }

        if (msg.type === 'selectMove') {
          await stopPonderingAndWait();
          stopRequested = false;
          busy = true;
          try {
            const desiredTier = msg.modelTier || activeTier || 'standard';
            await ensureInitialized(desiredTier);
            const data = await selectMoveWithKataGo(
              msg.gameState,
              evaluateNN,
              msg.difficulty || 'medium',
              {
                timeBudget: msg.timeBudget || 'balanced',
                searchCtx,
                shouldStop: () => stopRequested,
                onProgress: (prog) => {
                  self.postMessage({
                    type: 'progress',
                    id: msg.id,
                    ...prog,
                    modelTier: activeTier,
                    modelName: activeModelName,
                  });
                },
              }
            );
            self.postMessage({
              type: 'result',
              id: msg.id,
              data: {
                ...data,
                backend: activeBackend,
                modelTier: activeTier,
                modelName: activeModelName,
                proCached,
              },
            });
          } finally {
            busy = false;
            stopRequested = false;
          }
          // Auto-start polite serialized background pondering after AI moves on master/hard
          if (msg.enablePonder && (msg.difficulty === 'master' || msg.difficulty === 'hard')) {
            startPondering(null);
          }
          return;
        }

        if (msg.type === 'analyze') {
          await stopPonderingAndWait();
          busy = true;
          try {
            const desiredTier = msg.modelTier || activeTier || 'standard';
            await ensureInitialized(desiredTier);
            const data = await analyzePositionWithKataGo(
              msg.gameState,
              evaluateNN,
              msg.visits || 1,
              searchCtx
            );
            self.postMessage({
              type: 'result',
              id: msg.id,
              data: {
                ...data,
                backend: activeBackend,
                modelTier: activeTier,
                modelName: activeModelName,
                proCached,
              },
            });
          } finally {
            busy = false;
          }
        }
      } catch (err) {
        self.postMessage({
          type: 'error',
          id: msg.id,
          error: err?.message || String(err),
        });
      }
    });
});
