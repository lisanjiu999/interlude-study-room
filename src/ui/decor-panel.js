import {$, node} from '../core/dom.js';
import {decorSlots, defaultDecor, furnishingCatalog, validateDecor} from '../room-furnishing.js';
import {read, write} from '../session.js';

const STORAGE_KEY = 'decor-slots';
const options = [{type: null, label: '空置'}, ...furnishingCatalog.map(({type, label}) => ({type, label}))];

export function createDecorPanel({getScene, toast, onChange = () => {}}) {
  let slots = validateDecor(read(STORAGE_KEY, defaultDecor()));

  function apply() {
    getScene()?.setDecor?.(slots);
    render();
  }

  function updateSlot(slotId, type) {
    if (slots[slotId] === type) return;
    slots = validateDecor({...slots, [slotId]: type});
    if (!write(STORAGE_KEY, slots)) {
      toast('摆件设置仅在当前页生效，请检查浏览器存储权限。');
    }
    apply();
    onChange(slots);
  }

  function render() {
    const host = $('decor-slots');
    const hasAny = Object.values(slots).some(Boolean);
    $('furnish-reset').disabled = !hasAny;

    host.replaceChildren(...decorSlots.map(slot => {
      const group = node('section', undefined, 'decor-slot');
      const head = node('div', undefined, 'decor-slot-head');
      head.append(node('strong', slot.label), node('small', slot.hint));

      const chips = node('div', undefined, 'chips decor-choices');
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', slot.label + '摆件选择');

      for (const option of options) {
        const choice = node('button', option.label);
        choice.type = 'button';
        choice.setAttribute('aria-pressed', String(slots[slot.id] === option.type));
        choice.onclick = () => updateSlot(slot.id, option.type);
        chips.append(choice);
      }

      group.append(head, chips);
      return group;
    }));
  }

  const recommendedBtn = $('furnish-recommended');
  if (recommendedBtn) {
    recommendedBtn.onclick = () => {
      slots = validateDecor({'sofa-table': 'book', 'shelf-top': 'plant', 'desk-corner': 'clock'});
      write(STORAGE_KEY, slots);
      apply();
      onChange(slots);
      toast('已布置推荐花房组合：边桌手账本、书柜绿植、书桌时钟。');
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
