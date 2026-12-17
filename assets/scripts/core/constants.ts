// 默认横屏布局。其他方向、关卡尺寸由调用方显式传入，不依赖屏幕或引擎。
export const BOARD_COLS = 17;
export const BOARD_ROWS = 8;
export const TOTAL_TILES = BOARD_COLS * BOARD_ROWS;
export const MAX_UNDO_STEPS = 20;
export const MAX_SHUFFLE_RETRIES = 100;

export const DIR = {
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical',
} as const;
export type Direction = typeof DIR[keyof typeof DIR];

export const TILE_TYPE = {
  WAN: 'wan',
  TIAO: 'tiao',
  TONG: 'tong',
  ZI: 'zi',
} as const;
export type TileType = typeof TILE_TYPE[keyof typeof TILE_TYPE];
