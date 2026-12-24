import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {synthesizeViaRealtimeWS, wrapPcmAsWav} from './dashscope-realtime.js';

const DEFAULT_DASHSCOPE_BASE = 'https://dashscope.aliyuncs.com/api/v1';
const REFERENCE_CLIPS = ['hello.wav', 'hello-again.wav', 'book.wav', 'chapter-done.wav'];
const ENROLL_TARGET_MODELS = ['qwen-audio-3.1-tts-plus', 'qwen-audio-3.1-tts-flash'];
const DEFAULT_AUDIO31_VOICE = 'longanqian_v3.1';
const MAX_TTS_CACHE = 64;

function extractPcmData(wavBuffer) {
  let pos = 12;
  while (pos + 8 <= wavBuffer.length) {
    const id = wavBuffer.toString('ascii', pos, pos + 4);
    const size = wavBuffer.readUInt32LE(pos + 4);
    if (id === 'data') {
      return wavBuffer.subarray(pos + 8, pos + 8 + size);
    }
    pos += 8 + size + (size % 2);
  }
  throw new Error('Invalid WAV file');
}

function readVoiceFile(rootDir, filename) {
  try {
    return readFileSync(resolve(rootDir, 'public/voice', filename));
  } catch {
    return readFileSync(resolve(rootDir, 'dist/voice', filename));
  }
}

function buildReferenceWavBase64(rootDir) {
  // Concatenate ~10s of clean 24kHz mono Xiaoshen clips (optimal prompt length for Audio 3.1 voice cloning)
  // separated by 0.25s silence pauses, preserving her exact natural timbre & standard accent.
  const gap = Buffer.alloc(Math.round(24000 * 0.25) * 2);
  const parts = [gap];
  for (const clip of REFERENCE_CLIPS) {
    parts.push(extractPcmData(readVoiceFile(rootDir, clip)), gap);
  }
  const pcm = Buffer.concat(parts);
  return 'data:audio/wav;base64,' + wrapPcmAsWav(pcm, 24000).toString('base64');
}

function normalizeBase(raw) {
  const cleaned = typeof raw === 'string' && raw.trim() ? raw.trim().replace(/\/+$/, '') : DEFAULT_DASHSCOPE_BASE;
  if (!/^https:\/\/[a-z0-9.-]+\.(aliyuncs\.com|alibabacloud\.com)(\/|$)/i.test(cleaned)) {
    throw new Error('仅允许连接阿里云官方域名（aliyuncs.com）。');
  }
  return cleaned;
}

export function readJsonBody(req, maxBytes = 1024 * 256) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolveBody(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

export function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', String(body.length));
  res.end(body);
}

