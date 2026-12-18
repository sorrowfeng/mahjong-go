import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  initNewGame, restoreFromSnapshot, getState, getPhase, getItems, getModeInfo, getResultInfo,
  handleTileClick, handleHint, handleUndo, useItem, getScoreInfo, loadSaveSnapshot,
  finishTimedOut, showVictory,
} from '../js/gameController.js';
import { createScore, getBestScore } from '../js/score.js';
import { loadStats } from '../js/stats.js';
import { loadAchievements } from '../js/achievements.js';
import { TILE_TYPES } from '../js/tileDefinitions.js';
import { startCountdown, resetTimer } from '../js/timer.js';

jest.mock('../js/soundController.js');
jest.mock('../js/bgmController.js');
jest.mock('../js/imagePreload.js');
jest.mock('../js/particles.js');
jest.mock('../js/animationController.js', () => ({
  ...jest.requireActual('../js/animationController.js'),
  runDealAnimation: async () => {},
  async runEliminationSequence(waves) {
    const {removeTileElement} = jest.requireActual('../js/renderer.js');
    for (const wave of waves) {
      for (const {a, b} of wave.eliminated) {
        removeTileElement(a.tile.instanceId);
        removeTileElement(b.tile.instanceId);
      }
    }
  },
}));

const byId = id => document.getElementById(id);
function board(rows, extra = {}) {
  const width = rows[0].length;
  const grid = rows.map((line, r) => line.map((type, c) => type == null ? null :
    {...TILE_TYPES[type], tileTypeId: type, instanceId: r * width + c}));
  restoreFromSnapshot({width, height: rows.length, grid, modeId: 'classic', ...extra});
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = readFileSync(join(__dirname, '../index.html'), 'utf8')
    .split('<body>')[1].split('</body>')[0];
});
afterEach(() => {
  resetTimer();
  jest.restoreAllMocks();
});

test('提示和实际移动组相同，带方向和格数；直消提示不带箭头', () => {
  board([[null, 1, 2, 3], [null, 2, 3, 1]]);
  expect(handleHint()).toBe(true);
  const marked = () => [...document.querySelectorAll('.tile--hint')].map(el => el.dataset.instanceId);
  expect(marked()).toEqual(['1', '2']);
  expect(document.querySelector('.tile--hint-origin').dataset.instanceId).toBe('2');
  expect(byId('hint-action').textContent).toBe('向左拖 1 格');
  board([[1, null, null], [null, null, 1]]);
  handleHint();
  expect(byId('hint-action').textContent).toBe('向右拖 2 格');
  board([[1, 1], [2, 2]]);
  handleHint();
  expect(marked()).toEqual(['0', '1']);
  expect(byId('hint-action').textContent).toBe('');
  expect(document.querySelector('.tile__hint-arrow')).toBeNull();
});

test('免费额度先用完，续局后撤销恢复牌面、分数和步数，不退提示次数与库存', async () => {
  board([[1, 1], [2, 2]], {levelId: 8});
  expect(useItem('undo')).toBe(false);
  expect(useItem('hint')).toBe(true);
  expect(getItems().hint).toBe(5);
  await handleTileClick({row: 0, col: 0});
  expect(getScoreInfo()).toMatchObject({total: 100, pairs: 1, maxCombo: 1});
  expect(handleHint()).toBe(false);
  expect(useItem('hint')).toBe(true);
  const snap = loadSaveSnapshot();
  expect(snap.history).toHaveLength(1);
  restoreFromSnapshot(snap);
  expect(handleUndo()).toBe(true);
  expect(getScoreInfo()).toMatchObject({total: 0, pairs: 0, maxCombo: 0, maxChain: 0});
  expect(loadSaveSnapshot()).toMatchObject({moveCount: 0, hintCount: 2, undoUsedThisGame: 1});
  expect(getItems()).toMatchObject({hint: 4, undo: 3});
  await handleTileClick({row: 0, col: 0});
  expect(handleUndo()).toBe(false);
  expect(useItem('undo')).toBe(true);
  expect(getItems().undo).toBe(2);
  expect(document.querySelectorAll('#board .tile')).toHaveLength(4);
});

test('洗牌后撤销会还原同一实例的牌图，不退洗牌卡', () => {
  board([[1, 1], [2, 2]]);
  jest.spyOn(Math, 'random').mockReturnValue(.5);
  const image = () => byId('board').querySelector('[data-instance-id="1"] img').src;
  const original = image();
  expect(useItem('reshuffle')).toBe(true);
  expect(image()).not.toBe(original);
  handleUndo();
  expect(image()).toBe(original);
  expect(getItems().reshuffle).toBe(2);
});

