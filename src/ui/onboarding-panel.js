import {$, node} from '../core/dom.js';
import {breakdownGoal} from '../core/ai-companion.js';
import {
  ONBOARDING_DURATIONS,
  ONBOARDING_STARTERS,
  buildOnboardingPayload,
  composeOnboardingStep,
  fallbackStepsForGoal,
  normalizeOnboardingTasks
} from '../core/onboarding-dialogue.js';

export function createOnboardingPanel({
  getAIConfig = () => null,
  onCompanionSpeak = () => {},
  onComplete = async () => {},
  onDismiss = () => {},
  toast = () => {}
}) {
  let openState = false;
  let step = 1;
  let goal = '';
  let tasks = [];
  let minutes = 25;
  let busy = false;

  const card = $('onboarding-dialogue');
  const stepBadge = $('onboard-step-badge');
  const progressDots = $('onboard-progress');
  const speechEl = $('onboard-speech');
  const tipEl = $('onboard-tip');
  const step1Box = $('onboard-step-1');
  const step2Box = $('onboard-step-2');
  const step3Box = $('onboard-step-3');
  const goalInput = $('onboard-goal-input');
  const startersHost = $('onboard-starters');
  const tasksHost = $('onboard-tasks-list');
  const summaryHost = $('onboard-summary-stamps');
  const durationsHost = $('onboard-durations');
  const nextToStep2Btn = $('onboard-to-step2');
  const backToStep1Btn = $('onboard-back-step1');
  const nextToStep3Btn = $('onboard-to-step3');
  const backToStep2Btn = $('onboard-back-step2');
  const startFocusBtn = $('onboard-start-focus');
  const saveOnlyBtn = $('onboard-save-only');
  const skipBtn = $('onboard-skip');

  function setClockHighlight(active) {
    $('clock-open')?.classList.toggle('onboard-highlight', Boolean(active));
  }

  function renderStarters() {
    if (!startersHost) return;
    startersHost.replaceChildren(...ONBOARDING_STARTERS.map(text => {
      const btn = node('button', text, 'onboard-starter-chip');
      btn.type = 'button';
      btn.onclick = () => {
        if (goalInput) {
          goalInput.value = text;
          goalInput.focus();
        }
        goal = text;
      };
      return btn;
    }));
  }

  function renderEditableTasks() {
    if (!tasksHost) return;
    tasksHost.replaceChildren(...tasks.map((text, idx) => {
      const row = node('li', undefined, 'onboard-task-row');
      const num = node('span', String(idx + 1), 'onboard-task-idx');
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 80;
      input.value = text;
      input.setAttribute('aria-label', `第 ${idx + 1} 个小任务`);
      input.oninput = () => {
        tasks[idx] = input.value;
      };
      row.append(num, input);
      return row;
    }));
  }

  function renderDurations() {
    if (!durationsHost) return;
    durationsHost.replaceChildren(...ONBOARDING_DURATIONS.map(m => {
      const btn = node('button', `${m} 分钟`, 'onboard-dur-chip');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(m === minutes));
      btn.onclick = () => {
        minutes = m;
        render(false);
      };
      return btn;
    }));
  }

  function renderSummaryStamps() {
    if (!summaryHost) return;
    const cleanTasks = normalizeOnboardingTasks(tasks, goal);
    const items = [
      {tag: '① 记事本', value: `已记下《${goal || '今天的学习'}》`},
      {tag: '② 学习清单', value: `${cleanTasks.length} 条小任务已备好`},
      {tag: '③ 专注计时', value: `共读 ${minutes} 分钟`}
    ];
    summaryHost.replaceChildren(...items.map(item => {
      const li = node('li', undefined, 'onboard-stamp-item');
      li.append(node('strong', item.tag), node('span', item.value));
      return li;
    }));
  }

  function render(triggerSpeech = false) {
    if (!card) return;
    card.hidden = !openState;
    $('stage')?.classList.toggle('onboarding-open', openState);
    setClockHighlight(openState && step === 3);
    if (!openState) return;

    const cleanTasks = normalizeOnboardingTasks(tasks, goal);
    const meta = composeOnboardingStep({
      step,
      goal,
      taskCount: cleanTasks.length,
      minutes
    });

    if (stepBadge) stepBadge.textContent = meta.badge;
    if (speechEl) speechEl.textContent = meta.speech;
    if (tipEl) tipEl.textContent = meta.tip;

    if (progressDots) {
      progressDots.replaceChildren(...[1, 2, 3].map(n => {
        const dot = node('span', undefined, n === step ? 'dot active' : n < step ? 'dot done' : 'dot');
        dot.setAttribute('aria-hidden', 'true');
        return dot;
      }));
    }

    if (step1Box) step1Box.hidden = step !== 1;
    if (step2Box) step2Box.hidden = step !== 2;
    if (step3Box) step3Box.hidden = step !== 3;

    if (step === 1) {
      renderStarters();
      if (goalInput && document.activeElement !== goalInput) {
        goalInput.value = goal;
      }
    } else if (step === 2) {
      renderEditableTasks();
    } else if (step === 3) {
      renderDurations();
      renderSummaryStamps();
      if (startFocusBtn) startFocusBtn.textContent = `好，和小深坐 ${minutes} 分钟`;
    }

    if (triggerSpeech) {
      onCompanionSpeak({text: meta.speech, mood: meta.mood});
    }
  }

  async function goToStep2() {
    if (busy) return;
    const raw = goalInput?.value?.trim() || goal.trim();
    if (!raw) {
      toast('先告诉小深你今天想准备什么，或者点下面一个快捷主题吧。');
      goalInput?.focus();
      return;
    }
    goal = raw.slice(0, 60);
    busy = true;
    if (nextToStep2Btn) {
      nextToStep2Btn.disabled = true;
      nextToStep2Btn.textContent = '小深正在帮你拆步骤…';
    }
    try {
      const result = await breakdownGoal({goal, config: getAIConfig()});
      tasks = normalizeOnboardingTasks(result?.tasks, goal);
    } catch {
      tasks = fallbackStepsForGoal(goal);
    } finally {
      busy = false;
      if (nextToStep2Btn) {
        nextToStep2Btn.disabled = false;
        nextToStep2Btn.textContent = '帮我拆成 3 个小任务 →';
      }
    }
    step = 2;
    render(true);
  }

  function goToStep3() {
    tasks = normalizeOnboardingTasks(tasks, goal);
    step = 3;
    render(true);
  }

  async function finish(startNow) {
    if (busy) return;
    busy = true;
    try {
      const payload = buildOnboardingPayload({goal, tasks, minutes});
      openState = false;
      render(false);
      await onComplete(payload, {startNow});
    } finally {
      busy = false;
    }
  }

  function open({reset = false, initialGoal = ''} = {}) {
    if (reset || !openState) {
      step = 1;
      goal = initialGoal || goal || '';
      tasks = [];
      minutes = 25;
    }
    openState = true;
    render(true);
    setTimeout(() => goalInput?.focus({preventScroll: true}), 60);
  }

  function close({markDone = false} = {}) {
    if (!openState) return;
    openState = false;
    render(false);
    if (markDone) onDismiss();
  }

  $('onboard-step1-form')?.addEventListener('submit', e => {
    e.preventDefault();
    goToStep2();
  });
  backToStep1Btn?.addEventListener('click', () => {
    step = 1;
    render(false);
    goalInput?.focus();
  });
  nextToStep3Btn?.addEventListener('click', () => goToStep3());
  backToStep2Btn?.addEventListener('click', () => {
    step = 2;
    render(false);
  });
  startFocusBtn?.addEventListener('click', () => finish(true));
  saveOnlyBtn?.addEventListener('click', () => finish(false));
  skipBtn?.addEventListener('click', () => {
    close({markDone: true});
    toast('随时可以在「伙伴」面板里重温小深的开场对话。');
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && openState) {
      e.preventDefault();
      close({markDone: true});
    }
  });

  return {
    open,
    close,
    get isOpen() { return openState; }
  };
}
