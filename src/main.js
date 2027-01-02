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
import {createAuthPanel} from './ui/auth-panel.js';
import {createCheckinPanel} from './ui/checkin-panel.js';
import {createDecorPanel} from './ui/decor-panel.js';
import {createSoundPanel} from './ui/sound-panel.js';
import {createPartnerPanel} from './ui/partner-panel.js';
import {createAIChatPanel} from './ui/ai-chat.js';
import {createJournalPanel} from './ui/journal-panel.js';
import {createTimerPanel} from './ui/timer-panel.js';
import {createLighthouseBookPanel} from './ui/lighthouse-book-panel.js';
import {createOnboardingPanel} from './ui/onboarding-panel.js';
import {createDailyReturnPanel} from './ui/daily-return-panel.js';
import {createBreakRitualPanel} from './ui/break-ritual-panel.js';
import {createCompanionGrowthPanel} from './ui/companion-growth-panel.js';
import {createMonthlyReportPanel} from './ui/monthly-report-panel.js';
import {createMiniCompanionPanel} from './ui/mini-companion-panel.js';
import {
  DEFAULT_BOOKMARK,
  DEFAULT_OBSERVATION_PREF,
  effectiveStudyDays,
  mergeHistoryWithPending,
  normalizeBookmark,
  normalizeObservationPref
} from './core/lighthouse-book.js';
import {
  computeRoomGrowth,
  findNewlyUnlockedMilestones,
  normalizePreviewDays
} from './core/room-growth.js';
import {shouldAutoShowOnboarding} from './core/onboarding-dialogue.js';
import {DEFAULT_BAY_ALMANAC, getBayWonder, normalizeBayAlmanac, pickFocusBayWonder, summarizeBayAlmanac} from './core/bay-almanac.js';
import {furnishingCatalog} from './room-furnishing.js';
import {computeCompanionProgression, normalizeOutfitId} from './core/companion-progression.js';
import {
  defaultSupervisionPref,
  normalizeSupervisionPref
} from './core/focus-supervision.js';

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
    onboardingDone: false,
    companionOutfit: 'coastal-navy',
    welcomeBackDismissedDate: '',
    bayAlmanac: {...DEFAULT_BAY_ALMANAC},
    lighthouseBookmark: {...DEFAULT_BOOKMARK},
    observationBook: {...DEFAULT_OBSERVATION_PREF},
    supervision: defaultSupervisionPref()
  };
}

let pref = {
  ...createDefaultPref(),
  ...read('preferences', {})
};
pref.companionOutfit = normalizeOutfitId(pref.companionOutfit);
pref.lighthouseBookmark = normalizeBookmark(pref.lighthouseBookmark);
pref.observationBook = normalizeObservationPref(pref.observationBook);
pref.bayAlmanac = normalizeBayAlmanac(pref.bayAlmanac);
pref.supervision = normalizeSupervisionPref(pref.supervision);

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
let growthPreviewDays = null;
let lastStudyDays = null;
let onboardingPanel = null;
let dailyReturnPanel = null;
let breakRitualPanel = null;
let companionGrowthPanel = null;
let monthlyReportPanel = null;
let miniPanel = null;
let onboardingAutoTriggered = false;
let recentRoomEvent = {text: '', at: 0};
let recentRoomWonder = {label: '', at: 0};

function recordRoomEvent(text) {
  if (!text) return;
  recentRoomEvent = {text: String(text), at: Date.now()};
}

function recordRoomWonder(wonderIdOrObj) {
  const def = typeof wonderIdOrObj === 'string' ? getBayWonder(wonderIdOrObj) : wonderIdOrObj;
  if (!def?.label) return;
  recentRoomWonder = {label: def.label, at: Date.now()};
}

function buildLiveRoomContext() {
  const now = Date.now();
  const s = state.active;
  const running = Boolean(s && s.since !== null);
  const mode = !running ? (s ? 'paused' : 'idle') : (s.kind === 'break' ? 'break' : 'focus');
  const remainingMinutes = running && s.limit ? Math.max(0, (s.limit - elapsed(s, now)) / 60000) : null;
  const activeTasks = Array.isArray(s?.tasks) ? s.tasks : (Array.isArray(state.draftTasks) ? state.draftTasks : []);
  const tasksTotal = activeTasks.length;
  const tasksDone = activeTasks.filter(t => t.done).length;
  const nextTask = activeTasks.find(t => !t.done)?.text || '';

  const todayStr = new Date(now).toDateString();
  const todayRecords = (state.history || []).filter(r => r.kind !== 'break' && new Date(r.ended).toDateString() === todayStr);
  const todayMinutes = Math.floor(todayRecords.reduce((sum, r) => sum + (r.ms || 0), 0) / 60000);

  const labelByType = new Map(furnishingCatalog.map(item => [item.type, item.label]));
  const decorLabels = [...new Set(Object.values(decorPanel?.slots ?? {}).filter(Boolean))]
    .map(type => labelByType.get(type))
    .filter(Boolean);

  const almanacSummary = summarizeBayAlmanac(pref.bayAlmanac);
  const freshWonder = (now - recentRoomWonder.at < 15 * 60000) ? recentRoomWonder.label : '';
  const freshEvent = (now - recentRoomEvent.at < 3 * 60000) ? recentRoomEvent.text : '';

  return {
    seat: ui?.seat ?? 'sofa',
    slotLabel: currentAtmosphere.slotLabel,
    weatherLabel: currentAtmosphere.weatherLabel,
    isNight: $('stage')?.dataset?.lighting === 'night',
    mode,
    remainingMinutes,
    note: s?.note || $('note')?.value?.trim() || '',
    tasksTotal,
    tasksDone,
    nextTask,
    todaySessions: todayRecords.length,
    todayMinutes,
    decorLabels,
    soundPlaying: Boolean(sound.playing),
    trackTitle: sound.track?.title || '',
    recentWonder: freshWonder,
    almanacCount: almanacSummary.discoveredCount,
    almanacTotal: almanacSummary.total,
    recentEvent: freshEvent
  };
}

