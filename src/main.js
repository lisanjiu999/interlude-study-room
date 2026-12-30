import './style.css';
import {loadIcons} from './icons.js';
import {$, all, createToast, labelButton, node} from './core/dom.js';
import {
  MOOD_PRESETS,
  TIME_SLOTS,
  WEATHER_MODES,
  computeAtmosphere,
  formatContextCaption,
  normalizeLightingMode,
  normalizeWeatherMode
} from './core/atmosphere-state.js';
import {
  buildVoiceDelivery,
  createSpeechLipSync,
  splitSpeechSegments,
  synthesizeCloudSpeech,
  synthesizeLocalSpeech
} from './core/ai-companion.js';
import {loadRoomPack} from './core/room-pack.js';
import {createDesktopNotifier, initPWA} from './core/pwa.js';
import {createDesktopBridge} from './core/desktop-bridge.js';
import {roomUI} from './room-ui.js';
import {SoundDesk} from './audio.js';
import {CompanionVoice} from './voice.js';
import {CompanionDirector} from './director.js';
import {elapsed, formatTime, initial, read, write} from './session.js';
import {sessionStore} from './session-store.js';
import {createApiClient} from './core/api-client.js';
import {createConfirmDialog} from './ui/confirm-dialog.js';
import {createAuthPanel} from './ui/auth-panel.js';
import {createCheckinPanel} from './ui/checkin-panel.js';
import {createSupervisorPanel} from './ui/supervisor-panel.js';
import {createDecorPanel} from './ui/decor-panel.js';
import {createSoundPanel} from './ui/sound-panel.js';
import {createPartnerPanel} from './ui/partner-panel.js';
import {createAIChatPanel} from './ui/ai-chat.js';
import {createJournalPanel} from './ui/journal-panel.js';
import {createTimerPanel} from './ui/timer-panel.js';
import {createLighthouseBookPanel} from './ui/lighthouse-book-panel.js';
import {
  DEFAULT_BOOKMARK,
  DEFAULT_OBSERVATION_PREF,
  mergeHistoryWithPending,
  normalizeBookmark,
  normalizeObservationPref
} from './core/lighthouse-book.js';

loadIcons();

const toast = createToast();
const store = sessionStore();

let scene = null;
let state = store.state;
let activePage = 'study';
let cupViewer = null;
let cupLoading = null;

function createDefaultPref() {
  return {
    focus: 25,
    break: 5,
    // M11: New users default to quiet study mode; existing users keep their saved preference.
    companion: 'quiet',
    lighting: 'afternoon',
    weather: 'clear',
    soundSync: true,
    chimeEnabled: true,
    reduceFlash: false,
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    autoBreak: false,
    hideClockDuringFocus: false,
    desktopNotify: false,
    proactiveEnabled: false,
    proactiveMinutes: 12,
    proactiveLimit: 4,
    quietHours: false,
    quietStart: '22:00',
    quietEnd: '08:00',
    celebration: true,
    lighthouseBookmark: {...DEFAULT_BOOKMARK},
    observationBook: {...DEFAULT_OBSERVATION_PREF}
  };
}

let pref = {
  ...createDefaultPref(),
  ...read('preferences', {})
};
pref.lighthouseBookmark = normalizeBookmark(pref.lighthouseBookmark);
pref.observationBook = normalizeObservationPref(pref.observationBook);

function showCup(active) {
  if (cupViewer) {
    cupViewer.setActive(active);
    return;
  }
  if (!active || cupLoading) return;
  cupLoading = import('./cup-viewer.js').then(({createCupViewer}) => {
    cupViewer = createCupViewer($('cup-viewer'));
    cupViewer.setActive(activePage === 'cup');
  }).catch(() => {
    const host = $('cup-viewer');
    host.querySelector('[role=status]').textContent = '近看暂未加载，点击重新试一次。';
    const retry = host.querySelector('[data-cup-retry]');
    retry.hidden = false;
    retry.onclick = () => showCup(true);
  }).finally(() => { cupLoading = null; });
}

let soundPanel;
let currentAtmosphere = computeAtmosphere();

