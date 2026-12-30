import {$, node} from '../core/dom.js';
import {computeCompanionProgression} from '../core/companion-progression.js';

export function createCompanionGrowthPanel({
  getRoomGrowth,
  getPref,
  onSelectOutfit = () => {},
  onSpeakLine = () => {},
  toast = () => {}
}) {
  const badgeEl = $('companion-growth-badge');
  const outfitsHost = $('companion-outfits-grid');
  const linesCountEl = $('companion-lines-count');
  const linesHost = $('companion-lines-list');
  const storiesCountEl = $('companion-stories-count');
  const storiesHost = $('companion-stories-list');

  function render() {
    const growth = getRoomGrowth();
    const pref = getPref();
    const prog = computeCompanionProgression(growth.actualDays, {
      effectiveDays: growth.effectiveDays,
      selectedOutfit: pref.companionOutfit || 'coastal-navy'
    });

    if (badgeEl) {
      badgeEl.textContent = growth.isPreview
        ? `预览第 ${growth.effectiveDays} 天 · ${prog.activeOutfit.label}`
        : `累计 ${growth.actualDays} 天 · ${prog.activeOutfit.label}`;
    }

    if (outfitsHost) {
      outfitsHost.replaceChildren(...prog.outfits.map(item => {
        const btn = node('button', undefined, item.unlocked ? 'outfit-card unlocked' : 'outfit-card');
        btn.type = 'button';
        btn.disabled = !item.unlocked;
        btn.setAttribute('aria-pressed', String(prog.activeOutfit.id === item.id));
        btn.title = item.description;

        const swatch = node('span', undefined, 'outfit-swatch');
        swatch.style.background = `linear-gradient(135deg, ${item.swatch[0]} 0 58%, ${item.swatch[1]} 58% 100%)`;
        const meta = node('span', undefined, 'outfit-meta');
        const sub = item.unlocked
          ? (prog.activeOutfit.id === item.id ? '正在穿着' : '点击换装')
          : `第 ${item.unlockDays} 天解锁`;
        meta.append(node('strong', item.label), node('small', sub));
        btn.append(swatch, meta);

        btn.onclick = () => {
          if (!item.unlocked) {
            toast(`「${item.label}」累计第 ${item.unlockDays} 个学习日解锁（也可在观察簿开启预览试穿）。`);
            return;
          }
          onSelectOutfit(item);
        };
        return btn;
      }));
    }

    if (linesCountEl) {
      linesCountEl.textContent = `${prog.unlockedLinesCount} / ${prog.lines.length} 句已解锁`;
    }
    if (linesHost) {
      linesHost.replaceChildren(...prog.lines.map(item => {
        const li = node('li', undefined, item.unlocked ? 'unlock-line-item unlocked' : 'unlock-line-item');
        const head = node('div', undefined, 'unlock-line-head');
        head.append(node('small', item.tag));
        if (item.unlocked) {
          const speakBtn = node('button', '听她念一句', 'unlock-speak-btn');
          speakBtn.type = 'button';
          speakBtn.onclick = () => onSpeakLine(item.text);
          head.append(speakBtn);
          li.append(head, node('p', `「${item.text}」`));
        } else {
          head.append(node('span', `再学 ${item.remainingDays} 天`, 'unlock-lock-tag'));
          li.append(head, node('p', '累计学习日达到后解锁小深的专属台词。', 'locked-hint'));
        }
        return li;
      }));
    }

    if (storiesCountEl) {
      storiesCountEl.textContent = `${prog.unlockedStoriesCount} / ${prog.stories.length} 章已解锁`;
    }
    if (storiesHost) {
      storiesHost.replaceChildren(...prog.stories.map(item => {
        if (item.unlocked) {
          const details = document.createElement('details');
          details.className = 'story-chapter unlocked';
          const summary = node('summary');
          summary.append(node('strong', item.title), node('small', `第 ${item.day} 天`));
          const body = node('p', item.body);
          details.append(summary, body);
          return details;
        }
        const locked = node('div', undefined, 'story-chapter locked');
        locked.append(
          node('strong', item.title),
          node('small', `累计第 ${item.day} 个学习日解锁（还差 ${item.remainingDays} 天）`)
        );
        return locked;
      }));
    }

    return prog;
  }

  return {render};
}
