import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { copyFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

// Static hosts need an HTML entry for direct navigation and unknown SPA routes.
function staticRoutes() {
  let outputDirectory;
  return {
    name: 'static-route-entries',
    apply: 'build',
    configResolved(config) {
      outputDirectory = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const index = resolve(outputDirectory, 'index.html');
      await copyFile(index, resolve(outputDirectory, '404.html'));
      for (const route of ['studio', 'team']) {
        const directory = resolve(outputDirectory, route);
        await mkdir(directory, { recursive: true });
        await copyFile(index, resolve(directory, 'index.html'));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), staticRoutes()],
  publicDir: '../public',
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8000' } },
  },
  preview: { proxy: { '/api': { target: 'http://127.0.0.1:8000' } } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1800 },
});
