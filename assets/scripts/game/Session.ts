import { BoardState, Position, createBoardFromDeck, getTile } from '../core/boardState';
import { Direction, MAX_SHUFFLE_RETRIES, MAX_UNDO_STEPS } from '../core/constants';
import { Wave, checkVictory, eliminateTiles, findAllPairs, hasAnyPair, isDeadlock,
  reshuffleRemainingTiles, resolveChainElimination, resolveNewPairChain } from '../core/gameLogic';
import { findHint } from '../core/hintSystem';
import { applySlide, calcMaxSlide, collectDragGroup } from '../core/movementLogic';
import { generateDeck, shuffleDeck } from '../core/tileDefinitions';
import { Level, getLevel } from '../systems/levels';
import { ModeId, getMode, hashSeed, mulberry32, resolveRng } from '../systems/modes';
import { Score, addWave, createScore, defaultStarThresholds, settleScore } from '../systems/score';
import { ItemId, loadItems, saveItems, spendItem } from '../systems/items';

export interface Turn {
  board: BoardState;
  score: Score;
  moves: number;
}

export type Status = 'playing' | 'won' | 'timeout' | 'outOfMoves' | 'stuck';

export function dimensions(level: Level | null) {
  return level ? { width: level.cols, height: level.rows } : { width: 8, height: 17 };
}

function deal(level: Level | null, rng: () => number) {
  const deck = generateDeck(level ?? {});
  const size = dimensions(level);
  for (let i = 0; i < MAX_SHUFFLE_RETRIES; i++) {
    const board = createBoardFromDeck(shuffleDeck(deck, rng), size);
    if (hasAnyPair(board)) return board;
  }
  // 生成器按牌型分组，极端情况下仍保证第一步能消。
  return createBoardFromDeck(deck, size);
}

// 棋盘和计分一起提交。动画只消费本次操作的各波快照，不写回状态。
export class Session {
  readonly mode;
  readonly level;
  readonly limits;
  dailyDate: string | null;
  turn: Turn;
  history: Turn[] = [];
  elapsed = 0;
  hints = 0;
  undos = 0;
  stock = loadItems();
  status: Status = 'playing';
  combo = 0;
  lastMatch = 0;

  constructor(mode: ModeId = 'classic', levelId?: number, date = new Date()) {
    this.level = levelId == null ? null : getLevel(levelId);
    if (levelId != null && !this.level) throw new Error('未知关卡');
    this.mode = getMode(this.level ? 'classic' : mode);
    this.limits = this.level ?? this.mode;
    const { rng, dailyDate } = resolveRng(this.mode, date);
    this.dailyDate = dailyDate;
    const board = deal(this.level, this.level ? mulberry32(hashSeed(this.level.seed)) : rng);
    this.turn = { board, score: createScore(), moves: 0 };
  }

  get title() {
    return this.level ? '第 ' + this.level.id + ' 关 · ' + this.level.name : this.mode.name;
  }

  get board() { return this.turn.board; }
  get remainingSeconds() {
    const limit = this.mode.timeBudget;
    return limit == null ? null : Math.max(0, Math.ceil(limit - this.elapsed));
  }
  get remainingMoves() {
    const limit = this.limits.moveBudget;
    return limit == null ? null : limit - this.turn.moves;
  }

  advance(seconds: number) {
    if (this.status !== 'playing' || !Number.isFinite(seconds) || seconds <= 0) return;
    this.elapsed = Math.min(this.elapsed + seconds, this.mode.timeBudget ?? Infinity);
    if (this.remainingSeconds === 0) this.status = 'timeout';
  }

  evaluate() {
    if (checkVictory(this.board)) this.status = 'won';
    else if (this.remainingSeconds === 0) this.status = 'timeout';
    else if (this.remainingMoves === 0) this.status = 'outOfMoves';
    else this.status = isDeadlock(this.board) ? 'stuck' : 'playing';
  }

  private spend(id: ItemId) {
    const result = spendItem(this.stock, id);
    if (result.ok) this.stock = saveItems(result.stock);
    return result.ok;
  }

