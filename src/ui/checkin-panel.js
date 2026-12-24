import {$, node} from '../core/dom.js';
import {icon} from '../icons.js';
import {todayDateKey} from '../core/api-client.js';

const STATUS_LABELS = {
  pending: '待督学审核',
  approved: '已审核通过',
  returned: '退回待补充',
  voided: '已作废'
};

const timeFmt = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

export function createCheckinPanel({api, confirmDialog, toast}) {
  const dateInput = $('checkin-date');
  const targetInput = $('checkin-target-min');
  const reflectionInput = $('checkin-reflection');
  const form = $('checkin-form');
  const submitBtn = $('checkin-submit');
  const feedbackEl = $('checkin-feedback');
  const statsSummaryEl = $('checkin-system-stats');
  const statusFilter = $('checkin-filter-status');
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
  statusFilter.addEventListener('change', () => loadList());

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

  async function refreshDayStats() {
    const date = dateInput.value || todayDateKey();
    statsSummaryEl.textContent = '正在向服务端核定当日有效专注时长…';
    try {
      const res = await api.get('/api/v1/records/stats', {date});
      const {recordCount, actualMinutes, completedTasks} = res.data;
      if (recordCount === 0) {
        statsSummaryEl.textContent = `服务端核定（${date}）：暂无有效专注/自由记录。请先完成至少一段计时归档后再提交打卡。`;
      } else {
        statsSummaryEl.textContent = `服务端核定（${date}）：有效学习 ${recordCount} 段 · 实学 ${actualMinutes} 分钟 · 完成清单 ${completedTasks} 项（系统自动计算，不可人工篡改）`;
      }
    } catch (err) {
      statsSummaryEl.textContent = err.message || '无法加载当日统计，请重试。';
    }
  }

  function renderCheckinItems(items) {
    listHost.replaceChildren();
    if (!items.length) {
      const empty = node('div', undefined, 'empty');
      empty.append(
        icon('clipboard-check'),
        node('p', '暂无打卡记录。先开启一段专注计时并保存，再来提交今日学习打卡吧。')
      );
      listHost.append(empty);
      return;
    }

    for (const item of items) {
      const card = node('article', undefined, 'biz-card');
      card.dataset.status = item.status;

      const head = node('div', undefined, 'biz-card-head');
      const title = node('strong', `${item.checkinDate} 学习打卡`);
      const badge = node('span', STATUS_LABELS[item.status] || item.status, `status-pill status-${item.status}`);
      head.append(title, badge);

      const metrics = node(
        'p',
        `系统核定实学 ${item.actualMinutes} 分钟 / 目标 ${item.targetMinutes} 分钟（${item.qualified ? '已达标' : '未满目标'}） · ${item.recordCount} 段手记 · 完成 ${item.completedTasks} 项清单`,
        'biz-card-meta'
      );
      const reflection = node('p', `复盘总结：${item.reflection}`, 'biz-card-body');
      card.append(head, metrics, reflection);

      if (item.reviewComment) {
        const reviewBox = node('div', undefined, 'biz-review-note');
        const reviewerName = item.reviewer?.displayName || '督学老师';
        const reviewedTime = item.reviewedAt ? ` · ${timeFmt.format(new Date(item.reviewedAt))}` : '';
        reviewBox.append(
          node('strong', `${reviewerName}点评${reviewedTime}：`),
          node('span', item.reviewComment)
        );
        card.append(reviewBox);
      }

      const foot = node('div', undefined, 'biz-card-foot');
      foot.append(node('small', `单号 #${item.id} · 提交于 ${timeFmt.format(new Date(item.createdAt))}`));

      if (item.status === 'pending' || item.status === 'returned') {
        const actions = node('div', undefined, 'biz-card-actions');
        if (item.status === 'returned') {
          const editBtn = node('button', '带入修改重提', 'ink-action');
          editBtn.type = 'button';
          editBtn.onclick = () => {
            dateInput.value = item.checkinDate;
            targetInput.value = String(item.targetMinutes);
            reflectionInput.value = item.reflection;
            rotateRequestId();
            refreshDayStats();
            reflectionInput.focus();
            showFeedback('已带入退回的打卡内容，补充修改后点击提交即可流转回待审核。', 'ok');
          };
          actions.append(editBtn);
        }

        const voidBtn = node('button', '作废申请', 'ink-action danger-link');
        voidBtn.type = 'button';
        voidBtn.onclick = async () => {
          const confirmed = await confirmDialog.ask({
            title: `确认作废 ${item.checkinDate} 打卡单？`,
            description: '作废后该打卡单将归入已作废状态且不可恢复，如需打卡需重新发起。',
            confirmText: '确认作废'
          });
          if (!confirmed?.confirmed) return;
          voidBtn.disabled = true;
          try {
            await api.post(`/api/v1/checkins/${item.id}/void`, {});
            toast('打卡申请已作废。');
            await loadList();
          } catch (err) {
            toast(err.message || '作废失败');
          } finally {
            voidBtn.disabled = false;
          }
        };
        actions.append(voidBtn);
        foot.append(actions);
      }

      card.append(foot);
      listHost.append(card);
    }
  }

  async function loadList() {
    try {
      const res = await api.get('/api/v1/checkins', {
        status: statusFilter.value
      });
      renderCheckinItems(res.data.items || []);
    } catch (err) {
      showFeedback(err.message || '加载打卡列表失败，请重试。', 'error');
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (submitting) return;

    const checkinDate = dateInput.value.trim();
    const targetMinutes = Number(targetInput.value);
    const reflection = reflectionInput.value.trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkinDate)) {
      showFeedback('请选择有效的打卡日期。', 'error');
      dateInput.focus();
      return;
    }
    if (!Number.isInteger(targetMinutes) || targetMinutes < 5 || targetMinutes > 720) {
      showFeedback('目标时长需为 5~720 分钟之间的整数。', 'error');
      targetInput.focus();
      return;
    }
    if (reflection.length < 5 || reflection.length > 500) {
      showFeedback('今日复盘总结需填写 5~500 字。', 'error');
      reflectionInput.focus();
      return;
    }

    submitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = '提交中…';
    showFeedback('');

    try {
      const res = await api.post('/api/v1/checkins', {
        clientRequestId: currentRequestId,
        checkinDate,
        targetMinutes,
        reflection
      });
      reflectionInput.value = '';
      rotateRequestId();
      showFeedback(res.message || '打卡单已提交，等待督学老师审核。', 'ok');
      toast('学习打卡已提交！');
      await Promise.all([refreshDayStats(), loadList()]);
    } catch (err) {
      showFeedback(err.message || '打卡提交未成功。', 'error');
    } finally {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = '提交打卡申请';
    }
  };

  async function render() {
    if (!dateInput.value) dateInput.value = todayDateKey();
    showFeedback('');
    await Promise.all([refreshDayStats(), loadList()]);
  }

  return {
    render
  };
}
