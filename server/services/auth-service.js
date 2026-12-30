import {
  AppError,
  Validators,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  parseCookies,
  verifyPassword
} from '../security.js';
import {toPublicUser} from '../repositories/user-repo.js';

export function createAuthService({userRepo, config, logger}) {
  function extractRawToken(req) {
    const authHeader = String(req.headers.authorization || '').trim();
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      return authHeader.slice(7).trim();
    }
    const cookies = parseCookies(req.headers.cookie);
    return cookies[config.cookieName] || '';
  }

  return {
    register({username, displayName, password, ipAddress = '', userAgent = ''}) {
      const cleanUsername = Validators.username(username);
      const cleanDisplayName = Validators.displayName(displayName, cleanUsername);
      const cleanPassword = Validators.password(password);

      if (userRepo.findByUsername(cleanUsername)) {
        throw new AppError(409, 'DUPLICATE_USER', '这个账号已经被注册啦，换一个试试吧。');
      }

      const passwordHash = hashPassword(cleanPassword);
      const created = userRepo.createUser({
        username: cleanUsername,
        displayName: cleanDisplayName,
        passwordHash
      });

      const rawToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawToken);
      const expiresAt = Date.now() + config.sessionTtlMs;
      userRepo.createSession({
        tokenHash,
        userId: created.id,
        ipAddress,
        userAgent,
        expiresAt
      });

      logger.info('auth.register', {userId: created.id, username: cleanUsername});

      return {
        user: toPublicUser(created),
        token: rawToken,
        expiresAt
      };
    },

    login({username, password, ipAddress = '', userAgent = ''}) {
      const cleanUsername = Validators.username(username);
      const cleanPassword = Validators.password(password);

      const userRow = userRepo.findByUsername(cleanUsername);
      if (!userRow || !verifyPassword(cleanPassword, userRow.password_hash)) {
        throw new AppError(401, 'INVALID_CREDENTIALS', '账号或密码不正确。');
      }

      if (userRow.status !== 'active') {
        throw new AppError(403, 'ACCOUNT_DISABLED', '该账号当前不可用。');
      }

      const rawToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawToken);
      const expiresAt = Date.now() + config.sessionTtlMs;
      userRepo.createSession({
        tokenHash,
        userId: userRow.id,
        ipAddress,
        userAgent,
        expiresAt
      });

      logger.info('auth.login', {userId: userRow.id, username: userRow.username});

      return {
        user: toPublicUser(userRow),
        token: rawToken,
        expiresAt
      };
    },

    authenticate(req, {optional = false} = {}) {
      const rawToken = extractRawToken(req);
      if (!rawToken) {
        if (optional) return null;
        throw new AppError(401, 'AUTH_REQUIRED', '请先登录后再同步云端数据。');
      }

      const tokenHash = hashSessionToken(rawToken);
      const session = userRepo.findSessionWithUser(tokenHash);
      if (!session || session.revoked_at !== null) {
        if (optional) return null;
        throw new AppError(401, 'AUTH_REQUIRED', '登录状态已失效，请重新登录。');
      }

      if (Number(session.expires_at) <= Date.now()) {
        if (optional) return null;
        throw new AppError(401, 'AUTH_EXPIRED', '登录已过期，请重新登录。');
      }

      if (session.status !== 'active') {
        if (optional) return null;
        throw new AppError(403, 'ACCOUNT_DISABLED', '该账号当前不可用。');
      }

      return {
        user: toPublicUser(session),
        tokenHash,
        expiresAt: Number(session.expires_at)
      };
    },

    logout(authContext) {
      if (!authContext) return;
      userRepo.revokeSession(authContext.tokenHash);
      logger.info('auth.logout', {userId: authContext.user.id, username: authContext.user.username});
    }
  };
}
