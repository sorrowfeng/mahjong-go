// 模式定义（参数包）+ 种子化随机。与桌面端 systems/modes.ts 一致。
export const MODES = Object.freeze({
  classic: {
    id: 'classic', name: '经典', timeBudget: null, moveBudget: null,
    undoLimit: null, hintLimit: null, seedType: 'random', scoring: false,
  },
  timed60: {
    id: 'timed60', name: '限时 60 秒', timeBudget: 60, moveBudget: null,
    undoLimit: null, hintLimit: null, seedType: 'random', scoring: true,
  },
  timed120: {
    id: 'timed120', name: '限时 120 秒', timeBudget: 120, moveBudget: null,
    undoLimit: null, hintLimit: null, seedType: 'random', scoring: true,
  },
  moves30: {
    id: 'moves30', name: '步数 30', timeBudget: null, moveBudget: 30,
    undoLimit: null, hintLimit: null, seedType: 'random', scoring: true,
  },
  moves50: {
    id: 'moves50', name: '步数 50', timeBudget: null, moveBudget: 50,
    undoLimit: null, hintLimit: null, seedType: 'random', scoring: true,
  },
  daily: {
    id: 'daily', name: '每日挑战', timeBudget: null, moveBudget: null,
    undoLimit: null, hintLimit: null, seedType: 'daily', scoring: true,
  },
});

export const MODE_IDS = Object.keys(MODES);
export const DEFAULT_MODE_ID = 'classic';

export function isValidMode(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(MODES, id);
}

export function getMode(id) {
  return isValidMode(id) ? MODES[id] : MODES[DEFAULT_MODE_ID];
}

export function hasTimeBudget(mode) {
  return mode?.timeBudget != null && Number.isFinite(mode.timeBudget) && mode.timeBudget > 0;
}

export function hasMoveBudget(mode) {
  return mode?.moveBudget != null && Number.isFinite(mode.moveBudget) && mode.moveBudget > 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dateSeed(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}

export function dailyRngForDate(dateStr = dateSeed()) {
  return mulberry32(hashSeed('mahjong-daily:' + dateStr));
}

export function resolveRng(mode, date) {
  if (mode && mode.seedType === 'daily') {
    const ds = dateSeed(date);
    return { rng: dailyRngForDate(ds), dailyDate: ds };
  }
  return { rng: Math.random, dailyDate: null };
}