async function enrollVoiceOnDashScope({apiKey, base, rootDir, targetModel = ''}) {
  const candidates = targetModel
    ? [targetModel, ...ENROLL_TARGET_MODELS.filter(m => m !== targetModel)]
    : ENROLL_TARGET_MODELS;
  const dataUri = buildReferenceWavBase64(rootDir);

  let lastStatus = 502;
  let lastError = '复刻失败';
  let lastCode = '';
  for (const candidate of candidates) {
    const payloads = [
      {
        model: 'voice-enrollment',
        input: {
          action: 'create_voice',
          target_model: candidate,
          prefix: 'xiaoshen',
          audio: dataUri,
          language_hints: ['zh'],
          enable_preprocess: false
        }
      },
      {
        model: 'voice-enrollment',
        input: {
          action: 'create_voice',
          target_model: candidate,
          prefix: 'xiaoshen',
          url: dataUri,
          language_hints: ['zh'],
          enable_preprocess: false
        }
      }
    ];

    for (const payload of payloads) {
      const upstream = await fetch(`${base}/services/audio/tts/customization`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      const result = await upstream.json().catch(() => ({}));
      const voiceId = result?.output?.voice_id || result?.output?.voice;
      if (upstream.ok && voiceId) {
        console.log(`[DashScope] Enrolled voice ${voiceId} for ${candidate}`);
        return {ok: true, voice: voiceId, targetModel: candidate};
      }
      lastStatus = upstream.status || 502;
      lastCode = result?.code || '';
      lastError = result?.message || result?.code || `HTTP ${upstream.status}`;
      console.warn(`[DashScope] Enroll attempt failed (${candidate}): ${lastStatus} ${lastCode} ${lastError}`);
      if (lastStatus === 403 && /AccessDenied|restrictions/i.test(`${lastCode} ${lastError}`)) {
        return {
          ok: false,
          status: 403,
          code: lastCode,
          error: '百炼 Key 尚未勾选声音复刻服务 voice-enrollment，请在百炼 API-Key 模型权限中多勾选 voice-enrollment 后重试。'
        };
      }
      if (lastStatus === 401 || /InvalidApiKey|Arrearage|Forbidden/i.test(lastCode)) {
        return {
          ok: false,
          status: lastStatus,
          code: lastCode,
          error: `${lastError}${lastCode ? ` (${lastCode})` : ''}`
        };
      }
    }
  }
  return {
    ok: false,
    status: lastStatus,
    code: lastCode,
    error: `${lastError}${lastCode ? ` (${lastCode})` : ''}`
  };
}

export function createDashScopeHandlers(rootDir, serverFallbackKey = '') {
  const ttsCache = new Map();
  const upgradedVoices = new Map();

  async function handleEnroll(req, res) {
    if (req.method !== 'POST') return sendJson(res, 405, {error: 'Method not allowed'});
    const apiKey = String(req.headers['x-dashscope-key'] || serverFallbackKey || '').trim();
    if (!apiKey) return sendJson(res, 400, {error: '请先填写阿里云百炼 API Key。'});
    try {
      const body = await readJsonBody(req);
      const base = normalizeBase(body.baseUrl);
      const targetModel = typeof body.targetModel === 'string' ? body.targetModel.trim() : '';
      const enrolled = await enrollVoiceOnDashScope({apiKey, base, rootDir, targetModel});
      if (!enrolled.ok) {
        return sendJson(res, enrolled.status, {error: enrolled.error, code: enrolled.code});
      }
      const upgradeKey = `${base}|${createHash('sha256').update(apiKey).digest('hex').slice(0, 16)}`;
      upgradedVoices.set(upgradeKey, {voice: enrolled.voice, targetModel: enrolled.targetModel});
      return sendJson(res, 200, {voice: enrolled.voice, targetModel: enrolled.targetModel});
    } catch (error) {
      return sendJson(res, 500, {error: error?.message || '声音复刻请求失败'});
    }
  }

  async function handleTts(req, res) {
    if (req.method !== 'POST') return sendJson(res, 405, {error: 'Method not allowed'});
    const apiKey = String(req.headers['x-dashscope-key'] || serverFallbackKey || '').trim();
    if (!apiKey) return sendJson(res, 400, {error: '请先填写阿里云百炼 API Key。'});
    try {
      const body = await readJsonBody(req);
      const base = normalizeBase(body.baseUrl);
      const text = String(body.text || '').trim().slice(0, 300);
      if (!text) return sendJson(res, 400, {error: '文本为空'});
      let voice = String(body.voice || DEFAULT_AUDIO31_VOICE).trim();
      const isLegacyCloned = /^qwen3?-tts-vc/i.test(voice);
      const isAudio31Cloned = /^qwen-audio-3\.\d+-tts-(flash|plus)-/i.test(voice);
      let model = typeof body.model === 'string' && body.model.trim()
        ? body.model.trim()
        : 'qwen-audio-3.1-tts-flash';

      if (isLegacyCloned || /^qwen3-tts-vc/i.test(model)) {
        const upgradeKey = `${base}|${createHash('sha256').update(apiKey).digest('hex').slice(0, 16)}`;
        let upgraded = upgradedVoices.get(upgradeKey);
        if (!upgraded) {
          const enrolled = await enrollVoiceOnDashScope({apiKey, base, rootDir});
          if (!enrolled.ok) {
            return sendJson(res, enrolled.status, {error: enrolled.error, code: enrolled.code});
          }
          upgraded = {voice: enrolled.voice, targetModel: enrolled.targetModel};
          upgradedVoices.set(upgradeKey, upgraded);
          console.log(`[DashScope] Auto-upgraded legacy VC voice -> ${upgraded.voice} (${upgraded.targetModel})`);
        }
        voice = upgraded.voice;
        model = upgraded.targetModel;
      }

      if (isAudio31Cloned && !/^qwen-audio-3\.\d+-tts-/i.test(model)) {
        const matched = voice.match(/^(qwen-audio-3\.\d+-tts-(?:flash|plus))/i);
        model = matched ? matched[1] : 'qwen-audio-3.1-tts-flash';
      }

      if (/^qwen-audio-3\.\d+-tts-/i.test(model) && /^cherry$/i.test(voice)) {
        voice = DEFAULT_AUDIO31_VOICE;
      }

      const instruction = isAudio31Cloned
        ? ''
        : (typeof body.instruction === 'string' ? body.instruction.trim().slice(0, 120) : '');
      const rawRate = Number(body.rate);
      const rate = Number.isFinite(rawRate) ? Math.max(0.7, Math.min(1.5, rawRate)) : 1.0;
      const cacheKey = `${model}|${voice}|${rate.toFixed(2)}|${instruction}|${text}`;
      if (ttsCache.has(cacheKey)) {
        const cached = ttsCache.get(cacheKey);
        res.statusCode = 200;
        res.setHeader('Content-Type', cached.type);
        res.setHeader('Content-Length', String(cached.buffer.length));
        res.end(cached.buffer);
        return;
      }

      console.log(`[DashScope] TTS request: model=${model} voice=${voice} rate=${rate.toFixed(2)}${instruction ? ' (instructed)' : ' (pure-timbre)'}`);

      let audioBuffer = null;
      let contentType = 'audio/wav';

      if (/^qwen-audio-3\.\d+-tts-/i.test(model)) {
        const callSynthesizer = async useInstruction => {
          const input = {text, voice, format: 'wav', sample_rate: 24000, rate};
          if (useInstruction && instruction) input.instruction = instruction;
          const resp = await fetch(`${base}/services/audio/tts/SpeechSynthesizer`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({model, input})
          });
          const data = await resp.json().catch(() => ({}));
          return {resp, data};
        };

        let {resp: upstream, data: result} = await callSynthesizer(Boolean(instruction));
        if (!upstream.ok && upstream.status === 400 && instruction && /instruction/i.test(`${result?.code || ''} ${result?.message || ''}`)) {
          console.warn(`[DashScope] Retrying SpeechSynthesizer without instruction (${model}, ${voice})`);
          ({resp: upstream, data: result} = await callSynthesizer(false));
        }
        if (!upstream.ok) {
          console.warn(`[DashScope] SpeechSynthesizer failed (${model}, ${voice}): ${upstream.status} ${result?.code || ''} ${result?.message || ''}`);
          return sendJson(res, upstream.status || 502, {
            error: result?.message || result?.code || `合成失败（HTTP ${upstream.status}）`,
            code: result?.code || ''
          });
        }
        const audio = result?.output?.audio;
        if (audio?.data) {
          audioBuffer = Buffer.from(audio.data, 'base64');
        } else if (audio?.url) {
          const audioResp = await fetch(audio.url);
          if (!audioResp.ok) {
            return sendJson(res, 502, {error: `音频下载失败（HTTP ${audioResp.status}）`});
          }
          contentType = audioResp.headers.get('content-type') || 'audio/wav';
          audioBuffer = Buffer.from(await audioResp.arrayBuffer());
        } else {
          return sendJson(res, 502, {error: '百炼未返回音频数据'});
        }
      } else if (/realtime/i.test(model)) {
        try {
          audioBuffer = await synthesizeViaRealtimeWS({base, apiKey, model, voice, text});
        } catch (wsErr) {
          console.warn(`[DashScope] Realtime TTS failed (${model}, ${voice}): ${wsErr.message}`);
          return sendJson(res, 502, {error: wsErr.message});
        }
      } else {
        const upstream = await fetch(`${base}/services/aigc/multimodal-generation/generation`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model,
            input: {text, voice, language_type: 'Chinese'}
          })
        });
        const result = await upstream.json().catch(() => ({}));
        if (!upstream.ok) {
          console.warn(`[DashScope] TTS failed (${model}, ${voice}): ${upstream.status} ${result?.code || ''} ${result?.message || ''}`);
          return sendJson(res, upstream.status || 502, {
            error: result?.message || result?.code || `合成失败（HTTP ${upstream.status}）`,
            code: result?.code || ''
          });
        }
        const audio = result?.output?.audio;
        if (audio?.data) {
          audioBuffer = Buffer.from(audio.data, 'base64');
        } else if (audio?.url) {
          const audioResp = await fetch(audio.url);
          if (!audioResp.ok) {
            return sendJson(res, 502, {error: `音频下载失败（HTTP ${audioResp.status}）`});
          }
          contentType = audioResp.headers.get('content-type') || 'audio/wav';
          audioBuffer = Buffer.from(await audioResp.arrayBuffer());
        } else {
          return sendJson(res, 502, {error: '百炼未返回音频数据'});
        }
      }

      ttsCache.set(cacheKey, {buffer: audioBuffer, type: contentType});
      if (ttsCache.size > MAX_TTS_CACHE) {
        ttsCache.delete(ttsCache.keys().next().value);
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(audioBuffer.length));
      res.end(audioBuffer);
    } catch (error) {
      return sendJson(res, 500, {error: error?.message || '云端语音合成失败'});
    }
  }

  return {handleEnroll, handleTts};
}
