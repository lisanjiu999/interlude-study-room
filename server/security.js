import {createHash, randomBytes, scryptSync, timingSafeEqual} from 'node:crypto';

const USERNAME_RE = /^[a-zA-Z0-9_]{3,24}$/;
const PHONE_RE = /^1[3-9]\d{9}$/;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function hashPassword(plainPassword) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(String(plainPassword), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || expectedHex.length !== 128) return false;
  const actual = scryptSync(plainPassword, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function generateSessionToken() {
  return randomBytes(32).toString('hex');
}

export function hashSessionToken(rawToken) {
  return createHash('sha256').update(String(rawToken)).digest('hex');
}

export function maskPhone(phone) {
  const clean = String(phone || '').trim();
  if (!/^\d{7,15}$/.test(clean)) return '***';
  if (clean.length === 11) {
    return `${clean.slice(0, 3)}****${clean.slice(7)}`;
  }
  return `${clean.slice(0, 2)}****${clean.slice(-2)}`;
}

export function escapeHtml(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeSqlLike(keyword) {
  return String(keyword ?? '').replace(/[\\%_]/g, ch => `\\${ch}`);
}

export function stripControlChars(value) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    try {
      cookies[k] = decodeURIComponent(v);
    } catch {
      cookies[k] = v;
    }
  }
  return cookies;
}

export function buildSessionCookie(name, token, maxAgeSec) {
  return `${name}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`;
}

export function clearSessionCookie(name) {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export class AppError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const Validators = {
  username(val) {
    const s = String(val ?? '').trim();
    if (!USERNAME_RE.test(s)) {
      throw new AppError(400, 'VALIDATION_ERROR', '账号需为 3~24 位字母、数字或下划线。');
    }
    return s;
  },
  displayName(val) {
    const s = stripControlChars(val).trim();
    if (s.length < 2 || s.length > 24) {
      throw new AppError(400, 'VALIDATION_ERROR', '昵称长度需在 2~24 个字符之间。');
    }
    return s;
  },
  phone(val) {
    const s = String(val ?? '').trim();
    if (!PHONE_RE.test(s)) {
      throw new AppError(400, 'VALIDATION_ERROR', '请输入有效的 11 位中国大陆手机号。');
    }
    return s;
  },
  password(val) {
    if (typeof val !== 'string' || val.length < 6 || val.length > 64) {
      throw new AppError(400, 'VALIDATION_ERROR', '密码长度需在 6~64 位之间。');
    }
    return val;
  },
  positiveInt(val, fieldName, {min = 1, max = Number.MAX_SAFE_INTEGER} = {}) {
    const num = Number(val);
    if (!Number.isInteger(num) || num < min || num > max) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} 参数不合法（需为 ${min}~${max} 的整数）。`);
    }
    return num;
  },
  enumValue(val, allowed, fieldName) {
    const s = String(val ?? '').trim();
    if (!allowed.includes(s)) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} 取值无效。`);
    }
    return s;
  },
  text(val, fieldName, {min = 0, max = 500, allowEmpty = true} = {}) {
    if (val === undefined || val === null) {
      if (allowEmpty && min === 0) return '';
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} 不能为空。`);
    }
    if (typeof val !== 'string') {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} 必须为文本类型。`);
    }
    const s = stripControlChars(val).trim();
    if (!allowEmpty && s.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} 不能为空。`);
    }
    if (s.length < min || s.length > max) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} 长度需在 ${min}~${max} 字之间。`);
    }
    return s;
  },
  dateKey(val, fieldName = '日期') {
    const s = String(val ?? '').trim();
    if (!DATE_KEY_RE.test(s)) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} 格式需为 YYYY-MM-DD。`);
    }
    const parsed = new Date(`${s}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} 不是有效日历日期。`);
    }
    return s;
  },
  requestId(val) {
    if (val === undefined || val === null || val === '') return null;
    const s = stripControlChars(val).trim();
    if (s.length < 4 || s.length > 128) {
      throw new AppError(400, 'VALIDATION_ERROR', '请求幂等标识长度需在 4~128 位之间。');
    }
    return s;
  }
};
