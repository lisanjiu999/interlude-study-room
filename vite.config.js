import {defineConfig} from 'vite';
import {createDashScopeHandlers} from './scripts/dashscope-proxy.js';
import {createBackendApp} from './server/app.js';

function attachServerMiddlewares(middlewares, rootDir, httpServer) {
  const backend = createBackendApp(rootDir);
  const {handleEnroll, handleTts} = createDashScopeHandlers(rootDir, backend.config.dashscopeApiKey);

  middlewares.use((req, res, next) => {
    backend.handleApi(req, res).then(handled => {
      if (!handled) next();
    }).catch(next);
  });
  middlewares.use('/api/dashscope/enroll', handleEnroll);
  middlewares.use('/api/dashscope/tts', handleTts);

  httpServer?.once('close', () => backend.close());
}

export default defineConfig({
  plugins: [
    {
      name: 'interlude-fullstack-server',
      configureServer(server) {
        attachServerMiddlewares(server.middlewares, server.config.root, server.httpServer);
      },
      configurePreviewServer(server) {
        attachServerMiddlewares(server.middlewares, server.config.root, server.httpServer);
      }
    }
  ]
});
