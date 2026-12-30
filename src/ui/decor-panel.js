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
// Only surface calibrated PBR GLTF props in the room picker so low-poly primitives never break scene craft.
const baseOptions = [
  {type: null, label: '空置', unlockDays: 0, keepsake: false},
  ...furnishingCatalog.filter(item => !item.keepsake && !item.procedural)
];
const PBR_TYPES = new Set(baseOptions.map(o => o.type).filter(Boolean));

function sanitizeToPbrSlots(rawSlots) {
  const validated = validateDecor(rawSlots);
  const cleaned = {};
  for (const [k, v] of Object.entries(validated)) {
    cleaned[k] = v && PBR_TYPES.has(v) ? v : null;
  }
  return cleaned;
}

export function createDecorPanel({
  getScene,
  getEffectiveDays = () => 0,
  onClickFoley = () => {},
  toast,
  onChange = () => {}
}) {
  let slots = sanitizeToPbrSlots(read(STORAGE_KEY, defaultDecor()));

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
    slots = sanitizeToPbrSlots({...slots, [slotId]: type});
    if (!write(STORAGE_KEY, slots)) {
      toast('摆件设置仅在当前页生效，请检查浏览器存储权限。');
    }
    onClickFoley();
    apply();
    onChange(slots);
  }

  function buildChoiceButton(slot, option, days) {
    const unlocked = option.type === null || isFurnishingUnlocked(option, days);
    const active = slots[slot.id] === option.type;
    const label = unlocked ? option.label : `${option.label}（${option.unlockDays}天）`;
    const choice = node('button', label, 'pill-choice');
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
      baseChips.setAttribute('aria-label', slot.label + '摆件选择');
      for (const option of baseOptions) {
        baseChips.append(buildChoiceButton(slot, option, days));
      }

      group.append(head, baseChips);
      return group;
    }));
  }

  const recommendedBtn = $('furnish-recommended');
  if (recommendedBtn) {
    recommendedBtn.onclick = () => {
      const rec = {'sofa-table': 'book', 'shelf-top': 'plant', 'desk-corner': 'clock'};
      slots = sanitizeToPbrSlots(rec);
      write(STORAGE_KEY, slots);
      onClickFoley();
      apply();
      onChange(slots);
      toast('已布置推荐花房组合：边桌手账本、书龛绿植、书桌时钟。');
    };
  }

  $('furnish-reset').onclick = () => {
    slots = defaultDecor();
    if (!write(STORAGE_KEY, slots)) {
      toast('摆件设置仅在当前页生效，请检查浏览器存储权限。');
    }
    onClickFoley();
    apply();
    onChange(slots);
    toast('已清空桌面摆件。');
  };

  function setSlots(nextSlots) {
    slots = sanitizeToPbrSlots(nextSlots ?? defaultDecor());
    write(STORAGE_KEY, slots);
    apply();
  }

  function syncFromStorage(rawValue) {
    try { slots = sanitizeToPbrSlots(JSON.parse(rawValue ?? '{}')); }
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
