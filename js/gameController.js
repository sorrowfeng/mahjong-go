import { BOARD_COLS, BOARD_ROWS, GAME_STATE, MAX_UNDO_STEPS, MAX_SHUFFLE_RETRIES, recalcLayout, recalcTileSizeOnly, setBoardLayout, DIR } from './constants.js';
import { createBoardFromDeck, cloneState, countRemainingTiles } from './boardState.js';
import { findAllPairs, hasAnyPair, eliminateTiles, resolveNewPairChain, resolveChainElimination, checkVictory, isDeadlock, reshuffleRemainingTiles } from './gameLogic.js';
import { findHint } from './hintSystem.js';
import { renderBoard, diffRenderBoard, resetGroupTransform, getTileElement } from './renderer.js';
import { runDealAnimation, runEliminationSequence, animateSlide, animateRevert, animateHint, animateInvalidTile, clearHintAnimation } from './animationController.js';
import { SoundController } from './soundController.js';
import { formatTime, getElapsedSeconds, startTimer, stopTimer, resetTimer, pauseTimer, resumeTimer, startCountdown, getRemainingSeconds, stopCountdown } from './timer.js';
import { preloadTileImages } from './imagePreload.js';
import { TILE_TYPES, generateDeck, shuffleDeck } from './tileDefinitions.js';
import { applySlide } from './movementLogic.js';
import { hideTutorial } from './tutorial.js';
import { recordGameStart, recordGameResult } from './stats.js';
import { confetti } from './particles.js';
import { getMode, hasTimeBudget, hasMoveBudget, dailyRngForDate, dateSeed, mulberry32, hashSeed } from './modes.js';
import { createScore, addWave, settleScore, defaultStarThresholds, recordScore } from './score.js';
import { ITEM_META, loadItems, saveItems, spendItem, getCount } from './items.js';
import { LEVEL_COUNT, getLevel, loadProgress, saveProgress, recordLevelResult, levelStarThresholds } from './levels.js';
import { recordEvent } from './achievements.js';
import { announce } from './announcer.js';

// gameController.js — 游戏状态机（主协调器）

let gameState = GAME_STATE.IDLE;
let boardState = null;
let undoStack = [];
let gameGeneration = 0; // 每次新游戏自增，使旧 async 任务失效

// 统计数据
let moveCount = 0;  // 有效操作步数（拖动产生消除 + 点击消除）
let hintCount = 0;  // 使用提示次数

// 当前模式与计分/道具状态（P1 游戏性）
let currentMode = null;        // 当前模式对象（modes.js 里的定义）
let modeId = 'classic';        // 当前模式 id
let scoreAcc = null;           // 计分累计器（score.js createScore 产物）
let itemStock = null;          // 道具库存（items.js 加载）
let pendingHammer = false;     // 锤子待消除态：下一次点击任一可消除对即触发
let lastScoreGain = 0;         // 最近一次得分增量（供 UI 飘字/动画）
let undoUsedThisGame = 0;      // 本局已用撤销次数（模式 undoLimit 限制）
let currentLevel = null;       // 当前关卡（关卡模式时非 null，levels.js 定义）

// 最近一次结算的结果缓存：供存卡片/分享读取，避免从 DOM 文本反解
// （DOM 文本可能是剩余时间、含"（含奖励）"后缀等，解析不可靠）。
// 结构：{ elapsed(秒), moves, hints, score, stars, modeName, levelId, won }
let _lastResultInfo = null;
// 记录一次结算结果（胜利/超时/步数上限统一入口）
function _recordResultInfo({ elapsed, moves, hints, score, stars, won }) {
  _lastResultInfo = {
    elapsed: Math.max(0, Math.floor(elapsed || 0)),
    moves: moves || 0,
    hints: hints || 0,
    score: Number.isFinite(score) && score >= 0 ? score : null,
    stars: stars || 0,
    modeName: (currentMode && currentMode.name) || (modeId === 'classic' ? '经典模式' : modeId),
    levelId: currentLevel ? currentLevel.id : null,
    won: !!won,
  };
}
// 供存卡片/分享读取本局结算结果（未结算或新局未结算返回 null）
function getResultInfo() {
  return _lastResultInfo;
}

const COMBO_WINDOW_SECONDS = 10;
const TEACHING_LAYOUT = { width: 9, height: 5 };
const TEACHING_STEPS = [
  {
    action: 'click',
    label: '教学 1/5',
    text: '从高亮的一万开始。同行两张相同牌之间没有阻挡，点击任意一张即可消除。',
    clickPair: [
      { row: 2, col: 1 },
      { row: 2, col: 5 },
    ],
    highlights: [
      { row: 2, col: 1, role: 'target' },
      { row: 2, col: 5, role: 'target' },
    ],
  },
  {
    action: 'click',
    label: '教学 2/5',
    text: '这次看同一列。高亮的两张南中间是空的，点击其中一张即可消除。',
    clickPair: [
      { row: 1, col: 4 },
      { row: 4, col: 4 },
    ],
    highlights: [
      { row: 1, col: 4, role: 'target' },
      { row: 4, col: 4, role: 'target' },
    ],
  },
  {
    action: 'drag',
    label: '教学 3/5',
    text: '按住黄色七万向右拖，让它落到绿色七万下方。同列对齐后松手就会消除。',
    drag: {
      direction: DIR.HORIZONTAL,
      delta: 4,
      group: [
        { row: 3, col: 3 },
      ],
      pairAfter: [
        { row: 1, col: 7 },
        { row: 3, col: 7 },
      ],
    },
    highlights: [
      { row: 3, col: 3, role: 'target' },
      { row: 1, col: 7, role: 'anchor' },
    ],
  },
  {
    action: 'drag',
    label: '教学 4/5',
    text: '从左侧黄色三万开始向右拖，旁边的四筒会一起移动。让黄色四筒对齐绿色四筒。',
    drag: {
      direction: DIR.HORIZONTAL,
      delta: 4,
      group: [
        { row: 3, col: 1 },
        { row: 3, col: 2 },
      ],
      pairAfter: [
        { row: 1, col: 6 },
        { row: 3, col: 6 },
      ],
    },
    highlights: [
      { row: 3, col: 1, role: 'target' },
      { row: 3, col: 2, role: 'target' },
      { row: 1, col: 6, role: 'anchor' },
    ],
  },
  {
    action: 'click',
    label: '教学 5/5',
    text: '最后来一个更像实战的小局面。找到高亮的白板，点击任意一张完成教学。',
    clickPair: [
      { row: 2, col: 0 },
      { row: 2, col: 8 },
    ],
    highlights: [
      { row: 2, col: 0, role: 'target' },
      { row: 2, col: 8, role: 'target' },
    ],
  },
];
const TEACHING_COMPLETE = {
  label: '自由练习',
  text: '很好，规则已经走完了。剩下的牌都能按正常规则继续消除，试着把这盘清完。',
};

