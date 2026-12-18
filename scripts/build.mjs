/**
 * Builds a clean, self-contained static `dist/` directory for GitHub Pages (or any static host).
 * - Copies index.html, styles/, src/, models/katago_b10c128_fp16.onnx
 * - Bundles only the required onnxruntime-web runtime files into dist/vendor/ort/
 * - Rewrites katagoWorker.js paths to use ../../vendor/ort/ (subpath-safe for GitHub Pages)
 * - Writes dist/.nojekyll so GitHub Pages serves all files verbatim
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const ORT_DIST = path.join(ROOT, 'node_modules', 'onnxruntime-web', 'dist');
const REQUIRED_ORT_FILES = [
  'ort.webgpu.bundle.min.mjs',
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
];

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

async function main() {
  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(DIST, { recursive: true });

  // 1. Copy core app files
  await fs.copyFile(path.join(ROOT, 'index.html'), path.join(DIST, 'index.html'));
  await copyDir(path.join(ROOT, 'styles'), path.join(DIST, 'styles'));
  await copyDir(path.join(ROOT, 'src'), path.join(DIST, 'src'));
  await copyDir(path.join(ROOT, 'models'), path.join(DIST, 'models'));

  // 2. Copy required onnxruntime-web runtime files into dist/vendor/ort/
  const vendorOrt = path.join(DIST, 'vendor', 'ort');
  await fs.mkdir(vendorOrt, { recursive: true });
  for (const file of REQUIRED_ORT_FILES) {
    const srcFile = path.join(ORT_DIST, file);
    await fs.copyFile(srcFile, path.join(vendorOrt, file));
  }

  // 3. Rewrite katagoWorker.js imports to point to ../../vendor/ort/
  const workerPath = path.join(DIST, 'src', 'engine', 'katagoWorker.js');
  const workerSrc = await fs.readFile(workerPath, 'utf8');
  const rewritten = workerSrc.replaceAll(
    '../../node_modules/onnxruntime-web/dist/',
    '../../vendor/ort/'
  );
  if (rewritten === workerSrc) {
    throw new Error('Failed to rewrite onnxruntime-web paths in dist/src/engine/katagoWorker.js');
  }
  await fs.writeFile(workerPath, rewritten, 'utf8');

  // 4. Add .nojekyll for GitHub Pages
  await fs.writeFile(path.join(DIST, '.nojekyll'), '', 'utf8');

  console.log('Static build complete: dist/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
