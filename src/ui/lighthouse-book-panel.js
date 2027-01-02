import {$, node} from '../core/dom.js';
import {read, write} from '../session.js';
import {
  DEFAULT_BOOKMARK,
  DEFAULT_OBSERVATION_PREF,
  appendFieldNote,
  buildBookmarkResume,
  composeWindowNote,
  computeObservationBook,
  computeStudySummary,
  mergeResumeTasks,
  normalizeBookmark,
  normalizeObservationPref,
  renderChapterSvg
} from '../core/lighthouse-book.js';
import {computeRoomGrowth} from '../core/room-growth.js';
import {BAY_WONDERS, renderBayWonderSvg, summarizeBayAlmanac} from '../core/bay-almanac.js';
import {computeSeasonalChapters, renderSeasonalSvg} from '../core/seasonal-chapters.js';

function formatShortDate(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return '';
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}月${Number(parts[2])}日`;
}

export function createLighthouseBookPanel({
  getState,
  getPref,
  getIsAuthenticated,
  getIsNight,
  getSeat = () => 'sofa',
  getAtmosphereInfo = () => ({slotId: 'afternoon', slotLabel: '午后', weatherId: 'clear', weatherLabel: '晴空'}),
  getAlmanacEnv = () => null,
  getRoomGrowth = null,
  onSetPreviewDays = () => {},
  onTriggerWhale = () => {},
  onTriggerWonderDemo = () => {},
  onPreviewWelcomeBack = () => {},
  onSwitchToNight = () => {},
  onChime = () => {},
  onUpdatePref,
  onQuickStart,
  onResumeLast,
  onStartBreak,
  onRequestAuth = () => {},
  openSheet,
  closeSheet = () => {},
  toast
}) {
  let dismissedWrapupId = null;
  let viewingChapter = null;
  let viewingSeason = null;
  let almanacFilter = 'all';
  let dockCollapsed = Boolean(read('dockCollapsed', true));
  let devPreviewEnabled = typeof location !== 'undefined' &&
    /^(1|true)$/i.test(new URLSearchParams(location.search).get('debug') || new URLSearchParams(location.search).get('preview') || '');

  function syncDevPreviewVisibility() {
    const toggleWrap = $('obs-growth-preview-toggle')?.closest('.obs-growth-preview-toggle');
    const panel = $('obs-growth-preview-panel');
    if (toggleWrap) toggleWrap.hidden = !devPreviewEnabled;
    if (!devPreviewEnabled && panel) panel.hidden = true;
  }

  document.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      devPreviewEnabled = !devPreviewEnabled;
      syncDevPreviewVisibility();
      if (!devPreviewEnabled) onSetPreviewDays(null);
      toast(devPreviewEnabled ? '已开启调试预览开关（Ctrl+Shift+D 可关闭）。' : '已关闭调试预览开关。');
      render();
    }
  });

  function syncDockCollapse(resume = null) {
    const dock = $('quick-start-dock');
    const body = $('quick-dock-body');
    const toggle = $('quick-dock-toggle');
    const tab = $('quick-collapsed-tab');
    const label = $('quick-collapsed-label');
    if (!dock) return;
    dock.classList.toggle('collapsed', dockCollapsed);
    if (body) body.hidden = dockCollapsed;
    if (toggle) {
      toggle.hidden = dockCollapsed;
      toggle.setAttribute('aria-expanded', String(!dockCollapsed));
    }
    if (tab) tab.hidden = !dockCollapsed;
    if (label && resume) {
      label.textContent = resume.privacyHideTitle
        ? '上次的书签'
        : resume.pageLabel
          ? `书签 · ${resume.pageLabel}`
          : resume.canResume
            ? '鲸尾书签 · 续做'
            : '快速开工';
    }
  }

  function currentBookmark() {
    return normalizeBookmark(getPref().lighthouseBookmark ?? DEFAULT_BOOKMARK);
  }

  function currentObsPref() {
    return normalizeObservationPref(getPref().observationBook ?? DEFAULT_OBSERVATION_PREF);
  }

  function updateBookmark(patch) {
    const prev = currentBookmark();
    const next = normalizeBookmark({...prev, ...patch, updatedAt: Date.now()});
    onUpdatePref({lighthouseBookmark: next});
    return next;
  }

  function updateObsPref(patch) {
    const prev = currentObsPref();
    const next = normalizeObservationPref({...prev, ...patch});
    onUpdatePref({observationBook: next});
    return next;
  }

  function renderWallSketch(book) {
    const frame = $('wall-sketch-frame');
    if (!frame) return;
    const visible = Boolean(book.wallVisible && book.wallChapter);
    frame.hidden = !visible;
    if (!visible) return;

    const ch = book.wallChapter;
    const svgHost = $('wall-sketch-svg');
    const caption = $('wall-sketch-caption');
    const key = `ch${ch.id}-${ch.stage}-${getIsNight() ? 'n' : 'd'}`;
    if (svgHost && svgHost.dataset.renderKey !== key) {
      svgHost.dataset.renderKey = key;
      svgHost.innerHTML = renderChapterSvg(ch.id, ch.stage, {isNight: getIsNight()});
    }
    if (caption) {
      const lastDate = ch.milestoneDates.at(-1);
      caption.textContent = lastDate ? `${ch.chapterTitle} · ${formatShortDate(lastDate)}` : ch.chapterTitle;
    }
  }

  function renderQuickStartDock(book, resume) {
    const dock = $('quick-start-dock');
    if (!dock) return;
    const authed = getIsAuthenticated();
    const state = getState();
    const active = state.active;
    const latest = state.history[0];
    const bm = currentBookmark();
    const obsPref = currentObsPref();
    const alreadyBookmarked = Boolean(latest && bm.sourceRecordId === latest.id && (bm.pageLabel || bm.nextPlan));
    const alreadyStamped = Boolean(latest && obsPref.fieldNotes.some(n => n.id === `stamp-${latest.id}`));
    const recentFocusDone = !active && latest && latest.status !== 'voided' &&
      (latest.kind === 'focus' || latest.kind === 'free') &&
      latest.id !== dismissedWrapupId &&
      !alreadyBookmarked &&
      !alreadyStamped &&
      Date.now() - latest.ended < 20 * 60 * 1000;

    dock.hidden = Boolean(active);
    if (dock.hidden) return;

    const pref = getPref();
    const focusMin = Math.max(1, Number(pref.focus) || 25);
    const breakMin = Math.max(1, Number(pref.break) || 5);
    const atmo = getAtmosphereInfo();
    const atmoTag = `${atmo.slotLabel}${atmo.weatherLabel && atmo.weatherLabel !== '晴空' ? atmo.weatherLabel : ''}`;

    const wrapupBox = $('quick-wrapup-box');
    const readyBox = $('quick-ready-box');

    if (recentFocusDone) {
      dock.dataset.phase = 'wrapup';
      if (dockCollapsed) {
        dockCollapsed = false;
        write('dockCollapsed', false);
      }
      syncDockCollapse(resume);
      if (wrapupBox) wrapupBox.hidden = false;
      if (readyBox) readyBox.hidden = true;

      const wrapTitle = $('quick-wrapup-title');
      const wrapSub = $('quick-wrapup-sub');
      const breakBtn = $('quick-start-break');
      const obsNotice = $('quick-wrapup-obs');
      if (wrapTitle) wrapTitle.textContent = latest.completed ? '这一轮专注完成啦' : '本段学习已记入观察簿';
      if (wrapSub) {
        const mins = Math.max(1, Math.round(latest.ms / 60000));
        wrapSub.textContent = latest.note && !resume.privacyHideTitle
          ? `《${latest.note}》 · ${mins} 分钟，点一枚印章留作今日手账。`
          : `已记录 ${mins} 分钟，可轻点印章或直接休息。`;
      }
      if (breakBtn) breakBtn.textContent = `休息 ${breakMin} 分钟`;
      if (obsNotice) {
        obsNotice.hidden = !book.hasNewProgress;
        const activeCh = book.activeChapter;
        obsNotice.textContent = book.completedChapters.length && activeCh.completed
          ? `「${activeCh.chapterTitle}」已成画，点开可钉上墙`
          : `观察簿推进到「${activeCh.title}」（点开看画）`;
      }
      const guestSave = $('quick-guest-save');
      if (guestSave) {
        guestSave.hidden = Boolean(authed);
      }
      return;
    }

    dock.dataset.phase = 'ready';
    if (wrapupBox) wrapupBox.hidden = true;
    if (readyBox) readyBox.hidden = false;

    const kicker = $('quick-start-kicker');
    const title = $('quick-start-title');
    const detail = $('quick-start-detail');
    const primaryBtn = $('quick-start-primary');
    const obsPill = $('quick-open-obs');

    if (kicker) {
      kicker.textContent = resume.canResume
        ? `${atmoTag} · 鲸尾书签`
        : `${atmoTag} · 观察簿 ${book.totalProgress}/9`;
    }
    if (title) title.textContent = resume.headline;
    if (detail) detail.textContent = resume.detail;
    if (primaryBtn) {
      primaryBtn.textContent = resume.canResume ? resume.ctaLabel : `开始 ${focusMin} 分钟`;
      primaryBtn.dataset.action = resume.canResume ? 'resume' : 'start';
    }
    if (obsPill) {
      obsPill.textContent = book.completedChapters.length
        ? `观察簿 · ${book.completedChapters.length} 幅成画`
        : `观察簿 ${book.stage}/3`;
    }

    for (const pill of dock.querySelectorAll('[data-quick-minutes]')) {
      const m = Number(pill.dataset.quickMinutes);
      pill.setAttribute('aria-pressed', String(m === focusMin));
    }
    syncDockCollapse(resume);
  }

  function renderObservationBookSheet(book, resume) {
    const selectedId = viewingChapter ?? book.activeChapter?.id ?? 1;
    const ch = book.chapters.find(c => c.id === selectedId) ?? book.chapters[0];

    const kickerEl = $('obs-chapter-kicker');
    const tabsHost = $('obs-chapter-tabs');
    const stageHost = $('obs-svg-stage');
    const titleEl = $('obs-stage-title');
    const subEl = $('obs-stage-subtitle');
    const descEl = $('obs-stage-desc');
    const datesEl = $('obs-milestone-dates');
    const keepsakesEl = $('obs-keepsakes');
    const pinBtn = $('obs-pin-wall');
    const pinHint = $('obs-pin-hint');
    const notesWrap = $('obs-field-notes-wrap');
    const notesList = $('obs-field-notes');

    if (kickerEl) {
      const cn = ['一', '二', '三'][ch.id - 1] ?? String(ch.id);
      kickerEl.textContent = `灯塔观察簿 · 第${cn}章`;
    }

    if (tabsHost) {
      tabsHost.replaceChildren(...book.chapters.map(item => {
        const btn = node('button', undefined, 'obs-ch-tab');
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(item.id === ch.id));
        const suffix = item.completed ? ' ✓' : ` ${item.stage}/3`;
        btn.textContent = item.short + suffix;
        btn.onclick = () => {
          viewingChapter = item.id;
          render();
        };
        return btn;
      }));
    }

    if (stageHost) {
      const key = `ch${ch.id}-${ch.stage}-${getIsNight() ? 'n' : 'd'}`;
      if (stageHost.dataset.renderKey !== key) {
        stageHost.dataset.renderKey = key;
        stageHost.innerHTML = renderChapterSvg(ch.id, ch.stage, {isNight: getIsNight()});
      }
    }
    const summary = computeStudySummary(getState().history, book);
    const statDays = $('obs-stat-days');
    const statTime = $('obs-stat-time');
    const growthFill = $('obs-growth-fill');
    const nextGoal = $('obs-next-goal');
    const winNote = $('obs-window-note');
    if (statDays) statDays.textContent = String(summary.totalStudyDays);
    if (statTime) {
      const hrs = Math.floor(summary.totalFocusMinutes / 60);
      const mins = summary.totalFocusMinutes % 60;
      statTime.textContent = hrs > 0 ? `${hrs} 小时 ${mins} 分钟` : `${mins} 分钟`;
    }
    if (growthFill) growthFill.style.width = `${Math.round(summary.progressRatio * 100)}%`;
    if (nextGoal) nextGoal.textContent = summary.nextMilestoneText;
    if (winNote) {
      winNote.textContent = '小深：' + composeWindowNote({book, atmo: getAtmosphereInfo(), seat: getSeat()});
    }
    if (titleEl) titleEl.textContent = `${ch.chapterTitle} · ${ch.title}`;
    if (subEl) subEl.textContent = `${ch.subtitle}（累计 ${book.totalStudyDays} 个有效学习日 · 不连签不扣进度）`;
    if (descEl) descEl.textContent = ch.description;

    if (datesEl) {
      datesEl.replaceChildren(...ch.stepLabels.map((label, idx) => {
        const dateKey = ch.milestoneDates[idx];
        const li = node('li', undefined, dateKey ? 'obs-step done' : 'obs-step');
        li.append(
          node('strong', `${idx + 1}. ${label}`),
          node('span', dateKey ? formatShortDate(dateKey) : '待点亮')
        );
        return li;
      }));
    }

    if (keepsakesEl) {
      keepsakesEl.replaceChildren(...book.keepsakes.map(item => {
        const chip = node('span', undefined, item.unlocked ? 'obs-keepsake unlocked' : 'obs-keepsake');
        chip.title = item.note;
        chip.textContent = `${item.label} · ${item.note}`;
        return chip;
      }));
    }

    renderRoomGrowth(book);
    renderBayAlmanac();
    renderSeasonalSection();

    if (pinBtn) {
      const isThisPinned = book.wallVisible && book.wallChapter?.id === ch.id;
      pinBtn.disabled = !ch.completed;
      pinBtn.setAttribute('aria-pressed', String(isThisPinned));
      if (!ch.completed) {
        const remain = Math.max(1, ch.id * 3 - book.totalStudyDays);
        pinBtn.textContent = `再累计 ${remain} 个学习日可钉上墙`;
      } else if (isThisPinned) {
        pinBtn.textContent = '已钉在照片墙 · 收回观察簿';
      } else {
        pinBtn.textContent = `把「${ch.chapterTitle}」钉上照片墙`;
      }
    }
    if (pinHint) {
      pinHint.hidden = !(!book.canPinToWall && book.pinnedToWall);
      pinHint.textContent = '当前有效学习日不足 3 天，画作暂退回对应阶段；挂画偏好已保留，补满后自动恢复。';
    }

    // Recent session field notes ("共读手账签")
    if (notesWrap && notesList) {
      const list = book.fieldNotes ?? [];
      notesWrap.hidden = list.length === 0;
      if (list.length > 0) {
        notesList.replaceChildren(...list.slice(0, 5).map(item => {
          const li = node('li', undefined, 'obs-field-note');
          const meta = `${formatShortDate(item.dateKey)} · ${item.slotLabel}${item.weatherLabel !== '晴空' ? item.weatherLabel : ''}`;
          li.append(
            node('span', item.stampLabel, 'obs-stamp-badge'),
            node('small', meta),
            node('span', item.note || '安静共读了一段时光', 'obs-note-text')
          );
          return li;
        }));
      }
    }

    // Sync Whale-Tail Bookmark inputs
    const bm = currentBookmark();
    const pageInput = $('bookmark-page-input');
    const planInput = $('bookmark-plan-input');
    const privacyToggle = $('bookmark-privacy-toggle');
    const resumeSummary = $('bookmark-resume-summary');
    const resumeBtn = $('bookmark-resume-btn');
    const clearBtn = $('bookmark-clear-btn');

    if (pageInput && document.activeElement !== pageInput) pageInput.value = bm.pageLabel;
    if (planInput && document.activeElement !== planInput) planInput.value = bm.nextPlan;
    if (privacyToggle) privacyToggle.checked = bm.privacyHideTitle;
    if (resumeSummary) {
      resumeSummary.textContent = resume.canResume
        ? `${resume.headline} — ${resume.detail}`
        : '当前没有未完成的续做书签，可直接开始新一轮。';
    }
    if (resumeBtn) {
      resumeBtn.textContent = resume.canResume ? resume.ctaLabel : '开始新一轮';
    }
    if (clearBtn) {
      clearBtn.hidden = !bm.pageLabel && !bm.nextPlan;
    }

    // Sync world hotspot label on the round table
    const worldJournalSpan = $('world-journal')?.querySelector('span');
    if (worldJournalSpan) {
      worldJournalSpan.textContent = resume.canResume
        ? (resume.privacyHideTitle ? '翻开上次的书签' : '翻开观察簿 · 鲸尾书签')
        : '翻开灯塔观察簿';
    }
  }

  function renderRoomGrowth(book) {
    const growth = getRoomGrowth ? getRoomGrowth() : computeRoomGrowth(book.totalStudyDays);
    const liveTag = $('obs-growth-live-tag');
    const listEl = $('obs-growth-milestones');
    const toggle = $('obs-growth-preview-toggle');
    const panel = $('obs-growth-preview-panel');
    const nightBtn = $('obs-preview-night');
    const whaleBtn = $('obs-preview-whale');
    const banner = $('growth-preview-banner');
    const bannerStatus = $('growth-preview-status');
    const stageNightBtn = $('stage-preview-night');
    const stageWhaleBtn = $('stage-preview-whale');
    const isNight = getIsNight();

    if (liveTag) {
      liveTag.textContent = growth.isPreview
        ? `预览中 · 第 ${growth.effectiveDays} 天（${growth.hydrangeaStageLabel}）`
        : `真实进度 · 第 ${growth.actualDays} 天（${growth.hydrangeaStageLabel}）`;
      liveTag.dataset.preview = String(growth.isPreview);
    }

    if (listEl) {
      listEl.replaceChildren(...growth.milestones.map(m => {
        const li = node('li', undefined, m.unlocked ? 'obs-growth-item unlocked' : 'obs-growth-item');
        const head = node('div', undefined, 'obs-growth-item-head');
        const badgeText = m.unlocked
          ? (growth.isPreview && !m.actualUnlocked ? '预览点亮' : '已生效')
          : `再学 ${m.remainingDays} 天`;
        head.append(
          node('strong', m.shortLabel),
          node('span', badgeText, 'obs-growth-badge')
        );
        li.append(head, node('small', m.unlocked ? m.sceneHint : m.detail));
        return li;
      }));
    }

    syncDevPreviewVisibility();
    if (toggle) toggle.checked = growth.isPreview;
    if (panel) panel.hidden = !(devPreviewEnabled && growth.isPreview);

    for (const btn of document.querySelectorAll('[data-preview-day]')) {
      const d = Number(btn.dataset.previewDay);
      btn.setAttribute('aria-pressed', String(growth.isPreview && growth.effectiveDays === d));
    }
    if (nightBtn) nightBtn.hidden = !(growth.isPreview && growth.lighthouseLit && !isNight);
    if (whaleBtn) whaleBtn.hidden = !(growth.isPreview && growth.whaleUnlocked);

    if (banner) {
      banner.hidden = !growth.isPreview;
      if (growth.isPreview) {
        if (bannerStatus) {
          bannerStatus.textContent = `预览第 ${growth.effectiveDays} 天`;
        }
        for (const btn of banner.querySelectorAll('[data-stage-preview-day]')) {
          const d = Number(btn.dataset.stagePreviewDay);
          btn.setAttribute('aria-pressed', String(growth.effectiveDays === d));
        }
        if (stageNightBtn) stageNightBtn.hidden = !(growth.lighthouseLit && !isNight);
        if (stageWhaleBtn) stageWhaleBtn.hidden = !growth.whaleUnlocked;
      }
    }
  }

  function renderBayAlmanac() {
    const countEl = $('obs-almanac-count');
    const readyBarEl = $('obs-almanac-ready-bar');
    const filtersEl = $('obs-almanac-filters');
    const gridEl = $('obs-bay-almanac-grid');
    if (!gridEl) return;
    const growth = getRoomGrowth ? getRoomGrowth() : {whaleUnlocked: false};
    const env = getAlmanacEnv?.() ?? {
      atmo: getAtmosphereInfo(),
      whaleUnlocked: Boolean(growth.whaleUnlocked)
    };
    const summary = summarizeBayAlmanac(getPref().bayAlmanac, env);
    if (countEl) {
      countEl.textContent = `${summary.discoveredCount} / ${summary.total} 已收录`;
      countEl.dataset.preview = String(summary.completed);
    }

    if (readyBarEl) {
      if (summary.readyUndiscoveredCount > 0) {
        readyBarEl.dataset.state = 'hot';
        readyBarEl.textContent = `✦ 当前环境已满足 ${summary.readyUndiscoveredCount} 个未收录奇观条件，开启专注将优先偶遇！`;
      } else if (summary.readyCount > 0) {
        readyBarEl.dataset.state = 'calm';
        readyBarEl.textContent = `当前环境可偶遇 ${summary.readyCount} 种奇观，试试换个时段、声景或桌面摆件探索新图鉴。`;
      } else {
        readyBarEl.dataset.state = 'calm';
        readyBarEl.textContent = '试试搭配不同时段、天气、声景与桌面摆件，解锁更多海湾秘境。';
      }
    }

    if (filtersEl) {
      const filterDefs = [
        {id: 'all', label: `全部 ${summary.total}`},
        {id: 'ready', label: `当前可偶遇 ${summary.readyCount}`},
        {id: 'undiscovered', label: `未收录 ${summary.total - summary.discoveredCount}`},
        {id: 'discovered', label: `已收录 ${summary.discoveredCount}`}
      ];
      filtersEl.replaceChildren(...filterDefs.map(f => {
        const btn = node('button', f.label, 'almanac-filter-btn');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(almanacFilter === f.id));
        btn.onclick = () => {
          almanacFilter = f.id;
          renderBayAlmanac();
        };
        return btn;
      }));
    }

    const filtered = summary.items.filter(item => {
      if (almanacFilter === 'ready') return Boolean(item.evaluation?.matched);
      if (almanacFilter === 'undiscovered') return !item.discovered;
      if (almanacFilter === 'discovered') return item.discovered;
      return true;
    });

    // Sort: ready undiscovered first, then ready discovered, then by rarity rank
    filtered.sort((a, b) => {
      const aHot = !a.discovered && a.evaluation?.matched ? 1 : 0;
      const bHot = !b.discovered && b.evaluation?.matched ? 1 : 0;
      if (aHot !== bHot) return bHot - aHot;
      const aReady = a.evaluation?.matched ? 1 : 0;
      const bReady = b.evaluation?.matched ? 1 : 0;
      if (aReady !== bReady) return bReady - aReady;
      return (a.rarityRank ?? 1) - (b.rarityRank ?? 1);
    });

    if (!filtered.length) {
      gridEl.replaceChildren(node('p', '这个分类下暂时没有奇观，换个筛选看看吧。', 'preference-note'));
      return;
    }

    gridEl.replaceChildren(...filtered.map(item => {
      const ready = Boolean(item.evaluation?.matched);
      const cls = [
        'almanac-card',
        item.discovered ? 'discovered' : '',
        ready && !item.discovered ? 'ready-new' : ''
      ].filter(Boolean).join(' ');
      const card = node('article', undefined, cls);
      const art = node('div', undefined, 'almanac-art');
      art.innerHTML = renderBayWonderSvg(item.id, {discovered: item.discovered});
      const head = node('div', undefined, 'almanac-card-head');
      const tag = node('span', item.discovered ? `${item.rarity} · ${item.count} 次` : item.rarity, 'almanac-tag');
      tag.dataset.rarity = String(item.rarityRank ?? 1);
      head.append(
        node('strong', item.discovered ? item.label : `${item.shortLabel}（未偶遇）`),
        tag
      );
      const desc = node('small', item.discovered ? item.flavor : item.hint);
      card.append(art, head, desc);

      // Live combo recipe badges showing which environment requirements are currently met
      if (item.evaluation?.checks?.length) {
        const condList = node('div', undefined, 'almanac-conds');
        for (const chk of item.evaluation.checks) {
          const pill = node('span', `${chk.met ? '✓' : '○'} ${chk.label}`, chk.met ? 'almanac-cond met' : 'almanac-cond');
          condList.append(pill);
        }
        card.append(condList);
      }

      if (item.discovered) {
        const metaText = [
          item.firstSeenDate ? `首遇 ${formatShortDate(item.firstSeenDate)}` : '',
          item.studyNote ? `《${item.studyNote}》` : ''
        ].filter(Boolean).join(' · ');
        if (metaText) card.append(node('small', metaText, 'almanac-meta'));
        const replay = node('button', '在窗外重看', 'almanac-replay-btn');
        replay.type = 'button';
        replay.onclick = () => {
          closeSheet();
          onTriggerWonderDemo(item, {collectable: false});
        };
        card.append(replay);
      } else if (ready) {
        card.append(node('small', '✦ 当前环境已就绪，开始专注即有机会偶遇', 'almanac-ready-hint'));
      }
      return card;
    }));
  }

  function renderSeasonalSection() {
    const tabsHost = $('obs-seasonal-tabs');
    const svgHost = $('obs-seasonal-svg');
    const badgeEl = $('obs-seasonal-badge');
    const titleEl = $('obs-seasonal-stage-title');
    const descEl = $('obs-seasonal-desc');
    const stepsEl = $('obs-seasonal-steps');
    if (!tabsHost || !svgHost) return;

    const growth = getRoomGrowth ? getRoomGrowth() : {isPreview: false, effectiveDays: 0};
    const seasonal = computeSeasonalChapters(getState().history, {
      previewDays: growth.isPreview ? growth.effectiveDays : null
    });
    const selectedId = viewingSeason ?? seasonal.activeSeasonId;
    const ch = seasonal.chapters.find(c => c.id === selectedId) ?? seasonal.current;

    if (badgeEl) {
      badgeEl.textContent = ch.isCurrentSeason
        ? `当季特辑 · ${ch.stage}/3`
        : `${ch.subtitle} · ${ch.stage}/3`;
      badgeEl.dataset.preview = String(ch.isCurrentSeason || ch.completed);
    }

    tabsHost.replaceChildren(...seasonal.chapters.map(item => {
      const btn = node('button', undefined, 'obs-ch-tab');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(item.id === ch.id));
      const mark = item.completed ? ' ✓' : item.isCurrentSeason ? ' · 当季' : '';
      btn.textContent = item.short + mark;
      btn.onclick = () => {
        viewingSeason = item.id;
        renderSeasonalSection();
      };
      return btn;
    }));

    const key = `season-${ch.id}-${ch.stage}-${getIsNight() ? 'n' : 'd'}`;
    if (svgHost.dataset.renderKey !== key) {
      svgHost.dataset.renderKey = key;
      svgHost.innerHTML = renderSeasonalSvg(ch.id, ch.stage, {isNight: getIsNight()});
    }
    if (titleEl) titleEl.textContent = `${ch.title} · ${ch.stageTitle}`;
    if (descEl) descEl.textContent = ch.description;
    if (stepsEl) {
      stepsEl.replaceChildren(...ch.stepLabels.map((label, idx) => {
        const dateKey = ch.milestoneDates[idx];
        const done = idx < ch.stage;
        const li = node('li', undefined, done ? 'obs-step done' : 'obs-step');
        li.append(
          node('strong', `${idx + 1}. ${label}`),
          node('span', dateKey ? formatShortDate(dateKey) : (done ? '预览点亮' : '当季学习解锁'))
        );
        return li;
      }));
    }
  }

  function render() {
    const state = getState();
    const book = computeObservationBook(state.history, currentObsPref());
    const resume = buildBookmarkResume({
      history: state.history,
      draftTasks: state.draftTasks,
      bookmark: currentBookmark()
    });
    renderWallSketch(book);
    renderQuickStartDock(book, resume);
    renderObservationBookSheet(book, resume);
    return {book, resume};
  }

  function markBookViewed() {
    const state = getState();
    const book = computeObservationBook(state.history, currentObsPref());
    if (book.hasNewProgress) {
      updateObsPref({lastViewedStage: book.totalProgress});
    }
  }

  async function triggerResume() {
    const state = getState();
    const bm = currentBookmark();
    const resume = buildBookmarkResume({
      history: state.history,
      draftTasks: state.draftTasks,
      bookmark: bm
    });
    if (!resume.canResume) {
      await onQuickStart({mode: 'focus'});
      return;
    }
    const merged = mergeResumeTasks({
      existingDrafts: state.draftTasks ?? [],
      sourceTasks: resume.sourceRecord?.tasks ?? [],
      bookmark: bm,
      existingNote: $('note')?.value ?? ''
    });
    await onResumeLast(merged, resume);
  }

  // Bind Quick Start Dock events
  $('quick-dock-toggle')?.addEventListener('click', () => {
    dockCollapsed = true;
    write('dockCollapsed', true);
    render();
  });

  $('quick-collapsed-tab')?.addEventListener('click', () => {
    dockCollapsed = false;
    write('dockCollapsed', false);
    render();
  });

  $('quick-start-primary')?.addEventListener('click', () => {
    const action = $('quick-start-primary').dataset.action;
    if (action === 'resume') triggerResume();
    else onQuickStart({mode: 'focus'});
  });

  for (const pill of document.querySelectorAll('[data-quick-minutes]')) {
    pill.addEventListener('click', () => {
      const minutes = Number(pill.dataset.quickMinutes);
      if (minutes > 0) {
        onUpdatePref({focus: minutes});
        onQuickStart({mode: 'focus', minutes});
      }
    });
  }

  $('quick-start-free')?.addEventListener('click', () => {
    onQuickStart({mode: 'free'});
  });

  $('quick-open-obs')?.addEventListener('click', e => {
    openSheet('journal', e.currentTarget);
  });

  // 1-Click Wrap-up Field Stamp + Inline Page Bookmark
  for (const btn of document.querySelectorAll('#quick-stamp-row [data-stamp]')) {
    btn.addEventListener('click', () => {
      const latest = getState().history[0];
      const stampId = btn.dataset.stamp;
      const inlinePage = $('quick-wrapup-page')?.value?.trim() ?? '';
      const atmo = getAtmosphereInfo();
      const nextNotes = appendFieldNote(currentObsPref().fieldNotes, {
        id: latest ? `stamp-${latest.id}` : `stamp-${Date.now()}`,
        stampId,
        slotLabel: atmo.slotLabel,
        weatherLabel: atmo.weatherLabel,
        note: [inlinePage, latest?.note].filter(Boolean).join(' · ')
      });
      const patch = {observationBook: {...currentObsPref(), fieldNotes: nextNotes}};
      if (inlinePage) {
        patch.lighthouseBookmark = normalizeBookmark({
          ...currentBookmark(),
          pageLabel: inlinePage,
          sourceRecordId: latest?.id ?? currentBookmark().sourceRecordId,
          updatedAt: Date.now()
        });
      }
      if (latest) dismissedWrapupId = latest.id;
      if ($('quick-wrapup-page')) $('quick-wrapup-page').value = '';
      onUpdatePref(patch);
      onChime('stamp');
      render();
      toast(inlinePage ? `已盖下「${btn.textContent}」手账签，并夹好 ${inlinePage} 书签。` : `已为本轮盖下「${btn.textContent}」共读手账签。`);
    });
  }

  $('quick-start-break')?.addEventListener('click', () => {
    const latest = getState().history[0];
    if (latest) dismissedWrapupId = latest.id;
    onStartBreak();
  });

  $('quick-open-bookmark')?.addEventListener('click', e => {
    openSheet('journal', e.currentTarget);
    setTimeout(() => $('bookmark-plan-input')?.focus(), 80);
  });

  $('quick-again-focus')?.addEventListener('click', () => {
    const latest = getState().history[0];
    if (latest) dismissedWrapupId = latest.id;
    onQuickStart({mode: 'focus'});
  });

  $('quick-skip-wrapup')?.addEventListener('click', () => {
    const latest = getState().history[0];
    if (latest) dismissedWrapupId = latest.id;
    render();
  });

  $('quick-wrapup-obs')?.addEventListener('click', e => {
    openSheet('journal', e.currentTarget);
  });

  $('quick-guest-register')?.addEventListener('click', () => {
    onRequestAuth('register', '创建账号，把刚才的专注手记与观察簿同步到云端。');
  });

  $('wall-sketch-frame')?.addEventListener('click', e => {
    const book = computeObservationBook(getState().history, currentObsPref());
    if (book.wallChapter) viewingChapter = book.wallChapter.id;
    openSheet('journal', e.currentTarget);
  });

  // Observation book pin toggle (supports pinning any completed chapter!)
  $('obs-pin-wall')?.addEventListener('click', () => {
    const book = computeObservationBook(getState().history, currentObsPref());
    const selectedId = viewingChapter ?? book.activeChapter?.id ?? 1;
    const ch = book.chapters.find(c => c.id === selectedId) ?? book.chapters[0];
    if (!ch.completed) return;
    const isAlreadyThis = book.wallVisible && book.wallChapter?.id === ch.id;
    if (isAlreadyThis) {
      updateObsPref({pinnedToWall: false, lastViewedStage: book.totalProgress});
      render();
      toast(`已将「${ch.chapterTitle}」收回灯塔观察簿。`);
    } else {
      updateObsPref({pinnedToWall: true, pinnedChapter: ch.id, lastViewedStage: book.totalProgress});
      render();
      toast(`已将「${ch.chapterTitle}」钉在花房照片墙上。`);
    }
  });

  // Whale-tail bookmark form
  $('bookmark-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const pageLabel = $('bookmark-page-input')?.value ?? '';
    const nextPlan = $('bookmark-plan-input')?.value ?? '';
    const latest = getState().history[0];
    updateBookmark({
      pageLabel,
      nextPlan,
      sourceRecordId: latest?.id ?? currentBookmark().sourceRecordId
    });
    render();
    toast('已把鲸尾书签夹进观察簿，下次来可直接续做。');
  });

  $('bookmark-privacy-toggle')?.addEventListener('change', e => {
    updateBookmark({privacyHideTitle: e.currentTarget.checked});
    render();
    toast(e.currentTarget.checked ? '已隐藏桌面书签标题，仅显示「上次的书签」。' : '已恢复显示桌面书签摘要。');
  });

  $('bookmark-resume-btn')?.addEventListener('click', () => {
    triggerResume();
  });

  $('bookmark-clear-btn')?.addEventListener('click', () => {
    updateBookmark({pageLabel: '', nextPlan: ''});
    if ($('bookmark-page-input')) $('bookmark-page-input').value = '';
    if ($('bookmark-plan-input')) $('bookmark-plan-input').value = '';
    render();
    toast('已清空鲸尾书签文字。');
  });

  // Room growth preview controls (non-destructive demo/inspection)
  $('obs-growth-preview-toggle')?.addEventListener('change', e => {
    if (e.currentTarget.checked) {
      onSetPreviewDays(6);
      toast('已开启房间成长预览（不影响真实学习进度），可随时切换第 0 / 3 / 6 / 9 天。');
    } else {
      onSetPreviewDays(null);
      toast('已退出预览，恢复你的真实房间进度。');
    }
  });

  function selectPreviewDay(day) {
    onSetPreviewDays(day);
    if (day === 3 && !getIsNight()) {
      toast('已切换到第 3 天：点「切到夜晚看灯塔」或切换夜晚/黄昏，即可看到远海灯塔光束。');
    } else if (day === 6) {
      toast('已切换到第 6 天：窗外花丛与窗台陶盆里的蓝紫绣球已盛开。');
    } else if (day === 9) {
      onTriggerWhale();
      toast('已切换到第 9 天：远海即将有一头蓝鲸跃出海面！');
    } else if (day === 0) {
      toast('已切换到第 0 天初始房间状态：灯塔未亮、绣球含苞待放。');
    }
  }

  for (const btn of document.querySelectorAll('[data-preview-day], [data-stage-preview-day]')) {
    btn.addEventListener('click', () => {
      const day = Number(btn.dataset.previewDay ?? btn.dataset.stagePreviewDay);
      if (Number.isFinite(day)) selectPreviewDay(day);
    });
  }

  $('obs-preview-night')?.addEventListener('click', () => onSwitchToNight());
  $('stage-preview-night')?.addEventListener('click', () => onSwitchToNight());
  $('obs-preview-whale')?.addEventListener('click', () => {
    closeSheet();
    onTriggerWhale();
  });
  $('obs-preview-rainbow')?.addEventListener('click', () => {
    closeSheet();
    onTriggerWonderDemo(BAY_WONDERS.find(w => w.id === 'rainbow'), {collectable: true});
  });
  $('obs-preview-gulls')?.addEventListener('click', () => {
    closeSheet();
    onTriggerWonderDemo(BAY_WONDERS.find(w => w.id === 'gulls'), {collectable: true});
  });
  $('obs-preview-welcome')?.addEventListener('click', () => {
    closeSheet();
    onPreviewWelcomeBack();
  });
  $('obs-open-furnish')?.addEventListener('click', e => {
    openSheet('furnish', e.currentTarget);
  });
  $('stage-preview-whale')?.addEventListener('click', () => onTriggerWhale());
  $('obs-preview-view-room')?.addEventListener('click', () => closeSheet());
  $('stage-preview-exit')?.addEventListener('click', () => {
    onSetPreviewDays(null);
    toast('已退出预览，恢复你的真实房间进度。');
  });

  return {
    render,
    markBookViewed,
    triggerResume,
    resetForLogout() {
      dismissedWrapupId = null;
      viewingChapter = null;
      viewingSeason = null;
    }
  };
}
