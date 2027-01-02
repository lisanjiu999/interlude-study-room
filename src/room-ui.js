import {DEFAULT_ROOM_PACK, plateUrl} from './core/room-pack.js';

const $ = id => document.getElementById(id);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const SHEET_TITLES = {
  sound: '窗边声景',
  timer: '专注时光',
  journal: '花房手账',
  checkin: '花房手账',
  settings: '偏好与设置',
  partner: '小深',
  supervision: '伴学监督',
  cup: '小深的鲸鱼杯',
  'task-review': '本轮学习清单',
  furnish: '桌面摆件'
};

const SHEET_ROUTES = {
  journal: '/journal',
  checkin: '/checkins',
  timer: '/timer',
  supervision: '/supervision',
  settings: '/settings'
};

export function roomUI(onSeat, onSheet, {beforeSwap = () => {}, afterSwap = () => {}, canOpen = () => true, onToggleTimer = () => {}, onToggleMini = () => {}, onTabSwitch = () => {}} = {}) {
  const stage = $('stage'), sheet = $('sheet');
  let seat = readSeat() === 'computer' ? 'computer' : 'sofa';
  let pack = DEFAULT_ROOM_PACK;
  let open = null, opener = null, busy = false, idleTimer;
  let activeJournalTab = 'book';
  let activePartnerTab = 'actions';

  function setJournalTab(tab = 'book', silent = false) {
    activeJournalTab = tab;
    for (const btn of document.querySelectorAll('[data-journal-tab]')) {
      btn.setAttribute('aria-selected', String(btn.dataset.journalTab === tab));
    }
    for (const pane of document.querySelectorAll('[data-journal-pane]')) {
      pane.hidden = pane.dataset.journalPane !== tab;
    }
    if (!silent) onTabSwitch('journal', tab);
  }

  function setPartnerTab(tab = 'actions', silent = false) {
    activePartnerTab = tab;
    for (const btn of document.querySelectorAll('[data-partner-tab]')) {
      btn.setAttribute('aria-selected', String(btn.dataset.partnerTab === tab));
    }
    for (const pane of document.querySelectorAll('[data-partner-pane]')) {
      pane.hidden = pane.dataset.partnerPane !== tab;
    }
    if (!silent) onTabSwitch('partner', tab);
  }

  for (const btn of document.querySelectorAll('[data-journal-tab]')) {
    btn.addEventListener('click', () => setJournalTab(btn.dataset.journalTab));
  }
  for (const btn of document.querySelectorAll('[data-partner-tab]')) {
    btn.addEventListener('click', () => setPartnerTab(btn.dataset.partnerTab));
  }

  function readSeat() {
    try { return localStorage.getItem('interlude.seat'); }
    catch { return null; }
  }

  function wake() {
    stage.classList.remove('idle');
    clearTimeout(idleTimer);
    // Keep HUD calmly visible when idle/browsing; only auto-fade during an active focus session.
    if (!open && stage.classList.contains('running')) {
      idleTimer = setTimeout(() => {
        if (!open && stage.classList.contains('running')) {
          stage.classList.add('idle');
        }
      }, 6500);
    }
  }

  function hide(value) {
    stage.classList.toggle('hidden-hud', value);
    $('wake').hidden = !value;
    wake();
  }

  function show(id, trigger, opts = {}) {
    if (id && busy) return;
    if (id && !canOpen(id)) return;
    const requestedCheckin = id === 'checkin';
    const leafId = requestedCheckin ? 'journal' : id;
    if (leafId && !open) opener = trigger ?? document.activeElement;
    open = leafId;
    sheet.hidden = !leafId;
    sheet.classList.toggle('sheet-wide', leafId === 'journal');
    $('sheet-shade').hidden = !leafId;
    stage.classList.toggle('show-sheet', !!leafId);
    for (const el of document.querySelectorAll('.leaf')) el.hidden = el.id !== leafId;
    for (const el of stage.querySelectorAll('.quiet-ui,.world,.clock-hud,.wall-sketch-frame')) el.inert = !!leafId;
    $('wave-camera-stop').inert = !!leafId;
    if (leafId) {
      $('sheet-title').textContent = SHEET_TITLES[leafId] ?? '';
      if (leafId === 'journal') {
        setJournalTab(requestedCheckin ? 'checkin' : (opts.tab ?? activeJournalTab), true);
      } else if (leafId === 'partner') {
        setPartnerTab(opts.tab ?? activePartnerTab, true);
      }
      sheet.scrollTop = 0;
      $('close-sheet').focus();
      const route = SHEET_ROUTES[requestedCheckin ? 'checkin' : leafId];
      if (route && location.pathname !== route) {
        history.replaceState(null, '', route);
      }
    } else {
      if (location.pathname !== '/') {
        history.replaceState(null, '', '/');
      }
      if (opener?.isConnected) {
        opener.focus({preventScroll: true});
      }
    }
    onSheet(requestedCheckin ? 'checkin' : leafId);
    wake();
  }

  function place() {
    const {label, switchHint, partnerDesc, swapTitle} = pack.seats[seat];
    stage.dataset.seat = seat;
    $('plate').src = plateUrl(pack, seat);
    $('seat-name').textContent = label;
    $('world-seat').querySelector('span').textContent = switchHint;
    $('partner-desc').textContent = partnerDesc;
    $('swap').title = swapTitle;
    onSeat(seat);
  }

  async function swap() {
    if (busy || open) return;
    busy = true;
    wake();
    const controls = [$('swap'), $('world-seat')];
    for (const control of controls) control.disabled = true;
    const next = seat === 'sofa' ? 'computer' : 'sofa';
    const img = new Image();
    img.src = plateUrl(pack, next);
    let preparing = false;
    try {
      await img.decode();
      preparing = true;
      await beforeSwap();
      stage.classList.add('changing');
      if (!matchMedia('(prefers-reduced-motion:reduce)').matches) await wait(310);
      seat = next;
      place();
      try { localStorage.setItem('interlude.seat', seat); } catch {}
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    } catch {
      $('scene-msg').textContent = '座位画面暂未加载，请再试一次。';
    } finally {
      stage.classList.remove('changing');
      if (preparing) afterSwap(seat === next ? seat : null);
      for (const control of controls) control.disabled = false;
      busy = false;
      wake();
    }
  }

  for (const b of document.querySelectorAll('[data-open]')) b.onclick = () => show(b.dataset.open, b);
  $('sheet-shade').onclick = $('close-sheet').onclick = () => show(null);
  $('swap').onclick = $('world-seat').onclick = swap;
  $('hide').onclick = () => hide(true);
  $('wake').onclick = () => hide(false);
  stage.addEventListener('pointermove', wake, {passive: true});
  stage.addEventListener('pointerdown', wake, {passive: true});

  document.addEventListener('keydown', e => {
    wake();
    if (e.key === 'Escape') {
      if (open) show(null);
      else hide(false);
      return;
    }
    if (open && e.key === 'Tab') {
      const focusable = [...sheet.querySelectorAll('button:not(:disabled),input:not(:disabled),select,summary,a[href]')]
        .filter(n => n.checkVisibility());
      const end = e.shiftKey ? focusable[0] : focusable.at(-1);
      if (document.activeElement === end) {
        e.preventDefault();
        (e.shiftKey ? focusable.at(-1) : focusable[0]).focus();
      }
    }
    if (open || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === ' ' && tag !== 'BUTTON') {
      e.preventDefault();
      onToggleTimer();
      return;
    }
    if (e.key.toLowerCase() === 'h') hide(!stage.classList.contains('hidden-hud'));
    if (e.key.toLowerCase() === 'c') swap();
    if (e.key.toLowerCase() === 'b') show('journal');
    if (e.key.toLowerCase() === 'p') onToggleMini();
  });

  place();
  wake();
  const preload = new Image();
  preload.src = plateUrl(pack, seat === 'sofa' ? 'computer' : 'sofa');

  function setSeat(nextSeat) {
    const normalized = nextSeat === 'computer' ? 'computer' : 'sofa';
    if (normalized === seat) return;
    seat = normalized;
    try { localStorage.setItem('interlude.seat', seat); } catch {}
    place();
  }

  return {
    get seat() { return seat; },
    setSeat,
    setRoomPack(value) {
      pack = value;
      document.title = pack.title;
      stage.setAttribute('aria-label', pack.title);
      $('plate').alt = pack.subtitle;
      place();
      preload.src = plateUrl(pack, seat === 'sofa' ? 'computer' : 'sofa');
    },
    open: show,
    close: () => show(null),
    setJournalTab,
    setPartnerTab,
    swap,
    wake
  };
}
