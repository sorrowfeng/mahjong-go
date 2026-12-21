// 成就判定仅依赖操作快照与累计统计。存档和通知由 recordEvent 负责。
import { isRecord, readRecord, saveRecord } from './storage.js';

export const ACH_KEY = 'mahjong-achievements-v1';

function isWin(ctx) {
  return ctx.event === 'victory' && ctx.won !== false;
}

export const ACHIEVEMENTS = Object.freeze([
  { id: 'first_victory', name: '初露锋芒', icon: '🏆', desc: '首次通关', check: isWin },
  { id: 'veteran_10', name: '常胜将军', icon: '⚔️', desc: '累计通关 10 次',
    check: (_, __, stats) => (stats.victories ?? 0) >= 10 },
  { id: 'pairs_100', name: '百发百中', icon: '🎯', desc: '累计消除 100 对',
    check: (_, __, stats) => (stats.totalPairs ?? 0) >= 100 },
  { id: 'pairs_500', name: '千锤百炼', icon: '🔨', desc: '累计消除 500 对',
    check: (_, __, stats) => (stats.totalPairs ?? 0) >= 500 },
  { id: 'chain_5', name: '连锁大师', icon: '⛓️', desc: '单局触发 5 段连锁',
    check: ctx => ctx.event === 'chain' && ctx.maxChain >= 5 },
  { id: 'clean_win', name: '无懈可击', icon: '🧹', desc: '无提示、无撤销通关',
    check: ctx => isWin(ctx) && (ctx.moves ?? 0) > 0 && ctx.hints === 0 && ctx.undoUsed === 0 },
  { id: 'daily_streak_7', name: '风雨无阻', icon: '📅', desc: '连续 7 天完成每日挑战',
    check: (ctx, acc) => isWin(ctx) && !!ctx.isDaily && (acc.daily?.streak ?? 0) >= 7 },
  { id: 'level_3star', name: '完美主义者', icon: '⭐', desc: '任一关卡三星通关',
    check: ctx => ctx.event === 'level' && (ctx.starsCount ?? 0) >= 3 },
  { id: 'level_all', name: '登峰造极', icon: '👑', desc: '全部关卡通关',
    check: ctx => ctx.event === 'level' && !!ctx.allLevelsDone },
  { id: 'move_swift', name: '行云流水', icon: '💨', desc: '30 步以内通关',
    check: ctx => isWin(ctx) && ctx.moves != null && ctx.moves > 0 && ctx.moves <= 30 },
]);

export const ACHIEVEMENT_IDS = ACHIEVEMENTS.map(a => a.id);

export function defaultAchievements() {
  return { unlocked: {}, notified: {} };
}

function dayNumber(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) return null;
  return time / 86400000;
}

export function loadAchievements() {
  const raw = readRecord(ACH_KEY);
  const result = defaultAchievements();
  for (const field of ['unlocked', 'notified']) {
    const flags = raw[field];
    if (!isRecord(flags)) continue;
    for (const id of ACHIEVEMENT_IDS) if (flags[id] === true) result[field][id] = true;
  }
  if (isRecord(raw.daily)) {
    const { lastDate, streak } = raw.daily;
    if (typeof lastDate === 'string' && dayNumber(lastDate) != null
      && typeof streak === 'number' && Number.isInteger(streak) && streak > 0) {
      result.daily = { lastDate, streak };
    }
  }
  return result;
}

export function saveAchievements(acc) {
  return saveRecord(ACH_KEY, acc);
}

export function isUnlocked(acc, id) {
  return acc.unlocked[id] === true;
}

export function unlockCount(acc) {
  return ACHIEVEMENTS.filter(a => isUnlocked(acc, a.id)).length;
}

export function evaluateEvent(acc, ctx, stats) {
  const next = { ...acc, unlocked: { ...acc.unlocked }, notified: { ...acc.notified } };
  if (isWin(ctx) && ctx.isDaily && ctx.dailyDate) {
    const day = dayNumber(ctx.dailyDate);
    const prev = dayNumber(acc.daily?.lastDate);
    if (day != null && (prev == null || day > prev)) {
      const streak = prev != null && day === prev + 1 ? (acc.daily?.streak ?? 0) + 1 : 1;
      next.daily = { lastDate: ctx.dailyDate, streak };
    }
  }
  const newly = [];
  for (const def of ACHIEVEMENTS) {
    if (!next.unlocked[def.id] && def.check(ctx, next, stats)) {
      next.unlocked[def.id] = true;
      newly.push(def.id);
    }
  }
  return { acc: next, newly };
}

export function recordEvent(ctx, stats, notify) {
  const acc = loadAchievements();
  const { acc: next, newly } = evaluateEvent(acc, ctx, stats);
  const pending = notify ? ACHIEVEMENTS.filter(a => newly.includes(a.id) && !next.notified[a.id]) : [];
  for (const def of pending) next.notified[def.id] = true;
  if (newly.length || next.daily !== acc.daily) saveAchievements(next);
  for (const def of pending) notify(def);
  return newly;
}
