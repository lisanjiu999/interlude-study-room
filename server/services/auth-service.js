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
    register({username, displayName, phone, password, ipAddress = '', userAgent = ''}) {
      const cleanUsername = Validators.username(username);
      const cleanDisplayName = Validators.displayName(displayName);
      const cleanPhone = Validators.phone(phone);
      const cleanPassword = Validators.password(password);

      if (userRepo.findByUsername(cleanUsername)) {
        throw new AppError(409, 'DUPLICATE_USER', '该账号已被注册，请更换一个账号名。');
      }
      if (userRepo.findByPhone(cleanPhone)) {
        throw new AppError(409, 'DUPLICATE_PHONE', '该手机号已绑定账号，请直接登录。');
      }

      const passwordHash = hashPassword(cleanPassword);
      // Public self-registration strictly assigns 'learner' role; privilege escalation via role payload is ignored
      const created = userRepo.createUser({
        username: cleanUsername,
        displayName: cleanDisplayName,
        phone: cleanPhone,
        passwordHash,
        role: 'learner'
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

      userRepo.appendAuditLog({
        userId: created.id,
        action: 'auth.register',
        targetType: 'users',
        targetId: String(created.id),
        detail: `新自习学员注册：${cleanUsername}`,
        ipAddress
      });
      logger.info('auth.register', {userId: created.id, username: cleanUsername, phone: cleanPhone});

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
        userRepo.appendAuditLog({
          userId: userRow ? userRow.id : null,
          action: 'auth.login_failed',
          targetType: 'users',
          targetId: cleanUsername,
          detail: '账号或密码校验未通过',
          ipAddress
        });
        throw new AppError(401, 'INVALID_CREDENTIALS', '账号或密码不正确。');
      }

      if (userRow.status !== 'active') {
        throw new AppError(403, 'ACCOUNT_DISABLED', '该账号已被停用，请联系督学管理员。');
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

      userRepo.appendAuditLog({
        userId: userRow.id,
        action: 'auth.login',
        targetType: 'users',
        targetId: String(userRow.id),
        detail: `用户登录成功（角色：${userRow.role}）`,
        ipAddress
      });
      logger.info('auth.login', {userId: userRow.id, username: userRow.username, role: userRow.role});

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
        throw new AppError(401, 'AUTH_REQUIRED', '请先登录书房通行证后再操作。');
      }

      const tokenHash = hashSessionToken(rawToken);
      const session = userRepo.findSessionWithUser(tokenHash);
      if (!session || session.revoked_at !== null) {
        if (optional) return null;
        throw new AppError(401, 'AUTH_REQUIRED', '登录状态已失效或已注销，请重新登录。');
      }

      if (Number(session.expires_at) <= Date.now()) {
        if (optional) return null;
        throw new AppError(401, 'AUTH_EXPIRED', '登录会话已过期，请重新登录。');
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

    requireRole(authContext, allowedRoles, {ipAddress = '', path = ''} = {}) {
      if (!authContext?.user) {
        throw new AppError(401, 'AUTH_REQUIRED', '请先登录书房通行证后再操作。');
      }
      if (!allowedRoles.includes(authContext.user.role)) {
        userRepo.appendAuditLog({
          userId: authContext.user.id,
          action: 'security.role_forbidden',
          targetType: 'endpoint',
          targetId: path,
          detail: `角色 ${authContext.user.role} 尝试访问需要 ${allowedRoles.join('/')} 权限的接口`,
          ipAddress
        });
        throw new AppError(403, 'FORBIDDEN', '当前账号角色无权执行该操作。');
      }
    },

    logout(authContext, {ipAddress = ''} = {}) {
      if (!authContext) return;
      userRepo.revokeSession(authContext.tokenHash);
      userRepo.appendAuditLog({
        userId: authContext.user.id,
        action: 'auth.logout',
        targetType: 'auth_sessions',
        targetId: String(authContext.user.id),
        detail: '用户主动注销会话',
        ipAddress
      });
      logger.info('auth.logout', {userId: authContext.user.id, username: authContext.user.username});
    }
  };
}
