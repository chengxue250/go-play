/**
 * Cloudflare Worker for Kids Go Adventure (https://go.danielsgarden.work)
 *
 * Serves the Universal Bilingual edition of Kids Go Adventure (pinned to immutable Git commit)
 * through Cloudflare's global Edge Cache with strict path allowlisting, proper MIME types,
 * Apple App Store /privacy and /support routes, and CORS-enabled edge proxying for the
 * optional Pro KataGo ONNX model (kata1-b15c192, ~19.1 MB).
 */

const COMMIT = '3bd38eb';
const ORT_VERSION = '1.31.1';
const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;

const UPSTREAMS = [
  `https://cdn.jsdelivr.net/gh/chengxue250/go-play@${COMMIT}`,
  `https://raw.githubusercontent.com/chengxue250/go-play/${COMMIT}`,
];

const PRO_MODEL_PATH = '/models/katago_b15c192_fp16.onnx';
const PRO_MODEL_UPSTREAM =
  'https://github.com/chengxue250/go-play/releases/download/models-v1/katago_b15c192_fp16.onnx';

const ALLOWED_FILES = new Map([
  ['/index.html', 'text/html; charset=utf-8'],
  ['/privacy.html', 'text/html; charset=utf-8'],
  ['/support.html', 'text/html; charset=utf-8'],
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
  ['/src/i18n/i18n.js', 'text/javascript; charset=utf-8'],
  ['/src/native/iosBridge.js', 'text/javascript; charset=utf-8'],
  ['/src/puzzles/levels.js', 'text/javascript; charset=utf-8'],
  ['/src/puzzles/levels_zh.js', 'text/javascript; charset=utf-8'],
  ['/src/state/storage.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/adventureView.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/boardRenderer.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/homeView.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/mascot.js', 'text/javascript; charset=utf-8'],
  ['/src/ui/vsView.js', 'text/javascript; charset=utf-8'],
  ['/models/katago_b10c128_fp16.onnx', 'application/octet-stream'],
]);

const ROUTE_ALIASES = new Map([
  ['/', '/index.html'],
  ['/privacy', '/privacy.html'],
  ['/privacy/', '/privacy.html'],
  ['/support', '/support.html'],
  ['/support/', '/support.html'],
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
      // Try next upstream mirror
    }
  }
  return null;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const rawPath = url.pathname;

    // Handle CORS preflight cleanly for ONNX model downloads (iOS app + cross-origin web)
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    const cache = caches.default;

    // Special route: Pro KataGo ONNX model (19.1 MB) streamed & edge-cached with CORS
    if (rawPath === PRO_MODEL_PATH) {
      const proCacheKey = new Request('https://go.danielsgarden.work/__pro_v1/katago_b15c192_fp16.onnx', {
        method: 'GET',
      });
      const cached = await cache.match(proCacheKey);
      if (cached) {
        if (request.method === 'HEAD') {
          return new Response(null, { status: cached.status, headers: cached.headers });
        }
        return cached;
      }

      const upstream = await fetch(PRO_MODEL_UPSTREAM, {
        redirect: 'follow',
        cf: { cacheEverything: true, cacheTtl: 86400 * 30 },
      });
      if (!upstream.ok) {
        return new Response('Pro model temporarily unavailable', { status: 502 });
      }

      const headers = new Headers();
      headers.set('Content-Type', 'application/octet-stream');
      const cl = upstream.headers.get('content-length');
      if (cl) headers.set('Content-Length', cl);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('Access-Control-Allow-Origin', '*');
      headers.set('X-Content-Type-Options', 'nosniff');

      if (request.method === 'HEAD') {
        ctx.waitUntil(
          cache.put(proCacheKey, new Response(upstream.body, { status: 200, headers })).catch(() => {})
        );
        return new Response(null, { status: 200, headers });
      }

      const [clientStream, cacheStream] = upstream.body.tee();
      ctx.waitUntil(
        cache.put(proCacheKey, new Response(cacheStream, { status: 200, headers })).catch(() => {})
      );
      return new Response(clientStream, { status: 200, headers });
    }

    const pathname = ROUTE_ALIASES.get(rawPath) || rawPath;
    const contentType = ALLOWED_FILES.get(pathname);

    if (!contentType) {
      return new Response('Not Found', { status: 404 });
    }

    const cacheKey = new Request(`https://go.danielsgarden.work/__v4/${COMMIT}${pathname}`, {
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
    const hasVersionTag = url.searchParams.get('v') === COMMIT;
    headers.set(
      'Cache-Control',
      pathname.endsWith('.onnx') || hasVersionTag
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=0, must-revalidate'
    );
    headers.set('ETag', `"${COMMIT}"`);
    headers.set('X-Content-Type-Options', 'nosniff');
    if (pathname.endsWith('.onnx')) {
      headers.set('Access-Control-Allow-Origin', '*');
      const cl = upstream.headers.get('content-length');
      if (cl) headers.set('Content-Length', cl);
    }

    // Text/JS/CSS files: buffer cleanly & append ?v=COMMIT to break stale immutable caches
    if (pathname !== '/models/katago_b10c128_fp16.onnx') {
      let text = await upstream.text();
      if (pathname === '/index.html') {
        text = text
          .replace('./styles/main.css', `./styles/main.css?v=${COMMIT}`)
          .replace('./src/main.js', `./src/main.js?v=${COMMIT}`);
      } else if (pathname.endsWith('.js')) {
        text = text
          .replace(/(from\s+['"])(\.\.?\/[^'"]+?\.js)(['"])/g, `$1$2?v=${COMMIT}$3`)
          .replace('./katagoWorker.js', `./katagoWorker.js?v=${COMMIT}`);
      }
      if (pathname === '/src/engine/katagoWorker.js') {
        text = text
          .replace(
            '../../node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs',
            `${ORT_CDN}ort.webgpu.bundle.min.mjs`
          )
          .replace(
            "const WASM_DIR = new URL('../../node_modules/onnxruntime-web/dist/', import.meta.url).href;",
            `const WASM_DIR = '${ORT_CDN}';`
          );
      }
      const response = new Response(text, { status: 200, headers });
      ctx.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
      if (request.method === 'HEAD') {
        return new Response(null, { status: 200, headers });
      }
      return response;
    }

    // Large binary ONNX model (5.78 MB): stream cleanly without unread-tee deadlock
    if (request.method === 'HEAD') {
      ctx.waitUntil(
        cache.put(cacheKey, new Response(upstream.body, { status: 200, headers })).catch(() => {})
      );
      return new Response(null, { status: 200, headers });
    }

    const [clientStream, cacheStream] = upstream.body.tee();
    ctx.waitUntil(
      cache.put(cacheKey, new Response(cacheStream, { status: 200, headers })).catch(() => {})
    );
    return new Response(clientStream, { status: 200, headers });
  },
};
