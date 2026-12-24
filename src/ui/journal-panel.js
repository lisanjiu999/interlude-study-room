import {icon} from '../icons.js';
import {$, MODE_NAMES, node, studyMinutes, taskCount} from '../core/dom.js';
import {formatTime, inspectHistory, readBackup} from '../session.js';
import {activityLevel, dayKey, journalReview} from '../journal-review.js';

const journalDate = new Intl.DateTimeFormat('zh-CN', {month: 'long', day: 'numeric', weekday: 'short'});
const when = new Intl.DateTimeFormat('zh-CN', {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});

export function createJournalPanel({
  store,
  getState,
  getActivePage,
  openSheet,
  adopt,
  api = null,
  confirmDialog = null,
  onRecordVoided = () => {},
  onRecordsImported = () => {},
  toast = () => {}
}) {
  let selectedDay = null;
  let review = null;
  let recordLimit = 30;
  let cloudSearchResults = null; // null = normal calendar mode; array = active server search results

  const searchForm = $('journal-search-form');
  const keywordInput = $('journal-search-keyword');
  const kindSelect = $('journal-filter-kind');
  const statusSelect = $('journal-filter-status');
  const resetSearchBtn = $('journal-search-reset');

  function activeHistory() {
    return getState().history.filter(r => r.status !== 'voided');
  }

  function renderToday() {
    const now = new Date();
    const records = activeHistory().filter(r => r.kind !== 'break' && new Date(r.ended).toDateString() === now.toDateString());
    $('today-count').textContent = String(records.length);
    $('today-min').textContent = String(Math.floor(records.reduce((s, r) => s + r.ms, 0) / 60000));
  }

  function receipt(title, detail = '', kind = 'ok') {
    const host = $('import-result');
    host.dataset.kind = kind;
    host.replaceChildren(
      icon(kind === 'error' ? 'book-alert' : kind === 'busy' ? 'book-open' : 'bookmark-check'),
      node('strong', title)
    );
    if (detail) host.append(node('p', detail));
    if (getActivePage() === 'journal') host.scrollIntoView({block: 'nearest'});
  }

  async function handleVoidRecord(r) {
    if (!api || !r.serverId || !confirmDialog) return;
    const answer = await confirmDialog.ask({
      title: '确认作废这条学习手记？',
      description: '作废属于不可逆操作，作废后该记录不再计入有效专注时长与打卡统计。',
      confirmText: '确认作废',
      requireReason: true,
      defaultReason: '误触或临时中断，申请作废'
    });
    if (!answer?.confirmed) return;

    try {
      await api.post(`/api/v1/records/${r.serverId}/void`, {reason: answer.reason});
      toast('该条学习手记已作废。');
      await onRecordVoided(r.id, r.serverId, answer.reason);
      if (cloudSearchResults !== null) {
        await runCloudSearch();
      } else {
        render();
      }
    } catch (err) {
      toast(err.message || '作废手记失败');
    }
  }

  function renderRecordList(records, {emptyMessage = '手记还是空白的，开启第一段专注时光吧', recordId} = {}) {
    const host = $('records');
    host.replaceChildren();
    $('export').disabled = !activeHistory().length;
    $('more-records').hidden = records.length <= recordLimit;

    if (!records.length) {
      const empty = node('div', undefined, 'empty');
      empty.append(icon('book-marked'), node('p', emptyMessage));
      host.append(empty);
      return;
    }

    let target;
    for (const r of records.slice(0, recordLimit)) {
      const isVoided = r.status === 'voided';
      const row = node('div', undefined, isVoided ? 'record record-voided' : 'record');
      const started = new Date(r.started), ended = new Date(r.ended);
      const crossDay = dayKey(started) !== dayKey(ended);
      const time = crossDay ? node('div', '跨夜记录', 'night') : node('time', when.format(started));
      if (crossDay) {
        time.prepend(icon('moon-star'));
        const timeline = node('span', undefined, 'record-timeline');
        timeline.append(node('time', when.format(started)), node('i'), node('time', when.format(ended)));
        time.append(timeline);
      }

      const descText = (r.note || MODE_NAMES[r.kind]) + (isVoided ? `（已作废：${r.voidReason || '用户作废'}）` : '');
      const desc = node('span', descText);
      const metaRow = node('div', undefined, 'record-head-actions');
      const length = node('small', MODE_NAMES[r.kind] + ' · ' + formatTime(r.ms / 1000));
      metaRow.append(length);

      if (!isVoided && api && r.serverId) {
        const voidBtn = node('button', '作废', 'ink-action danger-link');
        voidBtn.type = 'button';
        voidBtn.style.minHeight = '26px';
        voidBtn.style.fontSize = '12px';
        voidBtn.onclick = () => handleVoidRecord(r);
        metaRow.append(voidBtn);
      } else if (isVoided) {
        metaRow.append(node('span', '已作废', 'status-pill status-voided'));
      }

      row.append(time, desc, metaRow);

      if (r.tasks?.length) {
        const list = node('ul', undefined, 'record-tasks');
        for (const task of r.tasks) {
          const item = node('li');
          const label = node('span', task.text);
          label.prepend(node('span', task.done ? '已完成：' : '未完成：', 'task-status-text'));
          item.append(icon(task.done ? 'circle-check' : 'circle'), label);
          list.append(item);
        }
        row.append(node('small', '学习清单 · ' + taskCount(r.tasks)), list);
      }
      host.append(row);
      if (r.id === recordId) target = row;
    }

    if (target) {
      target.tabIndex = -1;
      target.focus({preventScroll: true});
      target.scrollIntoView({block: 'nearest'});
    }
  }

  function selectDay(key, recordId) {
    if (cloudSearchResults !== null) {
      $('clear-journal-day').hidden = true;
      $('day-summary').hidden = true;
      $('record-range').textContent = `云端检索结果（${cloudSearchResults.length} 条）`;
      renderRecordList(cloudSearchResults, {
        emptyMessage: '未检索到匹配的学习手记记录。',
        recordId
      });
      return;
    }

    if (key !== selectedDay) recordLimit = 30;
    selectedDay = key;
    const day = review.days.get(key);
    const records = day ? day.records : review.records;
    if (recordId !== undefined) {
      const index = records.findIndex(record => record.id === recordId);
      if (index >= recordLimit) recordLimit = Math.ceil((index + 1) / 30) * 30;
    }

    for (const cell of $('study-calendar').querySelectorAll('button')) {
      cell.setAttribute('aria-pressed', String(cell.dataset.day === key));
    }
    $('clear-journal-day').hidden = !day;
    $('record-range').textContent = day ? journalDate.format(day.date) : '全部记录';
    $('day-summary').hidden = !day;
    if (day) $('day-summary').textContent = '学习 ' + studyMinutes(day.ms) + ' · 完成 ' + day.done + ' 项任务';

    renderRecordList(records, {
      emptyMessage: day ? '当天没有计时记录。' : '手记还是空白的，完成第一段专注后自动归档于此。',
      recordId
    });
  }

  async function runCloudSearch() {
    if (!api) return;
    const keyword = keywordInput.value.trim();
    const kind = kindSelect.value;
    const statusVal = statusSelect.value;
    const hasFilter = Boolean(keyword || kind || statusVal !== 'normal');
    resetSearchBtn.hidden = !hasFilter;

    if (!hasFilter) {
      cloudSearchResults = null;
      selectDay(selectedDay);
      return;
    }

    try {
      const res = await api.get('/api/v1/records', {
        keyword,
        kind,
        status: statusVal === 'all' ? '' : statusVal,
        page: 1,
        pageSize: 100
      });
      cloudSearchResults = (res.data.items || []).map(r => ({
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
        tasks: r.tasks || []
      }));
      recordLimit = 30;
      selectDay(null);
    } catch (err) {
      toast(err.message || '云端检索失败，请重试。');
    }
  }

  if (searchForm) {
    searchForm.onsubmit = e => {
      e.preventDefault();
      runCloudSearch();
    };
    kindSelect.onchange = () => runCloudSearch();
    statusSelect.onchange = () => runCloudSearch();
    resetSearchBtn.onclick = () => {
      keywordInput.value = '';
      kindSelect.value = '';
      statusSelect.value = 'normal';
      resetSearchBtn.hidden = true;
      cloudSearchResults = null;
      render();
    };
  }

  function render() {
    renderToday();
    const calendar = $('study-calendar');
    review = journalReview(activeHistory());
    if (!review.days.has(selectedDay) || selectedDay > review.today) selectedDay = null;
    $('week-summary').textContent = '本周学习 ' + studyMinutes(review.week.ms) + ' · 完成 ' + review.week.done + ' 项任务';

    const focusedDay = document.activeElement?.dataset.day;
    const tabDay = focusedDay ?? selectedDay ?? review.today;
    calendar.replaceChildren();

    const weekdays = node('div', undefined, 'calendar-weekdays');
    weekdays.setAttribute('aria-hidden', 'true');
    for (const [i, label] of [[2, '一'], [4, '三'], [6, '五']]) {
      const text = node('span', label);
      text.style.gridRow = String(i);
      weekdays.append(text);
    }
    calendar.append(weekdays);

    let previousMonth;
    for (const week of review.weeks) {
      const column = node('div', undefined, 'calendar-week');
      const month = week[0].date.getMonth();
      const caption = node('span', month !== previousMonth ? (month + 1) + '月' : '', 'calendar-month');
      caption.setAttribute('aria-hidden', 'true');
      column.append(caption);
      previousMonth = month;

      for (const day of week) {
        if (day.key > review.today) {
          column.append(node('span', undefined, 'calendar-future'));
          continue;
        }
        const cell = node('button', undefined, 'calendar-day');
        cell.type = 'button';
        cell.dataset.day = day.key;
        cell.dataset.level = String(activityLevel(day.ms));
        cell.tabIndex = day.key === tabDay ? 0 : -1;
        const details = journalDate.format(day.date) + ' · 学习 ' + studyMinutes(day.ms) + ' · 完成 ' + day.done + ' 项任务';
        cell.title = details;
        cell.setAttribute('aria-label', details);
        if (day.key === review.today) cell.setAttribute('aria-current', 'date');
        cell.onclick = () => {
          cloudSearchResults = null;
          selectDay(selectedDay === day.key ? null : day.key);
        };
        column.append(cell);
      }
      calendar.append(column);
    }

    selectDay(selectedDay);
    if (focusedDay) calendar.querySelector('[data-day="' + focusedDay + '"]')?.focus({preventScroll: true});
  }

  function openRecord(record, trigger) {
    if (!record) return;
    cloudSearchResults = null;
    openSheet('journal', trigger);
    if (getActivePage() !== 'journal') return;
    const date = dayKey(new Date(record.ended));
    const day = date <= review.today ? review.days.get(date) : null;
    selectDay(day ? date : null, record.id);
  }

  function checkRollover(now) {
    if (getActivePage() === 'journal' && review?.today !== dayKey(new Date(now))) {
      render();
    }
  }

  $('more-records').onclick = () => {
    recordLimit += 30;
    selectDay(selectedDay);
  };

  $('clear-journal-day').onclick = () => {
    const cell = $('study-calendar').querySelector('[aria-pressed=true]');
    selectDay(null);
    cell?.focus({preventScroll: true});
  };

  $('study-calendar').onkeydown = event => {
    if (!event.target.matches('button')) return;
    const offset = {ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7}[event.key];
    if (!offset) return;
    event.preventDefault();
    const cells = [...$('study-calendar').querySelectorAll('button')];
    const next = cells[cells.indexOf(event.target) + offset];
    if (next) next.focus();
  };

  $('study-calendar').onfocusin = event => {
    if (!event.target.matches('button')) return;
    const prev = $('study-calendar').querySelector('button[tabindex="0"]');
    if (prev) prev.tabIndex = -1;
    event.target.tabIndex = 0;
  };

  $('export').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(activeHistory(), null, 2)], {type: 'application/json'}));
    const a = node('a');
    a.href = url;
    a.download = '间奏学习手记.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  $('import-journal').onchange = async event => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    input.disabled = true;
    try {
      receipt('正在核对手记…', '', 'busy');
      const parsed = await readBackup(file);
      if (parsed.error) return receipt('未导入手记', parsed.error, 'error');
      let report;
      const result = await store.update(s => {
        report = inspectHistory(s, parsed.records);
        return report.added ? {...s, history: report.history} : s;
      }, {atomic: true});
      adopt();
      if (result.error) return receipt('未导入手记', result.error + '。原手记未变，请检查空间和权限后重新导入。', 'error');
      const {added, duplicates, invalid} = report;
      if (added > 0) {
        await onRecordsImported(parsed.records);
      }
      const skipped = [duplicates && ('重复 ' + duplicates + ' 条'), invalid && ('无效 ' + invalid + ' 条')].filter(Boolean).join(' · ');
      receipt(added ? '已收好并同步 ' + added + ' 条手记' : '手记保持原样', skipped || (!added ? '文件中没有记录。' : ''), invalid && !added ? 'error' : 'ok');
    } finally {
      input.disabled = false;
    }
  };

  return {
    render,
    openRecord,
    checkRollover,
    resetCloudSearch() {
      cloudSearchResults = null;
    }
  };
}
