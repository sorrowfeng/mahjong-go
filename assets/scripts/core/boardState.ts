import { BOARD_COLS, BOARD_ROWS } from './constants';
import type { TileType } from './constants';

export interface Tile {
  instanceId: number;
  tileTypeId: number;
  type: TileType;
  value: number;
  label: string;
  topChar: string;
  bottomChar: string;
  image: string;
}

export interface Position {
  row: number;
  col: number;
}

export interface PlacedTile extends Position {
  tile: Tile;
}

interface CellChange extends Position {
  tile: Tile | null;
}

export interface BoardState {
  grid: (Tile | null)[][];
  width: number;
  height: number;
}

type Dimensions = Pick<BoardState, 'width' | 'height'>;

export function createEmptyBoard(options: Partial<Dimensions> = {}): BoardState {
  return createBoardFromDeck([], options);
}

// 按行填入；关卡可使用更小或未填满的棋盘。
export function createBoardFromDeck(
  deck: readonly Tile[],
  { width = BOARD_COLS, height = BOARD_ROWS }: Partial<Dimensions> = {},
): BoardState {
  const grid = Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, col) => deck[row * width + col] ?? null));
  return { grid, width, height };
}

export function getTile(state: BoardState, row: number, col: number): Tile | null {
  return state.grid[row]?.[col] ?? null;
}

export function setTile(state: BoardState, row: number, col: number, tile: Tile | null): BoardState {
  return setTiles(state, [{ row, col, tile }]);
}

// 仅复制被写入的行；同一格的多次写入按顺序执行，便于处理移动前后重叠的牌组。
export function setTiles(state: BoardState, changes: readonly CellChange[]): BoardState {
  const grid = state.grid.slice();
  for (const { row, col, tile } of changes) {
    if (grid[row] === state.grid[row]) grid[row] = grid[row].slice();
    grid[row][col] = tile;
  }
  return { ...state, grid };
}

export function countRemainingTiles(state: BoardState): number {
  let count = 0;
  for (const row of state.grid) {
    for (const tile of row) {
      if (tile !== null) count++;
    }
  }
  return count;
}

export function cloneState(state: BoardState): BoardState {
  return { ...state, grid: state.grid.map(row => row.slice()) };
}