test('步数上限优先于排队的下一击，失败不记星级、高分或胜利成就', async () => {
  board([[1, 1], [2, 2]], {modeId: 'moves30', moveCount: 29});
  const last = handleTileClick({row: 0, col: 0});
  await handleTileClick({row: 1, col: 0});
  await last;
  expect(getResultInfo()).toMatchObject({won: false, moves: 30, stars: 0});
  expect(getState().grid[1][0]).not.toBeNull();
  expect(getBestScore('moves30')).toBeNull();
  expect(loadAchievements().unlocked.first_victory).toBeFalsy();
  expect(loadStats().totalPairs).toBe(1);
});

test('动画中到时只结算一次，不被动画覆盖，不复活存档', async () => {
  board([[1, 1], [2, 2]], {modeId: 'timed60'});
  startCountdown(1, finishTimedOut);
  const action = handleTileClick({row: 0, col: 0});
  finishTimedOut();
  await action;
  finishTimedOut();
  showVictory();
  expect(getPhase()).toBe('VICTORY');
  expect(getResultInfo()).toMatchObject({won: false, stars: 0});
  expect(loadSaveSnapshot()).toBeNull();
  expect(loadStats()).toMatchObject({totalPairs: 1, victories: 0});
});

test('续局沿用每日开局日期。损坏的历史可丢弃，损坏的棋盘不能恢复', async () => {
  board([[1, 1], [2, 2]], {modeId: 'daily', dailyDate: '2026-12-11'});
  await handleTileClick({row: 0, col: 0});
  const snap = loadSaveSnapshot();
  snap.history[0].cells = [];
  restoreFromSnapshot(snap);
  expect(handleUndo()).toBe(false);
  expect(getModeInfo().mode.dailyDate).toBe('2026-12-11');
  await handleTileClick({row: 1, col: 0});
  expect(loadAchievements().daily.lastDate).toBe('2026-12-11');
  snap.grid[0] = [];
  localStorage.setItem('mahjong-save-v2', JSON.stringify(snap));
  expect(loadSaveSnapshot()).toBeNull();
});

test('同一天横屏和竖屏开出的每日题互为转置', async () => {
  const {innerWidth, innerHeight} = window;
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 18, 12));
  try {
    Object.assign(window, {innerWidth: 390, innerHeight: 844});
    await initNewGame({mode: 'daily'});
    const portrait = getState();
    expect(portrait).toMatchObject({height: 17, width: 8});
    Object.assign(window, {innerWidth: 1280, innerHeight: 720});
    await initNewGame({mode: 'daily'});
    const landscape = getState();
    expect(landscape.grid).toEqual(portrait.grid[0].map((_, i) => portrait.grid.map(row => row[i])));
  } finally {
    resetTimer();
    jest.useRealTimers();
    Object.assign(window, {innerWidth, innerHeight});
  }
});

test('工具栏提示卡确认后才扣，死局即使额度耗尽也能免费重排', async () => {
  jest.useFakeTimers();
  try {
    require('../js/main.js');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await initNewGame({level: 11});
    byId('btn-hint').click();
    expect(byId('reshuffle-confirm').classList.contains('hidden')).toBe(false);
    byId('btn-reshuffle-cancel').click();
    expect(getItems().hint).toBe(5);
    byId('btn-hint').click();
    byId('btn-reshuffle-ok').click();
    expect(getItems().hint).toBe(4);
    expect(document.querySelectorAll('.tile--hint')).toHaveLength(2);
    board([[1, 2], [2, 1]], {levelId: 11});
    byId('btn-hint').click();
    expect(byId('btn-reshuffle-ok').textContent).toBe('免费洗牌');
    byId('btn-reshuffle-ok').click();
    expect(getItems()).toMatchObject({hint: 4, reshuffle: 3});
    expect(loadSaveSnapshot().hintCount).toBe(0);
    board([[1, 1]], {levelId: 1, scoreAcc: {...createScore(), total: 800}});
    await handleTileClick({row: 0, col: 1});
    expect(byId('btn-next-level').classList.contains('hidden')).toBe(false);
    byId('btn-next-level').click();
    expect(byId('btn-mode').textContent).toBe('第 2 关');
    expect(byId('victory-screen').classList.contains('hidden')).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});
