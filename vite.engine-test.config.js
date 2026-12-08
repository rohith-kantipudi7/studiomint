import { defineConfig } from 'vite';
import publicConfig from './vite.config.js';

// Local QA harness only. It is not an input to either deployable build.
export default defineConfig({
  server: { host: '127.0.0.1', port: 5175, strictPort: true, forwardConsole: false },
  optimizeDeps: publicConfig.optimizeDeps,
  plugins: [{ name: 'local-engine-harness', configureServer(server) {
    server.middlewares.use((request, response, next) => {
      if (request.url?.split('?')[0] !== '/') return next();
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(`<!doctype html><html><head><title>Studio Mint local engine QA</title><style>:root{--green:#294d38;--ink:#263f31;--paper:#f5f6ef;--line:#d8e0ce;--serif:Georgia}body{margin:0}</style></head><body><button class="header-cta">Open design studio</button><script type="module">import '/src/fonts.css';import {setupStudio} from '/src/editor.js';const studio=setupStudio();document.querySelector('.header-cta').addEventListener('click',()=>studio.open());</script></body></html>`);
    });
  } }],
});
