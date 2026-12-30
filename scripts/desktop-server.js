import http from 'node:http';
import {createReadStream, existsSync, statSync} from 'node:fs';
import {extname, join, normalize, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDashScopeHandlers, readJsonBody, sendJson} from './dashscope-proxy.js';
import {createBackendApp} from '../server/app.js';
import {createActiveWindowMonitor} from '../server/active-window-monitor.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.geometry': 'application/octet-stream',
  '.task': 'application/octet-stream',
  '.tflite': 'application/octet-stream'
};

export function createDesktopServer({rootDir, host = '127.0.0.1', port = 4178, backendConfig = {}} = {}) {
  const distDir = resolve(rootDir, 'dist');
  const backend = createBackendApp(rootDir, backendConfig);
  const {handleEnroll, handleTts} = createDashScopeHandlers(rootDir, backend.config.dashscopeApiKey);
  const activeWindowMonitor = createActiveWindowMonitor();
  const sseClients = new Set();

  let status = {
    mode: 'idle',     // 'idle' | 'focus' | 'break' | 'paused'
    clock: '25:00',
    note: '',
    muted: false,
    seat: 'sofa',
    updatedAt: 0
  };

  function broadcastCommand(action, payload = {}) {
    const data = `data: ${JSON.stringify({type: 'command', action, payload, ts: Date.now()})}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(data);
      } catch {
        sseClients.delete(res);
      }
    }
    return sseClients.size;
  }

  function serveStatic(req, res, pathname) {
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }
    const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const normalized = normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
    let filePath = join(distDir, normalized);
    if (!filePath.startsWith(distDir)) {
      res.statusCode = 403;
      res.end('Forbidden');
      return;
    }
    if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
      filePath = join(distDir, 'index.html');
    }
    if (!existsSync(filePath)) {
      res.statusCode = 404;
      res.end('dist/index.html not found. Run `npm run build` first.');
      return;
    }

    const stat = statSync(filePath);
    const ext = extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const cacheControl = filePath.includes(`${join(distDir, 'assets')}`)
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', cacheControl);

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
        if (start <= end && start < stat.size) {
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
          res.setHeader('Content-Length', String(end - start + 1));
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          createReadStream(filePath, {start, end}).pipe(res);
          return;
        }
      }
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${stat.size}`);
      res.end();
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Length', String(stat.size));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(filePath).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    if (await backend.handleApi(req, res)) return;

    let url;
    try {
      const rawPath = req.url || '/';
      const safePath = rawPath.startsWith('//') ? '/' + rawPath.replace(/^\/+/, '') : rawPath;
      url = new URL(safePath, `http://${host}:${port}`);
    } catch {
      return sendJson(res, 400, {error: 'Invalid URL'});
    }
    const pathname = url.pathname;

    if (pathname === '/api/dashscope/enroll') return handleEnroll(req, res);
    if (pathname === '/api/dashscope/tts') return handleTts(req, res);

    if (pathname === '/api/desktop/health') {
      return sendJson(res, 200, {
        ok: true,
        app: 'interlude-study-room',
        clients: sseClients.size,
        status
      });
    }

    if (pathname === '/api/desktop/active-window') {
      if (req.method !== 'GET') return sendJson(res, 405, {error: 'Method not allowed'});
      const snapshot = await activeWindowMonitor.getActiveWindow();
      return sendJson(res, 200, {ok: true, ...snapshot});
    }

    if (pathname === '/api/desktop/status') {
      if (req.method === 'GET') {
        return sendJson(res, 200, {ok: true, clients: sseClients.size, status});
      }
      if (req.method === 'POST') {
        try {
          const body = await readJsonBody(req, 16384);
          status = {
            mode: typeof body.mode === 'string' ? body.mode.slice(0, 16) : status.mode,
            clock: typeof body.clock === 'string' ? body.clock.slice(0, 16) : status.clock,
            note: typeof body.note === 'string' ? body.note.slice(0, 60) : status.note,
            muted: typeof body.muted === 'boolean' ? body.muted : status.muted,
            seat: typeof body.seat === 'string' ? body.seat.slice(0, 16) : status.seat,
            updatedAt: Date.now()
          };
          return sendJson(res, 200, {ok: true});
        } catch (err) {
          return sendJson(res, 400, {error: err?.message || 'Invalid status payload'});
        }
      }
      return sendJson(res, 405, {error: 'Method not allowed'});
    }

    if (pathname === '/api/desktop/command') {
      if (req.method !== 'POST') return sendJson(res, 405, {error: 'Method not allowed'});
      try {
        const body = await readJsonBody(req, 8192);
        const action = String(body.action || '').trim();
        if (!action) return sendJson(res, 400, {error: 'Missing action'});
        const delivered = broadcastCommand(action, body.payload || {});
        return sendJson(res, 200, {ok: true, action, delivered});
      } catch (err) {
        return sendJson(res, 400, {error: err?.message || 'Invalid command'});
      }
    }

    if (pathname === '/api/desktop/events') {
      if (req.method !== 'GET') return sendJson(res, 405, {error: 'Method not allowed'});
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      res.write(`data: ${JSON.stringify({type: 'connected', ts: Date.now()})}\n\n`);
      sseClients.add(res);
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          sseClients.delete(res);
        }
      }, 20000);
      req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(res);
      });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, {error: 'Method not allowed'});
    }
    serveStatic(req, res, pathname);
  });

  return {
    server,
    listen() {
      return new Promise((resolveListen, rejectListen) => {
        server.once('error', rejectListen);
        server.listen(port, host, () => {
          server.removeListener('error', rejectListen);
          resolveListen(server.address());
        });
      });
    },
    close() {
      for (const res of sseClients) {
        try { res.end(); } catch {}
      }
      sseClients.clear();
      server.closeAllConnections?.();
      return new Promise(r => server.close(() => {
        activeWindowMonitor.close();
        backend.close();
        r();
      }));
    }
  };
}

// Direct CLI entrypoint (`node scripts/desktop-server.js`)
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = resolve(fileURLToPath(import.meta.url), '../..');
  const port = Number(process.env.INTERLUDE_PORT || 4178);
  const host = '127.0.0.1';
  const app = createDesktopServer({rootDir, host, port});
  app.listen().then(() => {
    console.log(`[Interlude Desktop] Ready at http://${host}:${port}/`);
  }).catch(err => {
    console.error('[Interlude Desktop] Failed to start:', err.message);
    process.exit(1);
  });
}
