// 固定种子和牌型子集决定初始牌局。每关填满棋盘，每种牌出现偶数次。
import { isRecord, readRecord, saveRecord } from './storage.js';

const LEVELS_KEY = 'mahjong-progress-v1';

const TYPE_RANGES = {
  wan:  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  tiao: [9, 10, 11, 12, 13, 14, 15, 16, 17],
  tong: [18, 19, 20, 21, 22, 23, 24, 25, 26],
  zi:   [27, 28, 29, 30, 31, 32, 33],
};

function pickTypes({ wan = 9, tiao = 9, tong = 9, zi = 7 } = {}) {
  const ids = [
    ...TYPE_RANGES.wan.slice(0, wan),
    ...TYPE_RANGES.tiao.slice(0, tiao),
    ...TYPE_RANGES.tong.slice(0, tong),
    ...TYPE_RANGES.zi.slice(0, zi),
  ];
  return { ids, count: ids.length };
}

function makeLevel({ id, name, rows, cols, wan, tiao, tong, zi, copies,
  moveBudget = null, hintLimit = null, undoLimit = null,
  stars = null, targetScore = stars?.[1] ?? 0, seed }) {
  const { ids } = pickTypes({ wan, tiao, tong, zi });
  if (![rows, cols, copies].every(n => Number.isInteger(n) && n > 0)
    || copies % 2 !== 0 || ids.length * copies !== rows * cols) {
    throw new RangeError('关卡 ' + id + ' 的牌数必须成对且正好填满棋盘');
  }
  return {
    id, name, rows, cols, tileTypeIds: ids, copies,
    seed: seed || 'level-' + id, moveBudget, hintLimit, undoLimit, targetScore, stars,
  };
}

// 与桌面端 systems/levels.ts 完全一致的 12 关（含最新三星门槛）。
const LEVELS = Object.freeze([
  makeLevel({ id: 1,  name: '初来乍到', rows: 5, cols: 10, wan: 9, tiao: 9, tong: 7, zi: 0, copies: 2, moveBudget: null, hintLimit: 5, undoLimit: null, stars: [2500, 2800, 3500], seed: 'mahjong-lv-01' }),
  makeLevel({ id: 2,  name: '渐入佳境', rows: 5, cols: 10, wan: 9, tiao: 9, tong: 7, zi: 0, copies: 2, moveBudget: 40,  hintLimit: 3, undoLimit: null, stars: [2500, 3200, 4000], seed: 'mahjong-lv-02' }),
  makeLevel({ id: 3,  name: '小试牛刀', rows: 6, cols: 10, wan: 8, tiao: 8, tong: 8, zi: 6, copies: 2, moveBudget: 38,  hintLimit: 3, undoLimit: 4,   stars: [3000, 4000, 5100], seed: 'mahjong-lv-03' }),
  makeLevel({ id: 4,  name: '更上层楼', rows: 6, cols: 9,  wan: 8, tiao: 8, tong: 8, zi: 3, copies: 2, moveBudget: 35,  hintLimit: 2, undoLimit: 3,   stars: [2700, 3600, 4400], seed: 'mahjong-lv-04' }),
  makeLevel({ id: 5,  name: '举步维艰', rows: 7, cols: 8,  wan: 7, tiao: 7, tong: 7, zi: 7, copies: 2, moveBudget: 32,  hintLimit: 2, undoLimit: 3,   stars: [2800, 3500, 4500], seed: 'mahjong-lv-05' }),
  makeLevel({ id: 6,  name: '铁锁横江', rows: 7, cols: 8,  wan: 7, tiao: 7, tong: 7, zi: 7, copies: 2, moveBudget: 30,  hintLimit: 2, undoLimit: 2,   stars: [2800, 3600, 4500], seed: 'mahjong-lv-06' }),
  makeLevel({ id: 7,  name: '步步惊心', rows: 8, cols: 8,  wan: 9, tiao: 9, tong: 7, zi: 7, copies: 2, moveBudget: 28,  hintLimit: 1, undoLimit: 2,   stars: [3200, 4000, 5100], seed: 'mahjong-lv-07' }),
  makeLevel({ id: 8,  name: '决胜千里', rows: 8, cols: 7,  wan: 7, tiao: 7, tong: 7, zi: 7, copies: 2, moveBudget: 26,  hintLimit: 1, undoLimit: 1,   stars: [2800, 3600, 4600], seed: 'mahjong-lv-08' }),
  makeLevel({ id: 9,  name: '柳暗花明', rows: 9, cols: 8,  wan: 5, tiao: 5, tong: 5, zi: 3, copies: 4, moveBudget: 24,  hintLimit: 1, undoLimit: 1,   stars: [3600, 5200, 6500], seed: 'mahjong-lv-09' }),
  makeLevel({ id: 10, name: '扭转乾坤', rows: 10, cols: 8, wan: 5, tiao: 5, tong: 5, zi: 5, copies: 4, moveBudget: 22,  hintLimit: 1, undoLimit: 1,   stars: [4000, 6000, 8000], seed: 'mahjong-lv-10' }),
  makeLevel({ id: 11, name: '峰回路转', rows: 8,  cols: 11, wan: 6, tiao: 6, tong: 6, zi: 4, copies: 4, moveBudget: 20,  hintLimit: 0, undoLimit: 0,   stars: [4400, 8600, 11000], seed: 'mahjong-lv-11' }),
  makeLevel({ id: 12, name: '登峰造极', rows: 8,  cols: 12, wan: 6, tiao: 6, tong: 6, zi: 6, copies: 4, moveBudget: 18,  hintLimit: 0, undoLimit: 0,   stars: [4800, 10000, 12500], seed: 'mahjong-lv-12' }),
]);

