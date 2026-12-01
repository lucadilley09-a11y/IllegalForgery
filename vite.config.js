import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('./package.json', 'utf8'));

// Relative paths so the game works from any GitHub Pages address.
// The finished site is written to docs/, which GitHub Pages can serve directly.
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [{ name: 'version-html', transformIndexHtml: h => h.replace('%VERSION%', version) }],
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { hub: 'index.html', main: 'artforger/index.html', peak: 'peak/index.html', example: 'example/index.html' } },
  },
});
