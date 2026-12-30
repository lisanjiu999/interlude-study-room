import {$, node} from '../core/dom.js';
import {icon} from '../icons.js';
import {todayDateKey} from '../core/api-client.js';
import {dayKey} from '../journal-review.js';
import {read, write} from '../session.js';

const LOCAL_KEY = 'daily-summaries';

const timeFmt = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

function loadLocalSummaries() {
  const raw = read(LOCAL_KEY, []);
  return Array.isArray(raw) ? raw : [];
}

function saveLocalSummaries(items) {
  write(LOCAL_KEY, items.slice(0, 120));
}

function computeLocalDayStats(history, dateStr) {
  const list = Array.isArray(history) ? history : [];
  let recordCount = 0;
  let totalMs = 0;
  let completedTasks = 0;
  for (const r of list) {
    if (!r || (r.kind !== 'focus' && r.kind !== 'free')) continue;
    if (dayKey(new Date(r.ended)) !== dateStr) continue;
    recordCount += 1;
    totalMs += Number(r.ms) || 0;
    for (const t of r.tasks || []) {
      if (t?.done) completedTasks += 1;
    }
  }
  return {
    recordCount,
    totalMs,
    actualMinutes: recordCount > 0 ? Math.max(1, Math.round(totalMs / 60000)) : 0,
    completedTasks
  };
}