function renderAtmospherePopover() {
  const presetsEl = $('atmo-presets');
  const slotsEl = $('atmo-slots');
  const weathersEl = $('atmo-weathers');
  const flashEl = $('atmo-reduce-flash');
  const curLight = normalizeLightingMode(pref.lighting ?? 'afternoon');
  const curWeather = normalizeWeatherMode(pref.weather ?? 'clear');

  if (presetsEl) {
    presetsEl.replaceChildren(...MOOD_PRESETS.map(p => {
      const btn = node('button', p.label, 'atmo-chip');
      btn.type = 'button';
      btn.title = p.note;
      const active = curLight === p.lighting && curWeather === p.weather;
      btn.setAttribute('aria-pressed', String(active));
      btn.onclick = () => {
        applyAtmospherePref({lighting: p.lighting, weather: p.weather}, `已切换到「${p.label}」`);
        if (pref.soundSync !== false && p.audioMix) {
          sound.applyMix(p.audioMix);
        }
      };
      return btn;
    }));
  }

  if (slotsEl) {
    const slotChoices = [...TIME_SLOTS.map(s => ({id: s.id, label: s.label})), {id: 'auto', label: '跟随本地'}];
    slotsEl.replaceChildren(...slotChoices.map(s => {
      const btn = node('button', s.label, 'atmo-chip');
      btn.type = 'button';
      const active = curLight === s.id || (s.id === 'afternoon' && curLight === 'day') || (s.id === 'evening' && curLight === 'night');
      btn.setAttribute('aria-pressed', String(active));
      btn.onclick = () => applyAtmospherePref({lighting: s.id});
      return btn;
    }));
  }

  if (weathersEl) {
    const weatherChoices = [...WEATHER_MODES.map(w => ({id: w.id, label: w.label})), {id: 'audio', label: '随雨声'}];
    weathersEl.replaceChildren(...weatherChoices.map(w => {
      const btn = node('button', w.label, 'atmo-chip');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(curWeather === w.id));
      btn.onclick = () => applyAtmospherePref({weather: w.id});
      return btn;
    }));
  }

  if (flashEl) {
    flashEl.checked = Boolean(pref.reduceFlash);
  }
  const syncEl = $('atmo-sound-sync');
  if (syncEl) syncEl.checked = pref.soundSync !== false;
  const playBtn = $('atmo-play-sound');
  if (playBtn) {
    playBtn.textContent = sound.playing ? '暂停当前氛围声景' : '播放当前氛围声景';
    playBtn.setAttribute('aria-pressed', String(sound.playing));
  }
}

function applyAtmospherePref(patch, message = '') {
  pref = {
    ...pref,
    ...patch,
    lighting: normalizeLightingMode(patch.lighting ?? pref.lighting),
    weather: normalizeWeatherMode(patch.weather ?? pref.weather),
    reduceFlash: Boolean(patch.reduceFlash ?? pref.reduceFlash)
  };
  if (!write('preferences', pref)) toast('氛围偏好仅在当前页生效。');
  partnerPanel?.syncPreferenceInputs();
  syncAtmosphere();
  aiChatPanel?.renderBookmark();
  scheduleWorkspaceCloudSync();
  if (message) toast(message);
}

function setAtmospherePopoverOpen(open) {
  const pop = $('atmosphere-popover');
  const btn = $('lighting-toggle');
  if (!pop || !btn) return;
  pop.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  if (open) renderAtmospherePopover();
}

function syncAtmosphere() {
  const atmo = computeAtmosphere({
    lightingMode: pref.lighting ?? 'afternoon',
    weatherMode: pref.weather ?? 'clear',
    reduceFlash: Boolean(pref.reduceFlash),
    soundPlaying: sound.playing,
    levels: sound.levels
  });
  currentAtmosphere = atmo;
  scene?.setAtmosphere?.(atmo);
  const toggle = $('lighting-toggle');
  if (toggle) {
    const isNight = atmo.night >= 0.5;
    const isRain = atmo.rain >= 0.25;
    const iconName = isRain ? 'cloud-rain' : isNight ? 'moon-star' : 'sun';
    const prefix = pref.lighting === 'auto' ? `自动·${atmo.slotLabel}` : atmo.slotLabel;
    const label = `${prefix} · ${atmo.weatherLabel}`;
    labelButton(toggle, label, iconName, true);
    toggle.dataset.night = String(isNight);
    toggle.dataset.slot = atmo.slotId;
    toggle.title = `当前氛围：${label}（点击切换时段与天气）`;
  }
  $('stage').dataset.lighting = atmo.night >= 0.5 ? 'night' : 'day';
  $('stage').dataset.slot = atmo.slotId;
  $('stage').dataset.weather = atmo.weatherId;
  if (!$('atmosphere-popover')?.hidden) renderAtmospherePopover();
  lighthouseBookPanel?.render();
}

const sound = new SoundDesk(() => {
  soundPanel?.render();
  syncAtmosphere();
}, toast);

const lipSync = createSpeechLipSync(text => {
  $('partner-state').textContent = text;
});