const LEVEL_COUNT = LEVELS.length;

function getLevel(id) {
  if (!Number.isInteger(id)) return null;
  return LEVELS.find(l => l.id === id) || null;
}

function hasLevel(id) {
  return getLevel(id) != null;
}

function defaultProgress() {
  return { unlocked: 1, stars: {} };
}

function loadProgress() {
  const raw = readRecord(LEVELS_KEY);
  const progress = defaultProgress();
  if (typeof raw.unlocked === 'number' && Number.isInteger(raw.unlocked)) {
    progress.unlocked = Math.max(1, Math.min(LEVEL_COUNT, raw.unlocked));
  }
  if (isRecord(raw.stars)) {
    for (const { id } of LEVELS) {
      const value = raw.stars[id];
      if (id <= progress.unlocked && typeof value === 'number'
        && Number.isInteger(value) && value >= 1 && value <= 3) {
        progress.stars[id] = value;
      }
    }
  }
  return progress;
}

function saveProgress(progress) {
  return saveRecord(LEVELS_KEY, progress);
}

function isUnlocked(progress, id) {
  return hasLevel(id) && id <= progress.unlocked;
}

function recordLevelResult(progress, levelId, stars) {
  if (!isUnlocked(progress, levelId) || !Number.isFinite(stars) || stars < 1) return progress;
  const best = Math.max(progress.stars[levelId] || 0, Math.min(3, Math.floor(stars)));
  return {
    unlocked: Math.min(LEVEL_COUNT, Math.max(progress.unlocked, levelId + 1)),
    stars: { ...progress.stars, [levelId]: best },
  };
}

function levelStarThresholds(level, idealScore) {
  if (level.stars && level.stars.length === 3) return level.stars;
  return [Math.round(idealScore * 0.6), Math.round(idealScore * 0.85), idealScore];
}

export {
  LEVELS, LEVEL_COUNT, LEVELS_KEY, TYPE_RANGES, pickTypes, makeLevel,
  getLevel, hasLevel, defaultProgress, loadProgress, saveProgress,
  isUnlocked, recordLevelResult, levelStarThresholds,
};
