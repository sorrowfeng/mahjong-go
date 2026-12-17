import type { BoardState, PlacedTile } from './boardState';
import { DIR } from './constants';
import type { Direction } from './constants';
import { applySlide, calcMaxSlide, collectDragGroup } from './movementLogic';
import { findAllPairs, hasAnyPair, pairKey } from './pairDetection';

export interface Hint {
  group: PlacedTile[];
  direction: Direction;
  delta: number;
  start: PlacedTile;
}

// 只搜索拖动提示。可直接点击的配对由调用方用 findAllPairs 单独处理。
// 仅仅移动已有配对不会触发消除，应跳过，否则按提示拖动会回弹。
export function findHint(state: BoardState): Hint | null {
  const existing = new Set(findAllPairs(state).map(pairKey));
  for (let row = 0; row < state.height; row++) {
    for (let col = 0; col < state.width; col++) {
      const tile = state.grid[row][col];
      if (!tile) continue;
      for (const direction of [DIR.HORIZONTAL, DIR.VERTICAL]) {
        for (const sign of [1, -1]) {
          const group = collectDragGroup(state, row, col, direction, sign);
          const { maxPositive, maxNegative } = calcMaxSlide(state, group, direction);
          const max = sign > 0 ? maxPositive : maxNegative;
          for (let d = 1; d <= max; d++) {
            const delta = sign * d;
            const proposed = applySlide(state, group, direction, delta);
            const makesPair = existing.size === 0
              ? hasAnyPair(proposed)
              : findAllPairs(proposed).some(pair => !existing.has(pairKey(pair)));
            if (makesPair) return { group, direction, delta, start: { row, col, tile } };
          }
        }
      }
    }
  }
  return null;
}
