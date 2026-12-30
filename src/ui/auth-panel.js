import {$} from '../core/dom.js';

export function createAuthPanel({api, onAuthenticated, onLoggedOut, toast}) {
  const stage = $('stage');
  const gate = $('auth-gate');
  const alertBox = $('auth-alert');
  const tabLogin = $('auth-tab-login');
  const tabRegister = $('auth-tab-register');
  const form = $('auth-form');
  const registerFields = $('auth-register-fields');
  const usernameInput = $('auth-username');
  const displayNameInput = $('auth-display-name');
  const phoneInput = $('auth-phone');
  const passwordInput = $('auth-password');
  const submitBtn = $('auth-submit');

  const accountBar = $('account-bar');
  const accountTrigger = $('account-trigger');
  const accountPopover = $('account-popover');
  const accountAvatar = $('account-avatar');
  const accountSyncDot = $('account-sync-dot');
  const accountName = $('account-name');
  const accountRole = $('account-role');
  const accountPhone = $('account-phone');
  const syncBadge = $('cloud-sync-badge');
  const logoutBtn = $('account-logout');
  const supervisorNavBtn = $('supervisor-open');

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
  let pendingRedirect = null;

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
    mode = nextMode;
    const isReg = mode === 'register';
    tabLogin.setAttribute('aria-pressed', String(!isReg));
    tabRegister.setAttribute('aria-pressed', String(isReg));
    registerFields.hidden = !isReg;
    displayNameInput.required = isReg;
    phoneInput.required = isReg;
    submitBtn.textContent = isReg ? '注册并进入书房' : '进入雨后书房';
    showAlert('');
  }

  function applyUserToHud(user) {
    currentUser = user;
    const loggedIn = Boolean(user);
    stage.classList.toggle('auth-locked', !loggedIn);
    gate.hidden = loggedIn;
    accountBar.hidden = !loggedIn;

    if (!loggedIn) {
      supervisorNavBtn.hidden = true;
      setAccountMenuOpen(false);
      return;
    }

    const isSupervisor = user.role === 'supervisor';
    accountName.textContent = user.displayName;
    if (accountAvatar) accountAvatar.textContent = (user.displayName || user.username || '友').trim().slice(0, 1);
    accountRole.textContent = isSupervisor ? '督学管理员' : '自习学员';
    accountRole.dataset.role = user.role;
    accountPhone.textContent = user.phoneMasked;
    supervisorNavBtn.hidden = !isSupervisor;
  }

  function setSyncState(state, detail = '') {
    if (accountSyncDot) accountSyncDot.dataset.state = state;
    if (!syncBadge) return;
    syncBadge.dataset.state = state;
    if (state === 'syncing') syncBadge.textContent = '云端同步中…';
    else if (state === 'error') syncBadge.textContent = detail || '云端离线';
    else syncBadge.textContent = '云端已同步';
  }

  tabLogin.onclick = () => setMode('login');
  tabRegister.onclick = () => setMode('register');

  $('fill-demo-learner').onclick = () => {
    setMode('login');
    usernameInput.value = 'linxi';
    passwordInput.value = 'Study@2026';
    showAlert('已填入自习学员演示账号（linxi），点击下方按钮登录。', 'info');
  };

  $('fill-demo-supervisor').onclick = () => {
    setMode('login');
    usernameInput.value = 'mentor_shen';
    passwordInput.value = 'Mentor@2026';
    showAlert('已填入督学管理员演示账号（mentor_shen），登录后可开启督学台。', 'info');
  };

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
      const phone = phoneInput.value.trim();
      if (displayName.length < 2 || displayName.length > 24) {
        showAlert('昵称长度需在 2~24 个字符之间。');
        displayNameInput.focus();
        return;
      }
      if (!/^1[3-9]\d{9}$/.test(phone)) {
        showAlert('请输入有效的 11 位中国大陆手机号。');
        phoneInput.focus();
        return;
      }
      payload = {...payload, displayName, phone};
    }

    submitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = mode === 'register' ? '正在注册…' : '正在验证…';
    showAlert('');

    try {
      const endpoint = mode === 'register' ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const res = await api.post(endpoint, payload, {skipAuthRedirect: true});
      passwordInput.value = '';
      applyUserToHud(res.data.user);
      toast(`欢迎回来，${res.data.user.displayName}`);
      const targetRedirect = pendingRedirect;
      pendingRedirect = null;
      await onAuthenticated(res.data.user, {redirectPath: targetRedirect});
    } catch (err) {
      showAlert(err.message || '登录未成功，请核对账号与密码。');
    } finally {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = mode === 'register' ? '注册并进入书房' : '进入雨后书房';
    }
  };

  logoutBtn.onclick = async () => {
    logoutBtn.disabled = true;
    try {
      await api.post('/api/v1/auth/logout', {}, {skipAuthRedirect: true});
    } catch {
      // Even on network disconnect, clear local session state and return to auth gate
    } finally {
      logoutBtn.disabled = false;
    }
    applyUserToHud(null);
    setMode('login');
    showAlert('已安全注销会话，重新登录后可恢复云端数据。', 'info');
    onLoggedOut();
  };

  function handleUrlInterceptionNotice() {
    const params = new URLSearchParams(location.search);
    const reason = params.get('reason');
    const redirect = params.get('redirect');
    if (redirect) pendingRedirect = redirect;

    if (reason === 'auth_required') {
      showAlert(`未登录直连业务页面（${redirect || '受保护页面'}）已被服务端拦截，请先登录。`, 'error');
      history.replaceState(null, '', '/');
    } else if (reason === 'role_forbidden') {
      toast('越权访问已被服务端拦截：当前角色无权进入督学工作台。');
      history.replaceState(null, '', '/');
    }
  }

  async function initSession() {
    handleUrlInterceptionNotice();
    try {
      const res = await api.get('/api/v1/auth/me', null, {skipAuthRedirect: true});
      applyUserToHud(res.data.user);
      const initialPath = pendingRedirect || location.pathname;
      pendingRedirect = null;
      await onAuthenticated(res.data.user, {redirectPath: initialPath});
    } catch {
      applyUserToHud(null);
      if (location.pathname !== '/') {
        pendingRedirect = location.pathname;
        showAlert(`访问 ${location.pathname} 需要登录书房通行证。`, 'error');
        history.replaceState(null, '', '/');
      }
    }
  }

  function notifySessionInvalid({message} = {}) {
    applyUserToHud(null);
    setMode('login');
    showAlert(message || '登录会话已过期或失效，请重新登录。', 'error');
    onLoggedOut();
  }

  return {
    get user() { return currentUser; },
    get isAuthenticated() { return Boolean(currentUser); },
    initSession,
    notifySessionInvalid,
    setSyncState,
    requireLoginPrompt(reasonText = '请先登录书房通行证后再使用该功能。') {
      applyUserToHud(null);
      showAlert(reasonText, 'error');
      usernameInput.focus();
    }
  };
}
