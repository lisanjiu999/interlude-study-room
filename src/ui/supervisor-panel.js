import {$, node} from '../core/dom.js';
import {icon} from '../icons.js';

const STATUS_LABELS = {
  pending: '待审核',
  approved: '已通过',
  returned: '已退回',
  voided: '已作废'
};

const timeFmt = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
});

export function createSupervisorPanel({api, toast}) {
  const metricLearners = $('sup-metric-learners');
  const metricPending = $('sup-metric-pending');
  const metricApproved = $('sup-metric-approved');
  const metricMinutes = $('sup-metric-minutes');

  const tabCheckins = $('sup-tab-checkins');
  const tabLearners = $('sup-tab-learners');
  const tabAudits = $('sup-tab-audits');

  const viewCheckins = $('sup-view-checkins');
  const viewLearners = $('sup-view-learners');
  const viewAudits = $('sup-view-audits');

  const checkinSearchForm = $('sup-checkin-search-form');
  const checkinKeyword = $('sup-checkin-keyword');
  const checkinStatus = $('sup-checkin-status');
  const checkinHost = $('sup-checkin-list');

  const learnerSearchForm = $('sup-learner-search-form');
  const learnerKeyword = $('sup-learner-keyword');
  const learnerHost = $('sup-learner-list');

  const auditRefreshBtn = $('sup-audit-refresh');
  const auditHost = $('sup-audit-list');
  const feedbackEl = $('sup-feedback');

  let activeTab = 'checkins';

  function showFeedback(text, kind = 'error') {
    if (!text) {
      feedbackEl.hidden = true;
      feedbackEl.textContent = '';
      return;
    }
    feedbackEl.dataset.kind = kind;
    feedbackEl.textContent = text;
    feedbackEl.hidden = false;
  }

  function switchTab(nextTab) {
    activeTab = nextTab;
    tabCheckins.setAttribute('aria-pressed', String(nextTab === 'checkins'));
    tabLearners.setAttribute('aria-pressed', String(nextTab === 'learners'));
    tabAudits.setAttribute('aria-pressed', String(nextTab === 'audits'));

    viewCheckins.hidden = nextTab !== 'checkins';
    viewLearners.hidden = nextTab !== 'learners';
    viewAudits.hidden = nextTab !== 'audits';

    if (nextTab === 'checkins') loadCheckins();
    if (nextTab === 'learners') loadLearners();
    if (nextTab === 'audits') loadAudits();
  }

  tabCheckins.onclick = () => switchTab('checkins');
  tabLearners.onclick = () => switchTab('learners');
  tabAudits.onclick = () => switchTab('audits');

  async function refreshOverview() {
    const res = await api.get('/api/v1/supervisor/overview');
    const s = res.data.summary;
    metricLearners.textContent = String(s.learnerCount);
    metricPending.textContent = String(s.pendingCheckinCount);
    metricApproved.textContent = String(s.totalApprovedCount);
    metricMinutes.textContent = String(s.totalFocusMinutes);
  }

  function renderCheckinQueue(items) {
    checkinHost.replaceChildren();
    if (!items.length) {
      const empty = node('div', undefined, 'empty');
      empty.append(icon('shield-check'), node('p', '当前筛选条件下没有打卡单。'));
      checkinHost.append(empty);
      return;
    }

    for (const item of items) {
      const card = node('article', undefined, 'biz-card');
      const head = node('div', undefined, 'biz-card-head');
      head.append(
        node('strong', `${item.learner.displayName}（@${item.learner.username}）`),
        node('span', STATUS_LABELS[item.status] || item.status, `status-pill status-${item.status}`)
      );

      const sub = node(
        'p',
        `脱敏手机：${item.learner.phoneMasked} · 打卡日：${item.checkinDate} · 实学 ${item.actualMinutes}/${item.targetMinutes} 分钟（${item.qualified ? '达标' : '未满'}） · 清单完成 ${item.completedTasks} 项`,
        'biz-card-meta'
      );
      const body = node('p', `学员复盘：${item.reflection}`, 'biz-card-body');
      card.append(head, sub, body);

      if (item.status === 'pending') {
        const reviewBox = node('div', undefined, 'sup-review-box');
        const commentInput = node('input');
        commentInput.type = 'text';
        commentInput.maxLength = 300;
        commentInput.placeholder = '填写督学审批评语（必填，2~300 字）';
        commentInput.value = item.qualified ? '专注时长扎实，复盘清晰，继续保持节奏！' : '';

        const btnRow = node('div', undefined, 'biz-card-actions');
        const approveBtn = node('button', '审核通过', 'ink-action');
        approveBtn.type = 'button';
        const returnBtn = node('button', '退回补充', 'ink-action danger-link');
        returnBtn.type = 'button';

        const handleDecision = async decision => {
          const reviewComment = commentInput.value.trim();
          if (reviewComment.length < 2 || reviewComment.length > 300) {
            showFeedback('请先填写 2~300 字的督学评语。', 'error');
            commentInput.focus();
            return;
          }
          approveBtn.disabled = true;
          returnBtn.disabled = true;
          showFeedback('');
          try {
            const res = await api.post(`/api/v1/supervisor/checkins/${item.id}/review`, {
              decision,
              reviewComment
            });
            toast(res.message || '已完成审批');
            await Promise.all([refreshOverview(), loadCheckins()]);
          } catch (err) {
            showFeedback(err.message || '审批操作未成功');
            approveBtn.disabled = false;
            returnBtn.disabled = false;
          }
        };

        approveBtn.onclick = () => handleDecision('approved');
        returnBtn.onclick = () => handleDecision('returned');
        btnRow.append(approveBtn, returnBtn);
        reviewBox.append(commentInput, btnRow);
        card.append(reviewBox);
      } else if (item.reviewComment) {
        const note = node('div', undefined, 'biz-review-note');
        note.append(
          node('strong', `${item.reviewer?.displayName || '督学'}评语：`),
          node('span', item.reviewComment)
        );
        card.append(note);
      }

      checkinHost.append(card);
    }
  }

  async function loadCheckins() {
    try {
      const res = await api.get('/api/v1/supervisor/checkins', {
        status: checkinStatus.value,
        keyword: checkinKeyword.value.trim()
      });
      renderCheckinQueue(res.data.items || []);
    } catch (err) {
      showFeedback(err.message || '无法加载审批队列');
    }
  }

  async function loadLearners() {
    try {
      const res = await api.get('/api/v1/supervisor/learners', {
        keyword: learnerKeyword.value.trim()
      });
      const items = res.data.items || [];
      learnerHost.replaceChildren();
      if (!items.length) {
        const empty = node('div', undefined, 'empty');
        empty.append(icon('user-round'), node('p', '未检索到匹配的成员记录。'));
        learnerHost.append(empty);
        return;
      }

      for (const u of items) {
        const card = node('article', undefined, 'biz-card');
        const head = node('div', undefined, 'biz-card-head');
        head.append(
          node('strong', `${u.displayName}（@${u.username}）`),
          node('span', u.role === 'supervisor' ? '督学管理员' : '自习学员', 'status-pill status-approved')
        );
        const meta = node(
          'p',
          `手机号（已脱敏）：${u.phoneMasked} · 累计有效学习 ${u.totalFocusMinutes} 分钟（${u.totalRecords} 段） · 待审打卡 ${u.pendingCheckins} · 已通过 ${u.approvedCheckins}`,
          'biz-card-meta'
        );
        card.append(head, meta);
        learnerHost.append(card);
      }
    } catch (err) {
      showFeedback(err.message || '无法加载学员名册');
    }
  }

  async function loadAudits() {
    try {
      const res = await api.get('/api/v1/supervisor/audit-logs');
      const items = res.data.items || [];
      auditHost.replaceChildren();
      for (const log of items) {
        const isSecurity = log.action.startsWith('security.') || log.action === 'auth.login_failed';
        const row = node('div', undefined, `biz-card audit-row${isSecurity ? ' audit-security' : ''}`);
        const head = node('div', undefined, 'biz-card-head');
        head.append(
          node('strong', log.action),
          node('small', timeFmt.format(new Date(log.createdAt)))
        );
        const detail = node('p', `${log.displayName}（${log.username}） · ${log.detail}`, 'biz-card-meta');
        row.append(head, detail);
        auditHost.append(row);
      }
    } catch (err) {
      showFeedback(err.message || '无法加载审计日志');
    }
  }

  checkinSearchForm.onsubmit = e => {
    e.preventDefault();
    showFeedback('');
    loadCheckins();
  };
  checkinStatus.onchange = () => loadCheckins();

  learnerSearchForm.onsubmit = e => {
    e.preventDefault();
    showFeedback('');
    loadLearners();
  };
  auditRefreshBtn.onclick = () => loadAudits();

  async function render() {
    showFeedback('');
    try {
      await refreshOverview();
      switchTab(activeTab);
    } catch (err) {
      showFeedback(err.message || '当前账号无权查看督学工作台。');
    }
  }

  return {
    render
  };
}
