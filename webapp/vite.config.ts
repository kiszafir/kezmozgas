import { defineConfig } from 'vite';
import { fileURLToPath } from 'url';

// Built as a static single-page app and deployed under the GitHub Pages
// sub-path /kezmozgas/. Output goes to ../dist (the gh-pages deploy source).
// `root` is pinned to this folder so the build works from any cwd.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/kezmozgas/',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  server: {
    // Allow importing the pure-TS analysis pipeline from ../src.
    fs: { allow: ['..'] },
  },
});
