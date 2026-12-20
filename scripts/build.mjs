/**
 * Builds a clean static `dist/` directory.
 *
 * Modes:
 *   node scripts/build.mjs                    -> Self-contained dist/ (GitHub Pages / generic static host)
 *   node scripts/build.mjs --target=cloudflare -> Cloudflare Pages dist/ (all files < 25 MiB; WASM binaries loaded from pinned jsDelivr CDN, ONNX model & ORT JS hosted on Cloudflare Edge)
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function getBuildVersion() {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return String(Date.now());
  }
}

async function stampVersionInJsTree(dir, version) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await stampVersionInJsTree(full, version);
    } else if (entry.name.endsWith('.js')) {
      let src = await fs.readFile(full, 'utf8');
      const next = src
        .replace(/(from\s+['"])(\.\.?\/[^'"]+?\.js)(['"])/g, `$1$2?v=${version}$3`)
        .replace('./katagoWorker.js', `./katagoWorker.js?v=${version}`);
      if (next !== src) {
        await fs.writeFile(full, next, 'utf8');
      }
    }
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const IS_CLOUDFLARE = process.argv.includes('--target=cloudflare');

const ORT_DIST = path.join(ROOT, 'node_modules', 'onnxruntime-web', 'dist');
const FULL_ORT_FILES = [
  'ort.webgpu.bundle.min.mjs',
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
];
const CF_ORT_FILES = ['ort.webgpu.bundle.min.mjs'];
const CF_MAX_FILE_BYTES = 25 * 1024 * 1024; // Cloudflare Pages 25 MiB per-file limit

async function copyDir(src, dest) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function checkFileSizeLimit(dir, maxBytes) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await checkFileSizeLimit(full, maxBytes);
    } else {
      const stat = await fs.stat(full);
      if (stat.size >= maxBytes) {
        throw new Error(
          `File exceeds Cloudflare Pages 25 MiB limit: ${path.relative(DIST, full)} (${(stat.size / 1024 / 1024).toFixed(2)} MiB)`
        );
      }
    }
  }
}

async function main() {
  const ortPkg = JSON.parse(
    await fs.readFile(path.join(ROOT, 'node_modules', 'onnxruntime-web', 'package.json'), 'utf8')
  );
  const ortVersion = ortPkg.version;

  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(DIST, { recursive: true });

  // 1. Copy core app files
  await fs.copyFile(path.join(ROOT, 'index.html'), path.join(DIST, 'index.html'));
  await copyDir(path.join(ROOT, 'styles'), path.join(DIST, 'styles'));
  await copyDir(path.join(ROOT, 'src'), path.join(DIST, 'src'));
  await copyDir(path.join(ROOT, 'models'), path.join(DIST, 'models'));

  // 2. Copy required onnxruntime-web files into dist/vendor/ort/ (for non-Cloudflare builds)
  if (!IS_CLOUDFLARE) {
    const vendorOrt = path.join(DIST, 'vendor', 'ort');
    await fs.mkdir(vendorOrt, { recursive: true });
    for (const file of FULL_ORT_FILES) {
      await fs.copyFile(path.join(ORT_DIST, file), path.join(vendorOrt, file));
    }
  }

  // 3. Rewrite katagoWorker.js paths for target
  const workerPath = path.join(DIST, 'src', 'engine', 'katagoWorker.js');
  const workerSrc = await fs.readFile(workerPath, 'utf8');

  let rewritten;
  if (IS_CLOUDFLARE) {
    const cdnDist = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`;
    rewritten = workerSrc
      .replace(
        "../../node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs",
        `${cdnDist}ort.webgpu.bundle.min.mjs`
      )
      .replace(
        "const WASM_DIR = new URL('../../node_modules/onnxruntime-web/dist/', import.meta.url).href;",
        `const WASM_DIR = '${cdnDist}';`
      );
  } else {
    rewritten = workerSrc
      .replace(
        "../../node_modules/onnxruntime-web/dist/ort.webgpu.bundle.min.mjs",
        "../../vendor/ort/ort.webgpu.bundle.min.mjs"
      )
      .replace(
        "../../node_modules/onnxruntime-web/dist/",
        "../../vendor/ort/"
      );
  }

  if (rewritten === workerSrc) {
    throw new Error('Failed to rewrite onnxruntime-web paths in dist/src/engine/katagoWorker.js');
  }
  await fs.writeFile(workerPath, rewritten, 'utf8');

  // 3b. Stamp ?v=<git-hash> on index.html & relative JS imports to prevent stale GitHub Pages caches
  const buildVer = getBuildVersion();
  const distIndexPath = path.join(DIST, 'index.html');
  const distIndexSrc = await fs.readFile(distIndexPath, 'utf8');
  await fs.writeFile(
    distIndexPath,
    distIndexSrc
      .replace('./styles/main.css', `./styles/main.css?v=${buildVer}`)
      .replace('./src/main.js', `./src/main.js?v=${buildVer}`),
    'utf8'
  );
  await stampVersionInJsTree(path.join(DIST, 'src'), buildVer);

  // 4. Target-specific static host metadata
  if (IS_CLOUDFLARE) {
    const headers = [
      '/models/*',
      '  Cache-Control: public, max-age=31536000, immutable',
      '  Content-Type: application/octet-stream',
      '',
      '/vendor/*',
      '  Cache-Control: public, max-age=31536000, immutable',
      '',
    ].join('\n');
    await fs.writeFile(path.join(DIST, '_headers'), headers, 'utf8');
    await checkFileSizeLimit(DIST, CF_MAX_FILE_BYTES);
    console.log(`Cloudflare Pages build complete: dist/ (ORT WASM pinned to jsDelivr @${ortVersion}, all files < 25 MiB)`);
  } else {
    await fs.writeFile(path.join(DIST, '.nojekyll'), '', 'utf8');
    console.log('Static build complete: dist/');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