let isTeachingMode = false;
let teachingStepIndex = 0;
let teachingCompleted = false;
let comboCount = 0;
let lastComboAt = 0;

// 动画期间的"待执行点击"：玩家在消除动画尚未结束时点下的最后一击。
// 动画结束后立即补执行，让连续点击消除"跟手"，不吞操作。
// 只缓存最后一击（后按优先），避免动画结束后一次性回放过多历史点击。
let pendingClick = null;

// 供 dragController / main.js 依赖注入使用的只读访问器。
// 取代原先的 window._gameState / _gamePhase / _isTeachingMode 全局通信。
function getState() {
  return boardState;
}

function getPhase() {
  return gameState;
}

function isTeachingModeActive() {
  return isTeachingMode;
}

function getBoardEl() {
  return document.getElementById('board');
}

// P1 只读访问器（供 main.js 渲染模式/计分/道具 UI）
function getModeInfo() {
  return { modeId, mode: currentMode || null };
}

function getScoreInfo() {
  return {
    total: scoreAcc ? scoreAcc.total : 0,
    pairs: scoreAcc ? scoreAcc.pairs : 0,
    maxCombo: scoreAcc?.maxCombo ?? 0,
    maxChain: scoreAcc?.maxChain ?? 0,
    lastGain: lastScoreGain,
  };
}

function getItems() {
  return itemStock ? { ...itemStock } : {};
}

function isHammerPending() {
  return pendingHammer;
}

function getMoveRemaining() {
  if (!currentMode || !hasMoveBudget(currentMode)) return null;
  return Math.max(0, currentMode.moveBudget - moveCount);
}

function getLevelInfo() {
  return {
    level: currentLevel,
    isLevelMode: !!currentLevel,
  };
}

function createTeachingTile(typeId, instanceOffset) {
  const def = TILE_TYPES[typeId];
  return {
    instanceId: 10000 + instanceOffset,
    tileTypeId: def.id,
    type: def.type,
    value: def.value,
    label: def.label,
    topChar: def.topChar,
    bottomChar: def.bottomChar,
    image: def.image,
  };
}

function createTeachingState(tiles) {
  const grid = Array.from(
    { length: TEACHING_LAYOUT.height },
    () => Array(TEACHING_LAYOUT.width).fill(null)
  );

  for (const { row, col, typeId, instanceOffset } of tiles) {
    grid[row][col] = createTeachingTile(typeId, instanceOffset);
  }

  return {
    width: TEACHING_LAYOUT.width,
    height: TEACHING_LAYOUT.height,
    grid,
  };
}

function createTeachingBoard() {
  return createTeachingState([
    { row: 0, col: 0, typeId: 9, instanceOffset: 1 },
    { row: 0, col: 3, typeId: 18, instanceOffset: 2 },
    { row: 0, col: 7, typeId: 18, instanceOffset: 3 },
    { row: 1, col: 0, typeId: 9, instanceOffset: 4 },
    { row: 1, col: 2, typeId: 5, instanceOffset: 5 },
    { row: 1, col: 4, typeId: 28, instanceOffset: 6 },
    { row: 1, col: 5, typeId: 5, instanceOffset: 7 },
    { row: 1, col: 6, typeId: 21, instanceOffset: 8 },
    { row: 1, col: 7, typeId: 6, instanceOffset: 9 },
    { row: 1, col: 8, typeId: 30, instanceOffset: 10 },
    { row: 2, col: 0, typeId: 33, instanceOffset: 11 },
    { row: 2, col: 1, typeId: 0, instanceOffset: 12 },
    { row: 2, col: 5, typeId: 0, instanceOffset: 13 },
    { row: 2, col: 8, typeId: 33, instanceOffset: 14 },
    { row: 3, col: 0, typeId: 24, instanceOffset: 15 },
    { row: 3, col: 1, typeId: 2, instanceOffset: 16 },
    { row: 3, col: 2, typeId: 21, instanceOffset: 17 },
    { row: 3, col: 3, typeId: 6, instanceOffset: 18 },
    { row: 3, col: 8, typeId: 30, instanceOffset: 19 },
    { row: 4, col: 0, typeId: 24, instanceOffset: 20 },
    { row: 4, col: 1, typeId: 32, instanceOffset: 24 },
    { row: 4, col: 4, typeId: 28, instanceOffset: 21 },
    { row: 4, col: 5, typeId: 2, instanceOffset: 22 },
    { row: 4, col: 8, typeId: 32, instanceOffset: 23 },
  ]);
}

function setTeachingChrome(visible) {
  const panel = document.getElementById('teaching-panel');
  const gameArea = document.querySelector('.game-area');
  if (panel) panel.classList.toggle('hidden', !visible);
  if (gameArea) gameArea.classList.toggle('game-area--teaching', visible);
  document.body.classList.toggle('teaching-mode', visible);
}

function updateTeachingPanel(content) {
  const labelEl = document.getElementById('teaching-step-label');
  const textEl = document.getElementById('teaching-step-text');
  if (labelEl) labelEl.textContent = content.label;
  if (textEl) textEl.textContent = content.text;
}

function clearTeachingHighlights(boardEl) {
  if (!boardEl) return;
  boardEl
    .querySelectorAll('.tile--teaching-target, .tile--teaching-anchor')
    .forEach(el => {
      el.classList.remove('tile--teaching-target', 'tile--teaching-anchor');
    });
}

function showTeachingTargetHint(step = TEACHING_STEPS[teachingStepIndex]) {
  const boardEl = getBoardEl();
  if (!step || !boardState || !boardEl) return;

  clearHintAnimation(boardEl);
  clearTeachingHighlights(boardEl);

  const hintGroup = [];
  for (const mark of step.highlights || []) {
    const tile = boardState.grid[mark.row]?.[mark.col];
    if (!tile) continue;

    const el = getTileElement(tile.instanceId);
    if (!el) continue;

    el.classList.add(mark.role === 'anchor'
      ? 'tile--teaching-anchor'
      : 'tile--teaching-target');
    hintGroup.push({ row: mark.row, col: mark.col, tile });
  }

  if (hintGroup.length > 0) {
    const origin = step.drag?.group[0];
    const start = origin && hintGroup.find(mark => mark.row === origin.row && mark.col === origin.col);
    animateHint(hintGroup, start ? {...step.drag, start} : null);
  }
}

function refreshTeachingHighlights() {
  if (!isTeachingMode || teachingCompleted) return;
  showTeachingTargetHint();
}

function positionKey(pos) {
  return `${pos.row}:${pos.col}`;
}

function positionsMatch(actual, expected) {
  if (!actual || !expected || actual.length !== expected.length) return false;
  const expectedKeys = new Set(expected.map(positionKey));
  return actual.every(pos => expectedKeys.has(positionKey(pos)));
}

function pairMatchesPositions(pair, expected) {
  return positionsMatch([
    { row: pair.a.row, col: pair.a.col },
    { row: pair.b.row, col: pair.b.col },
  ], expected);
}

