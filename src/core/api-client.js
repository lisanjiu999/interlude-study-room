export class ApiClientError extends Error {
  constructor(message, {status = 0, code = 'NETWORK_ERROR'} = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export function createApiClient({onAuthInvalid = () => {}} = {}) {
  async function request(path, {method = 'GET', body, query, skipAuthRedirect = false} = {}) {
    let url = path;
    if (query && typeof query === 'object') {
      const sp = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') {
          sp.set(k, String(v));
        }
      }
      const qs = sp.toString();
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }

    let response;
    try {
      response = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: body !== undefined ? {'Content-Type': 'application/json'} : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
    } catch {
      throw new ApiClientError('网络连接异常，暂时无法连接书房服务端，请检查网络或服务状态后重试。', {
        status: 0,
        code: 'NETWORK_ERROR'
      });
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      throw new ApiClientError('服务端响应格式异常，请稍后重试。', {
        status: response.status,
        code: 'INVALID_RESPONSE'
      });
    }

    if (!response.ok || !payload?.ok) {
      const code = payload?.code || `HTTP_${response.status}`;
      const message = payload?.message || '请求未成功，请稍后重试。';
      if (!skipAuthRedirect && response.status === 401 && (code === 'AUTH_REQUIRED' || code === 'AUTH_EXPIRED')) {
        onAuthInvalid({code, message});
      }
      throw new ApiClientError(message, {status: response.status, code});
    }

    return payload;
  }

  return {
    get: (path, query, opts = {}) => request(path, {...opts, method: 'GET', query}),
    post: (path, body, opts = {}) => request(path, {...opts, method: 'POST', body}),
    put: (path, body, opts = {}) => request(path, {...opts, method: 'PUT', body}),
    patch: (path, body, opts = {}) => request(path, {...opts, method: 'PATCH', body})
  };
}

export function todayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
