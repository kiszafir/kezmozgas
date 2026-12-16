/**
 * Copy the MediaPipe Tasks Vision WASM runtime from node_modules into the
 * web app's public folder so it is bundled and served locally (no CDN).
 * Run automatically by the `web:build` / `web:dev` npm scripts.
 */
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dest = join(root, 'webapp', 'public', 'mediapipe', 'wasm');

if (!existsSync(src)) {
  console.error('MediaPipe WASM not found at', src, '- run "npm install" first.');
  process.exit(1);
}

mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log('Copied MediaPipe WASM ->', dest);
