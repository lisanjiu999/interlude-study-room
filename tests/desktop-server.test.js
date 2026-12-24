import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {createDesktopServer} from '../scripts/desktop-server.js';

const ROOT = resolve(import.meta.dirname, '..');

test('desktop server serves dist assets, supports Range requests, and bridges status & SSE commands', async () => {
  const app = createDesktopServer({
    rootDir: ROOT,
    port: 0,
    backendConfig: {INTERLUDE_DB_PATH: ':memory:', logSilent: true}
  });
  const addr = await app.listen();
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Health check
    const health = await fetch(`${base}/api/desktop/health`).then(r => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.app, 'interlude-study-room');

    // 2. Status sync round-trip
    const postRes = await fetch(`${base}/api/desktop/status`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({mode: 'focus', clock: '24:30', note: '复习高数', muted: true, seat: 'computer'})
    });
    assert.equal(postRes.status, 200);
    const got = await fetch(`${base}/api/desktop/status`).then(r => r.json());
    assert.equal(got.status.mode, 'focus');
    assert.equal(got.status.clock, '24:30');
    assert.equal(got.status.muted, true);
    assert.equal(got.status.seat, 'computer');

    // 3. Static index.html + Range support
    const html = await fetch(`${base}/`).then(r => r.text());
    assert.match(html, /间奏|雨后书房/);
    const partial = await fetch(`${base}/manifest.webmanifest`, {headers: {Range: 'bytes=0-15'}});
    assert.equal(partial.status, 206);
    assert.equal((await partial.arrayBuffer()).byteLength, 16);

    // 4. SSE global hotkey command broadcast
    const received = await new Promise((resolveEvent, rejectEvent) => {
      const req = http.get(`${base}/api/desktop/events`, res => {
        let buf = '';
        res.on('data', chunk => {
          buf += chunk.toString('utf8');
          if (buf.includes('"connected"')) {
            fetch(`${base}/api/desktop/command`, {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({action: 'toggle-mute'})
            }).catch(rejectEvent);
          }
          if (buf.includes('"toggle-mute"')) {
            req.destroy();
            resolveEvent(buf);
          }
        });
      });
      req.on('error', err => {
        if (err.code !== 'ECONNRESET') rejectEvent(err);
      });
      setTimeout(() => { req.destroy(); rejectEvent(new Error('SSE timeout')); }, 3000);
    });
    assert.match(received, /"action":"toggle-mute"/);
  } finally {
    await app.close();
  }
});
