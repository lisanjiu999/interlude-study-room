import http from 'node:http';
import https from 'node:https';
import {randomBytes} from 'node:crypto';

export function wrapPcmAsWav(pcm, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);           // PCM
  header.writeUInt16LE(1, 22);           // mono
  header.writeUInt32LE(sampleRate, 24);  // sampleRate
  header.writeUInt32LE(sampleRate * 2, 28); // byteRate
  header.writeUInt16LE(2, 32);           // blockAlign
  header.writeUInt16LE(16, 34);          // bitsPerSample
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function encodeClientFrame(opcode, payload) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = body.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const mask = randomBytes(4);
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) {
    masked[i] = body[i] ^ mask[i & 3];
  }
  return Buffer.concat([header, mask, masked]);
}

export function createFrameParser({onText, onBinary, onPing, onClose, onOther}) {
  let rxBuf = Buffer.alloc(0);
  let fragOpcode = 0;
  let fragChunks = [];

  function push(chunk) {
    if (!chunk?.length) return;
    rxBuf = rxBuf.length ? Buffer.concat([rxBuf, chunk]) : Buffer.from(chunk);

    while (rxBuf.length >= 2) {
      const b0 = rxBuf[0];
      const b1 = rxBuf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (rxBuf.length < 4) break;
        len = rxBuf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (rxBuf.length < 10) break;
        len = Number(rxBuf.readBigUInt64BE(2));
        offset = 10;
      }

      let mask = null;
      if (masked) {
        if (rxBuf.length < offset + 4) break;
        mask = rxBuf.subarray(offset, offset + 4);
        offset += 4;
      }

      if (rxBuf.length < offset + len) break;
      const payload = Buffer.from(rxBuf.subarray(offset, offset + len));
      rxBuf = rxBuf.subarray(offset + len);

      if (mask) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= mask[i & 3];
        }
      }

      if (opcode === 0x9) {
        onPing?.(payload);
        continue;
      }
      if (opcode === 0xA) {
        continue;
      }
      if (opcode === 0x8) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005;
        const reason = payload.length > 2 ? payload.subarray(2).toString('utf8') : '';
        onClose?.(code, reason);
        return;
      }

      if (opcode === 0x1 || opcode === 0x2) {
        fragOpcode = opcode;
        fragChunks = [payload];
      } else if (opcode === 0x0) {
        fragChunks.push(payload);
      } else {
        onOther?.(b0, b1, payload);
        continue;
      }

      if (fin && fragChunks.length) {
        const full = fragChunks.length === 1 ? fragChunks[0] : Buffer.concat(fragChunks);
        const op = fragOpcode;
        fragOpcode = 0;
        fragChunks = [];
        if (op === 0x1) onText?.(full.toString('utf8'));
        else if (op === 0x2) onBinary?.(full);
      }
    }
  }
  push.getRemaining = () => rxBuf;
  return push;
}

/**
 * Pure RFC 6455 WebSocket client for DashScope Realtime TTS.
 * Deliberately omits `permessage-deflate` so Node 24's Undici deflate quirks
 * cannot corrupt DashScope's streaming audio frames.
 */
