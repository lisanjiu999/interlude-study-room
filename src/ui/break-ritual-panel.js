import {$, node} from '../core/dom.js';
import {BREAK_RITUALS, computeBreathState, getBreakRitual} from '../core/break-ritual.js';

export function createBreakRitualPanel({
  getState,
  onCompanionAction = () => {},
  onChime = () => {},
  toast = () => {}
}) {
  let collapsed = false;
  let runningRitual = null; // {id, startedAt, durationSec}
  let completedForSessionId = '';
  let completedRitualId = '';

  const card = $('break-ritual-card');
  const body = $('break-ritual-body');
  const toggleBtn = $('break-ritual-toggle');
  const choicesEl = $('break-ritual-choices');
  const activeBox = $('break-ritual-active');
  const breathOrb = $('break-breath-orb');
  const activeTitle = $('break-ritual-active-title');
  const activeGuide = $('break-ritual-active-guide');
  const activeCountdown = $('break-ritual-countdown');
  const cancelBtn = $('break-ritual-cancel');
  const doneBox = $('break-ritual-done');
  const doneLine = $('break-ritual-done-line');
  const againBtn = $('break-ritual-again');

  function startRitual(id) {
    const ritual = getBreakRitual(id);
    const active = getState().active;
    if (!active || active.kind !== 'break') return;
    runningRitual = {
      id: ritual.id,
      sessionId: active.id,
      startedAt: Date.now(),
      durationSec: ritual.durationSec
    };
    collapsed = false;
    onCompanionAction(ritual.companionAction);
    render();
    tick();
  }

  function finishRitual(ritual) {
    const active = getState().active;
    runningRitual = null;
    completedForSessionId = active?.id || '';
    completedRitualId = ritual.id;
    onChime('stamp');
    toast(`短休小仪式「${ritual.short}」完成啦，慢慢回到自己的节奏。`);
    render();
  }

  function renderChoices() {
    if (!choicesEl) return;
    choicesEl.replaceChildren(...BREAK_RITUALS.map(r => {
      const btn = node('button', undefined, 'break-ritual-btn');
      btn.type = 'button';
      btn.append(
        node('strong', r.label),
        node('small', r.summary)
      );
      btn.onclick = () => startRitual(r.id);
      return btn;
    }));
  }

  function render() {
    if (!card) return;
    const active = getState().active;
    const isBreaking = Boolean(active && active.kind === 'break' && active.since !== null);
    card.hidden = !isBreaking;
    if (!isBreaking) {
      runningRitual = null;
      return;
    }

    if (runningRitual && runningRitual.sessionId !== active.id) {
      runningRitual = null;
    }

    card.classList.toggle('collapsed', collapsed);
    if (body) body.hidden = collapsed;
    if (toggleBtn) {
      toggleBtn.textContent = collapsed ? '展开' : '收起';
      toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    }

    const doneThisBreak = !runningRitual && completedForSessionId === active.id && Boolean(completedRitualId);
    if (choicesEl) choicesEl.hidden = Boolean(runningRitual) || doneThisBreak;
    if (activeBox) activeBox.hidden = !runningRitual;
    if (doneBox) doneBox.hidden = !doneThisBreak;

    if (!runningRitual && !doneThisBreak) {
      renderChoices();
    } else if (runningRitual) {
      const r = getBreakRitual(runningRitual.id);
      if (activeTitle) activeTitle.textContent = r.label;
      if (breathOrb) breathOrb.hidden = r.id !== 'breathe';
    } else if (doneThisBreak) {
      const r = getBreakRitual(completedRitualId);
      if (doneLine) doneLine.textContent = `已完成「${r.short}」— ${r.doneLine}`;
    }
  }

  function tick(now = Date.now()) {
    const active = getState().active;
    if (!active || active.kind !== 'break' || active.since === null) {
      if (runningRitual) {
        runningRitual = null;
        render();
      }
      return;
    }
    if (!runningRitual) return;

    const r = getBreakRitual(runningRitual.id);
    const elapsedSec = Math.max(0, (now - runningRitual.startedAt) / 1000);
    const remainSec = Math.max(0, Math.ceil(runningRitual.durationSec - elapsedSec));

    if (elapsedSec >= runningRitual.durationSec) {
      finishRitual(r);
      return;
    }

    if (activeCountdown) activeCountdown.textContent = `剩余 ${remainSec} 秒`;

    if (r.id === 'breathe') {
      const b = computeBreathState(elapsedSec);
      if (activeGuide) activeGuide.textContent = `${b.label}（${b.remainingInPhase}s） · 第 ${b.cycle} 轮`;
      if (breathOrb) {
        breathOrb.style.transform = `scale(${b.scale})`;
        breathOrb.dataset.phase = b.phase;
      }
    } else if (r.id === 'water') {
      if (activeGuide) activeGuide.textContent = '小深正在喝水，你也趁现在抿两口温水吧。';
    } else {
      if (activeGuide) activeGuide.textContent = '放松肩膀，把视线轻轻放到远处灯塔与海平面上…';
    }
  }

  toggleBtn?.addEventListener('click', () => {
    collapsed = !collapsed;
    render();
  });

  cancelBtn?.addEventListener('click', () => {
    runningRitual = null;
    render();
  });

  againBtn?.addEventListener('click', () => {
    completedRitualId = '';
    render();
  });

  return {
    render,
    tick
  };
}
