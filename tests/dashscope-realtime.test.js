import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {synthesizeViaRealtimeWS} from '../scripts/dashscope-realtime.js';

function makeServerFrame(opcode, payload, fin = true) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const b0 = (fin ? 0x80 : 0x00) | (opcode & 0x0f);
  let header;
  if (body.length < 126) {
    header = Buffer.from([b0, body.length]);
  } else {
    header = Buffer.alloc(4);
    header[0] = b0;
    header[1] = 126;
    header.writeUInt16BE(body.length, 2);
  }
  return Buffer.concat([header, body]);
}

function decodeMaskedClientFrames(buf) {
  const frames = [];
  let pos = 0;
  while (pos + 2 <= buf.length) {
    const opcode = buf[pos] & 0x0f;
    let len = buf[pos + 1] & 0x7f;
    let off = pos + 2;
    if (len === 126) {
      if (pos + 4 > buf.length) break;
      len = buf.readUInt16BE(pos + 2);
      off = pos + 4;
    }
    if (off + 4 + len > buf.length) break;
    const mask = buf.subarray(off, off + 4);
    const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
    for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
    frames.push({opcode, data});
    pos = off + 4 + len;
  }
  return {frames, rest: buf.subarray(pos)};
}

test('synthesizeViaRealtimeWS completes full DashScope Realtime sequence without permessage-deflate', async () => {
  const receivedTypes = [];
  let seenExtensions = 'not-checked';
  const pcm1 = Buffer.alloc(600, 0x11);
  const pcm2 = Buffer.alloc(800, 0x22);

  const server = http.createServer();
  server.on('upgrade', (req, sock) => {
    seenExtensions = req.headers['sec-websocket-extensions'] ?? '';
    const accept = createHash('sha1')
      .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');
    sock.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
    sock.write(makeServerFrame(0x1, JSON.stringify({type: 'session.created'})));

    let acc = Buffer.alloc(0);
    sock.on('data', chunk => {
      acc = Buffer.concat([acc, chunk]);
      const parsed = decodeMaskedClientFrames(acc);
      acc = parsed.rest;
      for (const f of parsed.frames) {
        if (f.opcode !== 0x1) continue;
        const msg = JSON.parse(f.data.toString('utf8'));
        receivedTypes.push(msg.type);
        if (msg.type === 'session.update') {
          sock.write(makeServerFrame(0x1, JSON.stringify({type: 'session.updated'})));
        } else if (msg.type === 'session.finish') {
          // Send two large (>125 bytes) frames, one fragmented across two frames!
          const msg1 = JSON.stringify({type: 'response.audio.delta', delta: pcm1.toString('base64')});
          sock.write(makeServerFrame(0x1, msg1.slice(0, 200), false));
          sock.write(makeServerFrame(0x0, msg1.slice(200), true));
          sock.write(makeServerFrame(0x1, JSON.stringify({type: 'response.audio.delta', delta: pcm2.toString('base64')})));
          sock.write(makeServerFrame(0x1, JSON.stringify({type: 'session.finished'})));
          sock.end();
        }
      }
    });
  });

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const port = server.address().port;
    const wav = await synthesizeViaRealtimeWS({
      base: `http://127.0.0.1:${port}/api/v1`,
      apiKey: 'dummy-key',
      model: 'qwen3-tts-vc-realtime-2026-01-15',
      voice: 'qwen-tts-vc-xiaoshen-test',
      text: '你好呀，雨后书房很安静。'
    });
    assert.equal(seenExtensions, '');
    assert.deepEqual(receivedTypes, [
      'session.update',
      'input_text_buffer.append',
      'session.finish'
    ]);
    assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(wav.length, 44 + pcm1.length + pcm2.length);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

test('synthesizeViaRealtimeWS surfaces exact HTTP rejection status and DashScope error JSON', async () => {
  const server = http.createServer((_req, res) => {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({code: 'AccessDenied', message: 'Model not enabled'}));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const port = server.address().port;
    await assert.rejects(
      () => synthesizeViaRealtimeWS({
        base: `http://127.0.0.1:${port}/api/v1`,
        apiKey: 'dummy-key',
        model: 'qwen3-tts-vc-realtime-2026-01-15',
        voice: 'qwen-tts-vc-xiaoshen-test',
        text: '测试'
      }),
      /HTTP 403 Model not enabled AccessDenied/
    );
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});
