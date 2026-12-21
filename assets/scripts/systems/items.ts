// 道具库存。操作成功后由游戏流程扣减并保存，失败时保持库存不变。
import { readRecord, saveRecord } from './storage';

const ITEMS_KEY = 'mahjong-items-v1';
const DEFAULT_STOCK = {
  reshuffle: 3,
  undo: 3,
  hint: 5,
  hammer: 2,
};

const ITEM_META = Object.freeze({
  reshuffle: { id: 'reshuffle', name: '洗牌', icon: '⟳' },
  undo: { id: 'undo', name: '撤销', icon: '↩' },
  hint: { id: 'hint', name: '提示', icon: '💡' },
  hammer: { id: 'hammer', name: '锤子', icon: '🔨' },
});

export type ItemId = keyof typeof ITEM_META;
export type Stock = Record<ItemId, number>;

// 牌桌和玩法手册共用同一套显示顺序、图标、快捷键和背包编号。
export const TOOLBAR = [
  { id: 'hint', glyph: 'hint', key: 'H', description: '点亮可配对的牌，或标出整组牌和拖动方向。' },
  { id: 'undo', glyph: 'undo', key: 'U', description: '回到上一步，已用的时间和道具不会返还。' },
  { id: 'reshuffle', glyph: 'shuffle', key: 'R', description: '打乱剩余牌面。无路可走时可以免费洗牌。' },
  { id: 'hammer', glyph: 'hammer', key: 'B', description: '点一张能直接消除的牌，触发全桌连锁。' },
] as const;

const ITEM_IDS = Object.keys(ITEM_META) as ItemId[];

function emptyStock(): Stock {
  return { ...DEFAULT_STOCK };
}

function loadItems(): Stock {
  const parsed = readRecord(ITEMS_KEY);
  const stock = emptyStock();
  for (const id of ITEM_IDS) {
    const value = parsed[id];
    if (typeof value === 'number' && Number.isFinite(value)) stock[id] = Math.max(0, Math.floor(value));
  }
  return stock;
}

function saveItems(stock: Stock) {
  return saveRecord(ITEMS_KEY, stock);
}

function isValidItem(id: unknown): id is ItemId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEM_META, id);
}

function getCount(stock: Stock, id: string) {
  if (!isValidItem(id)) return 0;
  return stock[id] || 0;
}

// 发放道具（可负增量扣减）。数量不会低于 0。
// 返回新库存（不可变，不直接改入参）。
function grantItems(stock: Stock, delta: Partial<Stock>) {
  const next = { ...stock };
  for (const id of ITEM_IDS) {
    const gain = delta[id];
    if (gain == null || !Number.isFinite(gain)) continue;
    next[id] = Math.max(0, stock[id] + Math.floor(gain));
  }
  return next;
}

// 扣减一个道具。返回 { ok, stock }；不足则 ok=false 且 stock 不变。
function spendItem(stock: Stock, id: string) {
  if (!isValidItem(id)) return { ok: false, stock };
  if ((stock[id] || 0) <= 0) return { ok: false, stock };
  return { ok: true, stock: grantItems(stock, { [id]: -1 }) };
}

export {
  ITEMS_KEY, DEFAULT_STOCK, ITEM_META, ITEM_IDS,
  emptyStock, loadItems, saveItems,
  isValidItem, getCount, grantItems, spendItem,
};
