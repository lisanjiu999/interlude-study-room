export function initPWA({installButton, toast = () => {}} = {}) {
  let deferredPrompt = null;

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  function syncInstallButton() {
    if (!installButton) return;
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    installButton.hidden = standalone || !deferredPrompt;
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    syncInstallButton();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    syncInstallButton();
    toast('已安装到桌面，之后可直接从桌面打开自习室。');
  });

  if (installButton) {
    installButton.onclick = async () => {
      if (!deferredPrompt) return;
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      syncInstallButton();
      try {
        await promptEvent.prompt();
        await promptEvent.userChoice;
      } catch {}
    };
    syncInstallButton();
  }
}

export function createDesktopNotifier({isEnabled, toast = () => {}} = {}) {
  const supported = typeof Notification === 'function';

  async function requestPermission() {
    if (!supported) {
      toast('当前浏览器不支持桌面系统通知。');
      return false;
    }
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') {
      toast('浏览器已拦截通知权限，请在地址栏权限设置中允许。');
      return false;
    }
    try {
      const result = await Notification.requestPermission();
      if (result !== 'granted') toast('未授予通知权限，计时结束时仍会在页面内提醒。');
      return result === 'granted';
    } catch {
      return false;
    }
  }

  function notify(title, body) {
    if (!supported || !isEnabled?.() || !document.hidden || Notification.permission !== 'granted') return;
    try {
      const n = new Notification(title, {body, icon: '/icon.svg', tag: 'interlude-timer', silent: false});
      n.onclick = () => {
        window.focus();
        n.close();
      };
    } catch {}
  }

  return {supported, requestPermission, notify};
}
