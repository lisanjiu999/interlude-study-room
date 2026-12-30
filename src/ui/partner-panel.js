import {$, all, labelButton} from '../core/dom.js';
import {write} from '../session.js';

export function createPartnerPanel({getScene, getPref, setPref, director, respond, closeSheet, onPreferencesChanged, requestDesktopNotify, toast}) {
  let cameraLoaded = false;
  let cameraLoading = null;

  function syncBookControl(status) {
    const scene = getScene();
    const control = $('book-control');
    const down = scene?.bookDown ?? false;
    control.hidden = !scene || $('stage').dataset.seat !== 'sofa';
    control.disabled = ['bookDown', 'bookUp'].includes(status.active) ||
      status.queued.some(item => item.event === 'bookDown' || item.event === 'bookUp');
    control.dataset.act = down ? 'bookUp' : 'bookDown';
    labelButton(control, down ? '继续阅读' : '暂时放下书', down ? 'book-open' : 'book-marked');
  }

  function renderDirectorStatus(status) {
    const pending = status.queued.map(item => item.label);
    $('interaction-status').textContent = status.active
      ? (pending.length ? '正在' + status.label + '，接着' + pending.join('、') : '正在' + status.label)
      : '可以和小深打个招呼';
    $('cancel-interaction').hidden = !status.active && !pending.length;
    $('stage').dataset.interaction = status.active ?? 'idle';
    $('stage').dataset.queued = String(pending.length);
    syncBookControl(status);
  }

  function syncPreferenceInputs() {
    const pref = getPref();
    $('focus-min').value = String(pref.focus);
    $('break-min').value = String(pref.break);
    $('mode').value = pref.companion;
    $('lighting-mode').value = pref.lighting ?? 'day';
    $('motion').checked = pref.motion;
    $('auto-break').checked = pref.autoBreak;
    if ($('hide-clock-focus')) $('hide-clock-focus').checked = !!pref.hideClockDuringFocus;
    if ($('chime-enabled')) $('chime-enabled').checked = pref.chimeEnabled !== false;
    $('desktop-notify').checked = !!pref.desktopNotify;
    for (const [id, key] of [['proactive-enabled', 'proactiveEnabled'], ['quiet-hours', 'quietHours'], ['celebration', 'celebration']]) {
      $(id).checked = pref[key];
    }
    for (const [id, key] of [['proactive-minutes', 'proactiveMinutes'], ['proactive-limit', 'proactiveLimit'], ['quiet-start', 'quietStart'], ['quiet-end', 'quietEnd']]) {
      $(id).value = String(pref[key]);
    }
  }

  function renderPartnerOptions() {
    const pref = getPref();
    const quiet = pref.companion === 'quiet';
    const cadence = director.interval() / 60000;
    const expected = Math.max(0, Math.ceil(pref.focus / cadence) - 1);
    const scheduled = Math.min(expected, pref.proactiveLimit);
    $('proactive-enabled').disabled = quiet;
    for (const id of ['proactive-minutes', 'proactive-limit', 'quiet-hours']) {
      $(id).disabled = quiet || !pref.proactiveEnabled;
    }
    for (const id of ['quiet-start', 'quiet-end']) {
      $(id).disabled = quiet || !pref.proactiveEnabled || !pref.quietHours;
    }
    $('proactive-note').textContent = quiet
      ? '安静陪读时，只回应你主动发起的互动。'
      : !pref.proactiveEnabled
        ? '主动互动已关闭。'
        : pref.focus + ' 分钟专注 · 预计 ' + scheduled + ' 次' + (scheduled < expected ? '（受每段上限限制）' : '') + '。';
  }

  // Lazy-load MediaPipe camera controller only when user opens or clicks the experimental toggle.
  function ensureCameraModule() {
    if (cameraLoaded) return Promise.resolve(true);
    if (cameraLoading) return cameraLoading;
    const toggle = $('wave-camera-toggle');
    toggle.disabled = true;
    cameraLoading = import('../wave-camera.js').then(({waveCamera}) => {
      cameraLoaded = true;
      toggle.disabled = false;
      waveCamera({
        button: toggle,
        indicator: $('wave-camera-stop'),
        status: $('wave-camera-status'),
        video: $('wave-camera-preview'),
        onWave: () => respond('wave'),
        onStretch: () => respond('stretch')
      });
      return true;
    }).catch(() => {
      toggle.disabled = false;
      $('wave-camera-status').textContent = '摄像头模块加载失败，请刷新重试。';
      return false;
    }).finally(() => {
      cameraLoading = null;
    });
    return cameraLoading;
  }

  $('experimental-camera').addEventListener('toggle', e => {
    if (e.currentTarget.open) ensureCameraModule();
  });

  $('wave-camera-toggle').onclick = async () => {
    if (cameraLoaded) return;
    const ready = await ensureCameraModule();
    if (ready) $('wave-camera-toggle').click();
  };

  all('[data-act]').forEach(b => {
    b.onclick = () => {
      closeSheet();
      respond(b.dataset.act);
    };
  });

  $('cancel-interaction').onclick = () => director.cancel();

  const preferenceIds = [
    'focus-min', 'break-min', 'mode', 'lighting-mode', 'motion', 'auto-break', 'hide-clock-focus', 'chime-enabled', 'desktop-notify',
    'proactive-enabled', 'proactive-minutes', 'proactive-limit',
    'quiet-hours', 'quiet-start', 'quiet-end', 'celebration'
  ];

  for (const id of preferenceIds) {
    $(id).onchange = async () => {
      const pref = getPref();
      if (!$('focus-min').value || !$('break-min').value || !$('focus-min').checkValidity() || !$('break-min').checkValidity()) {
        toast('请输入范围内的分钟数。');
        $('focus-min').value = String(pref.focus);
        $('break-min').value = String(pref.break);
        return;
      }
      if (!$('quiet-start').checkValidity() || !$('quiet-end').checkValidity()) {
        toast('请选择有效的勿扰时间。');
        return;
      }
      const companion = $('mode').value;
      const enteredActive = id === 'mode' && companion === 'active' && pref.companion !== 'active';
      if (id === 'mode' && companion !== 'quiet') {
        $('proactive-enabled').checked = true;
        $('proactive-minutes').value = companion === 'active' ? '8' : '12';
        $('proactive-limit').value = companion === 'active' ? '8' : '4';
      }
      let desktopNotify = $('desktop-notify').checked;
      if (id === 'desktop-notify' && desktopNotify && requestDesktopNotify) {
        const granted = await requestDesktopNotify();
        if (!granted) {
          desktopNotify = false;
          $('desktop-notify').checked = false;
        }
      }
      const nextPref = {
        ...pref,
        focus: +$('focus-min').value,
        break: +$('break-min').value,
        companion,
        lighting: $('lighting-mode').value,
        motion: $('motion').checked,
        autoBreak: $('auto-break').checked,
        hideClockDuringFocus: Boolean($('hide-clock-focus')?.checked),
        chimeEnabled: $('chime-enabled') ? $('chime-enabled').checked : true,
        desktopNotify,
        proactiveEnabled: $('proactive-enabled').checked,
        proactiveMinutes: +$('proactive-minutes').value,
        proactiveLimit: +$('proactive-limit').value,
        quietHours: $('quiet-hours').checked,
        quietStart: $('quiet-start').value,
        quietEnd: $('quiet-end').value,
        celebration: $('celebration').checked
      };
      setPref(nextPref);
      if (!write('preferences', nextPref)) {
        toast('偏好只在此页生效，请检查浏览器存储空间和权限。');
      }
      getScene()?.setMotion(nextPref.motion);
      director.preferencesChanged({enteredActive});
      renderPartnerOptions();
      onPreferencesChanged();
    };
  }

  syncPreferenceInputs();
  renderPartnerOptions();

  return {
    syncBookControl,
    renderDirectorStatus,
    renderPartnerOptions,
    syncPreferenceInputs
  };
}
