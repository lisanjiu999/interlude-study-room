import {maskPhone} from './security.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'token',
  'tokenHash',
  'token_hash',
  'apiKey',
  'dashscopeKey',
  'authorization',
  'cookie'
]);

export function redactSensitive(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  if (Array.isArray(meta)) return meta.map(redactSensitive);
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEYS.has(k)) {
      out[k] = '[REDACTED]';
    } else if (k === 'phone' && typeof v === 'string') {
      out[k] = maskPhone(v);
    } else if (v && typeof v === 'object') {
      out[k] = redactSensitive(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function createLogger({silent = false} = {}) {
  function write(level, event, meta = {}) {
    if (silent) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      event,
      ...redactSensitive(meta)
    };
    const line = `[InterludeAPI] ${entry.ts} ${level} ${event} ${JSON.stringify(redactSensitive(meta))}`;
    if (level === 'ERROR') console.error(line);
    else if (level === 'WARN') console.warn(line);
    else console.log(line);
  }

  return {
    info: (event, meta) => write('INFO', event, meta),
    warn: (event, meta) => write('WARN', event, meta),
    error: (event, meta) => write('ERROR', event, meta)
  };
}