function isExpectedTeachingClick(pair) {
  if (!isTeachingMode || teachingCompleted) return true;

  const step = TEACHING_STEPS[teachingStepIndex];
  return step?.action === 'click'
    && pairMatchesPositions(pair, step.clickPair);
}

function isTeachingStepAvailable(step = TEACHING_STEPS[teachingStepIndex]) {
  if (!isTeachingMode || teachingCompleted || !step || !boardState) return false;

  if (step.action === 'click') {
    return findAllPairs(boardState).some(pair =>
      pairMatchesPositions(pair, step.clickPair)
    );
  }

  if (step.action === 'drag' && step.drag) {
    return [
      ...step.drag.group,
      ...(step.highlights || []),
    ].every(pos => Boolean(boardState.grid[pos.row]?.[pos.col]));
  }

  return false;
}

function getExpectedTeachingDragPair(group, direction, delta, waves) {
  if (!isTeachingMode || teachingCompleted) return null;

  const step = TEACHING_STEPS[teachingStepIndex];
  if (step?.action !== 'drag' || !step.drag) return null;
  if (direction !== step.drag.direction || delta !== step.drag.delta) return null;
  if (!positionsMatch(group.map(({ row, col }) => ({ row, col })), step.drag.group)) return null;

  for (const wave of waves) {
    const pair = wave.eliminated.find(p => pairMatchesPositions(p, step.drag.pairAfter));
    if (pair) return pair;
  }
  return null;
}

function waveForSinglePair(state, pair) {
  return {
    eliminated: [{ a: pair.a, b: pair.b }],
    stateAfter: eliminateTiles(state, [
      { row: pair.a.row, col: pair.a.col },
      { row: pair.b.row, col: pair.b.col },
    ]),
  };
}

function hideTeachingPanel() {
  clearTeachingHighlights(getBoardEl());
  setTeachingChrome(false);
  teachingCompleted = false;
}

function prepareTeachingLayout() {
  setBoardLayout(TEACHING_LAYOUT.width, TEACHING_LAYOUT.height);
  recalcTileSizeOnly(TEACHING_LAYOUT.width, TEACHING_LAYOUT.height);
}

function loadTeachingStep() {
  const step = TEACHING_STEPS[teachingStepIndex];
  clearHintAnimation(getBoardEl());
  clearTeachingHighlights(getBoardEl());
  updateTeachingPanel(step);
  showTeachingTargetHint(step);
  updateUI();
}

function loadNextAvailableTeachingStep() {
  while (teachingStepIndex < TEACHING_STEPS.length && !isTeachingStepAvailable()) {
    teachingStepIndex++;
  }

  if (teachingStepIndex >= TEACHING_STEPS.length) {
    completeTeachingLevel();
    return true;
  }

  loadTeachingStep();
  return true;
}

function completeTeachingLevel() {
  teachingCompleted = true;
  clearHintAnimation(getBoardEl());
  clearTeachingHighlights(getBoardEl());
  updateTeachingPanel(TEACHING_COMPLETE);
  const panel = document.getElementById('teaching-panel');
  if (panel) panel.classList.add('hidden');
  SoundController.playVictory();
  updateUI();
}

function advanceTeachingAfterAction(action, matchedExpectedStep = true) {
  if (!isTeachingMode || teachingCompleted || !matchedExpectedStep) return false;

  const step = TEACHING_STEPS[teachingStepIndex];
  if (!step || step.action !== action) return false;

  teachingStepIndex++;
  if (teachingStepIndex >= TEACHING_STEPS.length) {
    completeTeachingLevel();
  } else {
    loadNextAvailableTeachingStep();
  }
  return true;
}

function refreshTeachingAfterFreeAction() {
  if (!isTeachingMode || teachingCompleted) return false;
  return loadNextAvailableTeachingStep();
}

function leaveTeachingMode() {
  isTeachingMode = false;
  teachingStepIndex = 0;
  hideTeachingPanel();
}

function resetCombo() {
  comboCount = 0;
  lastComboAt = 0;
}

function elapsedSeconds() {
  return hasTimeBudget(currentMode)
    ? Math.max(0, currentMode.timeBudget - getRemainingSeconds())
    : getElapsedSeconds();
}

// 点击、拖动、锤子共用同一次提交，动画只展示已提交的结果。
function commitMove(waves) {
  if (!isTeachingMode) pushUndo(boardState);
  moveCount++;
  const now = elapsedSeconds();
  const gain = waves.reduce((n, wave) => n + wave.eliminated.length, 0);
  comboCount = (now - lastComboAt <= COMBO_WINDOW_SECONDS ? comboCount : 0) + gain;
  lastComboAt = now;
  const previous = scoreAcc.total;
  waves.forEach((wave, i) => {
    scoreAcc = addWave(scoreAcc, {
      pairs: wave.eliminated.length, chainIndex: i + 1, comboCount,
    });
  });
  lastScoreGain = scoreAcc.total - previous;
  boardState = waves[waves.length - 1].stateAfter;
  // 最后一对在时限内提交就算通关，结算不扣除播放动画的时间。
  if (checkVictory(boardState)) pauseTimer();
  else if (getMoveRemaining() !== 0) persistSave();
  return { count: comboCount, gain, windowMs: COMBO_WINDOW_SECONDS * 1000 };
}

function dealBoard(level) {
  const deck = generateDeck(level || {});
  const daily = currentMode.seedType === 'daily';
  const rng = level ? mulberry32(hashSeed(level.seed))
    : daily ? dailyRngForDate(currentMode.dailyDate) : Math.random;
  const size = level ? {width: level.cols, height: level.rows}
    : daily ? {width: 8, height: 17} : {};
  let state;
  for (let i = 0; i < MAX_SHUFFLE_RETRIES; i++) {
    const candidate = createBoardFromDeck(shuffleDeck(deck, rng), size);
    if (hasAnyPair(candidate)) { state = candidate; break; }
  }
  // 原始牌堆按牌型排列，连续随机失败时也能保证首步直消。
  if (!state) state = createBoardFromDeck(deck, size);
  if (daily) {
    // 每日题和桌面版共用 8×17 的发牌顺序，横屏时转置显示。
    if (BOARD_COLS > BOARD_ROWS) {
      const grid = state.grid[0].map((_, col) => state.grid.map(row => row[col]));
      state = {grid, width: 17, height: 8};
    }
    setBoardLayout(state.width, state.height);
    recalcTileSizeOnly(state.width, state.height);
  }
  return state;
}

function configureMode(mode, levelId, dailyDate) {
  currentLevel = getLevel(levelId);
  currentMode = {...getMode(currentLevel ? 'classic' : mode)};
  modeId = currentMode.id;
  if (currentLevel) {
    const { moveBudget, hintLimit, undoLimit } = currentLevel;
    Object.assign(currentMode, {moveBudget, hintLimit, undoLimit, scoring: true, isLevel: true});
    modeId = 'level';
  } else if (modeId === 'daily') {
    currentMode.dailyDate = dailyDate || dateSeed();
  }
}

