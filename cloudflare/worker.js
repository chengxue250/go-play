/**
 * Cloudflare Worker for Kids Go Adventure (https://go.danielsgarden.work)
 *
 * Serves the English edition of Kids Go Adventure (pinned to immutable Git commit)
 * through Cloudflare's global Edge Cache with strict path allowlisting, proper MIME types,
 * and automatic CDN failover.
 */

const COMMIT = 'b45d6c4';
const ORT_VERSION = '1.31.1';
const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;

const UPSTREAMS = [
  `https://cdn.jsdelivr.net/gh/chengxue250/go-play@${COMMIT}`,
  `https://raw.githubusercontent.com/chengxue250/go-play/${COMMIT}`,
];

const ALLOWED_FILES = new Map([
  ['/index.html', 'text/html; charset=utf-8'],
  ['/styles/main.css', 'text/css; charset=utf-8'],
  ['/src/main.js', 'text/javascript; charset=utf-8'],
  ['/src/audio/sound.js', 'text/javascript; charset=utf-8'],
  ['/src/engine/aiPlayer.js', 'text/javascript; charset=utf-8'],
  ['/src/engine/goEngine.js', 'text/javascript; charset=utf-8'],
  ['/src/engine/katagoClient.js', 'text/javascript; charset=utf-8'],
  ['/src/engine/katagoFeatures.js', 'text/javascript; charset=utf-8'],
  ['/src/engine/katagoMcts.js', 'text/javascript; charset=utf-8'],
  ['/src/engine/katagoWorker.js', 'text/javascript; charset=utf-8'],
  ['/src/engine/puzzleEngine.js', 'text/javascript; charset=utf-8'],
  ['/src/puzzles/levels.js', 'text/javascript; charset=utf-8'],
  ['/src/state/storage.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/adventureView.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/boardRenderer.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/homeView.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/mascot.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/vsView.js', 'text/javascript; charset=utf-8'],
  ['/models/katago_b10c128_fp16.onnx', 'application/octet-stream'],
]);

async function fetchFromUpstreams(pathname) {
  for (const base of UPSTREAMS) {
    try {
      const resp = await fetch(`${base}${pathname}`, {
        redirect: 'follow',
        cf: { cacheEverything: true, cacheTtl: 86400 * 30 },
      });
      if (resp.ok) return resp;
    } catch {
      // Try next upstream
    }
  }
  return null;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    const url = new URL(request.url);
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const contentType = ALLOWED_FILES.get(pathname);

    if (!contentType) {
      return new Response('Not Found', { status: 404 });
    }

    const cache = caches.default;
    const cacheKey = new Request(`https://go.danielsgarden.work/__v/${COMMIT}${pathname}`, {
      method: 'GET',
    });

    const cached = await cache.match(cacheKey);
    if (cached) {
      if (request.method === 'HEAD') {
        return new Response(null, { status: cached.status, headers: cached.headers });
      }
      return cached;
    }

    const upstream = await fetchFromUpstreams(pathname);
    if (!upstream) {
      return new Response('Upstream asset temporarily unavailable', { status: 502 });
    }

    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set(
      'Cache-Control',
      pathname === '/index.html'
        ? 'public, max-age=300'
        : 'public, max-age=31536000, immutable'
    );
    headers.set('X-Content-Type-Options', 'nosniff');

    let body;
    if (pathname === '/src/engine/katagoWorker.js') {
      const text = await upstream.text();
      body = text
        .replace(
          '../../node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs',
          `${ORT_CDN}ort.webgpu.bundle.min.mjs`
        )
        .replace(
          "const WASM_DIR = new URL('../../node_modules/onnxruntime-web/dist/', import.meta.url).href;",
          `const WASM_DIR = '${ORT_CDN}';`
        );
    } else {
      body = upstream.body;
      const cl = upstream.headers.get('Content-Length');
      if (cl) headers.set('Content-Length', cl);
    }

    const response = new Response(body, { status: 200, headers });
    ctx.waitUntil(cache.put(cacheKey, response.clone()));

    if (request.method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }
    return response;
  },
};
