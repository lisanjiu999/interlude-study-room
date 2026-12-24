import {icon} from '../icons.js';

export const $ = id => document.getElementById(id);
export const all = query => Array.from(document.querySelectorAll(query));

export const MODE_NAMES = {
  focus: '专注',
  break: '短休',
  free: '自由计时'
};

export const taskCount = tasks => tasks.filter(task => task.done).length + ' / ' + tasks.length + ' 项完成';

export function studyMinutes(ms) {
  if (ms > 0 && ms < 60000) return '不足 1 分钟';
  return Math.floor(ms / 60000) + ' 分钟';
}

export function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}

export function button(label, glyph) {
  const b = node('button');
  b.type = 'button';
  b.title = b.ariaLabel = label;
  b.append(icon(glyph));
  return b;
}

export function labelButton(b, name, glyph, showLabel = true) {
  if (b.title === name && b.dataset.symbol === glyph) return;
  b.replaceChildren(icon(glyph));
  if (showLabel) b.append(node('span', name));
  b.title = b.ariaLabel = name;
  b.dataset.symbol = glyph;
}

export function createToast(el = $('toast')) {
  let timer;
  return function toast(message) {
    clearTimeout(timer);
    el.textContent = message;
    el.hidden = false;
    timer = setTimeout(() => { el.hidden = true; }, 3800);
  };
}