const voice = new CompanionVoice(
  sound,
  text => {
    if (text) lipSync.stop();
    $('partner-state').textContent = text;
  },
  (event, text) => {
    const activeNote = state.active?.note || state.history[0]?.note || '';
    const todayStr = new Date().toDateString();
    const completedCount = state.history.filter(r => r.kind !== 'break' && new Date(r.ended).toDateString() === todayStr).length;
    const atmo = computeAtmosphere({lightingMode: pref.lighting ?? 'day', soundPlaying: sound.playing, levels: sound.levels});
    return formatContextCaption(event, text, {note: activeNote, completedCount, night: atmo.night});
  }
);

let partnerPanel;
const director = new CompanionDirector({
  voice,
  scene: () => scene,
  preferences: () => pref,
  onProactive: saveCues,
  change: status => partnerPanel?.renderDirectorStatus(status)
});

function respond(event, source = 'user') {
  const result = director.request(event, {source, sessionId: state.active?.id ?? null});
  if (source === 'user' && result === 'full') toast('小深还有几件事要回应，稍等一下吧。');
  return result;
}

let timerPanel;
let journalPanel;
let lighthouseBookPanel;
let checkinPanel;
let supervisorPanel;
let authPanel;
let aiChatPanel;
let lastUserActivityAt = Date.now();
let lastPointerTrackAt = 0;
let wasFocusing = false;
let preMuteMaster = null;
let desktopBridge = null;

const syncedRecordUids = new Set();
const serverIdByUid = new Map();
let cloudSyncTimer = null;

const confirmDialog = createConfirmDialog();
const api = createApiClient({
  onAuthInvalid(info) {
    authPanel?.notifySessionInvalid(info);
  }
});

function scheduleWorkspaceCloudSync() {
  if (!authPanel?.isAuthenticated) return;
  clearTimeout(cloudSyncTimer);
  authPanel.setSyncState('syncing');
  cloudSyncTimer = setTimeout(async () => {
    if (!authPanel?.isAuthenticated) return;
    try {
      await api.put('/api/v1/sync/state', {
        activeSession: state.active ?? null,
        draftTasks: state.draftTasks ?? [],
        preferences: pref,
        decorSlots: decorPanel.slots,
        seat: ui.seat
      });
      authPanel.setSyncState('synced');
    } catch {
      authPanel.setSyncState('error', '云端待重试');
    }
  }, 220);
}

async function syncNewRecordsToCloud() {
  if (!authPanel?.isAuthenticated) return;
  const unsynced = state.history.filter(r => r && r.id && !syncedRecordUids.has(r.id) && r.status !== 'voided');
  if (!unsynced.length) return;

  authPanel.setSyncState('syncing');
  let changedServerIds = false;
  for (const record of unsynced) {
    try {
      const res = await api.post('/api/v1/records', {
        clientRequestId: `rec-${record.id}`,
        uid: record.id,
        kind: record.kind,
        note: record.note ?? '',
        started: record.started,
        ended: record.ended,
        ms: record.ms,
        pauses: record.pauses ?? 0,
        completed: Boolean(record.completed),
        tasks: record.tasks ?? []
      });
      const srvId = res.data?.record?.id;
      syncedRecordUids.add(record.id);
      if (srvId) {
        serverIdByUid.set(record.id, srvId);
        changedServerIds = true;
      }
    } catch {
      authPanel.setSyncState('error', '手记待同步');
      return;
    }
  }

  if (changedServerIds) {
    await store.update(s => ({
      ...s,
      history: s.history.map(item => serverIdByUid.has(item.id) ? {...item, serverId: serverIdByUid.get(item.id)} : item)
    }));
    adopt();
  }
  authPanel.setSyncState('synced');
}

function markUserActivity() {
  lastUserActivityAt = Date.now();
}

window.addEventListener('pointerdown', markUserActivity, {passive: true});
window.addEventListener('keydown', markUserActivity, {passive: true});
window.addEventListener('touchstart', markUserActivity, {passive: true});
window.addEventListener('wheel', markUserActivity, {passive: true});
window.addEventListener('pointermove', () => {
  const now = Date.now();
  if (now - lastPointerTrackAt > 1000) {
    lastPointerTrackAt = now;
    lastUserActivityAt = now;
  }
}, {passive: true});

function syncFocusPresence(now = Date.now()) {
  const s = state.active;
  const running = Boolean(s && s.since !== null);
  const mode = !running ? 'idle' : s.kind === 'break' ? 'break' : 'focus';
  const totalSec = running && s.limit ? s.limit / 1000 : 0;
  const remainingSec = running && s.limit ? Math.max(0, (s.limit - elapsed(s, now)) / 1000) : Infinity;
  const idleSec = Math.max(0, (now - lastUserActivityAt) / 1000);
  if (mode === 'focus' && !wasFocusing && scene?.bookDown) {
    scene.act('bookUp', 2);
  }
  wasFocusing = mode === 'focus';
  scene?.setFocusState({
    mode,
    sessionId: running ? (s.id ?? '') : '',
    remainingSec,
    totalSec,
    idleSec
  });
  desktopBridge?.pushStatus();
}

