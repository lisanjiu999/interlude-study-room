import {$, all, labelButton} from '../core/dom.js';
import {write} from '../session.js';
import {
  defaultSupervisionPref,
  normalizeSupervisionPref,
  pickReminderLine
} from '../core/focus-supervision.js';

export function createPartnerPanel({
  getScene,
  getPref,
  setPref,
  director,
  respond,
  closeSheet,
  onPreferencesChanged,
  requestDesktopNotify,
  isFocusActive = () => true,
  onBeforeAudio = () => {},
  onSupervisionRemind = () => {},
  onSupervisionRecover = () => {},
  toast
}) {
  let cameraController = null;
  let cameraLoading = null;
  let testSampleIdx = 0;

  function getSupervisionPref() {
    return normalizeSupervisionPref(getPref().supervision ?? defaultSupervisionPref());
  }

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

  function syncSupervisionInputs() {
    const sup = getSupervisionPref();
    if ($('sup-window-monitor')) $('sup-window-monitor').checked = sup.windowMonitor;
    if ($('sup-voice-remind')) $('sup-voice-remind').checked = sup.voiceRemind;
    if ($('sup-only-focus')) $('sup-only-focus').checked = sup.onlyDuringFocus;
    if ($('sup-sensitivity')) $('sup-sensitivity').value = sup.sensitivity;
    if ($('sup-cooldown')) $('sup-cooldown').value = String(sup.cooldownSec);
    if ($('sup-block-words')) $('sup-block-words').value = sup.customBlockWords;
    if ($('sup-allow-words')) $('sup-allow-words').value = sup.customAllowWords;
  }

  function syncPreferenceInputs() {
    const pref = getPref();
    $('focus-min').value = String(pref.focus);
    $('break-min').value = String(pref.break);
    $('mode').value = pref.companion;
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
    syncSupervisionInputs();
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

  function renderSupervisionUI(snapshot) {
    const badge = $('supervision-badge');
    const toggleBtn = $('supervision-toggle');
    const windowReadout = $('supervision-window-readout');
    const metricsEl = $('supervision-metrics');

    const running = Boolean(snapshot?.running);
    if (toggleBtn) {
      const span = toggleBtn.querySelector('span');
      if (span) span.textContent = running ? '关闭监督' : '开启摄像头监督';
    }
    if (badge) {
      badge.textContent = running ? (snapshot.label || '专注监督中') : '未开启';
      badge.dataset.state = running ? (snapshot.state || 'focused') : 'idle';
    }
    if (windowReadout) {
      if (running && getSupervisionPref().windowMonitor && snapshot?.windowInfo?.supported) {
        const proc = snapshot.windowInfo.processName || '';
        const title = snapshot.windowInfo.title || '';
        const cls = snapshot.windowClass?.label || '';
        const rawLabel = title ? `${proc ? proc + ' · ' : ''}${title.slice(0, 34)}` : (proc || '桌面');
        windowReadout.textContent = `前台窗口：${cls || rawLabel}`;
        windowReadout.hidden = false;
      } else if (running && getSupervisionPref().windowMonitor && snapshot?.windowInfo && !snapshot.windowInfo.supported) {
        windowReadout.textContent = '前台窗口检测仅支持 Windows 本机环境，当前使用摄像头视觉监督。';
        windowReadout.hidden = false;
      } else {
        windowReadout.hidden = true;
      }
    }
    if (metricsEl) {
      if (running && snapshot?.stats) {
        const focusedMin = Math.floor((snapshot.stats.focusedMs || 0) / 60000);
        const focusedSec = Math.floor(((snapshot.stats.focusedMs || 0) % 60000) / 1000);
        const focusStr = focusedMin > 0 ? `${focusedMin} 分 ${focusedSec} 秒` : `${focusedSec} 秒`;
        metricsEl.textContent = `本次稳定专注 ${focusStr} · 小深提醒 ${snapshot.stats.remindersCount || 0} 次`;
        metricsEl.hidden = false;
      } else {
        metricsEl.hidden = true;
      }
    }
  }

  function updateSupervisionPref(patch) {
    const pref = getPref();
    const nextSup = normalizeSupervisionPref({...getSupervisionPref(), ...patch});
    const nextPref = {...pref, supervision: nextSup};
    setPref(nextPref);
    if (!write('preferences', nextPref)) {
      toast('监督偏好仅在当前页生效，请检查浏览器存储权限。');
    }
    cameraController?.refreshConfig?.();
    onPreferencesChanged();
  }

  // Lazy-load MediaPipe camera & supervision controller only when user opens or clicks toggle.
  function ensureCameraModule() {
    if (cameraController) return Promise.resolve(cameraController);
    if (cameraLoading) return cameraLoading;
    const primaryToggle = $('supervision-toggle');
    const settingsToggle = $('wave-camera-toggle');
    if (primaryToggle) primaryToggle.disabled = true;
    if (settingsToggle) settingsToggle.disabled = true;

    cameraLoading = import('../wave-camera.js').then(({waveCamera}) => {
      if (primaryToggle) primaryToggle.disabled = false;
      if (settingsToggle) settingsToggle.disabled = false;
      cameraController = waveCamera({
        button: settingsToggle,
        extraButtons: [primaryToggle],
        indicator: $('wave-camera-stop'),
        status: $('wave-camera-status'),
        extraStatuses: [$('supervision-live-status')],
        video: $('wave-camera-preview'),
        extraVideos: [$('supervision-camera-preview')],
        onWave: () => respond('wave'),
        onStretch: () => respond('stretch'),
        getSupervisionConfig: () => getSupervisionPref(),
        isFocusActive,
        onSupervisionUpdate: renderSupervisionUI,
        onSupervisionRemind: (reminder, snapshot) => onSupervisionRemind(reminder, snapshot),
        onSupervisionRecover: snapshot => onSupervisionRecover(snapshot)
      });
      return cameraController;
    }).catch(() => {
      if (primaryToggle) primaryToggle.disabled = false;
      if (settingsToggle) settingsToggle.disabled = false;
      const errMsg = '摄像头监督模块加载失败，请刷新重试。';
      if ($('wave-camera-status')) $('wave-camera-status').textContent = errMsg;
      if ($('supervision-live-status')) $('supervision-live-status').textContent = errMsg;
      return null;
    }).finally(() => {
      cameraLoading = null;
    });
    return cameraLoading;
  }

  async function handleToggleClick() {
    onBeforeAudio();
    if (cameraController) {
      if (cameraController.running) cameraController.stop();
      else cameraController.start();
      return;
    }
    const controller = await ensureCameraModule();
    if (controller) controller.start();
  }

  $('experimental-camera')?.addEventListener('toggle', e => {
    if (e.currentTarget.open) ensureCameraModule();
  });

  if ($('wave-camera-toggle')) {
    $('wave-camera-toggle').onclick = handleToggleClick;
  }
  if ($('supervision-toggle')) {
    $('supervision-toggle').onclick = handleToggleClick;
  }
  if ($('supervision-test-remind')) {
    $('supervision-test-remind').onclick = () => {
      onBeforeAudio();
      const sampleTypes = ['gaming', 'distracted', 'phone', 'drowsy'];
      const type = sampleTypes[testSampleIdx % sampleTypes.length];
      testSampleIdx += 1;
      const reminder = pickReminderLine(type, testSampleIdx);
      onSupervisionRemind(reminder, {state: type, label: reminder.label, isTest: true});
    };
  }

  // Bind supervision preference controls.
  $('sup-window-monitor')?.addEventListener('change', e => {
    updateSupervisionPref({windowMonitor: e.currentTarget.checked});
  });
  $('sup-voice-remind')?.addEventListener('change', e => {
    updateSupervisionPref({voiceRemind: e.currentTarget.checked});
  });
  $('sup-only-focus')?.addEventListener('change', e => {
    updateSupervisionPref({onlyDuringFocus: e.currentTarget.checked});
  });
  $('sup-sensitivity')?.addEventListener('change', e => {
    updateSupervisionPref({sensitivity: e.currentTarget.value});
  });
  $('sup-cooldown')?.addEventListener('change', e => {
    updateSupervisionPref({cooldownSec: Number(e.currentTarget.value)});
  });
  $('sup-block-words')?.addEventListener('change', e => {
    updateSupervisionPref({customBlockWords: e.currentTarget.value});
    toast('已更新游戏/摸鱼监测关键词。');
  });
  $('sup-allow-words')?.addEventListener('change', e => {
    updateSupervisionPref({customAllowWords: e.currentTarget.value});
    toast('已更新学习白名单关键词。');
  });

  all('[data-act]').forEach(b => {
    b.onclick = () => {
      onBeforeAudio();
      closeSheet();
      respond(b.dataset.act);
    };
  });

  $('cancel-interaction').onclick = () => director.cancel();

  const preferenceIds = [
    'focus-min', 'break-min', 'mode', 'motion', 'auto-break', 'hide-clock-focus', 'chime-enabled', 'desktop-notify',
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
