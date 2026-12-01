import { defineConfig } from 'vite';

// Relative paths so the game works from any GitHub Pages address.
// The finished site is written to docs/, which GitHub Pages can serve directly.
export default defineConfig({
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { main: 'index.html', example: 'example/index.html' } },
  },
});