async function initNewGame(options = {}) {
  gameGeneration++;
  const myGeneration = gameGeneration;

  leaveTeachingMode();
  clearSave();
  undoStack = [];
  moveCount = 0;
  hintCount = 0;
  resetCombo();
  pendingClick = null; // 新一局清空待执行点击

  configureMode(options.mode, options.level);
  scoreAcc = createScore();
  lastScoreGain = 0;
  pendingHammer = false;
  undoUsedThisGame = 0;
  itemStock = loadItems();
  _lastResultInfo = null; // 新局清空上一局结算结果（存卡片数据源）

  resetTimer();
  recordGameStart(); // 跨局统计：正式局开局 +1（教学模式不走这里）
  // 隐藏旋转提示（如有）
  const rotateHint = document.getElementById('rotate-hint');
  if (rotateHint) rotateHint.classList.add('hidden');
  gameState = GAME_STATE.ANIMATING;

  if (currentLevel) {
    // 关卡模式：固定布局 + 种子化棋盘（不走视口自适应 recalcLayout）
    setBoardLayout(currentLevel.cols, currentLevel.rows);
    recalcTileSizeOnly(currentLevel.cols, currentLevel.rows);
  } else {
    // 根据当前视口重算牌尺寸
    recalcLayout();
  }

  SoundController.playNewGame();

  boardState = dealBoard(currentLevel);
  renderBoard(boardState, getBoardEl());
  updateUI();

  // 先预加载本局用到的牌图（弱网下发牌动画不再跑在图片前面），再发牌
  await preloadTileImages(boardState);
  if (gameGeneration !== myGeneration) return;

  // 发牌动画：背面朝上，从底行到顶行逐行翻起
  await runDealAnimation(getBoardEl(), boardState.height);

  if (gameGeneration === myGeneration) {
    gameState = GAME_STATE.IDLE;
    if (hasTimeBudget(currentMode)) {
      // 限时模式：倒计时，归零时结束并结算
      startCountdown(currentMode.timeBudget, () => {
        if (gameGeneration === myGeneration) {
          finishTimedOut();
        }
      });
    } else {
      startTimer();
    }
    updateUI();
    persistSave();
  }
}

async function startTeachingLevel() {
  gameGeneration++;
  const myGeneration = gameGeneration;

  hideTutorial();
  hideVictoryScreen();
  hideReshuffleConfirm();
  clearHintAnimation(getBoardEl());

  isTeachingMode = true;
  configureMode('classic');
  scoreAcc = createScore();
  pendingHammer = false;
  _lastResultInfo = null;
  teachingStepIndex = 0;
  teachingCompleted = false;
  setTeachingChrome(true);
  updateTeachingPanel(TEACHING_STEPS[0]);

  undoStack = [];
  moveCount = 0;
  hintCount = 0;
  resetCombo();
  pendingClick = null;
  resetTimer();
  gameState = GAME_STATE.ANIMATING;

  prepareTeachingLayout();
  boardState = createTeachingBoard();
  renderBoard(boardState, getBoardEl());
  updateUI();
  SoundController.playNewGame();

  await runDealAnimation(getBoardEl(), boardState.height);

  if (gameGeneration === myGeneration) {
    showTeachingTargetHint(TEACHING_STEPS[0]);
    gameState = GAME_STATE.IDLE;
    startTimer();
  }
}

// 处理拖拽结束事件（由 dragController 调用）
async function handleDragEnd({ group, direction, delta }) {
  // 动画期间不接受操作，重置可能残留的 transform
  if (gameState !== GAME_STATE.IDLE) {
    resetGroupTransform(group);
    return;
  }
  if (delta === 0) {
    const myGeneration = gameGeneration;
    clearHintAnimation(getBoardEl());
    pendingClick = null; // 无效拖拽回弹，丢弃动画期间缓存的点击
    gameState = GAME_STATE.ANIMATING;
    SoundController.playInvalidMove();
    try {
      await animateRevert(group);
    } finally {
      if (gameGeneration === myGeneration) {
        gameState = GAME_STATE.IDLE;
        updateUI();
        if (isTeachingMode && !teachingCompleted) {
          showTeachingTargetHint();
        }
      }
    }
    return;
  }

  const myGeneration = gameGeneration; // 捕获当前局代号

  clearHintAnimation(getBoardEl());

  const proposedState = applySlide(boardState, group, direction, delta);
  // 只连锁消除移动后"新产生"的配对，不自动消除存量配对
  const waves = resolveNewPairChain(boardState, proposedState);
  const expectedPair = getExpectedTeachingDragPair(group, direction, delta, waves);
  const selected = expectedPair ? [waveForSinglePair(proposedState, expectedPair)] : waves;
  pendingClick = null;
  gameState = GAME_STATE.ANIMATING;
  try {
    if (selected.length) {
      cancelHammer();
      const combo = commitMove(selected);
      SoundController.playSlideSuccess();
      await animateSlide(group, direction, delta);
      if (gameGeneration !== myGeneration) return;
      await runEliminationSequence(selected, () => gameGeneration === myGeneration, combo);
    } else {
      SoundController.playInvalidMove();
      await animateRevert(group);
    }
  } finally {
    if (gameGeneration === myGeneration) {
      gameState = GAME_STATE.IDLE;
      updateUI();
      if (!selected.length && isTeachingMode && !teachingCompleted) showTeachingTargetHint();
    }
  }
  if (gameGeneration === myGeneration && selected.length) {
    return afterMove('drag', !!expectedPair);
  }
}

// 先判定本步是否已结算，避免动画期间排队的一击越过步数上限。
function afterMove(action, matchedStep) {
  const pending = pendingClick;
  pendingClick = null;
  if (advanceTeachingAfterAction(action, matchedStep)) return;
  if (checkVictory(boardState)) return showVictory();
  if (getMoveRemaining() === 0) return finishMoveLimit();
  if (refreshTeachingAfterFreeAction()) return;
  if (isDeadlock(boardState)) return showDeadlock();
  if (pending) return handleTileClick(pending);
}

