import {$, MODE_NAMES, all, button, labelButton, node, taskCount} from '../core/dom.js';
import {createSession, elapsed, expired, finish, formatTime, read, settleTimer, togglePause} from '../session.js';
import {breakdownGoal} from '../core/ai-companion.js';

const when = new Intl.DateTimeFormat('zh-CN', {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
const emptyTasks = [];

function previousStudy(state) {
  return state.history.find(record => record.kind === 'focus' || record.kind === 'free');
}

function canReviewTasks(record) {
  return record?.kind === 'focus' && Boolean(record.tasks?.length);
}

function remainingTasks(record, draftTasks = []) {
  const ids = new Set(draftTasks.map(task => task.id));
  return (record.tasks ?? []).filter(task => {
    if (task.done || ids.has(task.id)) return false;
    ids.add(task.id);
    return true;
  });
}

function focusHandoff(state) {
  if (state.active && state.active.kind !== 'break') return null;
  const record = state.history[0];
  return record?.kind === 'focus' && (record.completed || canReviewTasks(record)) ? record : null;
}

export function createTimerPanel({
  store,
  getState,
  getPref,
  getActivePage,
  openSheet,
  closeSheet,
  commit,
  adopt,
  director,
  respond,
  openJournalRecord,
  checkJournalRollover,
  onTimerCompleted = () => {},
  onSessionSaved = () => {},
  onChime = () => {},
  onRecordTasksUpdated = () => {},
  getAIConfig = () => null,
  toast
}) {
  let mode = 'focus';
  let renderedTasks;
  let editingTask = null;
  let taskReviewId = null;
  let settling = false;
  let pauseAt = null;

  const checklistInput = $('checklist-input');
  const studyTasks = () => {
    const state = getState();
    return state.active ? (state.active.tasks ?? emptyTasks) : (state.draftTasks ?? emptyTasks);
  };

  async function saveTasks(edit) {
    if (mode === 'break') return;
    const id = getState().active?.id;
    const result = await commit(s => {
      if (id !== s.active?.id || expired(s.active, Date.now())) return s;
      const tasks = s.active ? (s.active.tasks ?? emptyTasks) : (s.draftTasks ?? emptyTasks);
      const next = edit(tasks);
      if (next === tasks) return s;
      if (s.active) return {...s, active: {...s.active, tasks: next}};
      return {...s, draftTasks: next};
    });
    return result.changed;
  }

  function editTask(task) {
    editingTask = {id: task.id, sessionId: getState().active?.id, draft: editingTask?.draft ?? checklistInput.value};
    checklistInput.value = task.text;
    checklistInput.setCustomValidity('');
    checklistInput.setAttribute('aria-label', '修改任务名称');
    $('save-task').textContent = '保存';
    $('cancel-task-edit').hidden = false;
    checklistInput.focus();
    checklistInput.select();
  }

  function endTaskEdit(restoreFocus = false) {
    const {id, draft} = editingTask;
    editingTask = null;
    checklistInput.value = draft;
    checklistInput.setCustomValidity('');
    checklistInput.setAttribute('aria-label', '任务名称');
    $('save-task').textContent = '添加';
    $('cancel-task-edit').hidden = true;
    if (restoreFocus) {
      const row = [...$('checklist-items').children].find(row => row.dataset.task === id);
      (row?.querySelector('.edit-task') ?? checklistInput).focus({preventScroll: true});
    }
  }

  function renderChecklist() {
    $('study-checklist').hidden = mode === 'break';
    const tasks = studyTasks();
    if (editingTask && (mode === 'break' || editingTask.sessionId !== getState().active?.id || !tasks.some(task => task.id === editingTask.id))) {
      endTaskEdit();
    }
    if (mode === 'break') return;
    const list = $('checklist-items'), count = $('checklist-count');
    if (tasks === renderedTasks) return;
    renderedTasks = tasks;
    count.hidden = list.hidden = tasks.length === 0;
    count.textContent = taskCount(tasks);

    const rows = [...list.children];
    if (rows.length === tasks.length && rows.every((row, i) => row.dataset.task === tasks[i].id)) {
      rows.forEach((row, i) => {
        const task = tasks[i], label = row.querySelector('label span');
        row.querySelector('input').checked = task.done;
        if (label.textContent === task.text) return;
        label.textContent = task.text;
        const edit = row.querySelector('.edit-task'), remove = row.querySelector('.remove-task');
        edit.title = edit.ariaLabel = '编辑任务：' + task.text;
        remove.title = remove.ariaLabel = '删除任务：' + task.text;
      });
      return;
    }

    const focused = document.activeElement;
    const focusedRow = focused?.closest('#checklist-items li');
    const focusedIndex = rows.indexOf(focusedRow);

    list.replaceChildren(...tasks.map(task => {
      const row = node('li'), label = node('label'), check = node('input');
      row.dataset.task = task.id;
      check.type = 'checkbox';
      check.checked = task.done;
      check.onchange = () => {
        const done = check.checked;
        saveTasks(tasks => tasks.map(item => item.id === task.id ? {...item, done} : item));
      };
      label.append(check, node('span', task.text));

      const edit = button('编辑任务：' + task.text, 'pencil-line');
      edit.className = 'edit-task';
      edit.onclick = () => {
        const current = studyTasks().find(item => item.id === task.id);
        if (current) editTask(current);
      };

      const remove = button('删除任务：' + task.text, 'trash-2');
      remove.className = 'remove-task';
      remove.onclick = () => saveTasks(tasks => tasks.filter(item => item.id !== task.id));

      row.append(label, edit, remove);
      return row;
    }));

    if (focusedIndex >= 0) {
      const next = [...list.children].find(row => row.dataset.task === focusedRow.dataset.task) ?? list.children[Math.min(focusedIndex, tasks.length - 1)];
      const control = focused.matches('button') ? '.' + focused.className : 'input';
      (next?.querySelector(control) ?? checklistInput).focus();
    }
  }

  function taskReviewRecord() {
    return getState().history.find(record => record.id === taskReviewId);
  }

  function openTaskReview(record, trigger) {
    if (!canReviewTasks(record)) return;
    taskReviewId = record.id;
    openSheet('task-review', trigger);
  }

  function renderTaskReview() {
    const record = taskReviewRecord(), tasks = record?.tasks ?? [];
    const count = $('task-review-count'), list = $('task-review-items');
    const progress = tasks.length ? taskCount(tasks) : '找不到这轮的任务清单。';
    if (count.textContent !== progress) count.textContent = progress;
    $('view-reviewed-record').hidden = !record;

    const rows = [...list.children];
    if (list.dataset.record === record?.id && rows.length === tasks.length) {
      rows.forEach((row, index) => { row.querySelector('input').checked = tasks[index].done; });
      return;
    }

    list.dataset.record = record?.id ?? '';
    list.replaceChildren(...tasks.map((task, index) => {
      const row = node('li'), label = node('label'), check = node('input');
      check.type = 'checkbox';
      check.checked = task.done;
      check.onchange = async () => {
        const done = check.checked;
        let updatedRecord = null;
        const result = await store.update(s => {
          const current = s.history.find(item => item.id === record.id);
          const saved = current?.tasks?.[index];
          if (!saved || saved.id !== task.id || saved.done === done) return s;
          const nextTasks = current.tasks.map((item, i) => i === index ? {...item, done} : item);
          updatedRecord = {...current, tasks: nextTasks};
          return {...s, history: s.history.map(item => item === current ? updatedRecord : item)};
        }, {atomic: true});
        adopt();
        if (result.error) toast('任务状态未保存。' + result.error + '，请重试。');
        else if (updatedRecord) onRecordTasksUpdated(updatedRecord);
      };
      label.append(check, node('span', task.text));
      row.append(label);
      return row;
    }));
  }

  function renderSessionReview() {
    const state = getState();
    const record = previousStudy(state);
    const panel = $('session-review');
    panel.hidden = !record || Boolean(state.active && state.active.kind !== 'break');
    if (panel.hidden) return;
    const summary = [when.format(new Date(record.ended)), MODE_NAMES[record.kind], formatTime(record.ms / 1000)];
    if (record.tasks?.length) summary.push(taskCount(record.tasks));
    $('session-review-summary').textContent = summary.join(' · ');
    $('review-session-tasks').hidden = !canReviewTasks(record);
    const carry = $('carry-session-tasks');
    carry.hidden = !(record.tasks ?? []).some(task => !task.done);
    carry.disabled = !remainingTasks(record, state.draftTasks).length;
  }

  async function changeTimer(action) {
    const expected = getState().active;
    const requestedMode = mode;
    const note = $('note').value.trim();
    const now = Date.now();
    if (action === 'toggle' && expected?.since != null && !expired(expected, now)) {
      pauseAt = {id: expected.id, now};
      clock();
    }
    let reply, ended;
    const result = await commit(s => {
      const active = s.active;
      if (active?.id !== expected?.id) return s;
      if (expired(active, now)) {
        reply = canReviewTasks(active) ? 'focusReview' : active.kind === 'focus' ? 'focusDone' : 'breakDone';
        ended = active.since + active.limit - active.banked;
        const prefs = {...getPref(), ...read('preferences', {})};
        const next = settleTimer(s, prefs, now);
        mode = active.kind === 'focus' && (!prefs.autoBreak || next.active) ? 'break' : 'focus';
        return next;
      }
      if (action === 'expire') return s;
      if (action === 'stop') {
        if (!active) return s;
        reply = canReviewTasks(active) ? 'focusReview' : 'end';
        if (active.kind === 'break') mode = 'focus';
        return finish(s, now);
      }
      if (active) {
        if (active.since !== expected.since || active.pauses !== expected.pauses) return s;
        reply = active.since === null ? 'resume' : 'pause';
        return {...s, active: togglePause(active, now)};
      }
      const pref = getPref();
      const session = createSession(requestedMode, pref[requestedMode], note, now);
      const next = {...s, active: session};
      if (requestedMode !== 'break' && s.draftTasks?.length) {
        session.tasks = s.draftTasks;
        delete next.draftTasks;
      }
      reply = requestedMode === 'break' ? 'breakStart' : requestedMode;
      return next;
    });
    if (pauseAt?.now === now) {
      pauseAt = null;
      clock();
    }
    if (!result.changed) return;
    if (!ended || Date.now() - ended < 8000) respond(reply, 'timer');
    if (ended) {
      onChime('complete');
      onTimerCompleted({kind: expected?.kind ?? 'focus', note: expected?.note ?? ''});
    } else if (action === 'toggle' && !expected && getState().active?.since != null) {
      onChime('start');
    }
    if (!result.error && (ended || action === 'stop')) {
      const savedRecord = getState().history[0];
      if (savedRecord) onSessionSaved(savedRecord);
      toast(ended ? '计时完成，已写入学习手记。' : '本段计时已保存。');
    }
    if (action === 'toggle' && !ended && getState().active?.since != null && getActivePage() === 'timer') {
      closeSheet();
    }
  }

  function clock() {
    const state = getState();
    const s = state.active;
    const now = pauseAt && s?.id === pauseAt.id ? pauseAt.now : Date.now();
    if (expired(s, now)) {
      if (!settling) {
        settling = true;
        changeTimer('expire').finally(() => { settling = false; });
      }
      return;
    }
    const pref = getPref();
    const ms = s ? (s.limit ? s.limit - elapsed(s, now) : elapsed(s, now)) : (pref[mode] ?? 0) * 60000;
    const display = formatTime(mode === 'free' ? Math.floor(ms / 1000) : Math.ceil(ms / 1000));
    if ($('detail-clock').textContent !== display) $('detail-clock').textContent = display;
    const completed = !s && focusHandoff(state);
    const hideDigits = Boolean(pref.hideClockDuringFocus && s && s.kind !== 'break' && s.since !== null);
    const roomDisplay = completed ? formatTime(completed.ms / 1000) : hideDigits ? '··:··' : display;
    if ($('clock').textContent !== roomDisplay) $('clock').textContent = roomDisplay;
    const ring = $('clock-progress-ring');
    const arc = $('clock-progress-arc');
    if (ring && arc) {
      const showRing = Boolean(s && s.limit > 0);
      ring.toggleAttribute('hidden', !showRing);
      if (showRing) {
        const ratio = Math.max(0, Math.min(1, elapsed(s, now) / s.limit));
        const circ = 94.25;
        arc.style.strokeDasharray = String(circ);
        arc.style.strokeDashoffset = (circ * (1 - ratio)).toFixed(2);
        ring.dataset.kind = s.kind;
      }
    }
    director.tick(s, s ? elapsed(s, now) : 0);
    checkJournalRollover(now);
  }

  function refresh() {
    const state = getState();
    const s = state.active;
    if (s) mode = s.kind;
    all('[data-mode]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      b.disabled = !!s;
    });
    $('note').readOnly = !!s;
    $('stop-session').hidden = !s;
    const paused = s && s.since === null;
    labelButton($('toggle-session'), s ? (paused ? '继续' + MODE_NAMES[mode] : '暂停') : '开始' + MODE_NAMES[mode], s && !paused ? 'pause' : 'play');
    const completed = focusHandoff(state);
    const timerStatus = s ? (paused ? '已暂停' : (mode === 'break' ? '休息中' : '专注中')) : completed ? (completed.completed ? '专注完成' : '本轮已保存') : '开始' + MODE_NAMES[mode];
    if ($('timer-state').textContent !== timerStatus) $('timer-state').textContent = timerStatus;
    $('clock-open').ariaLabel = completed ? timerStatus + '，打开专注计时' : '打开专注计时';
    $('stage').classList.toggle('running', !!s && !paused);
    if (s) $('note').value = s.note;
    renderChecklist();
    if (getActivePage() === 'timer') renderSessionReview();
    if (getActivePage() === 'task-review') renderTaskReview();
    clock();
  }

  $('cancel-task-edit').onclick = () => endTaskEdit(true);
  checklistInput.oninput = () => checklistInput.setCustomValidity('');
  let breakingDown = false;
  $('breakdown-task').onclick = async () => {
    if (breakingDown || mode === 'break') return;
    const goal = checklistInput.value.trim() || $('note').value.trim();
    if (!goal) {
      toast('先在「此刻要做的事」或清单框输入一个大目标吧。');
      checklistInput.focus();
      return;
    }
    breakingDown = true;
    const btn = $('breakdown-task');
    btn.disabled = true;
    try {
      const {tasks, mode: usedMode} = await breakdownGoal({goal, config: getAIConfig()});
      if (!tasks.length) return;
      const added = tasks.map(text => ({id: crypto.randomUUID(), text, done: false}));
      await saveTasks(existing => [...existing, ...added]);
      if (checklistInput.value.trim() === goal) checklistInput.value = '';
      toast(usedMode === 'ai' ? `已由小深拆解出 ${added.length} 条步骤。` : `已为你拆出 ${added.length} 条番茄步骤。`);
    } catch {
      const {tasks} = await breakdownGoal({goal, config: null});
      const added = tasks.map(text => ({id: crypto.randomUUID(), text, done: false}));
      await saveTasks(existing => [...existing, ...added]);
      toast(`接口暂不可用，已用本地规则拆出 ${added.length} 条步骤。`);
    } finally {
      breakingDown = false;
      btn.disabled = false;
    }
  };
  $('checklist-form').onkeydown = event => {
    if (event.key !== 'Escape' || event.isComposing || !editingTask) return;
    event.preventDefault();
    event.stopPropagation();
    endTaskEdit(true);
  };
  $('checklist-form').onsubmit = async event => {
    event.preventDefault();
    const input = checklistInput, text = input.value.trim();
    if (!text) {
      input.setCustomValidity('请输入任务名称。');
      input.reportValidity();
      return;
    }
    const edit = editingTask;
    if (edit) {
      const current = studyTasks().find(task => task.id === edit.id);
      if (current?.text === text) {
        endTaskEdit(true);
        return;
      }
      const changed = await saveTasks(tasks => tasks.some(task => task.id === edit.id)
        ? tasks.map(task => task.id === edit.id ? {...task, text} : task)
        : tasks);
      if (editingTask === edit) endTaskEdit(getActivePage() === 'timer');
      if (!changed && studyTasks().find(task => task.id === edit.id)?.text !== text) {
        toast('任务已移除或计时已结束。');
      }
      return;
    }
    const task = {id: crypto.randomUUID(), text, done: false};
    input.value = '';
    input.focus();
    if (!await saveTasks(tasks => [...tasks, task]) && !input.value) input.value = text;
  };

  $('view-session-record').onclick = () => openJournalRecord(previousStudy(getState()));
  $('review-session-tasks').onclick = () => openTaskReview(previousStudy(getState()));
  $('view-reviewed-record').onclick = () => openJournalRecord(taskReviewRecord());
  $('carry-session-tasks').onclick = async () => {
    const record = previousStudy(getState());
    if (!record) return;
    let added = 0;
    const result = await commit(s => {
      if ((s.active && s.active.kind !== 'break') || previousStudy(s)?.id !== record.id) return s;
      const tasks = remainingTasks(record, s.draftTasks);
      if (!tasks.length) return s;
      added = tasks.length;
      return {...s, draftTasks: [...(s.draftTasks ?? []), ...tasks]};
    });
    if (getActivePage() === 'timer' && document.activeElement === $('carry-session-tasks')) {
      $('view-session-record').focus();
    }
    if (result.changed && !result.error) toast('已将 ' + added + ' 项未完成任务带入下一轮。');
  };

  all('[data-mode]').forEach(b => {
    b.onclick = () => {
      if (!getState().active) {
        mode = b.dataset.mode;
        refresh();
      }
    };
  });
  $('toggle-session').onclick = () => changeTimer('toggle');
  $('stop-session').onclick = () => changeTimer('stop');

  async function quickStart({mode: nextMode = 'focus', minutes, note: nextNote} = {}) {
    if (getState().active) return;
    mode = nextMode === 'free' ? 'free' : nextMode === 'break' ? 'break' : 'focus';
    if (typeof nextNote === 'string' && nextNote && !$('note').value.trim()) {
      $('note').value = nextNote;
    }
    if (minutes && mode === 'focus') {
      $('focus-min').value = String(minutes);
    }
    refresh();
    await changeTimer('toggle');
  }

  async function resumeStudy({draftTasks = [], note: nextNote = ''} = {}) {
    if (getState().active) return;
    await commit(s => {
      if (s.active) return s;
      return {...s, draftTasks};
    });
    if (nextNote && !$('note').value.trim()) {
      $('note').value = nextNote;
    }
    mode = 'focus';
    refresh();
    await changeTimer('toggle');
    if (getActivePage() !== 'study') closeSheet();
  }

  async function startBreak() {
    if (getState().active) return;
    mode = 'break';
    refresh();
    await changeTimer('toggle');
  }

  return {
    refresh,
    clock,
    toggle: () => changeTimer('toggle'),
    quickStart,
    resumeStudy,
    startBreak,
    renderSessionReview,
    renderTaskReview
  };
}