export function synthesizeViaRealtimeWS({base, apiKey, model, voice, text, timeoutMs = 20000, logger = console}) {
  return new Promise((resolveAudio, rejectAudio) => {
    const parsedBase = new URL(base);
    const isPlainHttp = parsedBase.protocol === 'http:';
    const transport = isPlainHttp ? http : https;
    const wsPath = `/api-ws/v1/realtime?model=${encodeURIComponent(model)}`;

    const pcmChunks = [];
    const seenEvents = [];
    let settled = false;
    let socket = null;
    let sentSession = false;
    let sentText = false;
    let sessionCreatedTimer = null;
    let textFallbackTimer = null;
    let deltaCount = 0;
    const t0 = Date.now();

    const finish = (err, buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(sessionCreatedTimer);
      clearTimeout(textFallbackTimer);
      if (socket && !socket.destroyed) {
        try { socket.write(encodeClientFrame(0x8, Buffer.alloc(0))); } catch {}
        try { socket.end(); } catch {}
      }
      if (err) rejectAudio(err);
      else resolveAudio(buffer);
    };

    const timer = setTimeout(() => {
      finish(new Error(`云端实时语音合成超时（已收到事件：${seenEvents.join(',') || '无'}）`));
    }, timeoutMs);

    const sendJson = obj => {
      if (!socket || socket.destroyed || settled) return;
      const json = JSON.stringify(obj);
      logger.log?.(`[DashScope] Realtime TX (+${Date.now() - t0}ms): ${json}`);
      socket.write(encodeClientFrame(0x1, json));
    };

    const sendSessionUpdate = () => {
      if (sentSession || settled) return;
      sentSession = true;
      clearTimeout(sessionCreatedTimer);
      sendJson({
        event_id: `event_${Date.now()}`,
        type: 'session.update',
        session: {
          voice,
          mode: 'server_commit',
          response_format: 'pcm',
          sample_rate: 24000
        }
      });
      textFallbackTimer = setTimeout(() => sendTextAndFinish(), 2000);
    };

    const sendTextAndFinish = () => {
      if (sentText || settled) return;
      sentText = true;
      clearTimeout(textFallbackTimer);
      const ts = Date.now();
      sendJson({
        event_id: `event_${ts}_1`,
        type: 'input_text_buffer.append',
        text
      });
      sendJson({
        event_id: `event_${ts}_2`,
        type: 'session.finish'
      });
    };

    const req = transport.request({
      hostname: parsedBase.hostname,
      port: parsedBase.port || (isPlainHttp ? 80 : 443),
      path: wsPath,
      method: 'GET',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
        Authorization: `Bearer ${apiKey}`
      }
    });

    req.on('response', res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        let detail = '';
        try {
          const parsed = JSON.parse(body);
          detail = [parsed.message, parsed.code].filter(Boolean).join(' ');
        } catch {
          detail = body.slice(0, 160);
        }
        finish(new Error(`实时语音握手失败：HTTP ${res.statusCode}${detail ? ` ${detail}` : ''}`));
      });
    });

    req.on('upgrade', (_res, sock, head) => {
      socket = sock;
      sock.setNoDelay?.(true);
      const parse = createFrameParser({
        onPing(payload) {
          logger.log?.(`[DashScope] Realtime PING (${payload.length}B)`);
          if (socket && !socket.destroyed) socket.write(encodeClientFrame(0xA, payload));
        },
        onOther(b0, b1, payload) {
          logger.warn?.(`[DashScope] Realtime other frame b0=${b0.toString(16)} b1=${b1.toString(16)} payload=${payload.toString('utf8').slice(0, 200)}`);
        },
        onBinary(buf) {
          pcmChunks.push(buf);
        },
        onClose(code, reason) {
          logger.log?.(`[DashScope] Realtime close frame: code=${code} reason=${reason || '(none)'} deltas=${deltaCount}`);
          if (pcmChunks.length) {
            finish(null, wrapPcmAsWav(Buffer.concat(pcmChunks), 24000));
          } else {
            finish(new Error(`实时语音连接关闭（code ${code}${reason ? `: ${reason}` : ''}，事件：${seenEvents.join(',') || '无'}）`));
          }
        },
        onText(raw) {
          let msg;
          try {
            msg = JSON.parse(raw);
          } catch {
            logger.warn?.(`[DashScope] Realtime non-JSON text: ${raw.slice(0, 300)}`);
            return;
          }
          if (msg.type !== 'response.audio.delta') {
            if (msg.type) seenEvents.push(msg.type);
            logger.log?.(`[DashScope] Realtime RX (${msg.type || 'no-type'}): ${raw.slice(0, 400)}`);
          }
          if (!msg.type && (msg.code || msg.message || msg.error)) {
            const detail = msg.error?.message || msg.message || msg.code || JSON.stringify(msg).slice(0, 200);
            finish(new Error(`百炼返回错误：${detail}`));
            return;
          }
          if (msg.type === 'session.created') {
            sendSessionUpdate();
          } else if (msg.type === 'session.updated') {
            sendTextAndFinish();
          } else if (msg.type === 'response.audio.delta' && msg.delta) {
            deltaCount += 1;
            pcmChunks.push(Buffer.from(msg.delta, 'base64'));
          } else if (msg.type === 'session.finished' || msg.type === 'response.done') {
            if (pcmChunks.length) {
              logger.log?.(`[DashScope] Realtime synthesis complete (${deltaCount} audio chunks)`);
              finish(null, wrapPcmAsWav(Buffer.concat(pcmChunks), 24000));
            } else if (msg.type === 'session.finished') {
              finish(new Error('云端实时语音未返回音频数据'));
            }
          } else if (msg.type === 'error') {
            const detail = msg.error?.message || msg.message || msg.error?.code || JSON.stringify(msg).slice(0, 180);
            logger.warn?.(`[DashScope] Realtime error event: ${detail}`);
            finish(new Error(detail));
          }
        }
      });

      sock.on('data', chunk => {
        if (deltaCount === 0) {
          logger.log?.(`[DashScope] Realtime RX raw (+${Date.now() - t0}ms): ${chunk.length}B head=${chunk.subarray(0, 12).toString('hex')}`);
        }
        parse(chunk);
        const rem = parse.getRemaining();
        if (rem.length && deltaCount === 0) {
          logger.log?.(`[DashScope] Realtime RX remaining (${rem.length}B): hex=${rem.subarray(0, 16).toString('hex')} utf8=${rem.toString('utf8').slice(0, 200)}`);
        }
      });
      sock.on('end', () => {
        logger.log?.(`[DashScope] Realtime TCP FIN (+${Date.now() - t0}ms), events=${seenEvents.join(',') || 'none'}, deltas=${deltaCount}`);
      });
      sock.on('error', err => {
        if (pcmChunks.length) {
          finish(null, wrapPcmAsWav(Buffer.concat(pcmChunks), 24000));
        } else {
          logger.warn?.(`[DashScope] Realtime socket error (+${Date.now() - t0}ms): ${err?.code || ''} ${err?.message || ''}`);
          finish(new Error(`实时语音传输错误：${err?.message || err?.code || 'socket error'}`));
        }
      });
      sock.on('close', hadError => {
        if (settled) return;
        logger.log?.(`[DashScope] Realtime socket close (+${Date.now() - t0}ms) hadError=${hadError}, events=${seenEvents.join(',') || 'none'}`);
        if (pcmChunks.length) {
          finish(null, wrapPcmAsWav(Buffer.concat(pcmChunks), 24000));
        } else {
          finish(new Error(`实时语音连接中断（已收到事件：${seenEvents.join(',') || '无'}）`));
        }
      });

      if (head?.length) parse(head);
      // Wait for server's session.created before sending session.update; fallback if omitted.
      sessionCreatedTimer = setTimeout(() => sendSessionUpdate(), 2500);
    });

    req.on('error', err => {
      finish(new Error(`无法连接百炼实时语音端点：${err?.message || err?.code || 'network error'}`));
    });

    req.end();
  });
}
