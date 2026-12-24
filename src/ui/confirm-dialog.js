import {$} from '../core/dom.js';

export function createConfirmDialog() {
  const modal = $('confirm-modal');
  const titleEl = $('confirm-title');
  const descEl = $('confirm-desc');
  const reasonWrap = $('confirm-reason-wrap');
  const reasonInput = $('confirm-reason-input');
  const errorEl = $('confirm-error');
  const okBtn = $('confirm-ok');
  const cancelBtn = $('confirm-cancel');

  let resolver = null;

  function close(result) {
    modal.hidden = true;
    errorEl.hidden = true;
    errorEl.textContent = '';
    if (resolver) {
      const fn = resolver;
      resolver = null;
      fn(result);
    }
  }

  cancelBtn.onclick = () => close(null);
  modal.addEventListener('click', e => {
    if (e.target === modal) close(null);
  });

  document.addEventListener('keydown', e => {
    if (!modal.hidden && e.key === 'Escape') {
      e.stopPropagation();
      close(null);
    }
  }, true);

  return {
    ask({
      title = '确认执行此操作？',
      description = '该操作不可撤销，请再次确认。',
      confirmText = '确认执行',
      requireReason = false,
      defaultReason = '',
      reasonPlaceholder = '请填写作废原因（2~120 字）'
    } = {}) {
      if (resolver) close(null);

      titleEl.textContent = title;
      descEl.textContent = description;
      okBtn.textContent = confirmText;
      reasonWrap.hidden = !requireReason;
      reasonInput.value = defaultReason;
      reasonInput.placeholder = reasonPlaceholder;
      errorEl.hidden = true;
      errorEl.textContent = '';
      modal.hidden = false;

      if (requireReason) {
        reasonInput.focus();
      } else {
        cancelBtn.focus();
      }

      return new Promise(resolve => {
        resolver = resolve;
        okBtn.onclick = () => {
          if (requireReason) {
            const val = reasonInput.value.trim();
            if (val.length < 2 || val.length > 120) {
              errorEl.textContent = '请填写 2~120 字的作废原因。';
              errorEl.hidden = false;
              reasonInput.focus();
              return;
            }
            close({confirmed: true, reason: val});
            return;
          }
          close({confirmed: true, reason: ''});
        };
      });
    }
  };
}
