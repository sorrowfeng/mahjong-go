import { BOARD_COLS, BOARD_ROWS } from './constants.js';

export function createEmptyBoard(options = {}) {
  return createBoardFromDeck([], options);
}

// 按行填入；关卡可使用更小或未填满的棋盘。
export function createBoardFromDeck(deck, { width = BOARD_COLS, height = BOARD_ROWS } = {}) {
  const grid = Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, col) => deck[row * width + col] ?? null));
  return { grid, width, height };
}

export function getTile(state, row, col) {
  return state.grid[row]?.[col] ?? null;
}

export function setTile(state, row, col, tile) {
  return setTiles(state, [{ row, col, tile }]);
}

// 仅复制被写入的行；同一格的多次写入按顺序执行，便于处理移动前后重叠的牌组。
export function setTiles(state, changes) {
  const grid = state.grid.slice();
  for (const { row, col, tile } of changes) {
    if (grid[row] === state.grid[row]) grid[row] = grid[row].slice();
    grid[row][col] = tile;
  }
  return { ...state, grid };
}

export function countRemainingTiles(state) {
  let count = 0;
  for (const row of state.grid) {
    for (const tile of row) {
      if (tile !== null) count++;
    }
  }
  return count;
}

export function cloneState(state) {
  return { ...state, grid: state.grid.map(row => row.slice()) };
}