function adopt() {
  if (state.active && !store.state.active) $('note').value = '';
  state = store.state;
  $('storage-note').hidden = !store.error;
  $('storage-reason').textContent = store.error ?? '';
  $('storage-detail').textContent = store.dirty
    ? '更改仅留在此页。关闭前请重试保存，或导出已结束的记录。'
    : '请检查浏览器的存储权限后重试。';
  $('save-state').hidden = !store.error;
  $('save-state').lastChild.textContent = store.dirty ? '未保存' : '存储受限';
  timerPanel?.refresh();
  aiChatPanel?.renderBookmark();
  lighthouseBookPanel?.render();
  syncFocusPresence();
  if (activePage === 'journal') journalPanel?.render();
}

async function commit(edit) {
  const result = await store.update(edit);
  adopt();
  if (result.error) {
    $('import-result').replaceChildren();
    if (activePage !== 'journal') toast(result.error + '。更改仅留在此页，请在手记中重试保存。');
  }
  if (result.changed && authPanel?.isAuthenticated) {
    syncNewRecordsToCloud();
    scheduleWorkspaceCloudSync();
  }
  return result;
}

function saveCues() {
  const {id, companionCues} = director.session;
  commit(s => s.active?.id === id && (s.active.companionCues?.count ?? 0) < companionCues.count
    ? {...s, active: {...s.active, companionCues}}
    : s);
}

$('retry-save').onclick = async () => {
  if (store.dirty) await store.retry();
  else store.sync();
  adopt();
  toast(store.error ? '仍无法保存，请检查空间和权限。' : '本地存储已恢复。');
};

const ui = roomUI(
  seat => {
    scene?.setView(seat);
    partnerPanel?.syncBookControl(director.status());
  },
  id => {
    activePage = id ?? 'study';
    if (id) setAtmospherePopoverOpen(false);
    if (id === 'journal') {
      if (store.error) $('toast').hidden = true;
      lighthouseBookPanel?.markBookViewed();
      lighthouseBookPanel?.render();
      journalPanel.render();
    }
    if (id === 'checkin') checkinPanel?.render();
    if (id === 'supervisor') supervisorPanel?.render();
    if (id === 'timer') timerPanel.renderSessionReview();
    if (id === 'task-review') timerPanel.renderTaskReview();
    if (id === 'furnish') decorPanel.render();
    if (id === 'partner') {
      aiChatPanel?.renderBookmark();
      aiChatPanel?.refreshTTSStatus();
    }
    showCup(id === 'cup');
  },
  {
    canOpen(id) {
      if (!authPanel?.isAuthenticated) {
        authPanel?.requireLoginPrompt('请先登录书房通行证后再打开该功能页面。');
        return false;
      }
      if (id === 'supervisor' && authPanel.user?.role !== 'supervisor') {
        toast('当前账号为自习学员，无权打开督学审批工作台。');
        return false;
      }
      return true;
    },
    beforeSwap() {
      stopTTS();
      lipSync.stop();
      scene?.holdForSeat?.(true);
      director.setSeatChanging(true);
      director.cancel();
      return scene?.whenSettled?.();
    },
    afterSwap(seat) {
      scene?.holdForSeat?.(false);
      if (seat) {
        respond(seat, 'seat');
        scheduleWorkspaceCloudSync();
      }
      director.setSeatChanging(false);
    },
    onToggleTimer() {
      if (authPanel?.isAuthenticated && state.active) {
        timerPanel?.toggle();
      }
    }
  }
);

const notifier = createDesktopNotifier({isEnabled: () => !!pref.desktopNotify, toast});
initPWA({installButton: $('install-pwa'), toast});

function buildDesktopStatus() {
  const s = state.active;
  const now = Date.now();
  let mode = 'idle';
  let clock = `${String(pref.focus ?? 25).padStart(2, '0')}:00`;
  if (s) {
    const ms = elapsed(s, now);
    const sec = s.limit ? Math.max(0, Math.ceil((s.limit - ms) / 1000)) : Math.floor(ms / 1000);
    clock = formatTime(sec);
    if (s.since === null) mode = 'paused';
    else mode = s.kind === 'break' ? 'break' : 'focus';
  }
  return {
    mode,
    clock,
    note: s?.note || $('note')?.value?.trim() || '',
    muted: sound.levels.master === 0,
    seat: ui.seat
  };
}

