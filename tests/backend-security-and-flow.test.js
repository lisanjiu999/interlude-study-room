import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {createBackendApp} from '../server/app.js';

const ROOT = resolve(import.meta.dirname, '..');

function startTestServer(configOverrides = {}) {
  const backend = createBackendApp(ROOT, {
    INTERLUDE_DB_PATH: ':memory:',
    logSilent: true,
    ...configOverrides
  });
  const server = http.createServer(async (req, res) => {
    const handled = await backend.handleApi(req, res);
    if (!handled) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end('<html><body>index</body></html>');
    }
  });

  return new Promise((resolveReady, rejectReady) => {
    server.once('error', rejectReady);
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      resolveReady({
        base: `http://127.0.0.1:${port}`,
        backend,
        async close() {
          server.closeAllConnections?.();
          await new Promise(r => server.close(() => r()));
          backend.close();
        }
      });
    });
  });
}

function extractCookie(res) {
  const raw = res.headers.get('set-cookie') || '';
  return raw.split(';')[0];
}

async function apiJson(base, path, {method = 'GET', cookie = '', body} = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual'
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return {status: res.status, headers: res.headers, cookie: extractCookie(res), json};
}

test('simplified registration (no phone/role), salted password hash, session expiry & logout revocation', async () => {
  const srv = await startTestServer({INTERLUDE_SESSION_TTL_SEC: '3600'});
  try {
    // 1. Register with just username + password (displayName optional)
    const reg = await apiJson(srv.base, '/api/v1/auth/register', {
      method: 'POST',
      body: {
        username: 'student_a',
        password: 'MySecretPassword123'
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.ok, true);
    assert.equal(reg.json.data.user.username, 'student_a');
    assert.equal(reg.json.data.user.displayName, 'student_a');
    assert.equal(reg.json.data.user.phone, undefined);
    assert.equal(reg.json.data.user.phoneMasked, undefined);
    assert.equal(reg.json.data.user.role, undefined);
    assert.equal(reg.json.data.user.password_hash, undefined);

    // Verify DB stores salted scrypt hash and never plaintext password
    const dbRow = srv.backend.db.prepare('SELECT password_hash FROM users WHERE username = ?').get('student_a');
    assert.match(dbRow.password_hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    assert.ok(!dbRow.password_hash.includes('MySecretPassword123'));

    // 2. Authenticated /me succeeds
    const me = await apiJson(srv.base, '/api/v1/auth/me', {cookie: reg.cookie});
    assert.equal(me.status, 200);
    assert.equal(me.json.data.user.username, 'student_a');

    // 3. Logout revokes session on server immediately
    const out = await apiJson(srv.base, '/api/v1/auth/logout', {method: 'POST', cookie: reg.cookie});
    assert.equal(out.status, 200);

    const afterLogout = await apiJson(srv.base, '/api/v1/auth/me', {cookie: reg.cookie});
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.json.code, 'AUTH_REQUIRED');

    // 4. Expired session is rejected with AUTH_EXPIRED
    const login = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'student_a', password: 'MySecretPassword123'}
    });
    assert.equal(login.status, 200);
    srv.backend.db.prepare('UPDATE auth_sessions SET expires_at = ?').run(Date.now() - 1000);
    const expiredCheck = await apiJson(srv.base, '/api/v1/auth/me', {cookie: login.cookie});
    assert.equal(expiredCheck.status, 401);
    assert.equal(expiredCheck.json.code, 'AUTH_EXPIRED');
  } finally {
    await srv.close();
  }
});

