import {$, node} from '../core/dom.js';
import {
  decorSlots,
  defaultDecor,
  furnishingCatalog,
  isFurnishingUnlocked,
  validateDecor
} from '../room-furnishing.js';
import {read, write} from '../session.js';

const STORAGE_KEY = 'decor-slots';
const baseOptions = [
  {type: null, label: '空置', unlockDays: 0, keepsake: false},
  ...furnishingCatalog.filter(item => !item.keepsake)
];
const keepsakeOptions = furnishingCatalog.filter(item => item.keepsake);

export function createDecorPanel({
  getScene,
  getEffectiveDays = () => 0,
  toast,
  onChange = () => {}
}) {
  let slots = validateDecor(read(STORAGE_KEY, defaultDecor()));

  function apply() {
    getScene()?.setDecor?.(slots);
    render();
  }

  function updateSlot(slotId, type) {
    if (slots[slotId] === type) return;
    if (type) {
      const item = furnishingCatalog.find(x => x.type === type);
      const days = getEffectiveDays();
      if (item && !isFurnishingUnlocked(item, days)) {
        toast(`「${item.label}」累计第 ${item.unlockDays} 个学习日解锁（也可在观察簿开启成长预览体验）。`);
        return;
      }
    }
    slots = validateDecor({...slots, [slotId]: type});
    if (!write(STORAGE_KEY, slots)) {
      toast('摆件设置仅在当前页生效，请检查浏览器存储权限。');
    }
    apply();
    onChange(slots);
  }

  function buildChoiceButton(slot, option, days) {
    const unlocked = option.type === null || isFurnishingUnlocked(option, days);
    const active = slots[slot.id] === option.type;
    const label = unlocked ? option.label : `${option.label}（${option.unlockDays}天）`;
    const choice = node('button', label, option.keepsake ? 'decor-keepsake-chip' : undefined);
    choice.type = 'button';
    choice.disabled = !unlocked && !active;
    choice.setAttribute('aria-pressed', String(active));
    if (!unlocked) {
      choice.title = `累计学习满 ${option.unlockDays} 天解锁这件房间纪念物`;
    }
    choice.onclick = () => updateSlot(slot.id, option.type);
    return choice;
  }

  function render() {
    const host = $('decor-slots');
    if (!host) return;
    const days = getEffectiveDays();
    const hasAny = Object.values(slots).some(Boolean);
    $('furnish-reset').disabled = !hasAny;

    host.replaceChildren(...decorSlots.map(slot => {
      const group = node('section', undefined, 'decor-slot');
      const head = node('div', undefined, 'decor-slot-head');
      head.append(node('strong', slot.label), node('small', slot.hint));

      const baseChips = node('div', undefined, 'chips decor-choices');
      baseChips.setAttribute('role', 'group');
      baseChips.setAttribute('aria-label', slot.label + '常规摆件选择');
      for (const option of baseOptions) {
        baseChips.append(buildChoiceButton(slot, option, days));
      }

      const keepsakeLabel = node('small', '学习纪念物摆件', 'decor-sub-label');
      const keepsakeChips = node('div', undefined, 'chips decor-choices decor-keepsake-choices');
      keepsakeChips.setAttribute('role', 'group');
      keepsakeChips.setAttribute('aria-label', slot.label + '纪念物摆件选择');
      for (const option of keepsakeOptions) {
        keepsakeChips.append(buildChoiceButton(slot, option, days));
      }

      group.append(head, baseChips, keepsakeLabel, keepsakeChips);
      return group;
    }));
  }

  const recommendedBtn = $('furnish-recommended');
  if (recommendedBtn) {
    recommendedBtn.onclick = () => {
      const days = getEffectiveDays();
      const rec = days >= 6
        ? {'sofa-table': 'keepsake-hydrangea', 'shelf-top': 'keepsake-lighthouse', 'desk-corner': 'keepsake-chime'}
        : days >= 3
          ? {'sofa-table': 'keepsake-cup', 'shelf-top': 'keepsake-lighthouse', 'desk-corner': 'clock'}
          : {'sofa-table': 'book', 'shelf-top': 'plant', 'desk-corner': 'clock'};
      slots = validateDecor(rec);
      write(STORAGE_KEY, slots);
      apply();
      onChange(slots);
      toast(days >= 6
        ? '已布置纪念物花房组合：边桌干花相框、书龛微缩灯塔、书桌黄铜风铃。'
        : days >= 3
          ? '已布置灯塔花房组合：边桌鲸鱼瓷杯、书龛微缩灯塔、书桌时钟。'
          : '已布置推荐花房组合：边桌手账本、书柜绿植、书桌时钟。');
    };
  }

  $('furnish-reset').onclick = () => {
    slots = defaultDecor();
    if (!write(STORAGE_KEY, slots)) {
      toast('摆件设置仅在当前页生效，请检查浏览器存储权限。');
    }
    apply();
    onChange(slots);
    toast('已清空桌面摆件。');
  };

  function setSlots(nextSlots) {
    slots = validateDecor(nextSlots ?? defaultDecor());
    write(STORAGE_KEY, slots);
    apply();
  }

  function syncFromStorage(rawValue) {
    try { slots = validateDecor(JSON.parse(rawValue ?? '{}')); }
    catch { slots = defaultDecor(); }
    apply();
  }

  render();

  return {
    get slots() { return slots; },
    setSlots,
    render,
    syncFromStorage,
    storageKey: 'interlude.' + STORAGE_KEY
  };
}