// 处理点击消除（用户点击有配对的牌时调用）
async function handleTileClick({ row, col }) {
  // 动画期间：缓存这一击，动画结束后立即补执行（"跟手"，不吞操作）。
  // 只保留最后一击；若此前已有排队点击则被覆盖（后按优先）。
  if (gameState !== GAME_STATE.IDLE) {
    if (gameState === GAME_STATE.ANIMATING) pendingClick = { row, col };
    return;
  }

  if (!boardState?.grid[row]?.[col]) return;
  const myGeneration = gameGeneration;

  clearHintAnimation(getBoardEl());

  // 查找点击牌所参与的直接可消除配对
  const allPairs = findAllPairs(boardState);
  const pair = allPairs.find(({ a, b }) =>
    (a.row === row && a.col === col) || (b.row === row && b.col === col)
  );

  if (!pair) {
    SoundController.playInvalidMove();
    animateInvalidTile(boardState.grid[row][col]);
    return;
  }

  const hammer = pendingHammer;
  if (hammer && !consumeItem('hammer')) return;
  cancelHammer();
  const matchedStep = isExpectedTeachingClick(pair);
  const first = waveForSinglePair(boardState, pair);
  const waves = hammer ? [first, ...resolveChainElimination(first.stateAfter)] : [first];
  const combo = commitMove(waves);
  if (hammer) SoundController.playSlideSuccess();
  else SoundController.playTileClick();
  gameState = GAME_STATE.ANIMATING;
  try {
    await runEliminationSequence(waves, () => gameGeneration === myGeneration, combo);
  } finally {
    if (gameGeneration === myGeneration) {
      gameState = GAME_STATE.IDLE;
      updateUI();
    }
  }
  if (gameGeneration === myGeneration) return afterMove('click', matchedStep);
}

// 工具栏按钮只用免费次数。玩家明确选用道具时才允许扣卡。
function needsCard(id) {
  const limit = id === 'hint' ? currentMode?.hintLimit : currentMode?.undoLimit;
  return Number.isFinite(limit) && (id === 'hint' ? hintCount : undoUsedThisGame) >= limit;
}

function consumeItem(id) {
  const spent = spendItem(itemStock, id);
  if (!spent.ok) {
    showToast(ITEM_META[id].name + '已用完');
    return false;
  }
  itemStock = saveItems(spent.stock);
  updateItemBar();
  return true;
}

function allowAid(id, useCard) {
  if (!needsCard(id)) return true;
  if (useCard === true) return consumeItem(id);
  const name = ITEM_META[id].name;
  showToast('免费' + name + '已用完，可在道具栏使用' + name + '卡');
  return false;
}

function handleHint(useCard = false) {
  if (gameState !== GAME_STATE.IDLE || !boardState) return false;
  cancelHammer();
  if (isTeachingMode && !teachingCompleted) {
    showTeachingTargetHint();
    return true;
  }
  const pair = findAllPairs(boardState)[0];
  const hint = pair ? null : findHint(boardState);
  if (!pair && !hint) {
    showDeadlock();
    return false;
  }
  if (!allowAid('hint', useCard)) return false;
  clearHintAnimation(getBoardEl());
  hintCount++;
  if (pair) {
    animateHint([pair.a, pair.b]);
    announce('点击高亮的' + pair.a.tile.label + '消除一对');
  } else {
    const text = animateHint(hint.group, hint);
    announce('从' + hint.start.tile.label + '开始，' + text);
  }
  updateUI();
  persistSave();
  return true;
}

function handleUndo(useCard = false) {
  if (gameState !== GAME_STATE.IDLE || isTeachingMode || !boardState) return false;
  cancelHammer();
  if (!undoStack.length) {
    showToast('暂无可撤销步骤');
    return false;
  }
  if (!allowAid('undo', useCard)) return false;
  clearHintAnimation(getBoardEl());
  resetCombo();
  const before = boardState;
  const prev = undoStack.pop();
  boardState = prev.state;
  moveCount = prev.moveCount;
  scoreAcc = prev.scoreAcc;
  lastScoreGain = 0;
  undoUsedThisGame++;
  diffRenderBoard(before, boardState, getBoardEl());
  updateUI();
  persistSave();
  if (isDeadlock(boardState)) showDeadlock();
  return true;
}

function showToast(msg) {
  const el = document.getElementById('toast-msg');
  if (!el) return;
  el.textContent = msg;
  flashElement(el, 2200);
}

function useItem(id) {
  if (gameState !== GAME_STATE.IDLE || !boardState || isTeachingMode) return false;
  if (id === 'hint') return handleHint(true);
  if (id === 'undo') return handleUndo(true);
  if (id === 'reshuffle') return reshuffle();
  if (id !== 'hammer') return false;
  if (pendingHammer) {
    cancelHammer();
    showToast('已取消锤子');
    return true;
  }
  if (!getCount(itemStock, id) || !hasAnyPair(boardState)) {
    showToast(!getCount(itemStock, id) ? '锤子已用完' : '请先移动牌');
    return false;
  }
  clearHintAnimation(getBoardEl());
  pendingHammer = true;
  updateItemBar();
  showToast('点击可消除的一对牌，或再点锤子取消');
  return true;
}

function cancelHammer() {
  if (!pendingHammer) return;
  pendingHammer = false;
  updateItemBar();
}

function updateItemBar() {
  if (!itemStock) return;
  for (const button of document.querySelectorAll('#item-bar [data-item]')) {
    const id = button.dataset.item;
    const count = getCount(itemStock, id);
    button.querySelector('.item-btn__count').textContent = String(count);
    button.disabled = isTeachingMode;
    if (id === 'hammer') {
      button.setAttribute('aria-pressed', String(pendingHammer));
      button.title = pendingHammer ? '取消锤子' : '锤子';
    }
  }
}

// 关闭所有可能盖住棋盘的覆盖层。
// 快捷键/按钮可以在遮罩打开时程序化触发新游戏，若不统一兜底关闭，
// 新一局会被 z-index 2000 的遮罩盖住，界面直接锁死。
function closeAllOverlays() {
  hideReshuffleConfirm(); // 内部会 resumeTimer
  hideTutorial();         // 内部会 resumeTimer
  hideVictoryScreen();
  hideResumeConfirm();
  cancelHammer();
}

// 新游戏
function handleNewGame() {
  clearHintAnimation(getBoardEl());
  closeAllOverlays();
  leaveTeachingMode();
  initNewGame();
}

function exitTeachingLevel() {
  if (!isTeachingMode) return;
  clearHintAnimation(getBoardEl());
  closeAllOverlays();
  leaveTeachingMode();
  initNewGame();
}

// ── 存档（localStorage）──────────────────────────────────────────────
// 棋盘快照 + 步数 + 用时。刷新/关闭页面后可"继续上一局"。
// 教学模式与胜利状态不存档。

const SAVE_KEY = 'mahjong-save-v2';
const LEGACY_SAVE_KEY = 'mahjong-save-v1';
const BEST_KEY = 'mahjong-best-v1';

// 旧版仍能读取顶层棋盘。历史只存实例号和牌型，避免每步重复写入图片路径。
function packTurn({state, moveCount, scoreAcc}) {
  const cells = state.grid.flat().map(t => t ? t.instanceId * TILE_TYPES.length + t.tileTypeId : null);
  return {cells, moveCount, scoreAcc};
}

function counter(n) {
  return Number.isSafeInteger(n) && n >= 0;
}

function validScore(score) {
  return score && Object.keys(createScore()).every(key => counter(score[key]));
}