test('guest-first page access, removed supervisor/void endpoints, API auth & IDOR ownership protection', async () => {
  const srv = await startTestServer();
  try {
    // 1. Guest-first: SPA routes load directly without forced login redirect
    for (const pagePath of ['/', '/journal', '/checkins', '/timer', '/settings']) {
      const pageRes = await fetch(`${srv.base}${pagePath}`, {redirect: 'manual'});
      assert.equal(pageRes.status, 200);
    }

    // 2. Unauthenticated cloud API access -> 401 AUTH_REQUIRED
    for (const apiPath of ['/api/v1/records', '/api/v1/records/1', '/api/v1/checkins', '/api/v1/sync/bootstrap']) {
      const unauth = await apiJson(srv.base, apiPath);
      assert.equal(unauth.status, 401);
      assert.equal(unauth.json.code, 'AUTH_REQUIRED');
    }

    // 3. Login as seeded user 'linxi' and register second user 'bob_user'
    const linxi = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'linxi', password: 'Study@2026'}
    });
    assert.equal(linxi.status, 200);

    const bob = await apiJson(srv.base, '/api/v1/auth/register', {
      method: 'POST',
      body: {username: 'bob_user', displayName: '阿鲍', password: 'BobPassword123'}
    });
    assert.equal(bob.status, 201);

    // Removed supervisor & void endpoints return 404
    const supOverview = await apiJson(srv.base, '/api/v1/supervisor/overview', {cookie: linxi.cookie});
    assert.equal(supOverview.status, 404);
    const supAudits = await apiJson(srv.base, '/api/v1/supervisor/audit-logs', {cookie: linxi.cookie});
    assert.equal(supAudits.status, 404);

    // Linxi creates a study record & daily summary
    const now = Date.now();
    const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
    const createdRec = await apiJson(srv.base, '/api/v1/records', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'req-linxi-rec-1',
        uid: 'uid-linxi-rec-1',
        kind: 'focus',
        note: '林溪的高数复习笔记',
        started: now - 1500000,
        ended: now,
        ms: 1500000,
        completed: true,
        tasks: [{id: 't1', text: '完成一道证明题', done: true}]
      }
    });
    assert.equal(createdRec.status, 201);
    const linxiRecordId = createdRec.json.data.record.id;

    // Void endpoints are removed -> 404
    const voidRec = await apiJson(srv.base, `/api/v1/records/${linxiRecordId}/void`, {
      method: 'POST',
      cookie: linxi.cookie,
      body: {reason: 'test'}
    });
    assert.equal(voidRec.status, 404);

    const createdSummary = await apiJson(srv.base, '/api/v1/checkins', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'req-linxi-sum-1',
        checkinDate: today,
        reflection: '今天节奏很稳，顺利把证明题理顺了。'
      }
    });
    assert.equal(createdSummary.status, 201);
    const linxiSummaryId = createdSummary.json.data.checkin.id;

    // 4. Horizontal IDOR protection: Bob cannot read or patch Linxi's record or summary
    const bobReadRec = await apiJson(srv.base, `/api/v1/records/${linxiRecordId}`, {cookie: bob.cookie});
    assert.equal(bobReadRec.status, 403);
    assert.equal(bobReadRec.json.code, 'FORBIDDEN');

    const bobPatchRec = await apiJson(srv.base, `/api/v1/records/${linxiRecordId}/tasks`, {
      method: 'PATCH',
      cookie: bob.cookie,
      body: {tasks: []}
    });
    assert.equal(bobPatchRec.status, 403);

    const bobReadSummary = await apiJson(srv.base, `/api/v1/checkins/${linxiSummaryId}`, {cookie: bob.cookie});
    assert.equal(bobReadSummary.status, 403);
  } finally {
    await srv.close();
  }
});

test('SQL injection payloads on search endpoints never leak data or corrupt tables', async () => {
  const srv = await startTestServer();
  try {
    const linxi = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'linxi', password: 'Study@2026'}
    });

    const now = Date.now();
    await apiJson(srv.base, '/api/v1/records', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'sqli-seed-1',
        uid: 'sqli-seed-uid-1',
        kind: 'focus',
        note: '正常高等数学复习记录',
        started: now - 1200000,
        ended: now,
        ms: 1200000,
        completed: true,
        tasks: [{id: 't1', text: '做完极限习题', done: true}]
      }
    });

    const injectionPayloads = [
      "' OR '1'='1",
      "' OR 1=1 --",
      "\"; DROP TABLE study_records; --",
      "'; DROP TABLE users; --",
      "%' UNION SELECT 1,2,3,4,5,6,7,8,9,10,11,12,13 FROM users --",
      "100%_%\\test"
    ];

    for (const payload of injectionPayloads) {
      const q = encodeURIComponent(payload);
      const recSearch = await apiJson(srv.base, `/api/v1/records?keyword=${q}`, {cookie: linxi.cookie});
      assert.equal(recSearch.status, 200);
      assert.equal(recSearch.json.ok, true);
      assert.equal(recSearch.json.data.items.length, 0);

      const sumSearch = await apiJson(srv.base, `/api/v1/checkins?keyword=${q}`, {cookie: linxi.cookie});
      assert.equal(sumSearch.status, 200);
      assert.equal(sumSearch.json.data.items.length, 0);
    }

    const normalSearch = await apiJson(srv.base, `/api/v1/records?keyword=${encodeURIComponent('高等数学')}`, {
      cookie: linxi.cookie
    });
    assert.equal(normalSearch.status, 200);
    assert.equal(normalSearch.json.data.items.length, 1);
    assert.equal(normalSearch.json.data.items[0].tasks[0].text, '做完极限习题');
  } finally {
    await srv.close();
  }
});

