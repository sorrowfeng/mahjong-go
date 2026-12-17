import type { BoardState, PlacedTile, Tile } from './boardState';

export interface Pair {
  a: PlacedTile;
  b: PlacedTile;
}

// 拖动改变位置，不改变牌的身份；同一对在移动前后应有相同的键。
export function pairKey({ a, b }: Pair): string {
  const x = a.tile.instanceId;
  const y = b.tile.instanceId;
  return x < y ? `${x}-${y}` : `${y}-${x}`;
}

// 按位置顺序输入一行或一列中非空的牌。三连同牌时保留两对候选，供点选。
export function scanLineForPairs(tiles: readonly PlacedTile[]): [PlacedTile, PlacedTile][] {
  const pairs: [PlacedTile, PlacedTile][] = [];
  for (let i = 1; i < tiles.length; i++) {
    const a = tiles[i - 1];
    const b = tiles[i];
    if (a.tile.tileTypeId === b.tile.tileTypeId) pairs.push([a, b]);
  }
  return pairs;
}

// 先行后列。顺序决定同一张牌参与多个配对时优先消除哪一对。
export function findAllPairs(state: BoardState): Pair[] {
  const pairs: Pair[] = [];
  for (const horizontal of [true, false]) {
    const lines = horizontal ? state.height : state.width;
    const length = horizontal ? state.width : state.height;
    for (let i = 0; i < lines; i++) {
      const tiles: PlacedTile[] = [];
      for (let j = 0; j < length; j++) {
        const row = horizontal ? i : j;
        const col = horizontal ? j : i;
        const tile = state.grid[row][col];
        if (tile) tiles.push({ row, col, tile });
      }
      for (const [a, b] of scanLineForPairs(tiles)) pairs.push({ a, b });
    }
  }
  return pairs;
}

// 搜索提示时会频繁调用；遇到第一对即返回，不创建配对对象。
export function hasAnyPair(state: BoardState): boolean {
  const above: (Tile | null)[] = Array(state.width).fill(null);
  for (const row of state.grid) {
    let left: Tile | null = null;
    for (let c = 0; c < state.width; c++) {
      const tile = row[c];
      if (!tile) continue;
      if (left?.tileTypeId === tile.tileTypeId || above[c]?.tileTypeId === tile.tileTypeId) return true;
      left = above[c] = tile;
    }
  }
  return false;
}