desktopBridge = createDesktopBridge({
  getStatus: buildDesktopStatus,
  onCommand(action) {
    if (action === 'toggle-mute') {
      if (sound.levels.master > 0) {
        preMuteMaster = sound.levels.master;
        sound.setLevel('master', 0);
        toast('已全局静音（再按 Ctrl+Alt+M 恢复）。');
      } else {
        sound.setLevel('master', preMuteMaster || 70);
        preMuteMaster = null;
        toast('已恢复书房声音。');
      }
      soundPanel?.render();
    } else if (action === 'toggle-timer') {
      timerPanel?.toggle();
    } else if (action === 'switch-seat') {
      $('swap')?.click();
    }
  }
});

const decorPanel = createDecorPanel({
  getScene: () => scene,
  toast,
  onChange: () => scheduleWorkspaceCloudSync()
});
soundPanel = createSoundPanel({sound, voice, toast});
checkinPanel = createCheckinPanel({api, confirmDialog, toast});
supervisorPanel = createSupervisorPanel({api, toast});
journalPanel = createJournalPanel({
  store,
  getState: () => state,
  getActivePage: () => activePage,
  openSheet: (id, trigger) => ui.open(id, trigger),
  adopt,
  api,
  confirmDialog,
  toast,
  async onRecordVoided(recordUid) {
    await store.update(s => ({
      ...s,
      history: s.history.filter(item => item.id !== recordUid)
    }));
    adopt();
  },
  async onRecordsImported(records) {
    if (!authPanel?.isAuthenticated) return;
    try {
      await api.post('/api/v1/sync/import', {records});
      await hydrateFromCloud(authPanel?.user?.id ?? null);
    } catch {
      authPanel.setSyncState('error', '导入待同步');
    }
  }
});
timerPanel = createTimerPanel({
  store,
  getState: () => state,
  getPref: () => pref,
  getActivePage: () => activePage,
  openSheet: (id, trigger) => ui.open(id, trigger),
  closeSheet: () => ui.close(),
  commit,
  adopt,
  director,
  respond,
  openJournalRecord: (record, trigger) => journalPanel.openRecord(record, trigger),
  checkJournalRollover: now => journalPanel.checkRollover(now),
  onTimerCompleted: ({kind, note}) => {
    const title = kind === 'break' ? '短休时间到啦' : '这一段专注完成啦';
    const body = note ? `《${note}》已完成，回到雨后书房歇一会儿吧。` : '回到雨后书房歇一会儿吧。';
    notifier.notify(title, body);
  },
  onChime: kind => {
    if (pref.chimeEnabled !== false) sound.playChime(kind);
  },
  onRecordTasksUpdated: async updatedRecord => {
    if (!authPanel?.isAuthenticated) return;
    const srvId = updatedRecord.serverId || serverIdByUid.get(updatedRecord.id);
    if (!srvId) return;
    try {
      await api.patch(`/api/v1/records/${srvId}/tasks`, {tasks: updatedRecord.tasks ?? []});
      authPanel.setSyncState('synced');
    } catch (err) {
      toast(err.message || '任务状态同步云端失败');
    }
  },
  getAIConfig: () => aiChatPanel?.config ?? null,
  toast
});

lighthouseBookPanel = createLighthouseBookPanel({
  getState: () => state,
  getPref: () => pref,
  getIsAuthenticated: () => Boolean(authPanel?.isAuthenticated),
  getIsNight: () => $('stage').dataset.lighting === 'night',
  getSeat: () => ui.seat,
  getAtmosphereInfo: () => currentAtmosphere,
  onChime: kind => {
    if (pref.chimeEnabled !== false) sound.playChime(kind);
  },
  onUpdatePref(patch) {
    pref = {
      ...pref,
      ...patch,
      lighthouseBookmark: normalizeBookmark(patch.lighthouseBookmark ?? pref.lighthouseBookmark),
      observationBook: normalizeObservationPref(patch.observationBook ?? pref.observationBook)
    };
    write('preferences', pref);
    partnerPanel?.syncPreferenceInputs();
    timerPanel?.refresh();
    scheduleWorkspaceCloudSync();
  },
  onQuickStart: opts => timerPanel.quickStart(opts),
  onResumeLast: (merged, resume) => {
    if (merged.addedCount > 0) {
      toast(`已带入 ${merged.addedCount} 项未完成任务，接着上次继续。`);
    } else if (resume.privacyHideTitle) {
      toast('已从上次的书签继续。');
    }
    return timerPanel.resumeStudy(merged);
  },
  onStartBreak: () => timerPanel.startBreak(),
  openSheet: (id, trigger) => ui.open(id, trigger),
  toast
});
let ttsController = null;
function stopTTS() {
  ttsController?.abort();
  ttsController = null;
  sound.stopVoiceBuffer();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  aiChatPanel?.stopVoiceInput?.();
  aiChatPanel?.setVoiceActivity('');
}