function unpackHistory({history, width, height}) {
  if (!Array.isArray(history) || history.length > MAX_UNDO_STEPS) return [];
  const turns = [];
  for (const turn of history) {
    if (!turn || !counter(turn.moveCount) || !validScore(turn.scoreAcc) ||
        !Array.isArray(turn.cells) || turn.cells.length !== width * height) return [];
    const ids = new Set();
    const deck = [];
    for (const code of turn.cells) {
      if (code === null) { deck.push(null); continue; }
      if (!counter(code)) return [];
      const instanceId = Math.floor(code / TILE_TYPES.length);
      if (ids.has(instanceId)) return [];
      ids.add(instanceId);
      const tileTypeId = code % TILE_TYPES.length;
      const {id, ...face} = TILE_TYPES[tileTypeId];
      deck.push({...face, tileTypeId, instanceId});
    }
    if (!ids.size) return [];
    const state = createBoardFromDeck(deck, {width, height});
    turns.push({state, moveCount: turn.moveCount, scoreAcc: turn.scoreAcc});
  }
  return turns;
}

function buildSnapshot() {
  const elapsed = elapsedSeconds();
  return {
    version: 2,
    width: boardState.width,
    height: boardState.height,
    grid: boardState.grid,
    moveCount,
    hintCount,
    elapsed,
    modeId,
    levelId: currentLevel ? currentLevel.id : null,
    scoreAcc,
    undoUsedThisGame,
    maxChainThisGame: scoreAcc.maxChain,
    history: undoStack.map(packTurn),
    comboCount,
    lastComboAt,
    dailyDate: currentMode.dailyDate,
    savedAt: Date.now(),
  };
}

function persistSave() {
  if (!boardState || isTeachingMode) return;
  if (gameState === GAME_STATE.VICTORY || checkVictory(boardState) || getMoveRemaining() === 0) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(buildSnapshot()));
    localStorage.removeItem(LEGACY_SAVE_KEY);
  } catch (e) { /* 隐私模式或存储不可用 */ }
}

function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(LEGACY_SAVE_KEY);
  } catch (e) { /* ignore */ }
}