function currentRoomGrowth() {
  const actualDays = effectiveStudyDays(state.history).length;
  return computeRoomGrowth(actualDays, {previewDays: growthPreviewDays});
}

function syncCompanionOutfit(growth = currentRoomGrowth()) {
  const prog = computeCompanionProgression(growth.actualDays, {
    effectiveDays: growth.effectiveDays,
    selectedOutfit: pref.companionOutfit
  });
  scene?.setOutfit?.(prog.activeOutfit);
  return prog;
}

function syncRoomGrowth({announceUnlocks = false} = {}) {
  const growth = currentRoomGrowth();
  scene?.setRoomGrowth?.(growth);
  syncCompanionOutfit(growth);
  $('stage').dataset.growthDays = String(growth.effectiveDays);
  $('stage').dataset.growthPreview = String(growth.isPreview);

  if (announceUnlocks && lastStudyDays !== null && growth.actualDays > lastStudyDays) {
    const unlocked = findNewlyUnlockedMilestones(lastStudyDays, growth.actualDays);
    if (unlocked.length) {
      if (pref.chimeEnabled !== false) sound.playChime('complete');
      const top = unlocked.at(-1);
      if (top.id === 'lighthouse') {
        toast('累计第 3 个学习日！黄昏与夜湾远处的灯塔为你亮起光束了。');
      } else if (top.id === 'hydrangea') {
        toast('累计第 6 个学习日！窗台陶盆与窗外花丛里的绣球盛开啦。');
      } else if (top.id === 'whale') {
        scene?.triggerWhaleBreach?.();
        toast('累计第 9 个学习日！远海蓝鲸跃出海面了，以后也会偶尔陪你学习。');
      }
    }
  }
  lastStudyDays = growth.actualDays;
  return growth;
}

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
  const growth = currentRoomGrowth();
  const atmo = computeAtmosphere({
    lightingMode: pref.lighting ?? 'afternoon',
    weatherMode: pref.weather ?? 'clear',
    reduceFlash: Boolean(pref.reduceFlash),
    soundPlaying: sound.playing,
    levels: sound.levels,
    beaconUnlocked: growth.lighthouseLit
  });
  currentAtmosphere = atmo;
  scene?.setAtmosphere?.(atmo);
  scene?.setRoomGrowth?.(growth);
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
  dailyReturnPanel?.render();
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
  if (source === 'user' && event === 'drink') sound.playFoley('cup');
  const result = director.request(event, {source, sessionId: state.active?.id ?? null});
  if (source === 'user' && result === 'full') toast('小深还有几件事要回应，稍等一下吧。');
  return result;
}

