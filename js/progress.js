import { MAX_UNDO_STEPS } from './constants.js';
import { createTile, TILE_TYPES } from './tileDefinitions.js';
import { loadAchievements, recordEvent } from './achievements.js';
import { grantItems, saveItems } from './items.js';
import { LEVELS, isUnlocked, loadProgress, recordLevelResult, saveProgress } from './levels.js';
import { isValidMode } from './modes.js';
import { createScore, recordScore } from './score.js';
import { recordGameResult, recordGameStart } from './stats.js';
import { isRecord, readRecord, removeRecord, saveRecord } from './storage.js';
import { Session } from './session.js';

// 与桌面端 main 一致的存档键和校验规则。
export const SAVE = 'mahjong-native-v1';

export function begin(mode, level) {
  if (level != null && !isUnlocked(loadProgress(), level)) throw new Error('关卡未解锁');
  const session = new Session(mode, level);
  recordGameStart();
  save(session);
  return session;
}

function pack({ board, score, moves }) {
  return { score, moves, cells: board.grid.flat().map(t =>
    t ? t.instanceId * TILE_TYPES.length + t.tileTypeId : null) };
}

export function save(session) {
  if (session.status !== 'playing' && session.status !== 'stuck') return;
  const { mode, level, elapsed, dailyDate, hints, undos, history, turn } = session;
  saveRecord(SAVE, { mode: mode.id, level: level?.id, elapsed, dailyDate, hints, undos,
    combo: session.combo, lastMatch: session.lastMatch, turn: pack(turn), history: history.map(pack) });
}

function counter(value) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('计数损坏');
  return value;
}

function unpack(data, session) {
  const { width, height } = session.board;
  if (!isRecord(data) || !Array.isArray(data.cells) || data.cells.length !== width * height
    || !isRecord(data.score)) throw new Error('存档不完整');
  const score = createScore();
  for (const key of Object.keys(score)) score[key] = counter(data.score[key]);
  const moves = counter(data.moves);
  const used = new Set();
  const counts = TILE_TYPES.map(() => 0);
  const cells = data.cells.map(cell => {
    if (cell === null) return null;
    const code = counter(cell);
    const type = code % TILE_TYPES.length;
    const id = Math.floor(code / TILE_TYPES.length);
    if (used.has(id) || id >= width * height || (session.level && !session.level.tileTypeIds.includes(type)))
      throw new Error('无效牌');
    used.add(id);
    counts[type]++;
    return createTile(type, id);
  });
  if (!used.size || counts.some(n => n % 2 || n > (session.level?.copies ?? 4)) ||
      score.pairs * 2 + used.size !== width * height || moves > score.pairs ||
      moves >= (session.limits.moveBudget ?? Infinity)) throw new Error('牌数与进度不符');
  const grid = Array.from({ length: height }, (_, row) => cells.slice(row * width, (row + 1) * width));
  return { board: { width, height, grid }, score, moves };
}

export function resume() {
  const data = readRecord(SAVE);
  if (!isValidMode(data.mode) || !Array.isArray(data.history) || data.history.length > MAX_UNDO_STEPS)
    return null;
  try {
    const level = data.level == null ? undefined : counter(data.level);
    if (level != null && !isUnlocked(loadProgress(), level)) return null;
    const session = new Session(data.mode, level);
    if (typeof data.elapsed !== 'number' || !Number.isFinite(data.elapsed) || data.elapsed < 0) return null;
    if (data.mode === 'daily') {
      if (typeof data.dailyDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.dailyDate)) return null;
      session.dailyDate = data.dailyDate;
    }
    session.elapsed = data.elapsed;
    session.hints = counter(data.hints);
    session.undos = counter(data.undos);
    session.turn = unpack(data.turn, session);
    session.combo = counter(data.combo ?? 0);
    if (session.combo > session.turn.score.pairs) return null;
    if (session.combo) {
      if (typeof data.lastMatch !== 'number' || !(data.lastMatch >= 0 && data.lastMatch <= data.elapsed)) return null;
      session.lastMatch = data.lastMatch;
    }
    session.history = data.history.map(entry => unpack(entry, session));
    session.evaluate();
    return session.status === 'timeout' ? null : session;
  } catch { return null; }
}

const LEVEL_REWARDS = ['hint', 'undo', 'reshuffle', 'hammer'];
export const DAILY_REWARD = 'reshuffle';

export function levelReward(id) {
  return LEVEL_REWARDS[(id - 1) % LEVEL_REWARDS.length];
}

// 重绘结算界面时复用本局的首通信息，不重新写入分数、成就或库存。
const recaps = new WeakMap();

export function getRecap(session) {
  return recaps.get(session);
}

export function finish(session) {
  if (session.status === 'playing' || session.status === 'stuck' || recaps.has(session)) return;
  const recap = { isNewBest: false, achievements: [], reward: null };
  recaps.set(session, recap);
  const notify = achievement => recap.achievements.push(achievement.name);
  removeRecord(SAVE);
  const result = session.result();
  const stats = recordGameResult(result);
  recordEvent({ event: 'chain', maxChain: session.turn.score.maxChain }, stats, notify);
  if (!result.won) return;
  recap.isNewBest = recordScore(result).isNewBest;
  // 沿用既有的星级和每日连续通关记录。跨日续玩按开局日期算，重玩或回退日期不补发。
  const date = session.dailyDate;
  const previousDaily = date && loadAchievements().daily?.lastDate;
  recordEvent({ event: 'victory', ...result, isDaily: !!date, dailyDate: date }, stats, notify);
  if (session.level) {
    const id = session.level.id;
    const previous = loadProgress();
    const progress = saveProgress(recordLevelResult(previous, id, result.stars));
    if (!previous.stars[id] && progress.stars[id]) recap.reward = levelReward(id);
    recordEvent({ event: 'level', levelId: id, starsCount: result.stars,
      allLevelsDone: LEVELS.every(l => progress.stars[l.id] > 0) }, stats, notify);
  } else if (date && previousDaily !== date && loadAchievements().daily?.lastDate === date) {
    recap.reward = DAILY_REWARD;
  }
  if (recap.reward) {
    session.stock = saveItems(grantItems(session.stock, { [recap.reward]: 1 }));
  }
}