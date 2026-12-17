// 跨局统计与面板数据，展示由界面负责。
import { readRecord, saveRecord } from './storage';

export interface Stats {
  gamesStarted: number;
  victories: number;
  bestTime: number | null;
  bestMoves: number | null;
  totalPairs: number;
  maxCombo: number;
  totalHints: number;
  totalTime: number;
}

export interface GameResult {
  won: boolean;
  elapsed: number;
  moves: number;
  pairs: number;
  maxCombo: number;
  hints: number;
}

const STATS_KEY = 'mahjong-stats-v1';

function emptyStats(): Stats {
  return {
    gamesStarted: 0,   // 开过的正式局数（不含教学）
    victories: 0,      // 通关次数
    bestTime: null,    // 最快通关（秒）
    bestMoves: null,   // 最少步数通关
    totalPairs: 0,     // 累计消除对数
    maxCombo: 0,       // 单局最长连击
    totalHints: 0,     // 累计提示次数
    totalTime: 0,      // 累计游戏时长（秒，只累计通关局）
  };
}

function loadStats(): Stats {
  const raw = readRecord(STATS_KEY);
  const stats = emptyStats();
  for (const key of Object.keys(stats) as (keyof Stats)[]) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) stats[key] = Math.floor(value);
  }
  return stats;
}

function saveStats(stats: Stats) {
  return saveRecord(STATS_KEY, stats);
}

// 纯函数：开局 +1
function mergeGameStart(stats: Stats): Stats {
  return { ...stats, gamesStarted: stats.gamesStarted + 1 };
}

// 纯函数：合并一局结算数据
// result: { won, elapsed, moves, pairs, maxCombo, hints }
function mergeGameResult(stats: Stats, result: GameResult): Stats {
  const won = result.won === true;
  const elapsed = Math.max(0, Math.floor(result.elapsed) || 0);
  const moves = Math.max(0, Math.floor(result.moves) || 0);
  const pairs = Math.max(0, Math.floor(result.pairs) || 0);
  const maxCombo = Math.max(0, Math.floor(result.maxCombo) || 0);
  const hints = Math.max(0, Math.floor(result.hints) || 0);

  return {
    ...stats,
    victories: stats.victories + (won ? 1 : 0),
    bestTime: won
      ? (stats.bestTime == null ? elapsed : Math.min(stats.bestTime, elapsed))
      : stats.bestTime,
    bestMoves: won
      ? (stats.bestMoves == null ? moves : Math.min(stats.bestMoves, moves))
      : stats.bestMoves,
    totalPairs: stats.totalPairs + pairs,
    maxCombo: Math.max(stats.maxCombo, maxCombo),
    totalHints: stats.totalHints + hints,
    totalTime: stats.totalTime + (won ? elapsed : 0),
  };
}

function recordGameStart() {
  return saveStats(mergeGameStart(loadStats()));
}

function recordGameResult(result: GameResult) {
  return saveStats(mergeGameResult(loadStats(), result));
}

// ── 统计面板渲染 ─────────────────────────────────────────────────────

function _fmtTime(secs: number | null) {
  if (secs == null) return '—';
  const h = Math.floor(secs / 3600).toString().padStart(2, '0');
  const m = Math.floor((secs % 3600) / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function buildStatRows(stats: Stats): [string, string][] {
  const winRate = stats.gamesStarted > 0
    ? Math.round((stats.victories / stats.gamesStarted) * 100) + '%'
    : '—';
  return [
    ['开局局数', String(stats.gamesStarted)],
    ['通关次数', String(stats.victories)],
    ['胜率', winRate],
    ['最快通关', _fmtTime(stats.bestTime)],
    ['最少步数通关', stats.bestMoves == null ? '—' : `${stats.bestMoves} 步`],
    ['累计消除', `${stats.totalPairs} 对`],
    ['最长连击', stats.maxCombo > 0 ? `x${stats.maxCombo}` : '—'],
    ['累计提示', `${stats.totalHints} 次`],
  ];
}

export {
  STATS_KEY,
  emptyStats, loadStats, saveStats,
  mergeGameStart, mergeGameResult,
  recordGameStart, recordGameResult,
  buildStatRows,
};
