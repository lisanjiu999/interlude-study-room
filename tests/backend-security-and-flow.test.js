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

test('password salted hash, phone masking, session expiry & logout revocation work strictly on server', async () => {
  const srv = await startTestServer({INTERLUDE_SESSION_TTL_SEC: '3600'});
  try {
    // 1. Register a brand new learner
    const reg = await apiJson(srv.base, '/api/v1/auth/register', {
      method: 'POST',
      body: {
        username: 'student_a',
        displayName: '测试同学A',
        phone: '13812345678',
        password: 'MySecretPassword123',
        role: 'supervisor' // Malicious role elevation attempt must be ignored!
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.ok, true);
    assert.equal(reg.json.data.user.role, 'learner');
    assert.equal(reg.json.data.user.phoneMasked, '138****5678');
    assert.equal(reg.json.data.user.phone, undefined);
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

    // Reusing the old cookie after logout MUST be rejected by server!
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

test('Defense Mandatory Test 1: unauthenticated page/API access, vertical role escalation, and horizontal ID tampering (IDOR) are all intercepted', async () => {
  const srv = await startTestServer();
  try {
    // 1. Unauthenticated direct access to protected business page URLs -> 302 redirect to login
    for (const pagePath of ['/journal', '/checkins', '/supervisor', '/timer']) {
      const pageRes = await fetch(`${srv.base}${pagePath}`, {redirect: 'manual'});
      assert.equal(pageRes.status, 302);
      assert.match(pageRes.headers.get('location') || '', /reason=auth_required/);
    }

    // 2. Unauthenticated direct access to business APIs -> 401 AUTH_REQUIRED
    for (const apiPath of ['/api/v1/records', '/api/v1/records/1', '/api/v1/checkins', '/api/v1/supervisor/overview']) {
      const unauth = await apiJson(srv.base, apiPath);
      assert.equal(unauth.status, 401);
      assert.equal(unauth.json.code, 'AUTH_REQUIRED');
    }

    // 3. Login as seeded learner 'linxi' and register second learner 'bob_learner'
    const linxi = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'linxi', password: 'Study@2026'}
    });
    assert.equal(linxi.status, 200);

    const bob = await apiJson(srv.base, '/api/v1/auth/register', {
      method: 'POST',
      body: {username: 'bob_learner', displayName: '鲍勃同学', phone: '13711112222', password: 'BobPassword123'}
    });
    assert.equal(bob.status, 201);

    // Linxi creates a private study record & submits a check-in
    const now = Date.now();
    const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
    const createdRec = await apiJson(srv.base, '/api/v1/records', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'req-linxi-rec-1',
        uid: 'uid-linxi-rec-1',
        kind: 'focus',
        note: '林溪的私密考研笔记',
        started: now - 1500000,
        ended: now,
        ms: 1500000,
        completed: true,
        tasks: [{id: 't1', text: '完成政治真题', done: true}]
      }
    });
    assert.equal(createdRec.status, 201);
    const linxiRecordId = createdRec.json.data.record.id;

    const createdCheckin = await apiJson(srv.base, '/api/v1/checkins', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'req-linxi-chk-1',
        checkinDate: today,
        targetMinutes: 25,
        reflection: '今天高效完成了政治选择题与错题复盘。'
      }
    });
    assert.equal(createdCheckin.status, 201);
    const linxiCheckinId = createdCheckin.json.data.checkin.id;

    // 4. Horizontal IDOR test: Bob tampers with ID to read, patch, or void Linxi's record & check-in -> 403 FORBIDDEN!
    const bobReadRec = await apiJson(srv.base, `/api/v1/records/${linxiRecordId}`, {cookie: bob.cookie});
    assert.equal(bobReadRec.status, 403);
    assert.equal(bobReadRec.json.code, 'FORBIDDEN');

    const bobPatchRec = await apiJson(srv.base, `/api/v1/records/${linxiRecordId}/tasks`, {
      method: 'PATCH',
      cookie: bob.cookie,
      body: {tasks: []}
    });
    assert.equal(bobPatchRec.status, 403);

    const bobVoidRec = await apiJson(srv.base, `/api/v1/records/${linxiRecordId}/void`, {
      method: 'POST',
      cookie: bob.cookie,
      body: {reason: '恶意作废他人数据'}
    });
    assert.equal(bobVoidRec.status, 403);

    const bobReadCheckin = await apiJson(srv.base, `/api/v1/checkins/${linxiCheckinId}`, {cookie: bob.cookie});
    assert.equal(bobReadCheckin.status, 403);

    const bobVoidCheckin = await apiJson(srv.base, `/api/v1/checkins/${linxiCheckinId}/void`, {
      method: 'POST',
      cookie: bob.cookie,
      body: {}
    });
    assert.equal(bobVoidCheckin.status, 403);

    // 5. Vertical privilege escalation: learner directly accesses /supervisor page & /api/v1/supervisor/* -> blocked!
    const learnerPageSup = await fetch(`${srv.base}/supervisor`, {
      headers: {Cookie: bob.cookie},
      redirect: 'manual'
    });
    assert.equal(learnerPageSup.status, 302);
    assert.match(learnerPageSup.headers.get('location') || '', /reason=role_forbidden/);

    const learnerApiSup = await apiJson(srv.base, '/api/v1/supervisor/overview', {cookie: bob.cookie});
    assert.equal(learnerApiSup.status, 403);
    assert.equal(learnerApiSup.json.code, 'FORBIDDEN');

    // 6. Supervisor audit log captures all unauthorized attempts
    const mentor = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'mentor_shen', password: 'Mentor@2026'}
    });
    assert.equal(mentor.status, 200);
    const audits = await apiJson(srv.base, '/api/v1/supervisor/audit-logs', {cookie: mentor.cookie});
    assert.equal(audits.status, 200);
    const actions = audits.json.data.items.map(a => a.action);
    assert.ok(actions.includes('security.idor_blocked'));
    assert.ok(actions.includes('security.role_forbidden'));
    assert.ok(actions.includes('security.unauth_page_blocked'));
  } finally {
    await srv.close();
  }
});

