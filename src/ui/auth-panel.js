import {$} from '../core/dom.js';

export function createAuthPanel({api, onAuthenticated, onLoggedOut, toast}) {
  const gate = $('auth-gate');
  const subtitleEl = $('auth-subtitle');
  const alertBox = $('auth-alert');
  const tabLogin = $('auth-tab-login');
  const tabRegister = $('auth-tab-register');
  const form = $('auth-form');
  const registerFields = $('auth-register-fields');
  const usernameInput = $('auth-username');
  const displayNameInput = $('auth-display-name');
  const passwordInput = $('auth-password');
  const submitBtn = $('auth-submit');
  const closeBtn = $('auth-close');
  const skipBtn = $('auth-skip');

  const guestBtn = $('account-guest-btn');
  const accountTrigger = $('account-trigger');
  const accountPopover = $('account-popover');
  const accountAvatar = $('account-avatar');
  const accountSyncDot = $('account-sync-dot');
  const accountName = $('account-name');
  const accountUsername = $('account-username');
  const syncBadge = $('cloud-sync-badge');
  const logoutBtn = $('account-logout');

  const DEFAULT_SUBTITLE = '登录或创建一个简单账号，把观察簿、专注手记、今日小结和桌面摆件跨设备保存下来。';

  function setAccountMenuOpen(open) {
    if (!accountPopover || !accountTrigger) return;
    accountPopover.hidden = !open;
    accountTrigger.setAttribute('aria-expanded', String(open));
  }

  if (accountTrigger && accountPopover) {
    accountTrigger.onclick = e => {
      e.stopPropagation();
      setAccountMenuOpen(accountPopover.hidden);
    };
    document.addEventListener('pointerdown', e => {
      if (accountPopover.hidden) return;
      if (accountPopover.contains(e.target) || accountTrigger.contains(e.target)) return;
      setAccountMenuOpen(false);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !accountPopover.hidden) setAccountMenuOpen(false);
    });
  }

  let mode = 'login';
  let currentUser = null;
  let submitting = false;

  function showAlert(msg, kind = 'error') {
    if (!msg) {
      alertBox.hidden = true;
      alertBox.textContent = '';
      return;
    }
    alertBox.dataset.kind = kind;
    alertBox.textContent = msg;
    alertBox.hidden = false;
  }

  function setMode(nextMode) {
    mode = nextMode === 'register' ? 'register' : 'login';
    const isReg = mode === 'register';
    tabLogin.setAttribute('aria-pressed', String(!isReg));
    tabRegister.setAttribute('aria-pressed', String(isReg));
    registerFields.hidden = !isReg;
    passwordInput.autocomplete = isReg ? 'new-password' : 'current-password';
    submitBtn.textContent = isReg ? '注册并保存进度' : '登录并同步';
    showAlert('');
  }

  function openModal({mode: nextMode = 'login', subtitle = DEFAULT_SUBTITLE, notice = ''} = {}) {
    setMode(nextMode);
    if (subtitleEl) subtitleEl.textContent = subtitle || DEFAULT_SUBTITLE;
    if (notice) showAlert(notice, 'info');
    gate.hidden = false;
    setAccountMenuOpen(false);
    setTimeout(() => usernameInput?.focus(), 30);
  }

  function closeModal() {
    gate.hidden = true;
    showAlert('');
  }

  function applyUserToHud(user) {
    currentUser = user;
    const loggedIn = Boolean(user);
    if (guestBtn) guestBtn.hidden = loggedIn;
    if (accountTrigger) accountTrigger.hidden = !loggedIn;

    if (!loggedIn) {
      setAccountMenuOpen(false);
      return;
    }

    gate.hidden = true;
    accountName.textContent = user.displayName || user.username;
    if (accountUsername) accountUsername.textContent = `@${user.username}`;
    if (accountAvatar) accountAvatar.textContent = (user.displayName || user.username || '友').trim().slice(0, 1);
  }

  function setSyncState(state, detail = '') {
    if (accountSyncDot) accountSyncDot.dataset.state = state;
    if (!syncBadge) return;
    syncBadge.dataset.state = state;
    if (state === 'syncing') syncBadge.textContent = '云端同步中…';
    else if (state === 'error') syncBadge.textContent = detail || '云端离线';
    else syncBadge.textContent = '云端已同步';
  }

  if (guestBtn) {
    guestBtn.onclick = () => openModal({mode: 'login'});
  }
  if (closeBtn) closeBtn.onclick = () => closeModal();
  if (skipBtn) skipBtn.onclick = () => closeModal();
  gate.addEventListener('click', e => {
    if (e.target === gate) closeModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !gate.hidden) {
      e.stopPropagation();
      closeModal();
    }
  }, true);

  tabLogin.onclick = () => setMode('login');
  tabRegister.onclick = () => setMode('register');

  form.onsubmit = async event => {
    event.preventDefault();
    if (submitting) return;

    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
      showAlert('账号需为 3~24 位字母、数字或下划线。');
      usernameInput.focus();
      return;
    }
    if (password.length < 6 || password.length > 64) {
      showAlert('密码长度需在 6~64 位之间。');
      passwordInput.focus();
      return;
    }

    let payload = {username, password};
    if (mode === 'register') {
      const displayName = displayNameInput.value.trim();
      if (displayName && displayName.length > 24) {
        showAlert('昵称最多 24 个字符。');
        displayNameInput.focus();
        return;
      }
      if (displayName) payload = {...payload, displayName};
    }

    submitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = mode === 'register' ? '正在注册…' : '正在登录…';
    showAlert('');

    try {
      const endpoint = mode === 'register' ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const res = await api.post(endpoint, payload, {skipAuthRedirect: true});
      passwordInput.value = '';
      applyUserToHud(res.data.user);
      toast(mode === 'register'
        ? `欢迎加入花房，${res.data.user.displayName}！进度已开启云端保存。`
        : `欢迎回来，${res.data.user.displayName}`);
      await onAuthenticated(res.data.user, {justRegistered: mode === 'register'});
    } catch (err) {
      showAlert(err.message || '未能登录，请检查账号与密码。');
    } finally {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = mode === 'register' ? '注册并保存进度' : '登录并同步';
    }
  };

  logoutBtn.onclick = async () => {
    logoutBtn.disabled = true;
    try {
      await api.post('/api/v1/auth/logout', {}, {skipAuthRedirect: true});
    } catch {
      // Clear local session state even if offline
    } finally {
      logoutBtn.disabled = false;
    }
    applyUserToHud(null);
    toast('已退出登录，当前可在本地继续使用。');
    onLoggedOut();
  };

  async function initSession() {
    try {
      const res = await api.get('/api/v1/auth/me', null, {skipAuthRedirect: true});
      applyUserToHud(res.data.user);
      await onAuthenticated(res.data.user, {initialPath: location.pathname});
    } catch {
      // Guest-first: stay right in the room with no forced login popup!
      applyUserToHud(null);
    }
  }

  function notifySessionInvalid() {
    if (!currentUser) return;
    applyUserToHud(null);
    toast('登录状态已过期，已切回本地模式，随时可重新登录同步。');
    onLoggedOut();
  }

  return {
    get user() { return currentUser; },
    get isAuthenticated() { return Boolean(currentUser); },
    initSession,
    openModal,
    closeModal,
    notifySessionInvalid,
    setSyncState
  };
}
