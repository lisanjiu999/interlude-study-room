import {defineConfig} from 'vite';
import {createDashScopeHandlers, sendJson} from './scripts/dashscope-proxy.js';
import {createBackendApp} from './server/app.js';
import {createActiveWindowMonitor} from './server/active-window-monitor.js';

function attachServerMiddlewares(middlewares, rootDir, httpServer) {
  const backend = createBackendApp(rootDir);
  const {handleEnroll, handleTts} = createDashScopeHandlers(rootDir, backend.config.dashscopeApiKey);
  const activeWindowMonitor = createActiveWindowMonitor();

  middlewares.use((req, res, next) => {
    backend.handleApi(req, res).then(handled => {
      if (!handled) next();
    }).catch(next);
  });
  middlewares.use('/api/dashscope/enroll', handleEnroll);
  middlewares.use('/api/dashscope/tts', handleTts);
  middlewares.use('/api/desktop/active-window', (req, res) => {
    if (req.method !== 'GET') return sendJson(res, 405, {error: 'Method not allowed'});
    activeWindowMonitor.getActiveWindow().then(snapshot => {
      sendJson(res, 200, {ok: true, ...snapshot});
    }).catch(err => {
      sendJson(res, 500, {ok: false, error: err?.message || 'Active window query failed'});
    });
  });

  httpServer?.once('close', () => {
    activeWindowMonitor.close();
    backend.close();
  });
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