  needsCard(id: 'hint' | 'undo') {
    const limit = id === 'hint' ? this.limits.hintLimit : this.limits.undoLimit;
    return limit != null && (id === 'hint' ? this.hints : this.undos) >= limit;
  }

  hint(useCard = false) {
    if (this.status !== 'playing') return null;
    const pair = findAllPairs(this.board)[0];
    const hint = pair ? { group: [pair.a, pair.b], start: pair.a, direction: null, delta: 0 }
      : findHint(this.board);
    if (!hint || (this.needsCard('hint') && !(useCard && this.spend('hint')))) return null;
    this.hints++;
    return hint;
  }

  tap(pos: Position, hammer = false): Wave[] {
    if (this.status !== 'playing') return [];
    const tile = getTile(this.board, pos.row, pos.col);
    if (!tile) return [];
    const pair = findAllPairs(this.board).find(({ a, b }) => a.tile === tile || b.tile === tile);
    if (!pair || (hammer && !this.spend('hammer'))) return [];
    const stateAfter = eliminateTiles(this.board, [pair.a, pair.b]);
    const waves = [{ eliminated: [pair], stateAfter }];
    if (hammer) waves.push(...resolveChainElimination(stateAfter));
    return this.commit(waves);
  }

  drag(pos: Position, direction: Direction, delta: number): Wave[] {
    if (this.status !== 'playing' || !Number.isInteger(delta) || !delta) return [];
    const group = collectDragGroup(this.board, pos.row, pos.col, direction, Math.sign(delta));
    if (!group.length) return [];
    const bounds = calcMaxSlide(this.board, group, direction);
    if (delta < -bounds.maxNegative || delta > bounds.maxPositive) return [];
    const moved = applySlide(this.board, group, direction, delta);
    return this.commit(resolveNewPairChain(this.board, moved));
  }

  private remember() {
    this.history.push(this.turn);
    if (this.history.length > MAX_UNDO_STEPS) this.history.shift();
  }

  private commit(waves: Wave[]) {
    if (!waves.length) return [];
    this.remember();
    const count = waves.reduce((sum, wave) => sum + wave.eliminated.length, 0);
    this.combo = (this.elapsed - this.lastMatch <= 10 ? this.combo : 0) + count;
    this.lastMatch = this.elapsed;
    const score = waves.reduce((acc, wave, i) => addWave(acc, {
      pairs: wave.eliminated.length, chainIndex: i + 1, comboCount: this.combo,
    }), this.turn.score);
    this.turn = { board: waves[waves.length - 1].stateAfter, score, moves: this.turn.moves + 1 };
    this.evaluate();
    return waves;
  }

  undo(useCard = false) {
    if (!this.history.length || (this.status !== 'playing' && this.status !== 'stuck')) return false;
    if (this.needsCard('undo') && !(useCard && this.spend('undo'))) return false;
    this.turn = this.history.pop()!;
    this.undos++;
    this.combo = 0;
    this.evaluate();
    return true;
  }

  reshuffle() {
    if (this.status === 'playing') {
      if (!this.spend('reshuffle')) return false;
      this.remember();
    } else if (this.status !== 'stuck') return false;
    this.turn = { ...this.turn, board: reshuffleRemainingTiles(this.board) };
    this.evaluate();
    return true;
  }

  result() {
    const won = this.status === 'won';
    const summary = settleScore({
      acc: this.turn.score,
      moveRemaining: won ? this.remainingMoves : null,
      secondRemaining: won ? this.remainingSeconds : null,
      starThresholds: won ? this.level?.stars ?? defaultStarThresholds() : null,
    });
    return { ...summary, won, moves: this.turn.moves, hints: this.hints, undoUsed: this.undos,
      elapsed: Math.floor(this.elapsed), pairs: this.turn.score.pairs, maxCombo: this.turn.score.maxCombo,
      mode: this.level ? 'level-' + this.level.id : this.mode.id };
  }
}
