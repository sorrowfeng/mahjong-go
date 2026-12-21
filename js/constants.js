// 全局常量。与桌面端 main 分支 assets/scripts/core/constants.ts 保持一致。
export const BOARD_COLS = 17;
export const BOARD_ROWS = 8;
export const TOTAL_TILES = BOARD_COLS * BOARD_ROWS;
export const MAX_UNDO_STEPS = 20;
export const MAX_SHUFFLE_RETRIES = 100;

export const DIR = {
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical',
};

export const TILE_TYPE = {
  WAN: 'wan',
  TIAO: 'tiao',
  TONG: 'tong',
  ZI: 'zi',
};
