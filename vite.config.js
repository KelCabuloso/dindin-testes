import { cpSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  appType: 'mpa',
  server: {
    port: 5173,
    strictPort: false
  },
  preview: {
    port: 4173
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false
  },
  plugins: [
    {
      name: 'dindin-classic-assets',
      apply: 'build',
      closeBundle() {
        const dist = resolve(root, 'dist');
        mkdirSync(resolve(dist, 'src/boot'), { recursive: true });
        mkdirSync(resolve(dist, 'src/app'), { recursive: true });
        cpSync(resolve(root, 'src/boot/theme.js'), resolve(dist, 'src/boot/theme.js'));
        cpSync(resolve(root, 'src/app/main.js'), resolve(dist, 'src/app/main.js'));
        cpSync(resolve(root, 'sw.js'), resolve(dist, 'sw.js'));
      }
    }
  ]
});
