import { getTile, setTiles } from './boardState.js';
import { DIR } from './constants.js';

function offset({ row, col }, direction, delta) {
  return direction === DIR.HORIZONTAL ? { row, col: col + delta } : { row: row + delta, col };
}

// 只带动按下点至拖动侧的连续牌。提示和真实操作共用此函数。
export function collectDragGroup(state, startRow, startCol, direction, sign) {
  const group = [];
  const step = sign < 0 ? -1 : 1;
  let pos = { row: startRow, col: startCol };
  while (true) {
    const tile = getTile(state, pos.row, pos.col);
    if (!tile) break;
    group.push({ ...pos, tile });
    pos = offset(pos, direction, step);
  }
  return step < 0 ? group.reverse() : group;
}

// 双向整段选组，供分析棋盘使用。
export function selectGroup(state, startRow, startCol, direction) {
  const left = collectDragGroup(state, startRow, startCol, direction, -1);
  const right = collectDragGroup(state, startRow, startCol, direction, 1);
  return left.concat(right.slice(1));
}

// 在行或列上向右、下为正，向左、上为负。
export function calcMaxSlide(state, group, direction) {
  if (!group.length) return { maxPositive: 0, maxNegative: 0 };
  const horizontal = direction === DIR.HORIZONTAL;
  const length = horizontal ? state.width : state.height;
  const coords = group.map(t => horizontal ? t.col : t.row);
  const at = i => horizontal ? state.grid[group[0].row][i] : state.grid[i][group[0].col];
  let maxNegative = 0;
  let maxPositive = 0;
  for (let i = Math.min(...coords) - 1; i >= 0 && !at(i); i--) maxNegative++;
  for (let i = Math.max(...coords) + 1; i < length && !at(i); i++) maxPositive++;
  return { maxPositive, maxNegative };
}

// delta 已经由 calcMaxSlide 限制在可移动范围内。
export function applySlide(state, group, direction, delta) {
  if (delta === 0 || !group.length) return state;
  const clear = group.map(({ row, col }) => ({ row, col, tile: null }));
  const place = group.map(t => ({ ...offset(t, direction, delta), tile: t.tile }));
  return setTiles(state, [...clear, ...place]);
}

export function clampDelta(delta, maxPositive, maxNegative) {
  return Math.max(-maxNegative, Math.min(maxPositive, delta)) || 0;
}

function defaultPitch(direction) {
  return direction === DIR.HORIZONTAL ? 64 : 84;
}

export function pixelsToCells(pixels, direction, cellSize = defaultPitch(direction)) {
  const releaseTolerance = Math.min(24, cellSize * 0.28) / 2;
  return Math.sign(pixels) * Math.floor((Math.abs(pixels) + releaseTolerance) / cellSize + 0.5) || 0;
}

export function snapOffsetToGrid(pixels, direction, cellSize = defaultPitch(direction)) {
  const nearest = Math.round(pixels / cellSize) * cellSize;
  const tolerance = Math.min(24, cellSize * 0.28);
  return nearest !== 0 && Math.abs(pixels - nearest) <= tolerance ? nearest : pixels;
}
