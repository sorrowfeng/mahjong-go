import { TILE_TYPE } from './constants.js';

const SUITS = [
  { type: TILE_TYPE.WAN, char: '万' },
  { type: TILE_TYPE.TIAO, char: '条' },
  { type: TILE_TYPE.TONG, char: '筒' },
];
const NUMBERS = '一二三四五六七八九';
const HONORS = '东南西北中发白';

// id 顺序与桌面端关卡、存档及每日种子保持一致。
export const TILE_TYPES = [
  ...SUITS.flatMap(({ type, char }, suit) =>
    Array.from(NUMBERS, (topChar, i) => ({
      id: suit * 9 + i, type, value: i + 1,
      label: topChar + char, topChar, bottomChar: char,
      image: 'assets/images/tiles/' + type + '_' + (i + 1) + '.png',
    }))),
  ...Array.from(HONORS, (label, i) => ({
    id: 27 + i, type: TILE_TYPE.ZI, value: i + 1,
    label, topChar: label === '白' ? '' : label, bottomChar: '',
    image: 'assets/images/tiles/' + (i < 4 ? 'feng_' + (i + 1) : 'jian_' + (i - 3)) + '.png',
  })),
];

export function createTile(tileTypeId, instanceId) {
  const { id, ...face } = TILE_TYPES[tileTypeId];
  return { instanceId, tileTypeId: id, ...face };
}

export function generateDeck({ tileTypeIds, copies = 4 } = {}) {
  const ids = tileTypeIds ?? TILE_TYPES.map(t => t.id);
  const deck = [];
  for (const id of ids) {
    if (!TILE_TYPES[id]) continue;
    for (let c = 0; c < copies; c++) deck.push(createTile(id, deck.length));
  }
  return deck;
}

// Fisher-Yates；每日挑战注入种子化随机数生成器。
export function shuffleDeck(deck, rng = Math.random) {
  const arr = deck.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