let timerPanel;
let journalPanel;
let lighthouseBookPanel;
let checkinPanel;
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
  if (mode === 'focus' && !wasFocusing) {
    scene?.pulseRitual?.(1.0);
    if (pref.chimeEnabled !== false) sound.playFoley('paper');
    if (scene?.bookDown) scene.act('bookUp', 2);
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
  syncRoomGrowth({announceUnlocks: true});
  syncAtmosphere();
  decorPanel?.render();
  dailyReturnPanel?.render();
  breakRitualPanel?.render();
  companionGrowthPanel?.render();
  syncFocusPresence();
  if (activePage === 'journal') {
    journalPanel?.render();
    monthlyReportPanel?.render();
  }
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
    if (id) {
      setAtmospherePopoverOpen(false);
      onboardingPanel?.close();
      if (id === 'journal' || id === 'checkin') sound.playFoley('paper');
      else if (id === 'cup') sound.playFoley('cup');
    }
    if (id === 'journal' || id === 'checkin') {
      if (store.error) $('toast').hidden = true;
      lighthouseBookPanel?.markBookViewed();
      lighthouseBookPanel?.render();
      journalPanel.render();
      checkinPanel?.render();
      monthlyReportPanel?.render();
    }
    if (id === 'settings') {
      aiChatPanel?.refreshTTSStatus();
      journalPanel?.syncExportButton();
    }
    if (id === 'timer') timerPanel.renderSessionReview();
    if (id === 'task-review') timerPanel.renderTaskReview();
    if (id === 'furnish') decorPanel.render();
    if (id === 'partner') {
      aiChatPanel?.renderBookmark();
      companionGrowthPanel?.render();
    }
    if (id === 'supervision') {
      partnerPanel?.syncPreferenceInputs();
    }
    showCup(id === 'cup');
  },
  {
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
      if (state.active) {
        timerPanel?.toggle();
      }
    },
    onToggleMini() {
      miniPanel?.toggle();
    },
    onTabSwitch(drawer, tab) {
      sound.playFoley(drawer === 'journal' ? 'paper' : 'click');
      if (drawer === 'journal' && tab === 'report') monthlyReportPanel?.render();
      if (drawer === 'journal' && tab === 'checkin') checkinPanel?.render();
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

function toggleMasterMute() {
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
  miniPanel?.syncUI();
}

desktopBridge = createDesktopBridge({
  getStatus: buildDesktopStatus,
  onCommand(action) {
    if (action === 'toggle-mute') {
      toggleMasterMute();
    } else if (action === 'toggle-timer') {
      timerPanel?.toggle();
    } else if (action === 'switch-seat') {
      $('swap')?.click();
    }
  }
});

miniPanel = createMiniCompanionPanel({
  getScene: () => scene,
  getStatus: () => ({
    ...buildDesktopStatus(),
    slotLabel: currentAtmosphere.slotLabel,
    weatherLabel: currentAtmosphere.weatherLabel
  }),
  getCaption: () => $('partner-state')?.textContent || '',
  onToggleTimer: () => {
    if (state.active) {
      timerPanel?.toggle();
    } else {
      timerPanel?.quickStart({
        mode: 'focus',
        minutes: pref.focus ?? 25,
        note: $('note')?.value?.trim() || ''
      });
    }
  },
  onToggleMute: () => toggleMasterMute(),
  onPatCompanion: () => {
    scene?.patHead?.();
    handleCompanionTouch({part: 'head'});
  },
  onWaveCompanion: () => respond('wave'),
  onDrinkCompanion: () => {
    if (scene?.canDrink) respond('drink');
    else respond('breathe');
  },
  onStateChange: active => {
    const btn = $('mini-pip-btn');
    if (btn) btn.setAttribute('aria-pressed', String(active));
    $('stage')?.classList.toggle('mini-active', active);
    if (!active && document.hidden) {
      director.setHidden(true);
    }
  },
  toast
});

$('mini-pip-btn')?.addEventListener('click', () => miniPanel?.toggle());

const decorPanel = createDecorPanel({
  getScene: () => scene,
  getEffectiveDays: () => currentRoomGrowth().effectiveDays,
  onClickFoley: () => sound.playFoley('click'),
  toast,
  onChange: () => {
    lighthouseBookPanel?.render();
    scheduleWorkspaceCloudSync();
  }
});
soundPanel = createSoundPanel({sound, voice, toast});
checkinPanel = createCheckinPanel({
  api,
  getState: () => state,
  getIsAuthenticated: () => Boolean(authPanel?.isAuthenticated),
  toast
});
journalPanel = createJournalPanel({
  store,
  getState: () => state,
  getActivePage: () => activePage,
  getIsAuthenticated: () => Boolean(authPanel?.isAuthenticated),
  openSheet: (id, trigger) => ui.open(id, trigger),
  adopt,
  api,
  toast,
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
  openJournalRecord: (record, trigger) => {
    ui.setJournalTab('calendar', true);
    journalPanel.openRecord(record, trigger);
  },
  checkJournalRollover: now => journalPanel.checkRollover(now),
  onTimerCompleted: ({kind, note}) => {
    scene?.pulseRitual?.(1.0);
    showFocusRitualBanner({kind, note});
    const title = kind === 'break' ? '短休时间到啦' : '这一段专注完成啦';
    const body = note ? `《${note}》已完成，回到鲸歌花房歇一会儿吧。` : '回到鲸歌花房歇一会儿吧。';
    notifier.notify(title, body);
  },
  onSessionSaved: record => {
    if (authPanel?.isAuthenticated) return;
    if (record.kind !== 'focus' && record.kind !== 'free') return;
    if (!read('guestSavePrompted', false)) {
      write('guestSavePrompted', true);
      toast('第一轮专注已存在本机！点「保存进度」或左上角「登录」即可云端保存。');
    }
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

function currentAlmanacEnv() {
  const growth = currentRoomGrowth();
  return {
    atmo: currentAtmosphere,
    soundPlaying: Boolean(sound.playing),
    soundLevels: sound.levels,
    decorSlots: decorPanel?.slots ?? {},
    whaleUnlocked: Boolean(growth.whaleUnlocked)
  };
}

lighthouseBookPanel = createLighthouseBookPanel({
  getState: () => state,
  getPref: () => pref,
  getIsAuthenticated: () => Boolean(authPanel?.isAuthenticated),
  getIsNight: () => $('stage').dataset.lighting === 'night',
  getSeat: () => ui.seat,
  getAtmosphereInfo: () => currentAtmosphere,
  getAlmanacEnv: () => currentAlmanacEnv(),
  getRoomGrowth: () => currentRoomGrowth(),
  onSetPreviewDays(days) {
    growthPreviewDays = normalizePreviewDays(days);
    syncRoomGrowth({announceUnlocks: false});
    syncAtmosphere();
    decorPanel?.render();
    companionGrowthPanel?.render();
  },
  onTriggerWhale() {
    scene?.triggerWhaleBreach?.();
    if (ui.seat !== 'sofa') {
      toast('鲸影跃出海面啦！切回「花房共读」视角可看开阔海湾。');
    }
  },
  onTriggerWonderDemo(wonder, {collectable = true} = {}) {
    if (!wonder) return;
    if (collectable) {
      dailyReturnPanel?.triggerManualWonder?.(wonder);
    } else {
      scene?.triggerBayWonder?.(wonder.id);
      toast(`正在窗外重现「${wonder.label}」…`);
    }
    if (ui.seat !== 'sofa') {
      toast(`正在窗外重现「${wonder.label}」，切到「花房共读」视角更开阔哦。`);
    }
  },
  onPreviewWelcomeBack() {
    dailyReturnPanel?.previewWelcomeBack?.();
  },
  onSwitchToNight() {
    applyAtmospherePref({lighting: 'evening'}, '已切换到夜湾，可以看到远海灯塔旋转光束。');
  },
  onChime: kind => {
    if (pref.chimeEnabled !== false) sound.playChime(kind);
  },
  onUpdatePref(patch) {
    pref = {
      ...pref,
      ...patch,
      bayAlmanac: normalizeBayAlmanac(patch.bayAlmanac ?? pref.bayAlmanac),
      lighthouseBookmark: normalizeBookmark(patch.lighthouseBookmark ?? pref.lighthouseBookmark),
      observationBook: normalizeObservationPref(patch.observationBook ?? pref.observationBook)
    };
    write('preferences', pref);
    partnerPanel?.syncPreferenceInputs();
    timerPanel?.refresh();
    lighthouseBookPanel?.render();
    dailyReturnPanel?.render();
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
  onRequestAuth: (mode, subtitle) => authPanel?.openModal({mode, subtitle}),
  openSheet: (id, trigger) => ui.open(id, trigger),
  closeSheet: () => ui.close(),
  toast
});

onboardingPanel = createOnboardingPanel({
  getAIConfig: () => aiChatPanel?.config ?? null,
  onCompanionSpeak: ({text, mood}) => {
    if (!document.hidden) {
      scene?.act(mood || 'wave', 3);
      lipSync.speak(text);
    }
  },
  async onComplete(payload, {startNow}) {
    pref = {
      ...pref,
      onboardingDone: true,
      focus: payload.focusMinutes,
      lighthouseBookmark: normalizeBookmark({
        ...pref.lighthouseBookmark,
        ...payload.bookmarkPatch
      })
    };
    write('preferences', pref);
    partnerPanel?.syncPreferenceInputs();
    aiChatPanel?.rememberItem?.(payload.memoryHint);

    await commit(s => {
      if (s.active) return s;
      const existing = Array.isArray(s.draftTasks) ? s.draftTasks : [];
      const seen = new Set(existing.map(t => String(t.text || '').trim().toLowerCase()));
      const additions = payload.draftTasks.filter(t => !seen.has(t.text.toLowerCase()));
      return {...s, draftTasks: [...additions, ...existing]};
    });
    if ($('note')) $('note').value = payload.note;
    scheduleWorkspaceCloudSync();

    if (startNow) {
      await timerPanel.quickStart({
        mode: 'focus',
        minutes: payload.focusMinutes,
        note: payload.note
      });
      toast(`已记下《${payload.note}》并放入 ${payload.draftTasks.length} 条清单，和小深开始 ${payload.focusMinutes} 分钟吧！`);
    } else {
      lighthouseBookPanel?.render();
      toast(`已记下《${payload.note}》并把 ${payload.draftTasks.length} 条小任务放进清单，随时可以开始。`);
    }
  },
  onDismiss() {
    if (!pref.onboardingDone) {
      pref = {...pref, onboardingDone: true};
      write('preferences', pref);
      scheduleWorkspaceCloudSync();
    }
    dailyReturnPanel?.render();
  },
  toast
});

dailyReturnPanel = createDailyReturnPanel({
  getState: () => state,
  getPref: () => pref,
  getAtmosphereInfo: () => currentAtmosphere,
  getSoundState: () => ({playing: Boolean(sound.playing), levels: sound.levels}),
  getDecorSlots: () => decorPanel?.slots ?? {},
  getMemory: () => aiChatPanel?.memory ?? [],
  getRoomGrowth: () => currentRoomGrowth(),
  isOnboardingOpen: () => Boolean(onboardingPanel?.isOpen),
  onUpdatePref(patch) {
    pref = {
      ...pref,
      ...patch,
      bayAlmanac: normalizeBayAlmanac(patch.bayAlmanac ?? pref.bayAlmanac)
    };
    write('preferences', pref);
    lighthouseBookPanel?.render();
    dailyReturnPanel?.render();
    scheduleWorkspaceCloudSync();
  },
  onStartGentleFocus: minutes => timerPanel.quickStart({mode: 'focus', minutes}),
  onTriggerBayWonder: wonderId => {
    recordRoomWonder(wonderId);
    scene?.triggerBayWonder?.(wonderId);
  },
  onChime: kind => {
    if (pref.chimeEnabled !== false) sound.playChime(kind);
  },
  openJournal: () => ui.open('journal', null, {tab: 'almanac'}),
  toast
});

breakRitualPanel = createBreakRitualPanel({
  getState: () => state,
  onCompanionAction: act => {
    if (act === 'drink' && !scene?.canDrink) {
      respond('breathe', 'user');
      return;
    }
    respond(act, 'user');
  },
  onChime: kind => {
    if (pref.chimeEnabled !== false) sound.playChime(kind);
  },
  toast
});

companionGrowthPanel = createCompanionGrowthPanel({
  getRoomGrowth: () => currentRoomGrowth(),
  getPref: () => pref,
  onSelectOutfit(outfit) {
    pref = {...pref, companionOutfit: normalizeOutfitId(outfit.id)};
    write('preferences', pref);
    syncCompanionOutfit();
    companionGrowthPanel.render();
    scheduleWorkspaceCloudSync();
    toast(`小深已换上「${outfit.label}」。`);
  },
  onSpeakLine(text) {
    deliverCompanionSpeech({text, mood: 'cheer'}, {allowBrowserFallback: false, silentToast: true});
  },
  toast
});

monthlyReportPanel = createMonthlyReportPanel({
  getState: () => state,
  getPref: () => pref,
  getRoomGrowth: () => currentRoomGrowth(),
  toast
});

$('replay-onboarding')?.addEventListener('click', () => {
  ui.close();
  onboardingPanel.open({
    reset: true,
    initialGoal: $('note')?.value?.trim() || ''
  });
  dailyReturnPanel?.render();
});
let ttsController = null;
let supervisionBubbleTimer = 0;

function hideSupervisionBubble() {
  clearTimeout(supervisionBubbleTimer);
  supervisionBubbleTimer = 0;
  const bubble = $('supervision-bubble');
  if (bubble) bubble.hidden = true;
}

function showSupervisionBubble(reminder) {
  const bubble = $('supervision-bubble');
  if (!bubble || !reminder) return;
  const highPriority = ['gaming', 'entertainment', 'phone'].includes(reminder.type);
  bubble.dataset.level = highPriority ? 'high' : 'normal';
  const tag = $('supervision-bubble-tag');
  const text = $('supervision-bubble-text');
  if (tag) tag.textContent = `小深提醒 · ${reminder.label || '注意专注'}`;
  if (text) text.textContent = reminder.text || '';
  bubble.hidden = false;
  clearTimeout(supervisionBubbleTimer);
  supervisionBubbleTimer = setTimeout(() => hideSupervisionBubble(), 9500);
}

$('supervision-bubble-close')?.addEventListener('click', () => hideSupervisionBubble());

function stopTTS() {
  ttsController?.abort();
  ttsController = null;
  sound.stopVoiceBuffer();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  aiChatPanel?.stopVoiceInput?.();
  aiChatPanel?.setVoiceActivity('');
}

async function deliverCompanionSpeech(reply, {allowBrowserFallback = false, silentToast = false} = {}) {
  stopTTS();
  voice.stop();
  lipSync.stop();

  const cfg = aiChatPanel?.config;
  const audible = sound.levels.voice > 0 && sound.levels.master > 0;
  if (cfg?.ttsMode === 'cloud-qwen' && audible && cfg.dashscopeKey) {
    const controller = new AbortController();
    ttsController = controller;
    aiChatPanel?.setVoiceActivity('正在轻声准备回应…');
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
      if (ttsController !== controller) return;
      if (!document.hidden) {
        scene?.act(reply.mood, 4);
        $('partner-state').textContent = '「' + reply.text + '」';
      }
      aiChatPanel?.setVoiceActivity('小深正在说话…');
      await sound.playVoiceBuffer(wavBuffer);
      if (ttsController === controller) {
        ttsController = null;
        aiChatPanel?.setVoiceActivity('');
        $('partner-state').textContent = '';
      }
      return;
    } catch (error) {
      if (ttsController !== controller) return;
      ttsController = null;
      aiChatPanel?.setVoiceActivity('');
      if (!silentToast) toast(`云端语音暂不可用：${error?.message || '请检查百炼 Key 与网络'}`);
    }
  } else if (cfg?.ttsMode === 'local-qwen' && audible) {
    const controller = new AbortController();
    ttsController = controller;
    const segments = reply.text.length <= 32 ? [reply.text] : splitSpeechSegments(reply.text);
    aiChatPanel?.setVoiceActivity('正在轻声准备回应…');
    try {
      let nextPromise = synthesizeLocalSpeech({text: segments[0], ttsUrl: cfg.ttsUrl, signal: controller.signal});
      for (let i = 0; i < segments.length; i++) {
        const wavBuffer = await nextPromise;
        if (ttsController !== controller) return;
        if (i + 1 < segments.length) {
          nextPromise = synthesizeLocalSpeech({text: segments[i + 1], ttsUrl: cfg.ttsUrl, signal: controller.signal});
        }
        if (i === 0 && !document.hidden) scene?.act(reply.mood, 4);
        if (!document.hidden) $('partner-state').textContent = '「' + segments[i] + '」';
        aiChatPanel?.setVoiceActivity('小深正在说话…');
        await sound.playVoiceBuffer(wavBuffer);
        if (ttsController !== controller) return;
      }
      if (ttsController === controller) {
        ttsController = null;
        aiChatPanel?.setVoiceActivity('');
        $('partner-state').textContent = '';
      }
      return;
    } catch (error) {
      if (ttsController !== controller) return;
      ttsController = null;
      aiChatPanel?.setVoiceActivity('');
      if (!silentToast) {
        const reason = error?.status === 503
          ? '本机 Qwen3-TTS 模型仍在加载中，稍等几秒再试。'
          : '未连上本机语音服务（4179），请确认已运行「启动小深语音.cmd」。';
        toast(reason);
      }
    }
  }

  const useBrowserTTS = audible && 'speechSynthesis' in window &&
    (cfg?.ttsMode === 'browser' || (allowBrowserFallback && cfg?.ttsMode !== 'off'));
  if (useBrowserTTS) {
    if (!document.hidden) scene?.act(reply.mood, 4);
    aiChatPanel?.setVoiceActivity('正在朗读…');
    try {
      const utter = new SpeechSynthesisUtterance(reply.text);
      utter.lang = 'zh-CN';
      utter.rate = 0.96;
      utter.volume = Math.min(1, (sound.levels.voice / 100) * (sound.levels.master / 100));
      utter.onend = utter.onerror = () => aiChatPanel?.setVoiceActivity('');
      window.speechSynthesis.speak(utter);
    } catch {
      aiChatPanel?.setVoiceActivity('');
    }
  } else {
    if (!document.hidden) scene?.act(reply.mood, 4);
    aiChatPanel?.setVoiceActivity('');
  }

  if (!document.hidden) lipSync.speak(reply.text);
}

aiChatPanel = createAIChatPanel({
  getState: () => state,
  getIsNight: () => $('stage').dataset.lighting === 'night',
  getRoomContext: () => buildLiveRoomContext(),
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
  onCompanionReply: reply => deliverCompanionSpeech(reply),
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
  isFocusActive: () => Boolean(state.active && state.active.since !== null && state.active.kind !== 'break'),
  onBeforeAudio: () => sound.unlock(),
  onSupervisionRemind: reminder => {
    showSupervisionBubble(reminder);
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(`小深提醒 · ${reminder.label}`, {body: reminder.text, silent: true});
      } catch {}
    }
    const sup = normalizeSupervisionPref(pref.supervision);
    if (sup.voiceRemind) {
      deliverCompanionSpeech(
        {text: reminder.text, mood: reminder.mood},
        {allowBrowserFallback: true, silentToast: true}
      );
    } else if (!document.hidden) {
      scene?.act(reminder.mood, 4);
      lipSync.speak(reminder.text);
    }
  },
  onSupervisionRecover: () => {
    hideSupervisionBubble();
    if (!document.hidden && !ttsController) {
      lipSync.speak('欢迎回来，咱们接着继续吧。');
    }
  },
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

async function hydrateFromCloud(userId = null, {justRegistered = false} = {}) {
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
      ...(r.tasks?.length ? {tasks: r.tasks} : {})
    };
  });

  const wasGuest = state.ownerUserId == null;
  const sameOwner = userId != null && state.ownerUserId === userId;
  const hasCloudPref = Boolean(cloudState?.preferences && Object.keys(cloudState.preferences).length);
  const keepGuestWorkspace = wasGuest && (justRegistered || !hasCloudPref);

  if (!keepGuestWorkspace) {
    const basePref = createDefaultPref();
    const cloudPref = hasCloudPref ? cloudState.preferences : {};
    pref = {
      ...basePref,
      ...cloudPref,
      companionOutfit: normalizeOutfitId(cloudPref.companionOutfit),
      bayAlmanac: normalizeBayAlmanac(cloudPref.bayAlmanac),
      lighthouseBookmark: normalizeBookmark(cloudPref.lighthouseBookmark),
      observationBook: normalizeObservationPref(cloudPref.observationBook),
      supervision: normalizeSupervisionPref(cloudPref.supervision)
    };
    write('preferences', pref);
    partnerPanel?.syncPreferenceInputs();
    partnerPanel?.renderPartnerOptions();
    syncAtmosphere();

    if (cloudState?.decorSlots && Object.keys(cloudState.decorSlots).length) {
      decorPanel.setSlots(cloudState.decorSlots);
    }
    if (cloudState?.seat) {
      ui.setSeat(cloudState.seat);
    }
  }

  // Merge guest local sessions (played before signing in) or offline pending records for the same account.
  const canCarryLocalHistory = wasGuest || sameOwner;
  const {merged, pendingUpload} = mergeHistoryWithPending(
    canCarryLocalHistory ? state.history : [],
    mappedHistory,
    sameOwner ? previousSynced : new Set()
  );

  const nextActive = keepGuestWorkspace ? (state.active ?? cloudState?.activeSession ?? null) : (cloudState?.activeSession ?? null);
  const nextDraftTasks = keepGuestWorkspace && state.draftTasks?.length ? state.draftTasks : (cloudState?.draftTasks ?? []);

  await store.update(() => ({
    ownerUserId: userId ?? state.ownerUserId ?? null,
    active: nextActive,
    draftTasks: nextDraftTasks,
    history: merged,
    weeklyReviews: {}
  }));
  adopt();
  if (pendingUpload.length > 0) {
    await syncNewRecordsToCloud();
  }
  if (keepGuestWorkspace) {
    scheduleWorkspaceCloudSync();
  }
  await checkinPanel?.syncLocalToCloud?.();
  if (activePage === 'checkin') checkinPanel?.render();
  authPanel?.setSyncState('synced');
}

const ROUTE_TO_SHEET = {
  '/journal': 'journal',
  '/checkins': 'checkin',
  '/timer': 'timer',
  '/supervision': 'supervision',
  '/settings': 'settings'
};

authPanel = createAuthPanel({
  api,
  toast,
  async onAuthenticated(user, {initialPath, justRegistered = false} = {}) {
    try {
      await hydrateFromCloud(user?.id ?? null, {justRegistered});
    } catch (err) {
      toast(err.message || '云端数据加载遇到问题');
    }
    const targetSheet = ROUTE_TO_SHEET[initialPath];
    if (targetSheet && activePage !== targetSheet) {
      ui.open(targetSheet);
    }
  },
  async onLoggedOut() {
    clearTimeout(cloudSyncTimer);
    syncedRecordUids.clear();
    serverIdByUid.clear();
    journalPanel?.resetCloudSearch?.();
    lighthouseBookPanel?.resetForLogout?.();
    growthPreviewDays = null;
    lastStudyDays = 0;
    onboardingPanel?.close();
    dailyReturnPanel?.resetForLogout?.();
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
  const keepAliveForMini = Boolean(miniPanel?.active);
  director.setHidden(document.hidden && !keepAliveForMini);
  if (document.hidden && !keepAliveForMini) {
    stopTTS();
    lipSync.stop();
  } else if (!document.hidden) {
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
const initialRouteSheet = ROUTE_TO_SHEET[location.pathname];
if (initialRouteSheet) ui.open(initialRouteSheet);
authPanel.initSession();
soundPanel.render();
syncAtmosphere();
sound.loadLibrary();
setInterval(() => {
  timerPanel.clock();
  syncFocusPresence();
  dailyReturnPanel?.tickFocusEncounter();
  breakRitualPanel?.tick();
  miniPanel?.syncUI();
}, 250);
setInterval(() => { if (pref.lighting === 'auto') syncAtmosphere(); }, 30000);

let ritualBannerTimer = 0;
let headPatIndex = 0;
const HEAD_PAT_LINES = [
  '嗯？摸摸头的话，会更想陪你多看两页书的。',
  '头发要被揉乱啦，不过谢谢你的充电。',
  '嘿嘿，你也辛苦啦，记得偶尔放松一下肩膀。',
  '我在呢，放心继续按自己的节奏往前走吧。'
];

function showFocusRitualBanner({kind, note} = {}) {
  const banner = $('focus-ritual-banner');
  if (!banner) return;
  const isBreak = kind === 'break';
  const titleEl = $('focus-ritual-title');
  const subEl = $('focus-ritual-sub');
  if (titleEl) titleEl.textContent = isBreak ? '短休收尾 · 欢迎回来' : '本段专注已落印';
  if (subEl) {
    subEl.textContent = isBreak
      ? '肩膀放松好了，随时开始下一段'
      : (note ? `《${note}》已记入花房手账` : '这一段安静时光已记入花房手账');
  }
  if (!isBreak) {
    recordRoomEvent(note ? `用户刚刚完成了关于「${note}」的一段专注` : '用户刚刚稳稳完成了一段专注');
    if (pref.chimeEnabled !== false) sound.playFoley('stamp');
    const env = currentAlmanacEnv();
    // Reward focus completion with a matching celebratory bay wonder for the current room combo
    if (Math.random() < 0.72) {
      const wonder = pickFocusBayWonder({
        ...env,
        almanac: pref.bayAlmanac
      });
      if (wonder) {
        recordRoomWonder(wonder);
        scene?.triggerBayWonder?.(wonder.id);
      }
    }
  }
  clearTimeout(ritualBannerTimer);
  banner.hidden = false;
  requestAnimationFrame(() => banner.classList.add('show'));
  ritualBannerTimer = setTimeout(() => {
    banner.classList.remove('show');
    ritualBannerTimer = setTimeout(() => { banner.hidden = true; }, 480);
  }, 3800);
}

function handleCompanionTouch(info = {}) {
  const part = info?.part || 'body';
  const voiceBusy = Boolean(ttsController || sound.speaking || director.status().active);
  if (part === 'head') {
    recordRoomEvent('用户刚刚轻轻摸了你的头');
    sound.playFoley('click');
    const line = HEAD_PAT_LINES[headPatIndex % HEAD_PAT_LINES.length];
    headPatIndex += 1;
    if (!voiceBusy) {
      lipSync.speak(line);
    }
    return;
  }
  if (part === 'book') {
    recordRoomEvent('用户点了一下你手里的书，帮你翻了一页');
    sound.playFoley('paper');
    if (!voiceBusy) {
      lipSync.speak('这一页的批注很有意思，我先替你翻到下一页。');
    }
    return;
  }
  respond('wave');
}

function handleWorldInteract(info = {}) {
  if (!info) return;
  if (info.type === 'decor') {
    if (info.decorType === 'clock') {
      sound.playFoley('click');
      ui.open('timer');
      return;
    }
    if (info.decorType === 'book' || info.decorType === 'keepsake-hydrangea') {
      sound.playFoley('paper');
      ui.open('journal');
      return;
    }
    if (info.decorType === 'keepsake-chime') {
      sound.playFoley('chime');
      toast('黄铜风铃轻轻晃了一下。');
      return;
    }
    if (info.decorType === 'keepsake-lighthouse') {
      sound.playFoley('foghorn');
      scene?.pulseRitual?.(0.7);
      toast('微缩灯塔仿佛回应了远海的微光。');
      return;
    }
    if (info.decorType === 'keepsake-cup') {
      sound.playFoley('cup');
      ui.open('cup');
      return;
    }
    sound.playFoley('leaves');
    toast('轻轻抚过桌面摆件，房间安静又整洁。');
    return;
  }
  if (info.type === 'hotspot') {
    switch (info.id) {
      case 'whale-chime':
        recordRoomEvent('用户轻碰了一下天花板的金色鲸鱼风铃');
        sound.playFoley('chime');
        toast('金色鲸鱼风铃在海风里轻响了一声。');
        break;
      case 'hydrangeas':
      case 'window-plant':
        recordRoomEvent('用户轻轻拂过窗台的绿植与绣球花');
        sound.playFoley('leaves');
        toast(info.id === 'hydrangeas' ? '窗台的绣球轻轻摇曳，送来一点雨后青草气。' : '窗边绿植的叶片轻晃了一下。');
        break;
      case 'desk-lamp':
        recordRoomEvent(info.lampBoost ? '用户把书桌暖灯调得更亮了些' : '用户把书桌暖灯调回了自然亮度');
        sound.playFoley('lamp');
        toast(info.lampBoost ? '已调亮书桌暖灯，光线更柔和了。' : '书桌暖灯已回到自然亮度。');
        break;
      case 'lighthouse':
        recordRoomEvent('用户眺望了一下远处的灯塔');
        sound.playFoley('foghorn');
        toast(currentRoomGrowth().lighthouseLit ? '远海灯塔静静闪过一束暖光。' : '远海灯塔正在等待累计第 3 个学习日亮起。');
        break;
      case 'sailboat':
        recordRoomEvent('用户看着海面帆船，引来几只海鸥掠过');
        recordRoomWonder('gulls');
        sound.playFoley('foghorn');
        scene?.triggerBayWonder?.('gulls');
        toast('远处白帆缓缓驶过海湾，几只海鸥掠过海面。');
        break;
      default:
        sound.playFoley('click');
        break;
    }
  }
}

Promise.all([loadRoomPack(), import('./scene.js')]).then(([pack, m]) => {
  ui.setRoomPack(pack);
  return m.startScene($('stage'), {
    pack,
    onTouch: info => handleCompanionTouch(info),
    onWorldInteract: info => handleWorldInteract(info),
    onRoomSignal: sig => {
      if (sig?.type === 'thunder') {
        recordRoomEvent('刚才窗外海湾上空刚闪过一道雷光');
      }
    },
    mouth: () => {
      const live = sound.voiceTelemetry();
      if (live.active || sound.speaking) return live;
      const syn = lipSync.sample();
      return {open: syn, round: syn * 0.22, active: syn > 0.04};
    },
    onCup: () => ui.open('cup'),
    onAnchors: projected => {
      for (const [id, pos] of Object.entries(projected)) {
        const el = $('world-' + id);
        if (!el) continue;
        el.hidden = pos.hidden;
        el.style.left = pos.x + '%';
        el.style.top = pos.y + '%';
      }
    },
    shouldThrottle: () => $('stage').classList.contains('show-sheet') && ($('wave-camera-preview').checkVisibility() || Boolean($('supervision-camera-preview')?.checkVisibility())),
    initialDecor: decorPanel.slots,
    onDecorError: () => toast('有摆件暂未加载，请稍后再试。')
  });
}).then(s => {
  scene = s;
  scene.setMotion(pref.motion);
  scene.setView(ui.seat);
  scene.setDecor(decorPanel.slots);
  syncRoomGrowth({announceUnlocks: false});
  syncAtmosphere();
  syncFocusPresence();
  scene.pulseRitual?.(0.65);
  $('stage').dataset.ready = 'true';
  partnerPanel.syncBookControl(director.status());
  director.setReady();
  ui.wake();
  if (!onboardingAutoTriggered && activePage === 'study' && shouldAutoShowOnboarding({
    onboardingDone: pref.onboardingDone,
    history: state.history,
    active: state.active
  })) {
    onboardingAutoTriggered = true;
    setTimeout(() => {
      if (activePage === 'study' && !state.active && !pref.onboardingDone) {
        onboardingPanel?.open({reset: true});
        dailyReturnPanel?.render();
      }
    }, 700);
  }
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