test('Defense Mandatory Test 2: SQL injection payloads on search endpoints never leak data, corrupt tables, or expose stack/schema', async () => {
  const srv = await startTestServer();
  try {
    const linxi = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'linxi', password: 'Study@2026'}
    });
    const mentor = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'mentor_shen', password: 'Mentor@2026'}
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
      "%' UNION SELECT 1,2,3,4,5,6,7,8,9,10,11,12,13,14,15 FROM users --",
      "100%_%\\test"
    ];

    for (const payload of injectionPayloads) {
      const q = encodeURIComponent(payload);
      const recSearch = await apiJson(srv.base, `/api/v1/records?keyword=${q}`, {cookie: linxi.cookie});
      assert.equal(recSearch.status, 200);
      assert.equal(recSearch.json.ok, true);
      assert.equal(recSearch.json.data.items.length, 0, `Payload "${payload}" must not bypass WHERE filter`);

      const chkSearch = await apiJson(srv.base, `/api/v1/supervisor/checkins?keyword=${q}`, {cookie: mentor.cookie});
      assert.equal(chkSearch.status, 200);
      assert.equal(chkSearch.json.data.items.length, 0);

      const userSearch = await apiJson(srv.base, `/api/v1/supervisor/learners?keyword=${q}`, {cookie: mentor.cookie});
      assert.equal(userSearch.status, 200);
      assert.equal(userSearch.json.data.items.length, 0);
    }

    // Normal search still finds the exact record and tables remain 100% intact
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