aiChatPanel = createAIChatPanel({
  getState: () => state,
  getIsNight: () => $('stage').dataset.lighting === 'night',
  onBeforeSend: () => {
    // Synchronously unlock AudioContext while still inside the user's click/submit gesture.
    sound.unlock();
  },
  onListeningChange: active => {
    sound.setMicDuck(active);
  },
  onPreviewAudio: async (wavBuffer, text) => {
    stopTTS();
    voice.stop();
    lipSync.stop();
    scene?.act('wave', 4);
    $('partner-state').textContent = '「' + text + '」';
    await sound.playVoiceBuffer(wavBuffer);
    $('partner-state').textContent = '';
  },
  onCompanionReply: async reply => {
    stopTTS();
    voice.stop();
    lipSync.stop();

    const cfg = aiChatPanel.config;
    const audible = sound.levels.voice > 0 && sound.levels.master > 0;
    if (cfg.ttsMode === 'cloud-qwen' && audible && cfg.dashscopeKey) {
      const controller = new AbortController();
      ttsController = controller;
      aiChatPanel.setVoiceActivity('正在轻声准备回应…');
      try {
        const isNight = $('stage').dataset.lighting === 'night';
        const delivery = buildVoiceDelivery({mood: reply.mood, isNight});
        const wavBuffer = await synthesizeCloudSpeech({
          text: reply.text,
          apiKey: cfg.dashscopeKey,
          baseUrl: cfg.dashscopeBaseUrl,
          voice: cfg.dashscopeVoice,
          model: /^(qwen-audio-3\.\d+-tts-|qwen3?-tts-vc)/i.test(cfg.dashscopeVoice)
            ? (cfg.dashscopeModel || 'qwen-audio-3.1-tts-flash')
            : 'qwen-audio-3.1-tts-flash',
          instruction: delivery.instruction,
          rate: delivery.rate,
          signal: controller.signal
        });
        if (ttsController !== controller || document.hidden) return;
        scene?.act(reply.mood, 4);
        $('partner-state').textContent = '「' + reply.text + '」';
        aiChatPanel.setVoiceActivity('小深正在说话…');
        await sound.playVoiceBuffer(wavBuffer);
        if (ttsController === controller) {
          ttsController = null;
          aiChatPanel.setVoiceActivity('');
          $('partner-state').textContent = '';
        }
        return;
      } catch (error) {
        if (ttsController !== controller) return;
        ttsController = null;
        aiChatPanel.setVoiceActivity('');
        toast(`云端语音暂不可用：${error?.message || '请检查百炼 Key 与网络'}`);
      }
    } else if (cfg.ttsMode === 'local-qwen' && audible) {
      const controller = new AbortController();
      ttsController = controller;
      // Keep replies <= 32 chars as a single fluid utterance so there is no mid-sentence pause.
      const segments = reply.text.length <= 32 ? [reply.text] : splitSpeechSegments(reply.text);
      aiChatPanel.setVoiceActivity('正在轻声准备回应…');
      try {
        let nextPromise = synthesizeLocalSpeech({text: segments[0], ttsUrl: cfg.ttsUrl, signal: controller.signal});
        for (let i = 0; i < segments.length; i++) {
          const wavBuffer = await nextPromise;
          if (ttsController !== controller || document.hidden) return;
          if (i + 1 < segments.length) {
            nextPromise = synthesizeLocalSpeech({text: segments[i + 1], ttsUrl: cfg.ttsUrl, signal: controller.signal});
          }
          // Trigger 3D gesture, subtitle, and real audio at the exact same instant!
          if (i === 0) scene?.act(reply.mood, 4);
          $('partner-state').textContent = '「' + segments[i] + '」';
          aiChatPanel.setVoiceActivity('小深正在说话…');
          await sound.playVoiceBuffer(wavBuffer);
          if (ttsController !== controller || document.hidden) return;
        }
        if (ttsController === controller) {
          ttsController = null;
          aiChatPanel.setVoiceActivity('');
          $('partner-state').textContent = '';
        }
        return;
      } catch (error) {
        if (ttsController !== controller) return;
        ttsController = null;
        aiChatPanel.setVoiceActivity('');
        const reason = error?.status === 503
          ? '本机 Qwen3-TTS 模型仍在加载中，稍等几秒再试。'
          : '未连上本机语音服务（4179），请确认已运行「启动小深语音.cmd」。';
        toast(reason);
      }
    } else if (cfg.ttsMode === 'browser' && audible && 'speechSynthesis' in window) {
      scene?.act(reply.mood, 4);
      aiChatPanel.setVoiceActivity('正在朗读…');
      try {
        const utter = new SpeechSynthesisUtterance(reply.text);
        utter.lang = 'zh-CN';
        utter.rate = 0.96;
        utter.volume = Math.min(1, (sound.levels.voice / 100) * (sound.levels.master / 100));
        utter.onend = utter.onerror = () => aiChatPanel.setVoiceActivity('');
        window.speechSynthesis.speak(utter);
      } catch {
        aiChatPanel.setVoiceActivity('');
      }
    } else {
      scene?.act(reply.mood, 4);
      aiChatPanel.setVoiceActivity('');
    }

    lipSync.speak(reply.text);
  },
  toast
});
partnerPanel = createPartnerPanel({
  getScene: () => scene,
  getPref: () => pref,
  setPref: next => { pref = next; },
  director,
  respond,
  closeSheet: () => ui.close(),
  onPreferencesChanged: () => {
    timerPanel.refresh();
    syncAtmosphere();
    scheduleWorkspaceCloudSync();
  },
  requestDesktopNotify: () => notifier.requestPermission(),
  toast
});

