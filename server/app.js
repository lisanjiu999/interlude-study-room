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

const PROTECTED_PAGE_ROUTES = new Set(['/journal', '/checkins', '/timer', '/partner', '/furnish', '/supervisor']);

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
  const studyService = createStudyService({studyRepo, checkinRepo, userRepo, logger});
  const checkinService = createCheckinService({checkinRepo, studyRepo, userRepo, logger});

  function guardProtectedPage(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    if (!PROTECTED_PAGE_ROUTES.has(pathname)) return false;

    const auth = authService.authenticate(req, {optional: true});
    if (!auth) {
      userRepo.appendAuditLog({
        userId: null,
        action: 'security.unauth_page_blocked',
        targetType: 'page',
        targetId: pathname,
        detail: `未登录直接访问业务路由 ${pathname} 已被服务端拦截`,
        ipAddress: clientIp(req)
      });
      res.statusCode = 302;
      res.setHeader('Location', `/?reason=auth_required&redirect=${encodeURIComponent(pathname)}`);
      res.end();
      return true;
    }

    if (pathname === '/supervisor' && auth.user.role !== 'supervisor') {
      userRepo.appendAuditLog({
        userId: auth.user.id,
        action: 'security.page_role_forbidden',
        targetType: 'page',
        targetId: pathname,
        detail: `角色 ${auth.user.role} 直连督学页面 ${pathname} 已被服务端拦截`,
        ipAddress: clientIp(req)
      });
      res.statusCode = 302;
      res.setHeader('Location', '/?reason=role_forbidden');
      res.end();
      return true;
    }

    return false;
  }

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
      return guardProtectedPage(req, res, pathname);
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
          version: '1.0.0',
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
          phone: body.phone,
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
          message: '注册成功，已进入雨后书房。',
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

      // All endpoints below strictly require server-validated authentication!
      const auth = authService.authenticate(req);

      if (pathname === '/api/v1/auth/me' && method === 'GET') {
        sendApiOk(res, {
          user: auth.user,
          expiresAt: auth.expiresAt
        });
        return true;
      }

      if (pathname === '/api/v1/auth/logout' && method === 'POST') {
        authService.logout(auth, {ipAddress});
        sendApiOk(res, {loggedOut: true}, {
          message: '已安全退出登录。',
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
        const summary = studyService.batchImportRecords(auth.user, body.records, {ipAddress});
        sendApiOk(res, summary, {message: '手记云端同步完成。'});
        return true;
      }

      // 4. Study records CRUD + parameterized search + IDOR protection + voiding state machine
      if (pathname === '/api/v1/records' && method === 'GET') {
        const pageData = studyService.listRecords(auth.user, query);
        sendApiOk(res, pageData);
        return true;
      }

      if (pathname === '/api/v1/records' && method === 'POST') {
        const body = await parseBodySafe(req, 128 * 1024);
        const created = studyService.createRecord(auth.user, body, {ipAddress});
        sendApiOk(res, created, {
          status: created.idempotent ? 200 : 201,
          message: created.idempotent ? '记录已归档（防重幂等命中）。' : '学习手记已归档入库。'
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
        const record = studyService.getRecordDetail(auth.user, recordDetailMatch[1], {ipAddress});
        sendApiOk(res, {record});
        return true;
      }

      const recordTasksMatch = /^\/api\/v1\/records\/([^/]+)\/tasks$/.exec(pathname);
      if (recordTasksMatch && method === 'PATCH') {
        const body = await parseBodySafe(req, 64 * 1024);
        const record = studyService.updateRecordTasks(auth.user, recordTasksMatch[1], body.tasks, {ipAddress});
        sendApiOk(res, {record}, {message: '任务状态已更新。'});
        return true;
      }

      const recordVoidMatch = /^\/api\/v1\/records\/([^/]+)\/void$/.exec(pathname);
      if (recordVoidMatch && method === 'POST') {
        const body = await parseBodySafe(req, 16 * 1024);
        const record = studyService.voidRecord(auth.user, recordVoidMatch[1], body, {ipAddress});
        sendApiOk(res, {record}, {message: '该条学习手记已作废。'});
        return true;
      }

      // 5. Learner study check-ins (end-to-end closed loop with supervisor approval)
      if (pathname === '/api/v1/checkins' && method === 'GET') {
        const list = checkinService.listMyCheckins(auth.user, query);
        sendApiOk(res, list);
        return true;
      }

      if (pathname === '/api/v1/checkins' && method === 'POST') {
        const body = await parseBodySafe(req, 32 * 1024);
        const result = checkinService.submitCheckin(auth.user, body, {ipAddress});
        sendApiOk(res, result, {
          status: result.idempotent ? 200 : 201,
          message: result.idempotent ? '打卡单已提交（防重幂等命中）。' : '打卡单已提交，等待督学老师审核。'
        });
        return true;
      }

      const checkinDetailMatch = /^\/api\/v1\/checkins\/([^/]+)$/.exec(pathname);
      if (checkinDetailMatch && method === 'GET') {
        const checkin = checkinService.getCheckinDetail(auth.user, checkinDetailMatch[1], {ipAddress});
        sendApiOk(res, {checkin});
        return true;
      }

      const checkinVoidMatch = /^\/api\/v1\/checkins\/([^/]+)\/void$/.exec(pathname);
      if (checkinVoidMatch && method === 'POST') {
        const checkin = checkinService.voidMyCheckin(auth.user, checkinVoidMatch[1], {ipAddress});
        sendApiOk(res, {checkin}, {message: '打卡单已作废。'});
        return true;
      }

      // 6. Supervisor role-protected management endpoints
      if (pathname.startsWith('/api/v1/supervisor')) {
        authService.requireRole(auth, ['supervisor'], {ipAddress, path: pathname});

        if (pathname === '/api/v1/supervisor/overview' && method === 'GET') {
          const learners = userRepo.listLearnersSummary({keyword: query.keyword || '', limit: 50});
          const pendingCheckins = checkinService.listAllForSupervisor(auth.user, {
            status: 'pending',
            page: 1,
            pageSize: 50
          });
          const auditLogs = userRepo.listAuditLogs(25);
          sendApiOk(res, {
            summary: {
              userCount: learners.length,
              learnerCount: learners.filter(u => u.role === 'learner').length,
              pendingCheckinCount: pendingCheckins.total,
              totalApprovedCount: learners.reduce((s, u) => s + u.approvedCheckins, 0),
              totalFocusMinutes: learners.reduce((s, u) => s + u.totalFocusMinutes, 0)
            },
            learners,
            pendingCheckins: pendingCheckins.items,
            auditLogs
          });
          return true;
        }

        if (pathname === '/api/v1/supervisor/learners' && method === 'GET') {
          const learners = userRepo.listLearnersSummary({
            keyword: typeof query.keyword === 'string' ? query.keyword.slice(0, 80) : '',
            limit: 100
          });
          sendApiOk(res, {items: learners, total: learners.length});
          return true;
        }

        if (pathname === '/api/v1/supervisor/records' && method === 'GET') {
          const records = studyService.listRecords(auth.user, query, {supervisorScope: true});
          sendApiOk(res, records);
          return true;
        }

        if (pathname === '/api/v1/supervisor/checkins' && method === 'GET') {
          const checkins = checkinService.listAllForSupervisor(auth.user, query);
          sendApiOk(res, checkins);
          return true;
        }

        const supReviewMatch = /^\/api\/v1\/supervisor\/checkins\/([^/]+)\/review$/.exec(pathname);
        if (supReviewMatch && method === 'POST') {
          const body = await parseBodySafe(req, 32 * 1024);
          const checkin = checkinService.reviewCheckin(auth.user, supReviewMatch[1], body, {ipAddress});
          sendApiOk(res, {checkin}, {
            message: checkin.status === 'approved' ? '打卡单已审核通过。' : '打卡单已退回学员补充。'
          });
          return true;
        }

        if (pathname === '/api/v1/supervisor/audit-logs' && method === 'GET') {
          const logs = userRepo.listAuditLogs(50);
          sendApiOk(res, {items: logs});
          return true;
        }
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