export function createCheckinPanel({api, getState, getIsAuthenticated, toast}) {
  const dateInput = $('checkin-date');
  const reflectionInput = $('checkin-reflection');
  const form = $('checkin-form');
  const submitBtn = $('checkin-submit');
  const feedbackEl = $('checkin-feedback');
  const statsSummaryEl = $('checkin-system-stats');
  const listHost = $('checkin-list');

  let currentRequestId = crypto.randomUUID();
  let submitting = false;

  if (!dateInput.value) dateInput.value = todayDateKey();

  function rotateRequestId() {
    currentRequestId = crypto.randomUUID();
  }

  dateInput.addEventListener('change', () => {
    rotateRequestId();
    refreshDayStats();
  });
  reflectionInput.addEventListener('input', () => {
    if (!submitting) rotateRequestId();
  });

  function showFeedback(text, kind = 'ok') {
    if (!text) {
      feedbackEl.hidden = true;
      feedbackEl.textContent = '';
      return;
    }
    feedbackEl.dataset.kind = kind;
    feedbackEl.textContent = text;
    feedbackEl.hidden = false;
  }

  function renderStatsBanner(date, stats) {
    if (stats.recordCount === 0) {
      statsSummaryEl.textContent = `${date} · 当日暂无专注记录，也可以直接记下今天的心情或计划。`;
    } else {
      statsSummaryEl.textContent = `${date} · 已专注 ${stats.recordCount} 段 · 共 ${stats.actualMinutes} 分钟 · 完成 ${stats.completedTasks} 项清单`;
    }
  }

  async function refreshDayStats() {
    const date = dateInput.value || todayDateKey();
    const localStats = computeLocalDayStats(getState().history, date);
    renderStatsBanner(date, localStats);

    if (!getIsAuthenticated()) return;
    try {
      const res = await api.get('/api/v1/records/stats', {date});
      renderStatsBanner(date, res.data);
    } catch {
      // Keep local stats visible if offline
    }
  }

  function renderSummaryItems(items) {
    listHost.replaceChildren();
    if (!items.length) {
      const empty = node('div', undefined, 'empty');
      empty.append(
        icon('clipboard-check'),
        node('p', '还没有写过今日小结，结束专注后留几句话给今天的自己吧。')
      );
      listHost.append(empty);
      return;
    }

    for (const item of items) {
      const card = node('article', undefined, 'biz-card');

      const head = node('div', undefined, 'biz-card-head');
      const title = node('strong', `${item.checkinDate} 今日小结`);
      const editBtn = node('button', '编辑', 'ink-action');
      editBtn.type = 'button';
      editBtn.style.minHeight = '26px';
      editBtn.style.fontSize = '12px';
      editBtn.onclick = () => {
        dateInput.value = item.checkinDate;
        reflectionInput.value = item.reflection;
        rotateRequestId();
        refreshDayStats();
        reflectionInput.focus();
        showFeedback('已带入这天的小结内容，修改后保存即可更新。', 'ok');
      };
      head.append(title, editBtn);

      const metaText = item.recordCount > 0
        ? `专注 ${item.actualMinutes} 分钟 · ${item.recordCount} 段手记 · 完成 ${item.completedTasks} 项清单`
        : '当日无计时记录 · 随手记';
      const metrics = node('p', metaText, 'biz-card-meta');
      const reflection = node('p', item.reflection, 'biz-card-body');

      const foot = node('div', undefined, 'biz-card-foot');
      const ts = item.updatedAt || item.createdAt || Date.now();
      foot.append(node('small', `记于 ${timeFmt.format(new Date(ts))}`));

      card.append(head, metrics, reflection, foot);
      listHost.append(card);
    }
  }

  async function loadList() {
    if (!getIsAuthenticated()) {
      const localItems = loadLocalSummaries().sort((a, b) => b.checkinDate.localeCompare(a.checkinDate));
      renderSummaryItems(localItems);
      return;
    }
    try {
      const res = await api.get('/api/v1/checkins');
      renderSummaryItems(res.data.items || []);
    } catch (err) {
      showFeedback(err.message || '加载小结列表失败，请重试。', 'error');
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (submitting) return;

    const checkinDate = dateInput.value.trim();
    const reflection = reflectionInput.value.trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkinDate)) {
      showFeedback('请选择有效的日期。', 'error');
      dateInput.focus();
      return;
    }
    if (reflection.length < 1 || reflection.length > 500) {
      showFeedback('今日小结需填写 1~500 字。', 'error');
      reflectionInput.focus();
      return;
    }

    submitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = '保存中…';
    showFeedback('');

    try {
      if (!getIsAuthenticated()) {
        const stats = computeLocalDayStats(getState().history, checkinDate);
        const now = Date.now();
        const existing = loadLocalSummaries();
        const prev = existing.find(item => item.checkinDate === checkinDate);
        const entry = {
          id: prev?.id || `local-${checkinDate}`,
          checkinDate,
          actualMinutes: stats.actualMinutes,
          recordCount: stats.recordCount,
          completedTasks: stats.completedTasks,
          reflection,
          createdAt: prev?.createdAt || now,
          updatedAt: now
        };
        const next = [entry, ...existing.filter(item => item.checkinDate !== checkinDate)];
        saveLocalSummaries(next);
        reflectionInput.value = '';
        rotateRequestId();
        showFeedback(prev ? '今日小结已更新（保存在本机）。' : '今日小结已保存在本机。', 'ok');
        toast('今日小结已保存。');
        await Promise.all([refreshDayStats(), loadList()]);
        return;
      }

      const res = await api.post('/api/v1/checkins', {
        clientRequestId: currentRequestId,
        checkinDate,
        reflection
      });
      reflectionInput.value = '';
      rotateRequestId();
      showFeedback(res.message || '今日小结已保存。', 'ok');
      toast('今日小结已保存。');
      await Promise.all([refreshDayStats(), loadList()]);
    } catch (err) {
      showFeedback(err.message || '小结保存未成功。', 'error');
    } finally {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = '保存今日小结';
    }
  };

  async function syncLocalToCloud() {
    if (!getIsAuthenticated()) return;
    const localItems = loadLocalSummaries();
    if (!localItems.length) return;
    let uploadedAll = true;
    for (const item of localItems) {
      try {
        await api.post('/api/v1/checkins', {
          clientRequestId: `guest-sum-${item.checkinDate}-${item.updatedAt || Date.now()}`,
          checkinDate: item.checkinDate,
          reflection: item.reflection
        });
      } catch {
        uploadedAll = false;
      }
    }
    if (uploadedAll) {
      saveLocalSummaries([]);
    }
  }

  async function render() {
    if (!dateInput.value) dateInput.value = todayDateKey();
    showFeedback('');
    await Promise.all([refreshDayStats(), loadList()]);
  }

  return {
    render,
    syncLocalToCloud
  };
}
