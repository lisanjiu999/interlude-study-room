import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const content = readFileSync(filePath, 'utf8');
  const parsed = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    parsed[key] = value;
  }
  return parsed;
}

export function loadServerConfig(rootDir, overrides = {}) {
  const fileEnv = parseEnvFile(resolve(rootDir, '.env'));
  const readEnv = (key, fallback = '') => {
    if (overrides[key] !== undefined) return overrides[key];
    if (process.env[key] !== undefined && process.env[key] !== '') return process.env[key];
    if (fileEnv[key] !== undefined && fileEnv[key] !== '') return fileEnv[key];
    return fallback;
  };

  const sessionTtlSec = Math.max(5, Number(readEnv('INTERLUDE_SESSION_TTL_SEC', '86400')) || 86400);
  const dbRelPath = String(readEnv('INTERLUDE_DB_PATH', 'data/interlude.db'));
  const dbPath = dbRelPath === ':memory:' ? ':memory:' : resolve(rootDir, dbRelPath);

  return {
    rootDir,
    host: String(readEnv('INTERLUDE_HOST', '127.0.0.1')),
    port: Number(readEnv('INTERLUDE_PORT', '4178')) || 4178,
    dbPath,
    cookieName: String(readEnv('INTERLUDE_SESSION_COOKIE', 'interlude_sid')),
    sessionTtlMs: sessionTtlSec * 1000,
    seedDemoAccounts: String(readEnv('INTERLUDE_SEED_DEMO', 'true')).toLowerCase() !== 'false',
    demoLearnerUsername: String(readEnv('INTERLUDE_DEMO_LEARNER_USER', 'linxi')),
    demoLearnerPass: String(readEnv('INTERLUDE_DEMO_LEARNER_PASS', '')),
    demoSupervisorUsername: String(readEnv('INTERLUDE_DEMO_SUPERVISOR_USER', 'mentor_shen')),
    demoSupervisorPass: String(readEnv('INTERLUDE_DEMO_SUPERVISOR_PASS', '')),
    dashscopeApiKey: String(readEnv('DASHSCOPE_API_KEY', '')),
    logSilent: Boolean(overrides.logSilent)
  };
}