$('lighting-toggle').onclick = e => {
  e.stopPropagation();
  const pop = $('atmosphere-popover');
  if (!pop) return;
  setAtmospherePopoverOpen(pop.hidden);
};

$('atmo-close')?.addEventListener('click', () => setAtmospherePopoverOpen(false));
$('atmo-sound-sync')?.addEventListener('change', e => {
  applyAtmospherePref({soundSync: e.currentTarget.checked});
});
$('atmo-reduce-flash')?.addEventListener('change', e => {
  applyAtmospherePref({reduceFlash: e.currentTarget.checked});
});
$('atmo-play-sound')?.addEventListener('click', () => {
  if (sound.playing) {
    sound.pause();
  } else {
    const curLight = normalizeLightingMode(pref.lighting ?? 'afternoon');
    const curWeather = normalizeWeatherMode(pref.weather ?? 'clear');
    const match = MOOD_PRESETS.find(p => p.lighting === curLight && p.weather === curWeather);
    if (pref.soundSync !== false && match?.audioMix) {
      sound.applyMix(match.audioMix);
    }
    sound.start();
  }
  renderAtmospherePopover();
});
document.addEventListener('pointerdown', e => {
  const pop = $('atmosphere-popover');
  if (!pop || pop.hidden) return;
  if (pop.contains(e.target) || $('lighting-toggle')?.contains(e.target)) return;
  setAtmospherePopoverOpen(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('atmosphere-popover')?.hidden) {
    setAtmospherePopoverOpen(false);
  }
});

async function hydrateFromCloud(userId = null) {
  const res = await api.get('/api/v1/sync/bootstrap');
  const {state: cloudState, history: cloudRecords} = res.data;

  const previousSynced = new Set(syncedRecordUids);
  syncedRecordUids.clear();
  serverIdByUid.clear();
  const mappedHistory = (cloudRecords || []).map(r => {
    syncedRecordUids.add(r.uid);
    serverIdByUid.set(r.uid, r.id);
    return {
      id: r.uid,
      serverId: r.id,
      kind: r.kind,
      note: r.note,
      started: r.started,
      ended: r.ended,
      ms: r.ms,
      pauses: r.pauses,
      completed: r.completed,
      status: r.status,
      voidReason: r.voidReason,
      ...(r.tasks?.length ? {tasks: r.tasks} : {})
    };
  });

  // Reset to clean per-account defaults before applying this account's cloud preferences so accounts never leak.
  const basePref = createDefaultPref();
  const cloudPref = cloudState?.preferences && Object.keys(cloudState.preferences).length
    ? cloudState.preferences
    : {};
  pref = {
    ...basePref,
    ...cloudPref,
    lighthouseBookmark: normalizeBookmark(cloudPref.lighthouseBookmark),
    observationBook: normalizeObservationPref(cloudPref.observationBook)
  };
  write('preferences', pref);
  partnerPanel?.syncPreferenceInputs();
  partnerPanel?.renderPartnerOptions();
  syncAtmosphere();

  if (cloudState?.decorSlots) {
    decorPanel.setSlots(cloudState.decorSlots);
  }
  if (cloudState?.seat) {
    ui.setSeat(cloudState.seat);
  }

  // Preserve offline pending records only when local state belongs to the exact same account.
  const sameOwner = userId != null && state.ownerUserId === userId;
  const {merged, pendingUpload} = mergeHistoryWithPending(
    sameOwner ? state.history : [],
    mappedHistory,
    sameOwner ? previousSynced : new Set()
  );

  await store.update(() => ({
    ownerUserId: userId ?? state.ownerUserId ?? null,
    active: cloudState?.activeSession ?? null,
    draftTasks: cloudState?.draftTasks ?? [],
    history: merged,
    weeklyReviews: {}
  }));
  adopt();
  if (pendingUpload.length > 0) {
    await syncNewRecordsToCloud();
  }
  authPanel?.setSyncState('synced');
}

