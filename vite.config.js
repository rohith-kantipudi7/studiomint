import { defineConfig } from 'vite';

// The 3D tools are lazy-loaded. Prebundle their dependencies together so that
// opening a renderer or a PDF for the first time never restarts a live workspace.
export default defineConfig({
  server: {
    host: '127.0.0.1', forwardConsole: false,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.studio-data/**', '**/services/**', '**/src/internal/**', '**/apps/workspace/**', '**/dist-workspace/**'] },
  },
  plugins: [{
    name: 'public-site-boundary',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        let pathname;
        try { pathname = decodeURIComponent((request.url || '/').split('?')[0]).replaceAll('\\', '/'); }
        catch { response.statusCode = 400; response.end(); return; }
        if (/(?:^|\/)(?:\.studio-data|services|dist-workspace)(?:\/|$)|\/apps\/workspace(?:\/|$)|\/src\/internal(?:\/|$)|\/src\/(?:editor|scene|architecture|cad|presentation)\.(?:js|css)$/.test(pathname)) {
          response.statusCode = 404; response.end('Not found'); return;
        }
        next();
      });
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        if (Object.keys(output.modules).some(id => /\/src\/(?:internal\/|editor\.js|scene\.js)/.test(id.replaceAll('\\', '/')))) {
          this.error('The public build must not include the internal design workspace.');
        }
      }
    },
  }],
  optimizeDeps: {
    include: [
      'three', 'lucide', 'pdfjs-dist',
      'three/addons/controls/OrbitControls.js',
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/loaders/OBJLoader.js',
      'three/addons/loaders/HDRLoader.js',
      'three/addons/geometries/RoundedBoxGeometry.js',
      'three/addons/environments/RoomEnvironment.js',
      'three/addons/lights/RectAreaLightUniformsLib.js',
      'three/addons/utils/BufferGeometryUtils.js',
      'three/addons/postprocessing/EffectComposer.js',
      'three/addons/postprocessing/RenderPass.js',
      'three/addons/postprocessing/SSAOPass.js',
      'three/addons/postprocessing/OutputPass.js',
      'three/addons/postprocessing/ShaderPass.js',
      'three/addons/shaders/FXAAShader.js',
    ],
  },
});