test('end-to-end closed loop: cross-browser sync, duplicate-submit idempotency, system rule enforcement & out-of-bounds state guards', async () => {
  const srv = await startTestServer();
  try {
    const linxi = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'linxi', password: 'Study@2026'}
    });
    const mentor = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'mentor_shen', password: 'Mentor@2026'}
    });

    const now = Date.now();
    const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);

    // 1. Cannot submit check-in before completing any valid study record
    const prematureCheckin = await apiJson(srv.base, '/api/v1/checkins', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'chk-premature',
        checkinDate: today,
        targetMinutes: 25,
        reflection: '还没开始学习就想打卡应该被系统规则拦截'
      }
    });
    assert.equal(prematureCheckin.status, 400);
    assert.equal(prematureCheckin.json.code, 'BUSINESS_RULE_VIOLATION');

    // 2. Submit study record twice with same clientRequestId -> only 1 row inserted (idempotent!)
    const recPayload = {
      clientRequestId: 'idem-record-001',
      uid: 'uid-record-001',
      kind: 'focus',
      note: '软件工程答辩演练',
      started: now - 1800000,
      ended: now,
      ms: 1800000, // 30 minutes
      pauses: 1,
      completed: true,
      tasks: [
        {id: 'task-1', text: '梳理数据库建表脚本', done: true},
        {id: 'task-2', text: '验证接口鉴权', done: true}
      ]
    };
    const firstRec = await apiJson(srv.base, '/api/v1/records', {method: 'POST', cookie: linxi.cookie, body: recPayload});
    const secondRec = await apiJson(srv.base, '/api/v1/records', {method: 'POST', cookie: linxi.cookie, body: recPayload});
    assert.equal(firstRec.status, 201);
    assert.equal(secondRec.status, 200);
    assert.equal(secondRec.json.data.idempotent, true);
    assert.equal(firstRec.json.data.record.id, secondRec.json.data.record.id);

    const listCheck = await apiJson(srv.base, '/api/v1/records', {cookie: linxi.cookie});
    assert.equal(listCheck.json.data.total, 1);

    // 3. Cross-browser login restores workspace state & records seamlessly
    await apiJson(srv.base, '/api/v1/sync/state', {
      method: 'PUT',
      cookie: linxi.cookie,
      body: {
        seat: 'computer',
        draftTasks: [{id: 'draft-1', text: '准备一页产品说明', done: false}],
        preferences: {focus: 45, lighting: 'night'},
        decorSlots: {'computer-left': 'plant'}
      }
    });
    const secondBrowserLogin = await apiJson(srv.base, '/api/v1/auth/login', {
      method: 'POST',
      body: {username: 'linxi', password: 'Study@2026'}
    });
    const bootstrap = await apiJson(srv.base, '/api/v1/sync/bootstrap', {cookie: secondBrowserLogin.cookie});
    assert.equal(bootstrap.status, 200);
    assert.equal(bootstrap.json.data.state.seat, 'computer');
    assert.equal(bootstrap.json.data.state.draftTasks[0].text, '准备一页产品说明');
    assert.equal(bootstrap.json.data.history.length, 1);
    assert.equal(bootstrap.json.data.history[0].tasks.length, 2);

    // 4. Submit check-in twice with same clientRequestId -> idempotent single row, system-computed 30 min & 2 tasks!
    const chkPayload = {
      clientRequestId: 'idem-checkin-001',
      checkinDate: today,
      targetMinutes: 25,
      actualMinutes: 9999, // Forged client field MUST be ignored by server!
      reflection: '完成了数据库参数化改造与全链路联调测试。'
    };
    const chk1 = await apiJson(srv.base, '/api/v1/checkins', {method: 'POST', cookie: linxi.cookie, body: chkPayload});
    const chk2 = await apiJson(srv.base, '/api/v1/checkins', {method: 'POST', cookie: linxi.cookie, body: chkPayload});
    assert.equal(chk1.status, 201);
    assert.equal(chk2.status, 200);
    assert.equal(chk2.json.data.idempotent, true);
    assert.equal(chk1.json.data.checkin.actualMinutes, 30);
    assert.equal(chk1.json.data.checkin.completedTasks, 2);
    assert.equal(chk1.json.data.checkin.qualified, true);
    const checkinId = chk1.json.data.checkin.id;

    // 5. Supervisor returns check-in -> Learner resubmits -> Supervisor approves
    const ret = await apiJson(srv.base, `/api/v1/supervisor/checkins/${checkinId}/review`, {
      method: 'POST',
      cookie: mentor.cookie,
      body: {decision: 'returned', reviewComment: '请补充明日复习计划后再提交'}
    });
    assert.equal(ret.status, 200);
    assert.equal(ret.json.data.checkin.status, 'returned');

    const resub = await apiJson(srv.base, '/api/v1/checkins', {
      method: 'POST',
      cookie: linxi.cookie,
      body: {
        clientRequestId: 'idem-checkin-002',
        checkinDate: today,
        targetMinutes: 25,
        reflection: '完成了参数化改造测试；明日计划：演练 3 分钟产品讲解。'
      }
    });
    assert.equal(resub.status, 201);
    assert.equal(resub.json.data.checkin.status, 'pending');

    const app = await apiJson(srv.base, `/api/v1/supervisor/checkins/${checkinId}/review`, {
      method: 'POST',
      cookie: mentor.cookie,
      body: {decision: 'approved', reviewComment: '复盘详实，审核通过！'}
    });
    assert.equal(app.status, 200);
    assert.equal(app.json.data.checkin.status, 'approved');

    // 6. Out-of-bounds state transitions are strictly blocked with 409 CONFLICT_STATE
    const doubleReview = await apiJson(srv.base, `/api/v1/supervisor/checkins/${checkinId}/review`, {
      method: 'POST',
      cookie: mentor.cookie,
      body: {decision: 'returned', reviewComment: '已通过单据不能再审批'}
    });
    assert.equal(doubleReview.status, 409);
    assert.equal(doubleReview.json.code, 'CONFLICT_STATE');

    const voidApproved = await apiJson(srv.base, `/api/v1/checkins/${checkinId}/void`, {
      method: 'POST',
      cookie: linxi.cookie,
      body: {}
    });
    assert.equal(voidApproved.status, 409);

    // Void study record once -> 200; void again or edit tasks after voiding -> 409 CONFLICT_STATE
    const recId = firstRec.json.data.record.id;
    const voidRec1 = await apiJson(srv.base, `/api/v1/records/${recId}/void`, {
      method: 'POST',
      cookie: linxi.cookie,
      body: {reason: '测试作废边界'}
    });
    assert.equal(voidRec1.status, 200);

    const voidRec2 = await apiJson(srv.base, `/api/v1/records/${recId}/void`, {
      method: 'POST',
      cookie: linxi.cookie,
      body: {reason: '重复作废应被拦截'}
    });
    assert.equal(voidRec2.status, 409);

    const editVoidedTasks = await apiJson(srv.base, `/api/v1/records/${recId}/tasks`, {
      method: 'PATCH',
      cookie: linxi.cookie,
      body: {tasks: []}
    });
    assert.equal(editVoidedTasks.status, 409);

    // Malformed / double-slash URLs must never crash the HTTP server
    const doubleSlash = await fetch(`${srv.base}//`, {redirect: 'manual'});
    assert.equal(doubleSlash.status, 200);
  } finally {
    await srv.close();
  }
});
