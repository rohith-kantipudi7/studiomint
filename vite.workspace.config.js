import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Independent entry and output. The private HTTP service owns access to every file.
export default defineConfig({
  root: resolve(import.meta.dirname, 'apps/workspace'),
  envDir: import.meta.dirname,
  publicDir: resolve(import.meta.dirname, 'public'),
  build: {
    outDir: resolve(import.meta.dirname, 'dist-workspace'), emptyOutDir: true,
  },
});