function loadSaveSnapshot() {
  try {
    const raw = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem(LEGACY_SAVE_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    if (!snap) return null;
    if (snap.version !== 2 && snap.version !== 1) return null;
    if (!counter(snap.width) || !counter(snap.height) || !snap.width || !snap.height) return null;
    if (snap.width * snap.height > 170) return null;
    if (![snap.moveCount, snap.hintCount, snap.elapsed, snap.undoUsedThisGame].every(n => n == null || counter(n))) return null;
    if (snap.levelId != null && !getLevel(snap.levelId)) return null;
    if (!Array.isArray(snap.grid) || snap.grid.length !== snap.height) return null;
    const ids = new Set();
    for (const row of snap.grid) {
      if (!Array.isArray(row) || row.length !== snap.width) return null;
      for (const tile of row) {
        if (tile === null) continue;
        if (!counter(tile.instanceId) || ids.has(tile.instanceId) ||
            !counter(tile.tileTypeId) || !TILE_TYPES[tile.tileTypeId]) return null;
        ids.add(tile.instanceId);
      }
    }
    return ids.size ? snap : null;
  } catch (e) {
    return null;
  }
}

// 从存档快照恢复棋盘与计数（不含计时器 —— 由调用方 startTimerFromElapsed 接管）
function restoreFromSnapshot(snap) {
  gameGeneration++; // 使仍在飞行中的旧 async 任务全部失效
  resetTimer();
  leaveTeachingMode();
  closeAllOverlays();

  setBoardLayout(snap.width, snap.height);
  recalcTileSizeOnly(snap.width, snap.height);

  configureMode(snap.modeId, snap.levelId, snap.dailyDate ||
    (Number.isFinite(snap.savedAt) ? dateSeed(new Date(snap.savedAt)) : null));
  scoreAcc = validScore(snap.scoreAcc) ? snap.scoreAcc : createScore();
  lastScoreGain = 0;
  undoUsedThisGame = snap.undoUsedThisGame || 0;
  pendingHammer = false;
  _lastResultInfo = null; // 恢复存档进入对局中，清空可能的结算残留
  itemStock = loadItems();

  boardState = { grid: snap.grid, width: snap.width, height: snap.height };
  moveCount = snap.moveCount || 0;
  hintCount = snap.hintCount || 0;
  undoStack = unpackHistory(snap);
  resetCombo();
  if (counter(snap.comboCount) && snap.comboCount <= scoreAcc.pairs &&
      counter(snap.lastComboAt) && snap.lastComboAt <= snap.elapsed) {
    comboCount = snap.comboCount;
    lastComboAt = snap.lastComboAt;
  }
  pendingClick = null; // 恢复局面后清空待执行点击
  gameState = GAME_STATE.IDLE;

  renderBoard(boardState, getBoardEl());
  updateUI();
}

// 记录/更新最佳成绩（最短用时、最少步数、局数）
function recordBest(elapsedSecs, moves) {
  try {
    const prev = JSON.parse(localStorage.getItem(BEST_KEY) || 'null') || {};
    const best = {
      bestTime: Math.min(prev.bestTime == null ? Infinity : prev.bestTime, elapsedSecs),
      bestMoves: Math.min(prev.bestMoves == null ? Infinity : prev.bestMoves, moves),
      games: (prev.games || 0) + 1,
    };
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
    return best;
  } catch (e) {
    return null;
  }
}

// 撤销栈管理
function pushUndo(state) {
  undoStack.push({
    state: cloneState(state),
    moveCount,
    scoreAcc,
  });
  if (undoStack.length > MAX_UNDO_STEPS) {
    undoStack.shift();
  }
}

// UI 状态更新
function updateUI() {
  updateItemBar();
  for (const id of ['hint', 'undo']) {
    const button = document.getElementById('btn-' + id);
    if (button) button.textContent = ITEM_META[id].name + (needsCard(id) ? '卡' : '');
  }
  const undoBtn = document.getElementById('btn-undo');
  if (undoBtn) {
    undoBtn.disabled = isTeachingMode || undoStack.length === 0;
  }

  if (!boardState) return;

  const remaining = countRemainingTiles(boardState);
  setCounterText('tile-count', remaining);

  // 步数：步数模式显示"剩余步数"，其余显示已用步数
  const moveRemaining = getMoveRemaining();
  const moveLabel = document.getElementById('move-count');
  if (moveLabel) {
    const text = moveRemaining != null ? `${moveRemaining}（剩）` : String(moveCount);
    if (moveLabel.textContent !== text) {
      moveLabel.textContent = text;
      moveLabel.classList.remove('stat-pop');
      void moveLabel.offsetWidth;
      moveLabel.classList.add('stat-pop');
    }
  }

  setCounterText('hint-count', hintCount);

  // 得分显示（计分模式）
  const scoreEl = document.getElementById('score-count');
  if (scoreEl) {
    const total = scoreAcc ? scoreAcc.total : 0;
    scoreEl.textContent = String(total);
  }

  // 模式按钮文案
  const modeBtn = document.getElementById('btn-mode');
  if (modeBtn && currentMode) {
    modeBtn.textContent = currentLevel ? '第 ' + currentLevel.id + ' 关' : currentMode.name;
  }
}

function setCounterText(id, value) {
  const el = document.getElementById(id);
  if (!el) return;

  const nextText = String(value);
  if (el.textContent === nextText) return;

  el.textContent = nextText;
  el.classList.remove('stat-pop');
  void el.offsetWidth;
  el.classList.add('stat-pop');
}

// 统一停止本局计时：正计时返回已用秒，倒计时返回剩余秒（限时模式结算用）
let _lastCountdownRemaining = 0; // 停止倒计时时缓存剩余秒（供结算读取）
function stopGameTimer() {
  if (hasTimeBudget(currentMode)) {
    const remaining = stopCountdown();
    _lastCountdownRemaining = remaining;
    // 已用秒 = 总预算 - 剩余
    return Math.max(0, currentMode.timeBudget - remaining);
  }
  return stopTimer();
}

// 计算本局计分结算（供胜利/超时/步数上限统一调用）
function computeSettlement(won = true) {
  if (!scoreAcc || !currentMode || !currentMode.scoring) {
    return null;
  }
  // 关卡模式用关卡星级门槛；其余模式用默认比例门槛
  const thresholds = currentLevel
    ? levelStarThresholds(currentLevel, idealScoreForLevel())
    : defaultStarThresholds();
  const moveRemaining = hasMoveBudget(currentMode)
    ? Math.max(0, currentMode.moveBudget - moveCount)
    : null;
  const secondRemaining = hasTimeBudget(currentMode)
    ? Math.max(0, _lastCountdownRemaining)
    : null;
  return settleScore({
    acc: scoreAcc,
    moveRemaining: won ? moveRemaining : null,
    secondRemaining: won ? secondRemaining : null,
    starThresholds: won ? thresholds : null,
  });
}

// 关卡的"理想满分"估算：满盘每对 100 + 步数奖励近似
function idealScoreForLevel() {
  if (!currentLevel || !boardState) return 0;
  const pairCount = (currentLevel.cols * currentLevel.rows) / 2;
  return pairCount * 100 + (currentLevel.moveBudget != null ? currentLevel.moveBudget * 10 : 0);
}

// 结算展示辅助：填充胜利界面的分数与星级行
function renderSettlementIntoVictory(settlement, mode) {
  if (!settlement || !mode) {
    for (const id of ['victory-score-display', 'victory-stars-display']) {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    }
    return;
  }
  const scoreEl = document.getElementById('victory-score-display');
  if (scoreEl) {
    const bonus = settlement.breakdown.steps + settlement.breakdown.time;
    const bonusText = bonus > 0 ? `（含奖励 +${bonus}）` : '';
    scoreEl.textContent = `得分：${settlement.total}${bonusText}`;
  }
  const starsEl = document.getElementById('victory-stars-display');
  if (starsEl) {
    starsEl.textContent = '★'.repeat(settlement.stars) + '☆'.repeat(3 - settlement.stars);
    starsEl.dataset.stars = String(settlement.stars);
  }
}

// 结束后使旧动画回调失效，胜利与失败都只结算一次。
function finishRound(won, title, subtitle) {
  if (!boardState || gameState === GAME_STATE.VICTORY) return;
  gameState = GAME_STATE.VICTORY;
  gameGeneration++;
  pendingClick = null;
  cancelHammer();
  clearHintAnimation(getBoardEl());
  const elapsed = stopGameTimer();
  if (isTeachingMode) {
    showResultScreen({title: '教学完成', subtitle: '已清空教学棋盘', elapsed, settlement: null, mode: currentMode});
    return;
  }
  const settlement = computeSettlement(won);
  const result = {
    won, elapsed, moves: moveCount, hints: hintCount, score: settlement?.total ?? null,
    stars: settlement?.stars ?? 0, pairs: scoreAcc.pairs, maxCombo: scoreAcc.maxCombo,
  };
  clearSave();
  _recordResultInfo(result);
  recordGameResult(result);
  _triggerAchievements({event: 'chain', maxChain: scoreAcc.maxChain});
  showResultScreen({
    title, subtitle, elapsed, remaining: !won && hasTimeBudget(currentMode) ? 0 : null,
    settlement, mode: currentMode,
  });
  announce(title + '，' + subtitle);
  if (!won) return;

  SoundController.playVictory();
  const best = recordBest(elapsed, moveCount);
  if (settlement) {
    const mode = currentLevel ? 'level-' + currentLevel.id : modeId;
    recordScore({...result, mode, total: settlement.total});
    if (currentLevel && settlement.stars > 0) {
      saveProgress(recordLevelResult(loadProgress(), currentLevel.id, settlement.stars));
    }
  }
  _triggerAchievements({
    event: 'victory', ...result, mode: modeId, isLevel: !!currentLevel,
    undoUsed: undoUsedThisGame, isDaily: modeId === 'daily', dailyDate: currentMode.dailyDate,
  });
  confetti();
  const bestEl = document.getElementById('victory-best-display');
  if (bestEl && best) {
    bestEl.textContent = '最佳 ' + formatTime(best.bestTime) + ' · 最少 ' + best.bestMoves + ' 步 · 第 ' + best.games + ' 局';
  }
}

function finishTimedOut() {
  if (hasTimeBudget(currentMode)) finishRound(false, '时间到', '未能在限时内清盘');
}

function finishMoveLimit() {
  finishRound(false, '步数用尽', '已达 ' + currentMode.moveBudget + ' 步上限');
}

function showVictory() {
  finishRound(true, '恭喜通关！', '所有麻将已全部消除');
}

// 通用结算界面（胜利/超时/步数上限共用）
function showResultScreen({ title, subtitle, elapsed, remaining, settlement, mode }) {
  const screen = document.getElementById('victory-screen');
  if (!screen) return;
  const titleEl = screen.querySelector('h2');
  if (titleEl) titleEl.textContent = title;
  const subEl = screen.querySelector('.victory-subtitle');
  if (subEl) subEl.textContent = subtitle || '所有麻将已全部消除';
  const timeEl = document.getElementById('victory-time-display');
  if (timeEl) timeEl.textContent = remaining != null
    ? `剩余：${formatTime(remaining)}`
    : `用时：${formatTime(elapsed)}`;
  const moveEl = document.getElementById('victory-move-display');
  if (moveEl) moveEl.textContent = `有效操作：${moveCount} 步`;
  const hintEl = document.getElementById('victory-hint-display');
  if (hintEl) hintEl.textContent = `使用提示：${hintCount} 次`;
  const bestEl = document.getElementById('victory-best-display');
  if (bestEl) bestEl.textContent = '';
  const next = document.getElementById('btn-next-level');
  if (next) next.classList.toggle('hidden', !(_lastResultInfo?.won && settlement?.stars && currentLevel && currentLevel.id < LEVEL_COUNT));
  renderSettlementIntoVictory(settlement, mode);
  screen.classList.remove('hidden');
}

// 成就触发统一入口：合并跨局统计 + 本局快照，判定并 toast 通知
function _triggerAchievements(ctx) {
  const stats = { victories: 0, totalPairs: 0 };
  try {
    const raw = localStorage.getItem('mahjong-stats-v1');
    if (raw) {
      const p = JSON.parse(raw);
      stats.victories = p.victories || 0;
      stats.totalPairs = p.totalPairs || 0;
    }
  } catch (e) { /* ignore */ }
  recordEvent(ctx, stats, (ach) => showToast(`🎉 成就达成：${ach.name}`));
  // 关卡专属成就：任一 3 星 / 全部通关（需要 event:'level' 快照）
  if (currentLevel && ctx.won) {
    const prog = loadProgress();
    const allDone = _allLevelsDone(prog);
    recordEvent({ event: 'level', starsCount: ctx.stars || 0, levelId: currentLevel.id, allLevelsDone: allDone },
      stats, (ach) => showToast(`🎉 成就达成：${ach.name}`));
  }
}

// 是否已全部 12 关通关（每关都记录过星级）
function _allLevelsDone(progress) {
  if (!progress || !progress.stars) return false;
  for (let i = 1; i <= LEVEL_COUNT; i++) {
    if (!(progress.stars[i])) return false;
  }
  return true;
}

function hideVictoryScreen() {
  const screen = document.getElementById('victory-screen');
  if (screen) screen.classList.add('hidden');
}

// 死局提示
// 临时提示的自动隐藏：句柄必须保存，否则重复触发会叠加定时器，
// 后启动的 3s 定时器把先到的顶掉，提示提前消失。
const _flashTimers = new Map();

function flashElement(el, durationMs) {
  if (!el) return;
  const prev = _flashTimers.get(el);
  if (prev) clearTimeout(prev);
  el.classList.remove('hidden');
  _flashTimers.set(el, setTimeout(() => {
    el.classList.add('hidden');
    _flashTimers.delete(el);
  }, durationMs));
}

// 死局提示
function showDeadlock() {
  announce('当前无可消除步骤，可免费洗牌');
  showReshuffleConfirm();
}

// 重排提示
function showReshuffle() {
  flashElement(document.getElementById('reshuffle-msg'), 3000);
}

// 免费重排及主动消耗卡片共用确认框。取消时不改变局面或库存。
let pendingDecision = null;
function askDecision(title, detail, label, action) {
  const dialog = document.getElementById('reshuffle-confirm');
  if (!dialog) return;
  pendingDecision = action;
  const heading = dialog.querySelector('.confirm-title');
  const description = dialog.querySelector('.confirm-desc');
  const yes = document.getElementById('btn-reshuffle-ok');
  if (heading) heading.textContent = title;
  if (description) description.textContent = detail;
  if (yes) yes.textContent = label;
  pauseTimer();
  dialog.classList.remove('hidden');
}

function requestTool(id) {
  if (gameState !== GAME_STATE.IDLE || !boardState) return;
  if (isTeachingMode) {
    if (id === 'hint') handleHint();
    return;
  }
  if (id === 'hammer') return useItem(id);
  if (id === 'undo' && !undoStack.length) return handleUndo();
  if (id !== 'undo' && isDeadlock(boardState)) return showDeadlock();
  if (id !== 'reshuffle' && !needsCard(id)) return useItem(id);
  const name = ITEM_META[id].name + '卡';
  const count = getCount(itemStock, id);
  if (!count) return showToast(name + '已用完');
  askDecision('使用' + name, '将消耗 1 张' + name + '，当前剩余 ' + count + ' 张。', '确定使用', () => useItem(id));
}

function showReshuffleConfirm() {
  askDecision('当前无可用步骤', '保留剩余牌的位置，免费重新排列牌面。', '免费洗牌', () => reshuffle(true));
}

function hideReshuffleConfirm() {
  const dialog = document.getElementById('reshuffle-confirm');
  if (dialog) dialog.classList.add('hidden');
  pendingDecision = null;
  resumeTimer();
}

function confirmDecision() {
  const action = pendingDecision;
  hideReshuffleConfirm();
  if (action) action();
}

function reshuffle(freeOnly = false) {
  if (gameState !== GAME_STATE.IDLE || !boardState || isTeachingMode) return false;
  const stuck = isDeadlock(boardState);
  if (!stuck) {
    if (freeOnly || !consumeItem('reshuffle')) return false;
    pushUndo(boardState);
  }
  cancelHammer();
  clearHintAnimation(getBoardEl());
  boardState = reshuffleRemainingTiles(boardState);
  renderBoard(boardState, getBoardEl());
  updateUI();
  SoundController.playReshuffle();
  if (stuck) showReshuffle();
  else showToast('已重新洗牌');
  announce('已重新随机排列剩余牌');
  persistSave();
  return true;
}

function doReshuffle() {
  hideReshuffleConfirm();
  return reshuffle(true);
}

// "继续上一局"弹窗（进入对局前弹出，此时计时器尚未启动）
function showResumeConfirm(snap) {
  const dialog = document.getElementById('resume-confirm');
  if (!dialog) return false;
  const desc = document.getElementById('resume-desc');
  if (desc) {
    let remaining = 0;
    for (const row of snap.grid) for (const t of row) if (t) remaining++;
    desc.textContent = `剩余 ${remaining} 张 · 已用 ${formatTime(snap.elapsed || 0)} · 步数 ${snap.moveCount || 0}`;
  }
  dialog.classList.remove('hidden');
  return true;
}

function hideResumeConfirm() {
  const dialog = document.getElementById('resume-confirm');
  if (dialog) dialog.classList.add('hidden');
}

// 旋转屏幕提示（仅提示，不强制开新局）
function showRotateHint() {
  flashElement(document.getElementById('rotate-hint'), 5000);
}

export {
  gameState, boardState, moveCount, hintCount,
  getState, getPhase, isTeachingModeActive,
  initNewGame, startTeachingLevel, exitTeachingLevel,
  handleDragEnd, handleTileClick,
  handleHint, handleUndo, handleNewGame,
  doReshuffle, hideReshuffleConfirm, showRotateHint,
  refreshTeachingHighlights,
  pushUndo, updateUI, showVictory, hideVictoryScreen,
  showDeadlock, showReshuffle, showReshuffleConfirm,
  getBoardEl,
  persistSave, clearSave, loadSaveSnapshot, restoreFromSnapshot,
  showResumeConfirm, hideResumeConfirm,
  // P1 游戏性：模式/计分/道具
  getModeInfo, getScoreInfo, getItems, isHammerPending, getMoveRemaining,
  useItem, requestTool, confirmDecision, cancelHammer, finishTimedOut,
  // 结算结果（存卡片/分享用）
  getResultInfo,
  // P2 长线：关卡
  getLevelInfo,
};