authPanel = createAuthPanel({
  api,
  toast,
  async onAuthenticated(user, {redirectPath} = {}) {
    try {
      await hydrateFromCloud(user?.id ?? null);
    } catch (err) {
      toast(err.message || '云端数据加载遇到问题');
    }
    const routeToSheet = {
      '/journal': 'journal',
      '/checkins': 'checkin',
      '/supervisor': 'supervisor',
      '/timer': 'timer'
    };
    const targetSheet = routeToSheet[redirectPath];
    if (targetSheet) {
      if (targetSheet === 'supervisor' && user.role !== 'supervisor') {
        toast('越权访问已被拦截：当前角色无权进入督学工作台。');
        history.replaceState(null, '', '/');
      } else {
        ui.open(targetSheet);
      }
    }
  },
  async onLoggedOut() {
    clearTimeout(cloudSyncTimer);
    syncedRecordUids.clear();
    serverIdByUid.clear();
    journalPanel?.resetCloudSearch?.();
    lighthouseBookPanel?.resetForLogout?.();
    setAtmospherePopoverOpen(false);
    pref = createDefaultPref();
    write('preferences', pref);
    partnerPanel?.syncPreferenceInputs();
    partnerPanel?.renderPartnerOptions();
    syncAtmosphere();
    ui.close();
    await store.update(() => ({...initial(), ownerUserId: null}));
    adopt();
  }
});

function synchronize() {
  store.sync();
  adopt();
}

document.addEventListener('visibilitychange', () => {
  director.setHidden(document.hidden);
  if (document.hidden) {
    stopTTS();
    lipSync.stop();
  } else {
    synchronize();
  }
});
window.addEventListener('pageshow', e => { if (e.persisted) synchronize(); });
window.addEventListener('storage', e => {
  if (e.key === 'interlude.session' || e.key === null) synchronize();
  if (e.key === decorPanel.storageKey || e.key === null) decorPanel.syncFromStorage(e.newValue);
});

adopt();
loadIcons();
authPanel.initSession();
soundPanel.render();
syncAtmosphere();
sound.loadLibrary();
setInterval(() => {
  timerPanel.clock();
  syncFocusPresence();
}, 250);
setInterval(() => { if (pref.lighting === 'auto') syncAtmosphere(); }, 30000);

Promise.all([loadRoomPack(), import('./scene.js')]).then(([pack, m]) => {
  ui.setRoomPack(pack);
  return m.startScene($('stage'), {
    pack,
    onTouch: () => respond('wave'),
    mouth: () => {
      const live = sound.voiceTelemetry();
      if (live.active || sound.speaking) return live;
      const syn = lipSync.sample();
      return {open: syn, round: syn * 0.22, active: syn > 0.04};
    },
    onCup: () => document.querySelector('.room-tools [data-open=cup]').click(),
    onAnchors: projected => {
      for (const [id, pos] of Object.entries(projected)) {
        const el = $('world-' + id);
        if (!el) continue;
        el.hidden = pos.hidden;
        el.style.left = pos.x + '%';
        el.style.top = pos.y + '%';
      }
    },
    shouldThrottle: () => $('stage').classList.contains('show-sheet') && $('wave-camera-preview').checkVisibility(),
    initialDecor: decorPanel.slots,
    onDecorError: () => toast('有摆件暂未加载，请稍后再试。')
  });
}).then(s => {
  scene = s;
  scene.setMotion(pref.motion);
  scene.setView(ui.seat);
  scene.setDecor(decorPanel.slots);
  syncAtmosphere();
  syncFocusPresence();
  $('stage').dataset.ready = 'true';
  partnerPanel.syncBookControl(director.status());
  director.setReady();
  ui.wake();
  all('[data-act=drink]').forEach(btn => {
    btn.disabled = !s.canDrink;
    btn.title = s.canDrink ? '喝口水' : '杯子暂未加载，请刷新后再试';
  });
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('inspect')) {
    window.interludeInspect = s.debug;
  }
}).catch(e => {
  console.error('3D scene', e);
  $('stage').dataset.ready = 'fallback';
  $('scene-msg').textContent = '3D 未能启动，已切换静态房间。';
  director.setReady();
});
