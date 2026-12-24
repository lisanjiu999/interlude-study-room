import {AppError} from './security.js';

export function sendApiOk(res, data = null, {status = 200, message = 'ok', headers = {}} = {}) {
  const payload = {
    ok: true,
    code: 'OK',
    message,
    data
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) {
    res.setHeader(k, v);
  }
  res.setHeader('Content-Length', String(body.length));
  res.end(body);
}

export function sendApiError(res, err, logger = null, reqMeta = {}) {
  if (err instanceof AppError) {
    if (err.status >= 400 && logger) {
      logger.warn('api.business_error', {
        ...reqMeta,
        status: err.status,
        code: err.code,
        message: err.message
      });
    }
    const payload = {
      ok: false,
      code: err.code,
      message: err.message
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    res.statusCode = err.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', String(body.length));
    res.end(body);
    return;
  }

  // Unexpected internal error: log privately on server, NEVER leak stack traces or SQL table names to client
  logger?.error('api.unhandled_error', {
    ...reqMeta,
    errorName: err?.name || 'Error',
    errorMessage: err?.message || 'Unknown error'
  });

  const payload = {
    ok: false,
    code: 'INTERNAL_ERROR',
    message: '服务处理请求时发生异常，请稍后重试。'
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.statusCode = 500;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', String(body.length));
  res.end(body);
}
