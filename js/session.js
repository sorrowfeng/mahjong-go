import { createBoardFromDeck, getTile } from './boardState.js';
import { MAX_SHUFFLE_RETRIES, MAX_UNDO_STEPS } from './constants.js';
import { checkVictory, eliminateTiles, findAllPairs, hasAnyPair, isDeadlock,
  reshuffleRemainingTiles, resolveChainElimination, resolveNewPairChain } from './gameLogic.js';
import { findHint } from './hintSystem.js';
import { applySlide, calcMaxSlide, collectDragGroup } from './movementLogic.js';
import { generateDeck, shuffleDeck } from './tileDefinitions.js';
import { getLevel } from './levels.js';
import { getMode, hashSeed, mulberry32, resolveRng } from './modes.js';
import { addWave, createScore, defaultStarThresholds, settleScore } from './score.js';
import { loadItems, saveItems, spendItem } from './items.js';

export function dimensions(level) {
  return level ? { width: level.cols, height: level.rows } : { width: 8, height: 17 };
}

function deal(level, rng) {
  const deck = generateDeck(level ?? {});
  const size = dimensions(level);
  for (let i = 0; i < MAX_SHUFFLE_RETRIES; i++) {
    const board = createBoardFromDeck(shuffleDeck(deck, rng), size);
    if (hasAnyPair(board)) return board;
  }
  return createBoardFromDeck(deck, size);
}

// 棋盘和计分一起提交。动画只消费本次操作的各波快照，不写回状态。
export class Session {
  constructor(mode = 'classic', levelId, date = new Date()) {
    this.level = levelId == null ? null : getLevel(levelId);
    if (levelId != null && !this.level) throw new Error('未知关卡');
    this.mode = getMode(this.level ? 'classic' : mode);
    this.limits = this.level ?? this.mode;
    const { rng, dailyDate } = resolveRng(this.mode, date);
    this.dailyDate = dailyDate;
    const board = deal(this.level, this.level ? mulberry32(hashSeed(this.level.seed)) : rng);
    this.turn = { board, score: createScore(), moves: 0 };
    this.history = [];
    this.elapsed = 0;
    this.hints = 0;
    this.undos = 0;
    this.stock = loadItems();
    this.status = 'playing';
    this.combo = 0;
    this.lastMatch = 0;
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

  advance(seconds) {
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

  spend(id) {
    const result = spendItem(this.stock, id);
    if (result.ok) this.stock = saveItems(result.stock);
    return result.ok;
  }

  needsCard(id) {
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

  tap(pos, hammer = false) {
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

  drag(pos, direction, delta) {
    if (this.status !== 'playing' || !Number.isInteger(delta) || !delta) return [];
    const group = collectDragGroup(this.board, pos.row, pos.col, direction, Math.sign(delta));
    if (!group.length) return [];
    const bounds = calcMaxSlide(this.board, group, direction);
    if (delta < -bounds.maxNegative || delta > bounds.maxPositive) return [];
    const moved = applySlide(this.board, group, direction, delta);
    return this.commit(resolveNewPairChain(this.board, moved));
  }

  remember() {
    this.history.push(this.turn);
    if (this.history.length > MAX_UNDO_STEPS) this.history.shift();
  }

  commit(waves) {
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
    this.turn = this.history.pop();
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