test('end-to-end flow: cross-browser sync, record idempotency, and no-approval daily summaries (今日小结)', async () => {
  const srv = await startTestServer();
  try {
    const linxi = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'linxi', password: 'Study@2026'}
    });

    const now = Date.now();
    const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);

    // 1. Daily summary can be saved even before recording a timer session (lightweight journal)
    const earlySummary = await apiJson(srv.base, '/api/v1/checkins', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'sum-early-001',
        checkinDate: today,
        reflection: '先记下今天的计划，准备开始第一段专注。'
      }
    });
    assert.equal(earlySummary.status, 201);
    assert.equal(earlySummary.json.data.checkin.actualMinutes, 0);
    assert.equal(earlySummary.json.data.checkin.status, undefined);

    // 2. Submit study record twice with same clientRequestId -> idempotent single row
    const recPayload = {
      clientRequestId: 'idem-record-001',
      uid: 'uid-record-001',
      kind: 'focus',
      note: '海边花房安静自习',
      started: now - 1800000,
      ended: now,
      ms: 1800000, // 30 minutes
      pauses: 1,
      completed: true,
      tasks: [
        {id: 'task-1', text: '阅读第三章', done: true},
        {id: 'task-2', text: '整理摘录', done: true}
      ]
    };
    const firstRec = await apiJson(srv.base, '/api/v1/records', {method: 'POST', cookie: linxi.cookie, body: recPayload});
    const secondRec = await apiJson(srv.base, '/api/v1/records', {method: 'POST', cookie: linxi.cookie, body: recPayload});
    assert.equal(firstRec.status, 201);
    assert.equal(secondRec.status, 200);
    assert.equal(secondRec.json.data.idempotent, true);
    assert.equal(firstRec.json.data.record.id, secondRec.json.data.record.id);

    // 3. Cross-browser login restores workspace state & records
    await apiJson(srv.base, '/api/v1/sync/state', {
      method: 'PUT',
      cookie: linxi.cookie,
      body: {
        seat: 'computer',
        draftTasks: [{id: 'draft-1', text: '明天接着读第四章', done: false}],
        preferences: {focus: 45, lighting: 'dusk'},
        decorSlots: {'desk-corner': 'plant'}
      }
    });
    const secondBrowserLogin = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'linxi', password: 'Study@2026'}
    });
    const bootstrap = await apiJson(srv.base, '/api/v1/sync/bootstrap', {cookie: secondBrowserLogin.cookie});
    assert.equal(bootstrap.status, 200);
    assert.equal(bootstrap.json.data.state.seat, 'computer');
    assert.equal(bootstrap.json.data.state.draftTasks[0].text, '明天接着读第四章');
    assert.equal(bootstrap.json.data.history.length, 1);
    assert.equal(bootstrap.json.data.history[0].tasks.length, 2);

    // 4. Updating today's summary refreshes server-computed actualMinutes (30) & completedTasks (2), ignoring forged client numbers
    const updatedSummary = await apiJson(srv.base, '/api/v1/checkins', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'sum-update-002',
        checkinDate: today,
        actualMinutes: 9999,
        reflection: '顺利完成了第三章阅读和摘录，心情很放松。'
      }
    });
    assert.equal(updatedSummary.status, 200);
    assert.equal(updatedSummary.json.data.updated, true);
    assert.equal(updatedSummary.json.data.checkin.actualMinutes, 30);
    assert.equal(updatedSummary.json.data.checkin.completedTasks, 2);
    assert.equal(updatedSummary.json.data.checkin.reflection, '顺利完成了第三章阅读和摘录，心情很放松。');

    // Duplicate submit with same request ID is idempotent
    const dupSummary = await apiJson(srv.base, '/api/v1/checkins', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'sum-update-002',
        checkinDate: today,
        reflection: '顺利完成了第三章阅读和摘录，心情很放松。'
      }
    });
    assert.equal(dupSummary.status, 200);
    assert.equal(dupSummary.json.data.idempotent, true);

    const listSummaries = await apiJson(srv.base, '/api/v1/checkins', {cookie: linxi.cookie});
    assert.equal(listSummaries.status, 200);
    assert.equal(listSummaries.json.data.total, 1);

    // Malformed / double-slash URLs never crash the HTTP server
    const doubleSlash = await fetch(`${srv.base}//`, {redirect: 'manual'});
    assert.equal(doubleSlash.status, 200);
  } finally {
    await srv.close();
  }
});
