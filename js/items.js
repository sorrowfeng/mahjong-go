import { readRecord, saveRecord } from './storage.js';

const ITEMS_KEY = 'mahjong-items-v1';
const DEFAULT_STOCK = { reshuffle: 3, undo: 3, hint: 5, hammer: 2 };

const ITEM_META = Object.freeze({
  reshuffle: { id: 'reshuffle', name: '洗牌', icon: '⟳' },
  undo: { id: 'undo', name: '撤销', icon: '↩' },
  hint: { id: 'hint', name: '提示', icon: '💡' },
  hammer: { id: 'hammer', name: '锤子', icon: '🔨' },
});

// 牌桌和玩法手册共用同一套显示顺序、图标、快捷键和背包编号。
export const TOOLBAR = [
  { id: 'hint', glyph: 'hint', key: 'H', description: '点亮可配对的牌，或标出整组牌和拖动方向。' },
  { id: 'undo', glyph: 'undo', key: 'U', description: '回到上一步，已用的时间和道具不会返还。' },
  { id: 'reshuffle', glyph: 'shuffle', key: 'R', description: '打乱剩余牌面。无路可走时可以免费洗牌。' },
  { id: 'hammer', glyph: 'hammer', key: 'B', description: '点一张能直接消除的牌，触发全桌连锁。' },
];

const ITEM_IDS = Object.keys(ITEM_META);

export function emptyStock() {
  return { ...DEFAULT_STOCK };
}

export function loadItems() {
  const parsed = readRecord(ITEMS_KEY);
  const stock = emptyStock();
  for (const id of ITEM_IDS) {
    const value = parsed[id];
    if (typeof value === 'number' && Number.isFinite(value)) stock[id] = Math.max(0, Math.floor(value));
  }
  return stock;
}

export function saveItems(stock) {
  return saveRecord(ITEMS_KEY, stock);
}

export function isValidItem(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEM_META, id);
}

export function getCount(stock, id) {
  if (!isValidItem(id)) return 0;
  return stock[id] || 0;
}

export function grantItems(stock, delta) {
  const next = { ...stock };
  for (const id of ITEM_IDS) {
    const gain = delta[id];
    if (gain == null || !Number.isFinite(gain)) continue;
    next[id] = Math.max(0, stock[id] + Math.floor(gain));
  }
  return next;
}

export function spendItem(stock, id) {
  if (!isValidItem(id)) return { ok: false, stock };
  if ((stock[id] || 0) <= 0) return { ok: false, stock };
  return { ok: true, stock: grantItems(stock, { [id]: -1 }) };
}

export { ITEMS_KEY, DEFAULT_STOCK, ITEM_META, ITEM_IDS };
