// 跨局统计与面板数据，展示由界面负责。
import { readRecord, saveRecord } from './storage.js';

const STATS_KEY = 'mahjong-stats-v1';

export function emptyStats() {
  return {
    gamesStarted: 0, victories: 0, bestTime: null, bestMoves: null,
    totalPairs: 0, maxCombo: 0, totalHints: 0, totalTime: 0,
  };
}

export function loadStats() {
  const raw = readRecord(STATS_KEY);
  const stats = emptyStats();
  for (const key of Object.keys(stats)) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) stats[key] = Math.floor(value);
  }
  return stats;
}

export function saveStats(stats) {
  return saveRecord(STATS_KEY, stats);
}

export function mergeGameStart(stats) {
  return { ...stats, gamesStarted: stats.gamesStarted + 1 };
}

export function mergeGameResult(stats, result) {
  const won = result.won === true;
  const elapsed = Math.max(0, Math.floor(result.elapsed) || 0);
  const moves = Math.max(0, Math.floor(result.moves) || 0);
  const pairs = Math.max(0, Math.floor(result.pairs) || 0);
  const maxCombo = Math.max(0, Math.floor(result.maxCombo) || 0);
  const hints = Math.max(0, Math.floor(result.hints) || 0);
  return {
    ...stats,
    victories: stats.victories + (won ? 1 : 0),
    bestTime: won ? (stats.bestTime == null ? elapsed : Math.min(stats.bestTime, elapsed)) : stats.bestTime,
    bestMoves: won ? (stats.bestMoves == null ? moves : Math.min(stats.bestMoves, moves)) : stats.bestMoves,
    totalPairs: stats.totalPairs + pairs,
    maxCombo: Math.max(stats.maxCombo, maxCombo),
    totalHints: stats.totalHints + hints,
    totalTime: stats.totalTime + (won ? elapsed : 0),
  };
}

export function recordGameStart() {
  return saveStats(mergeGameStart(loadStats()));
}

export function recordGameResult(result) {
  return saveStats(mergeGameResult(loadStats(), result));
}

function fmtTime(secs) {
  if (secs == null) return '—';
  const h = Math.floor(secs / 3600).toString().padStart(2, '0');
  const m = Math.floor((secs % 3600) / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return h + ':' + m + ':' + s;
}

export function buildStatRows(stats) {
  const winRate = stats.gamesStarted > 0 ? Math.round((stats.victories / stats.gamesStarted) * 100) + '%' : '—';
  return [
    ['开局局数', String(stats.gamesStarted)],
    ['通关次数', String(stats.victories)],
    ['胜率', winRate],
    ['最快通关', fmtTime(stats.bestTime)],
    ['最少步数通关', stats.bestMoves == null ? '—' : stats.bestMoves + ' 步'],
    ['累计消除', stats.totalPairs + ' 对'],
    ['最长连击', stats.maxCombo > 0 ? 'x' + stats.maxCombo : '—'],
    ['累计提示', stats.totalHints + ' 次'],
  ];
}

export { STATS_KEY };
