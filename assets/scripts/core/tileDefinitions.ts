import type { Tile } from './boardState';
import { TILE_TYPE } from './constants';

type TileDefinition = Omit<Tile, 'instanceId' | 'tileTypeId'> & { id: number };

const SUITS = [
  { type: TILE_TYPE.WAN, char: '万' },
  { type: TILE_TYPE.TIAO, char: '条' },
  { type: TILE_TYPE.TONG, char: '筒' },
];
const NUMBERS = '一二三四五六七八九';
const HONORS = '东南西北中发白';

// id 顺序与原版关卡、存档及每日种子保持一致。image 为 resources 下的牌面路径。
export const TILE_TYPES: readonly TileDefinition[] = [
  ...SUITS.flatMap(({ type, char }, suit) =>
    Array.from(NUMBERS, (topChar, i) => ({
      id: suit * 9 + i, type, value: i + 1,
      label: topChar + char, topChar, bottomChar: char,
      image: `tiles/${type}_${i + 1}`,
    }))),
  ...Array.from(HONORS, (label, i) => ({
    id: 27 + i, type: TILE_TYPE.ZI, value: i + 1,
    label, topChar: label === '白' ? '' : label, bottomChar: '',
    image: i < 4 ? `tiles/feng_${i + 1}` : `tiles/jian_${i - 3}`,
  })),
];

export function createTile(tileTypeId: number, instanceId: number): Tile {
  const { id, ...face } = TILE_TYPES[tileTypeId];
  return { instanceId, tileTypeId: id, ...face };
}

interface DeckOptions {
  tileTypeIds?: readonly number[] | null;
  copies?: number;
}

export function generateDeck({ tileTypeIds, copies = 4 }: DeckOptions = {}): Tile[] {
  const ids = tileTypeIds ?? TILE_TYPES.map(t => t.id);
  const deck: Tile[] = [];
  for (const id of ids) {
    if (!TILE_TYPES[id]) continue;
    for (let c = 0; c < copies; c++) deck.push(createTile(id, deck.length));
  }
  return deck;
}

// Fisher-Yates；每日挑战注入种子化随机数生成器。
export function shuffleDeck<T>(deck: readonly T[], rng = Math.random): T[] {
  const arr = deck.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
