import { isRecord, readRecord, saveRecord } from './storage.js';

export const BASE_PER_PAIR = 100;
export const CHAIN_FACTOR = 0.5;
export const EFFICIENCY_BONUS = 40;
export const COMBO_STEP = 5;
export const COMBO_BONUS = 80;
export const REMAIN_MOVE_BONUS = 10;
export const REMAIN_SECOND_BONUS = 2;

// 纯函数：计算"一波"消除的得分。
export function wavePoints(waveInfo) {
  const pairs = Math.max(1, Math.floor(waveInfo.pairs) || 1);
  const chainIndex = Math.max(1, Math.floor(waveInfo.chainIndex) || 1);
  const comboCount = Math.max(0, Math.floor(waveInfo.comboCount) || 0);

  const base = pairs * BASE_PER_PAIR;
  const chain = Math.round(base * (chainIndex - 1) * CHAIN_FACTOR);
  const efficiency = Math.max(0, pairs - 1) * EFFICIENCY_BONUS;
  const combo = Math.floor(comboCount / COMBO_STEP) * COMBO_BONUS;

  return { points: base + chain + efficiency + combo, breakdown: { base, chain, efficiency, combo } };
}

export function createScore() {
  return { total: 0, pairs: 0, maxChain: 0, maxCombo: 0, waves: 0, comboBonus: 0 };
}

export function addWave(acc, waveInfo) {
  const { points, breakdown } = wavePoints(waveInfo);
  const pairs = Math.max(1, Math.floor(waveInfo.pairs) || 1);
  const chainIndex = Math.max(1, Math.floor(waveInfo.chainIndex) || 1);
  const comboCount = Math.max(0, Math.floor(waveInfo.comboCount) || 0);
  return {
    ...acc,
    total: acc.total + points,
    pairs: acc.pairs + pairs,
    maxChain: Math.max(acc.maxChain, chainIndex),
    maxCombo: Math.max(acc.maxCombo, comboCount),
    waves: acc.waves + 1,
    comboBonus: acc.comboBonus + breakdown.combo,
  };
}

// 结算：叠加剩余步数/剩余时间奖励，输出最终分与星级门槛判定数据。
export function settleScore({ acc, moveRemaining = null, secondRemaining = null, starThresholds = null }) {
  const stepBonus = moveRemaining == null ? 0 : Math.max(0, Math.floor(moveRemaining)) * REMAIN_MOVE_BONUS;
  const timeBonus = secondRemaining == null ? 0 : Math.max(0, Math.floor(secondRemaining)) * REMAIN_SECOND_BONUS;
  const total = acc.total + stepBonus + timeBonus;

  let stars = 0;
  if (Array.isArray(starThresholds) && starThresholds.length >= 3) {
    if (total >= starThresholds[2]) stars = 3;
    else if (total >= starThresholds[1]) stars = 2;
    else if (total >= starThresholds[0]) stars = 1;
  }
  return { total, breakdown: { steps: stepBonus, time: timeBonus }, stars };
}

export function defaultStarThresholds() {
  const ideal = Math.round(68 * BASE_PER_PAIR * 1.5);
  return [Math.round(ideal * 0.6), Math.round(ideal * 0.85), Math.round(ideal * 1.1)];
}

export const SCORES_KEY = 'mahjong-scores-v1';

export function loadScores() {
  const scores = Object.create(null);
  for (const [key, data] of Object.entries(readRecord(SCORES_KEY))) {
    if (!isRecord(data) || typeof data.total !== 'number' || !Number.isFinite(data.total)) continue;
    const entry = { total: data.total };
    for (const metric of ['stars', 'elapsed', 'moves']) {
      const value = data[metric];
      if (typeof value === 'number' && Number.isFinite(value)) entry[metric] = value;
    }
    scores[key] = entry;
  }
  return scores;
}

export function saveScores(scores) {
  return saveRecord(SCORES_KEY, scores);
}

export function recordScore(result) {
  const scores = loadScores();
  const key = result.mode || 'classic';
  const prev = scores[key] || null;
  const entry = { total: result.total, stars: result.stars, elapsed: result.elapsed, moves: result.moves };
  const isNewBest = !prev || result.total > prev.total;
  if (isNewBest) {
    scores[key] = entry;
    saveScores(scores);
  }
  return { best: isNewBest ? entry : prev, isNewBest };
}

export function getBestScore(mode) {
  return loadScores()[mode] || null;
}
