import { MAX_UNDO_STEPS } from '../core/constants';
import { createTile, TILE_TYPES } from '../core/tileDefinitions';
import { recordEvent } from '../systems/achievements';
import { LEVELS, isUnlocked, loadProgress, recordLevelResult, saveProgress } from '../systems/levels';
import { isValidMode, ModeId } from '../systems/modes';
import { createScore, recordScore } from '../systems/score';
import { recordGameResult, recordGameStart } from '../systems/stats';
import { isRecord, readRecord, removeRecord, saveRecord } from '../systems/storage';
import { Session, Turn } from './Session';

const SAVE = 'mahjong-native-v1';

export function begin(mode: ModeId, level?: number) {
  if (level != null && !isUnlocked(loadProgress(), level)) throw new Error('关卡未解锁');
  const session = new Session(mode, level);
  recordGameStart();
  save(session);
  return session;
}

// 只保存牌型和实例编号，重载时由当前资源表重建牌面。
function pack({board, score, moves}: Turn) {
  return { score, moves, cells: board.grid.flat().map(t =>
    t ? t.instanceId * TILE_TYPES.length + t.tileTypeId : null) };
}

export function save(session: Session) {
  if (session.status !== 'playing' && session.status !== 'stuck') return;
  const { mode, level, elapsed, dailyDate, hints, undos, history, turn } = session;
  saveRecord(SAVE, { mode: mode.id, level: level?.id, elapsed, dailyDate, hints, undos,
    combo: session.combo, lastMatch: session.lastMatch, turn: pack(turn), history: history.map(pack) });
}

function counter(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('计数损坏');
  return value;
}

function unpack(data: unknown, session: Session): Turn {
  const { width, height } = session.board;
  if (!isRecord(data) || !Array.isArray(data.cells) || data.cells.length !== width * height
    || !isRecord(data.score)) throw new Error('存档不完整');
  const score = createScore();
  for (const key of Object.keys(score) as (keyof typeof score)[]) score[key] = counter(data.score[key]);
  const moves = counter(data.moves);
  const used = new Set<number>();
  const counts = TILE_TYPES.map(() => 0);
  const cells = data.cells.map((cell: unknown) => {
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

export function resume(): Session | null {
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

// 同一次结算可能在动画结束、切后台和重绘时被请求多次。
const settled = new WeakSet<Session>();

export function finish(session: Session) {
  if (session.status === 'playing' || session.status === 'stuck' || settled.has(session)) return;
  settled.add(session);
  removeRecord(SAVE);
  const result = session.result();
  const stats = recordGameResult(result);
  recordEvent({event: 'chain', maxChain: session.turn.score.maxChain}, stats);
  if (!result.won) return;
  recordScore(result);
  recordEvent({event: 'victory', ...result, isDaily: !!session.dailyDate, dailyDate: session.dailyDate}, stats);
  if (session.level) {
    const id = session.level.id;
    const progress = saveProgress(recordLevelResult(loadProgress(), id, result.stars));
    recordEvent({event: 'level', levelId: id, starsCount: result.stars,
      allLevelsDone: LEVELS.every(l => progress.stars[l.id] > 0)}, stats);
  }
}
