import {$} from '../core/dom.js';
import {read, write} from '../session.js';
import {composeDeskStickyNote, evaluateWelcomeBack} from '../core/daily-return.js';
import {pickFocusBayWonder, recordBayWonder} from '../core/bay-almanac.js';

export function createDailyReturnPanel({
  getState,
  getPref,
  getAtmosphereInfo,
  getSoundState = () => ({playing: false, levels: {}}),
  getDecorSlots = () => ({}),
  getMemory = () => [],
  getRoomGrowth,
  isOnboardingOpen = () => false,
  onUpdatePref = () => {},
  onStartGentleFocus = () => {},
  onTriggerBayWonder = () => {},
  onChime = () => {},
  openJournal = () => {},
  toast = () => {}
}) {
  let noteFolded = Boolean(read('deskNoteFolded', true));
  let noteVariant = 0;
  let welcomePreview = false;

  // Focus bay-wonder encounter state
  let activeWonder = null;
  let wonderCollected = false;
  let wonderTimer = 0;
  let focusAccumMs = 0;
  let nextEncounterMs = 55 * 1000;
  let lastTickAt = 0;
  let lastSessionId = '';

  const noteCard = $('desk-sticky-note');
  const noteBodyWrap = $('desk-note-body-wrap');
  const noteFoldBtn = $('desk-note-fold');
  const noteOpenTab = $('desk-note-open-tab');
  const noteDateEl = $('desk-note-date');
  const noteTitleEl = $('desk-note-title');
  const noteBodyEl = $('desk-note-body');
  const noteSigEl = $('desk-note-sig');
  const noteNextBtn = $('desk-note-next');

  const welcomeCard = $('welcome-back-card');
  const welcomeTitleEl = $('welcome-back-title');
  const welcomeMsgEl = $('welcome-back-msg');
  const welcomeTopicEl = $('welcome-back-topic');
  const welcomeStartBtn = $('welcome-back-start');
  const welcomeCloseBtn = $('welcome-back-dismiss');

  const wonderPill = $('bay-wonder-pill');
  const wonderTextEl = $('bay-wonder-text');
  const wonderCollectBtn = $('bay-wonder-collect');
  const wonderCloseBtn = $('bay-wonder-close');

  function currentAlmanac() {
    return getPref().bayAlmanac ?? {entries: {}};
  }

  function renderWelcomeBack() {
    if (!welcomeCard) return false;
    const state = getState();
    const pref = getPref();
    if (state.active || isOnboardingOpen()) {
      welcomeCard.hidden = true;
      return false;
    }

    const result = evaluateWelcomeBack({
      history: state.history,
      dismissedDate: pref.welcomeBackDismissedDate || '',
      forcePreview: welcomePreview
    });

    welcomeCard.hidden = !result.shouldShow;
    if (!result.shouldShow) return false;

    if (welcomeTitleEl) welcomeTitleEl.textContent = result.headline;
    if (welcomeMsgEl) welcomeMsgEl.textContent = result.message;
    if (welcomeTopicEl) {
      welcomeTopicEl.hidden = !result.lastTopic;
      welcomeTopicEl.textContent = result.lastTopic ? `上次停在：《${result.lastTopic}》` : '';
    }
    if (welcomeStartBtn) {
      welcomeStartBtn.textContent = `先轻松坐 ${result.gentleMinutes} 分钟`;
      welcomeStartBtn.dataset.minutes = String(result.gentleMinutes);
    }
    return true;
  }

  function renderDeskStickyNote(welcomeVisible = false) {
    if (!noteCard) return;
    const state = getState();
    const shouldHide = Boolean(state.active) || isOnboardingOpen() || welcomeVisible;
    noteCard.hidden = shouldHide;
    if (shouldHide) return;

    const growth = getRoomGrowth();
    const obsPref = getPref().observationBook ?? {};
    const lastStampId = obsPref.fieldNotes?.[0]?.stampId ?? null;
    const note = composeDeskStickyNote({
      atmo: getAtmosphereInfo(),
      totalStudyDays: growth.actualDays,
      memory: getMemory(),
      lastStampId,
      variantOffset: noteVariant
    });

    noteCard.classList.toggle('folded', noteFolded);
    if (noteBodyWrap) noteBodyWrap.hidden = noteFolded;
    if (noteOpenTab) noteOpenTab.hidden = !noteFolded;
    if (noteDateEl) noteDateEl.textContent = note.dateLabel;
    if (noteTitleEl) noteTitleEl.textContent = note.title;
    if (noteBodyEl) noteBodyEl.textContent = note.body;
    if (noteSigEl) noteSigEl.textContent = note.signature;
  }

  function renderWonderPill() {
    if (!wonderPill) return;
    wonderPill.hidden = !activeWonder;
    if (!activeWonder) return;

    if (wonderTextEl) {
      wonderTextEl.textContent = wonderCollected
        ? `已将「${activeWonder.label}」收进海湾图鉴`
        : `窗外出现了「${activeWonder.label}」`;
    }
    if (wonderCollectBtn) {
      wonderCollectBtn.textContent = wonderCollected ? '查看图鉴' : '收进图鉴';
      wonderCollectBtn.dataset.mode = wonderCollected ? 'open' : 'collect';
    }
  }

  function collectActiveWonder({silent = false} = {}) {
    if (!activeWonder || wonderCollected) return;
    const atmo = getAtmosphereInfo();
    const state = getState();
    const studyNote = state.active?.note || $('note')?.value?.trim() || '';
    const res = recordBayWonder(currentAlmanac(), activeWonder.id, {
      weatherLabel: atmo.weatherLabel,
      slotLabel: atmo.slotLabel,
      studyNote
    });
    wonderCollected = true;
    onUpdatePref({bayAlmanac: res.almanac});
    if (!silent) {
      onChime((activeWonder.rarityRank ?? 1) >= 3 ? 'complete' : 'stamp');
      const prefix = (activeWonder.rarityRank ?? 1) >= 4 ? '传说奇观！' : (activeWonder.rarityRank ?? 1) >= 3 ? '珍稀奇观！' : '';
      toast(res.isFirstDiscovery
        ? `${prefix}首次遇见「${activeWonder.label}」，已收入海湾图鉴！`
        : `再次遇见「${activeWonder.label}」，已记入海湾图鉴（第 ${res.entry.count} 次）。`
      );
    }
    renderWonderPill();
  }

  function dismissWonderPill() {
    clearTimeout(wonderTimer);
    wonderTimer = 0;
    activeWonder = null;
    wonderCollected = false;
    renderWonderPill();
  }

  function triggerWonderEncounter(wonder, {autoCollectOnEnd = true} = {}) {
    if (!wonder) return;
    clearTimeout(wonderTimer);
    activeWonder = wonder;
    wonderCollected = false;
    onTriggerBayWonder(wonder.id);
    renderWonderPill();

    const durationMs = wonder.durationMs ?? (wonder.id === 'rainbow' ? 14000 : wonder.id === 'gulls' ? 10000 : 9000);
    wonderTimer = setTimeout(() => {
      if (autoCollectOnEnd && activeWonder && !wonderCollected) {
        collectActiveWonder({silent: true});
      }
      setTimeout(() => dismissWonderPill(), 2200);
    }, durationMs);
  }

  function tickFocusEncounter(now = Date.now()) {
    const state = getState();
    const active = state.active;
    const focusing = Boolean(active && active.since !== null && (active.kind === 'focus' || active.kind === 'free'));

    if (!focusing) {
      lastTickAt = 0;
      return;
    }
    if (active.id !== lastSessionId) {
      lastSessionId = active.id;
      focusAccumMs = 0;
      // First gentle wonder appears around 50-85 seconds into a focus session
      nextEncounterMs = (50 + Math.random() * 35) * 1000;
    }
    if (lastTickAt === 0) {
      lastTickAt = now;
      return;
    }
    const delta = Math.min(2000, Math.max(0, now - lastTickAt));
    lastTickAt = now;
    focusAccumMs += delta;

    if (focusAccumMs >= nextEncounterMs && !activeWonder) {
      const growth = getRoomGrowth();
      const soundState = getSoundState() ?? {playing: false, levels: {}};
      const wonder = pickFocusBayWonder({
        atmo: getAtmosphereInfo(),
        almanac: currentAlmanac(),
        whaleUnlocked: growth.whaleUnlocked,
        soundPlaying: Boolean(soundState.playing),
        soundLevels: soundState.levels ?? {},
        decorSlots: getDecorSlots() ?? {}
      });
      triggerWonderEncounter(wonder, {autoCollectOnEnd: true});
      // Subsequent wonders spaced quietly every 6-10 minutes
      nextEncounterMs = focusAccumMs + (360 + Math.random() * 240) * 1000;
    }
  }

  function render() {
    const welcomeVisible = renderWelcomeBack();
    renderDeskStickyNote(welcomeVisible);
    renderWonderPill();
  }

  function dismissWelcomeBack() {
    const state = getState();
    const res = evaluateWelcomeBack({history: state.history, forcePreview: welcomePreview});
    welcomePreview = false;
    onUpdatePref({welcomeBackDismissedDate: res.todayKey});
    render();
  }

  noteFoldBtn?.addEventListener('click', () => {
    noteFolded = true;
    write('deskNoteFolded', true);
    render();
  });

  noteOpenTab?.addEventListener('click', () => {
    noteFolded = false;
    write('deskNoteFolded', false);
    render();
  });

  noteNextBtn?.addEventListener('click', () => {
    noteVariant = (noteVariant + 1) % 8;
    render();
  });

  welcomeStartBtn?.addEventListener('click', () => {
    const mins = Number(welcomeStartBtn.dataset.minutes) || 15;
    dismissWelcomeBack();
    onStartGentleFocus(mins);
  });

  welcomeCloseBtn?.addEventListener('click', () => {
    dismissWelcomeBack();
    toast('已收好欢迎卡片，按自己舒服的节奏开始就好。');
  });

  wonderCollectBtn?.addEventListener('click', () => {
    if (wonderCollectBtn.dataset.mode === 'open') {
      dismissWonderPill();
      openJournal();
    } else {
      collectActiveWonder({silent: false});
    }
  });

  wonderCloseBtn?.addEventListener('click', () => dismissWonderPill());

  return {
    render,
    tickFocusEncounter,
    previewWelcomeBack() {
      welcomePreview = true;
      render();
    },
    triggerManualWonder(wonder) {
      triggerWonderEncounter(wonder, {autoCollectOnEnd: false});
    },
    resetForLogout() {
      welcomePreview = false;
      dismissWonderPill();
      focusAccumMs = 0;
      lastSessionId = '';
    }
  };
}
