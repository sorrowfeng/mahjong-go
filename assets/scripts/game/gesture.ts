import type { BoardState, Position } from '../core/boardState';
import type { Direction } from '../core/constants';
import { calcMaxSlide, collectDragGroup, pixelsToCells, snapOffsetToGrid } from '../core/movementLogic';

export interface Point { x: number; y: number }

// 让牌桌长边匹配窗口方向。发牌顺序、存档坐标和连锁优先级仍使用逻辑行列。
export function layout(board: BoardState, availableHeight: number, portrait = false, availableWidth = 704) {
  const transpose = portrait ? board.width > board.height
    : availableWidth > availableHeight && board.width < board.height;
  const cols = transpose ? board.height : board.width;
  const rows = transpose ? board.width : board.height;
  const dx = Math.min(availableWidth / cols, availableHeight / rows);
  const dy = Math.min(dx * 1.29, availableHeight / rows);
  const width = dx * cols, height = dy * rows;
  const swap = ({row, col}: Position) => transpose ? {row: col, col: row} : {row, col};
  const axis = (d: Direction): Direction => transpose ? (d === 'horizontal' ? 'vertical' : 'horizontal') : d;
  return {
    dx, dy, width, height, axis,
    center(pos: Position) {
      const {row, col} = swap(pos);
      return { x: dx * (col + .5) - width / 2, y: height / 2 - dy * (row + .5) };
    },
    hit: ({x, y}: Point) => swap({
      col: Math.floor((x + width / 2) / dx), row: Math.floor((height / 2 - y) / dy),
    }),
  };
}

// Cocos 局部坐标向上为正，棋盘向下为正。锁定的是逻辑轴，允许沿同一轴反向拖回。
export function motion(board: BoardState, start: Position, grid: ReturnType<typeof layout>,
                       dx: number, dy: number, locked?: Direction) {
  if (!locked && Math.max(Math.abs(dx), Math.abs(dy)) < grid.dx * .16) return null;
  const direction = locked ?? grid.axis(Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical');
  const horizontal = grid.axis(direction) === 'horizontal';
  const distance = horizontal ? dx : -dy;
  const pitch = horizontal ? grid.dx : grid.dy;
  const group = collectDragGroup(board, start.row, start.col, direction, Math.sign(distance));
  const {maxNegative, maxPositive} = calcMaxSlide(board, group, direction);
  const pixels = Math.min(maxPositive * pitch, Math.max(-maxNegative * pitch, distance));
  const offset = snapOffsetToGrid(pixels, direction, pitch);
  return { group, direction, offset, delta: pixelsToCells(offset, direction, pitch) };
}
