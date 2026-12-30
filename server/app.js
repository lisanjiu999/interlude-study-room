import {loadServerConfig} from './config.js';
import {createLogger} from './logger.js';
import {openDatabase} from './db.js';
import {
  AppError,
  buildSessionCookie,
  clearSessionCookie
} from './security.js';
import {sendApiError, sendApiOk} from './response.js';
import {createUserRepo} from './repositories/user-repo.js';
import {createStudyRepo} from './repositories/study-repo.js';
import {createCheckinRepo} from './repositories/checkin-repo.js';
import {createAuthService} from './services/auth-service.js';
import {createStudyService} from './services/study-service.js';
import {createCheckinService} from './services/checkin-service.js';
import {readJsonBody} from '../scripts/dashscope-proxy.js';

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || '127.0.0.1';
}

async function parseBodySafe(req, maxBytes = 256 * 1024) {
  try {
    return await readJsonBody(req, maxBytes);
  } catch (err) {
    if (err?.message === 'Body too large') {
      throw new AppError(413, 'PAYLOAD_TOO_LARGE', '请求内容超出大小限制。');
    }
    throw new AppError(400, 'INVALID_JSON', '请求 JSON 格式不正确。');
  }
}

export function createBackendApp(rootDir, configOverrides = {}) {
  const config = loadServerConfig(rootDir, configOverrides);
  const logger = createLogger({silent: config.logSilent});
  const db = openDatabase(config, logger);

  const userRepo = createUserRepo(db);
  const studyRepo = createStudyRepo(db);
  const checkinRepo = createCheckinRepo(db);

  const authService = createAuthService({userRepo, config, logger});
  const studyService = createStudyService({studyRepo, checkinRepo, logger});
  const checkinService = createCheckinService({checkinRepo, studyRepo, logger});

  async function handleApi(req, res) {
    let url;
    try {
      const rawPath = req.url || '/';
      const safePath = rawPath.startsWith('//') ? '/' + rawPath.replace(/^\/+/, '') : rawPath;
      url = new URL(safePath, `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      sendApiError(res, new AppError(400, 'INVALID_URL', '请求地址格式不正确。'), logger, {
        method: req.method || 'GET',
        path: String(req.url || '').slice(0, 120),
        ip: clientIp(req)
      });
      return true;
    }
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (!pathname.startsWith('/api/v1')) {
      return false;
    }

    const ipAddress = clientIp(req);
    const userAgent = String(req.headers['user-agent'] || '');
    const method = req.method || 'GET';
    const query = Object.fromEntries(url.searchParams.entries());

    try {
      // 1. Public health endpoint
      if (pathname === '/api/v1/health' && method === 'GET') {
        sendApiOk(res, {
          service: 'interlude-study-room-api',
          version: '1.2.0',
          dbReady: true,
          timestamp: Date.now()
        });
        return true;
      }

      // 2. Public auth endpoints
      if (pathname === '/api/v1/auth/register' && method === 'POST') {
        const body = await parseBodySafe(req, 16 * 1024);
        const result = authService.register({
          username: body.username,
          displayName: body.displayName,
          password: body.password,
          ipAddress,
          userAgent
        });
        const maxAgeSec = Math.floor(config.sessionTtlMs / 1000);
        sendApiOk(res, {
          user: result.user,
          expiresAt: result.expiresAt
        }, {
          status: 201,
          message: '注册成功，已为你开启云端保存。',
          headers: {
            'Set-Cookie': buildSessionCookie(config.cookieName, result.token, maxAgeSec)
          }
        });
        return true;
      }

      if (pathname === '/api/v1/auth/login' && method === 'POST') {
        const body = await parseBodySafe(req, 16 * 1024);
        const result = authService.login({
          username: body.username,
          password: body.password,
          ipAddress,
          userAgent
        });
        const maxAgeSec = Math.floor(config.sessionTtlMs / 1000);
        sendApiOk(res, {
          user: result.user,
          expiresAt: result.expiresAt
        }, {
          message: '登录成功。',
          headers: {
            'Set-Cookie': buildSessionCookie(config.cookieName, result.token, maxAgeSec)
          }
        });
        return true;
      }

      // Authenticated endpoints below
      const auth = authService.authenticate(req);

      if (pathname === '/api/v1/auth/me' && method === 'GET') {
        sendApiOk(res, {
          user: auth.user,
          expiresAt: auth.expiresAt
        });
        return true;
      }

      if (pathname === '/api/v1/auth/logout' && method === 'POST') {
        authService.logout(auth);
        sendApiOk(res, {loggedOut: true}, {
          message: '已退出登录。',
          headers: {
            'Set-Cookie': clearSessionCookie(config.cookieName)
          }
        });
        return true;
      }

      // 3. Cross-browser workspace bootstrap & live state sync
      if (pathname === '/api/v1/sync/bootstrap' && method === 'GET') {
        const bootstrap = studyService.getBootstrapData(auth.user);
        sendApiOk(res, {
          user: auth.user,
          ...bootstrap
        });
        return true;
      }

      if (pathname === '/api/v1/sync/state' && method === 'PUT') {
        const body = await parseBodySafe(req, 128 * 1024);
        const saved = studyService.syncWorkspaceState(auth.user, body);
        sendApiOk(res, saved);
        return true;
      }

      if (pathname === '/api/v1/sync/import' && method === 'POST') {
        const body = await parseBodySafe(req, 2 * 1024 * 1024);
        const summary = studyService.batchImportRecords(auth.user, body.records);
        sendApiOk(res, summary, {message: '手记云端同步完成。'});
        return true;
      }

      // 4. Study records CRUD + parameterized search + ownership protection
      if (pathname === '/api/v1/records' && method === 'GET') {
        const pageData = studyService.listRecords(auth.user, query);
        sendApiOk(res, pageData);
        return true;
      }

      if (pathname === '/api/v1/records' && method === 'POST') {
        const body = await parseBodySafe(req, 128 * 1024);
        const created = studyService.createRecord(auth.user, body);
        sendApiOk(res, created, {
          status: created.idempotent ? 200 : 201,
          message: created.idempotent ? '手记已保存。' : '学习手记已保存。'
        });
        return true;
      }

      if (pathname === '/api/v1/records/stats' && method === 'GET') {
        const todayKey = query.date || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
        const stats = studyService.getDayStats(auth.user, todayKey);
        sendApiOk(res, stats);
        return true;
      }

      const recordDetailMatch = /^\/api\/v1\/records\/([^/]+)$/.exec(pathname);
      if (recordDetailMatch && method === 'GET') {
        const record = studyService.getRecordDetail(auth.user, recordDetailMatch[1]);
        sendApiOk(res, {record});
        return true;
      }

      const recordTasksMatch = /^\/api\/v1\/records\/([^/]+)\/tasks$/.exec(pathname);
      if (recordTasksMatch && method === 'PATCH') {
        const body = await parseBodySafe(req, 64 * 1024);
        const record = studyService.updateRecordTasks(auth.user, recordTasksMatch[1], body.tasks);
        sendApiOk(res, {record}, {message: '任务状态已更新。'});
        return true;
      }

      // 5. Daily summaries (今日小结 — immediate save, no approval)
      if (pathname === '/api/v1/checkins' && method === 'GET') {
        const list = checkinService.listMySummaries(auth.user, query);
        sendApiOk(res, list);
        return true;
      }

      if (pathname === '/api/v1/checkins' && method === 'POST') {
        const body = await parseBodySafe(req, 32 * 1024);
        const result = checkinService.saveSummary(auth.user, body);
        sendApiOk(res, result, {
          status: result.idempotent || result.updated ? 200 : 201,
          message: result.updated ? '今日小结已更新。' : '今日小结已保存。'
        });
        return true;
      }

      const checkinDetailMatch = /^\/api\/v1\/checkins\/([^/]+)$/.exec(pathname);
      if (checkinDetailMatch && method === 'GET') {
        const checkin = checkinService.getSummaryDetail(auth.user, checkinDetailMatch[1]);
        sendApiOk(res, {checkin});
        return true;
      }

      throw new AppError(404, 'NOT_FOUND', `未找到接口：${method} ${pathname}`);
    } catch (err) {
      sendApiError(res, err, logger, {method, path: pathname, ip: ipAddress});
      return true;
    }
  }

  return {
    config,
    db,
    logger,
    handleApi,
    close() {
      try {
        db.close();
      } catch {}
    }
  };
}
