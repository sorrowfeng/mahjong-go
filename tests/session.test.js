import { useMemoryStorage } from './memoryStorage';
import { Session } from '../assets/scripts/game/Session';
import { layout, motion } from '../assets/scripts/game/gesture';
import { begin, finish, getRecap, resume, save } from '../assets/scripts/game/progress';
import { DIR, MAX_UNDO_STEPS } from '../assets/scripts/core/constants';
import { findAllPairs } from '../assets/scripts/core/gameLogic';
import { findHint } from '../assets/scripts/core/hintSystem';
import { createTile } from '../assets/scripts/core/tileDefinitions';
import { mulberry32 } from '../assets/scripts/systems/modes';
import { loadItems, saveItems } from '../assets/scripts/systems/items';
import { loadProgress, saveProgress } from '../assets/scripts/systems/levels';
import { loadAchievements, saveAchievements } from '../assets/scripts/systems/achievements';
import { getBestScore } from '../assets/scripts/systems/score';
import { loadStats } from '../assets/scripts/systems/stats';

let storage;
beforeEach(() => {
  storage = useMemoryStorage();
  jest.spyOn(Math, 'random').mockImplementation(mulberry32(42));
});
afterEach(() => jest.restoreAllMocks());

// 小棋盘用于精确验证操作与结算。存档测试和整关通关使用真实发牌。
function withBoard(rows, mode = 'classic') {
  const session = new Session(mode);
  let id = 0;
  const grid = rows.map(row => row.map(t => t === null ? null : createTile(t, id++)));
  session.turn.board = { grid, width: grid[0].length, height: grid.length };
  session.evaluate();
  return session;
}

// 仅使用玩家允许的操作，自动测试连续多步，保留关卡提示次数。
function playStep(session) {
  const pair = findAllPairs(session.board)[0];
  if (pair) return session.tap(pair.a);
  const hint = findHint(session.board);
  return session.drag(hint.start, hint.direction, hint.delta);
}

describe('对局、操作和道具', () => {
  test('默认经典模式使用竖屏 136 张牌，开局有可点击配对', () => {
    const game = new Session();
    expect(game.title).toBe('经典');
    expect(game.board).toMatchObject({width: 8, height: 17});
    expect(game.board.grid.flat().filter(Boolean)).toHaveLength(136);
    expect(game.remainingMoves).toBeNull();
    expect(game.remainingSeconds).toBeNull();
    expect(game.undo()).toBe(false);
    const hint = game.hint();
    expect(hint).toMatchObject({direction: null, delta: 0});
    expect(game.tap(hint.start)).toHaveLength(1);
    expect(game.turn.moves).toBe(1);
    expect(game.turn.score).toMatchObject({total: 100, pairs: 1});
  });

  test('按提示拖动可以连续消除两波，撤销同时恢复分数和棋盘', () => {
    const game = withBoard([[2, null, null], [1, 2, 1]]);
    const hint = game.hint();
    expect(hint.direction).toBe(DIR.HORIZONTAL);
    const grid = layout(game.board, 800);
    const start = grid.hit(grid.center(hint.start));
    expect(motion(game.board, start, grid, 1, 2)).toBeNull();
    const drag = motion(game.board, start, grid, grid.dx * hint.delta, 0);
    expect(game.drag(start, drag.direction, drag.delta)).toHaveLength(2);
    expect(game.status).toBe('won');
    expect(game.result()).toMatchObject({total: 250, pairs: 2, moves: 1, won: true});
    expect(game.undo()).toBe(false);

    const ongoing = withBoard([[1, 2, 1], [2, null, null], [3, 3, null]]);
    const previous = ongoing.turn;
    const waves = ongoing.drag({row: 1, col: 0}, DIR.HORIZONTAL, 1);
    expect(waves).toHaveLength(2);
    expect(ongoing.turn.score).toMatchObject({total: 250, maxChain: 2, maxCombo: 2});
    expect(ongoing.board.grid[2]).toEqual(previous.board.grid[2]);
    expect(ongoing.undo()).toBe(true);
    expect(ongoing.turn).toEqual(previous);
  });

  test('竖向拖动时局部坐标向上，棋盘行号减小，大幅滑动止于边界', () => {
    const game = withBoard([[null, 1], [1, null]]);
    const grid = layout(game.board, 800);
    const start = { row: 1, col: 0 };
    const drag = motion(game.board, start, grid, 5, grid.dy * 10);
    expect(drag).toMatchObject({direction: DIR.VERTICAL, delta: -1});
    expect(game.drag(start, drag.direction, drag.delta)).toHaveLength(1);
    expect(game.status).toBe('won');
  });

  test('空位、越界、非整数拖动或只移动存量配对均不消耗步数、道具和撤销记录', () => {
    const game = withBoard([[1, null, 1]]);
    const initial = game.turn;
    expect(game.tap({row: 0, col: 1}, true)).toEqual([]);
    expect(game.drag({row: 0, col: 1}, DIR.HORIZONTAL, 1)).toEqual([]);
    for (const delta of [-1, 0, 0.5, 1, 2]) {
      expect(game.drag({row: 0, col: 0}, DIR.HORIZONTAL, delta)).toEqual([]);
    }
    expect(game.turn).toBe(initial);
    expect(game.history).toHaveLength(0);
    expect(game.stock).toEqual(loadItems());
  });

  test('普通点击只消一对，锤子从有效配对开始连锁，耗尽后不再扣除', () => {
    saveItems({...loadItems(), hammer: 1});
    const game = withBoard([[1, 2, 2, 1], [3, 3, null, null]]);
    const pos = {row: 0, col: 1};
    expect(game.tap({row: 0, col: 0}, true)).toEqual([]);
    expect(game.tap(pos)).toHaveLength(1);
    expect(game.turn.score.pairs).toBe(1);
    expect(game.undo()).toBe(true);
    const waves = game.tap(pos, true);
    expect(waves.map(w => w.eliminated.length)).toEqual([1, 2]);
    expect(game.turn.score).toMatchObject({pairs: 3, total: 440, maxChain: 2});
    expect(game.status).toBe('won');
    expect(loadItems().hammer).toBe(0);
    const next = withBoard([[1, 1]]);
    expect(next.tap({row: 0, col: 0}, true)).toEqual([]);
    expect(next.turn.moves).toBe(0);
  });

  test('关卡免费次数用尽后，必须显式使用提示卡和撤销卡，库存跨局保留', () => {
    saveItems({...loadItems(), hint: 1, undo: 1});
    const game = new Session('classic', 8);
    expect(game.needsCard('hint')).toBe(false);
    const first = game.hint();
    expect(game.hint()).toBeNull();
    expect(game.hint(true)).toEqual(first);
    expect(game.hint(true)).toBeNull();
    expect(game.hints).toBe(2);
    expect(game.tap(first.start)).toHaveLength(1);
    expect(game.undo()).toBe(true);
    game.tap(first.start);
    expect(game.undo()).toBe(false);
    expect(game.undo(true)).toBe(true);
    game.tap(first.start);
    expect(game.undo(true)).toBe(false);
    expect(game.undos).toBe(2);
    expect(new Session().stock).toMatchObject({hint: 0, undo: 0});
  });

  test('横向配对陷入死局后，撤销保留用时，改走纵向即可通关', () => {
    const game = withBoard([[0, 1, 2, 0, 1, 2], [1, 1, 3, 3, null, null]], 'timed60');
    game.tap({row: 1, col: 2});
    const previous = game.turn;
    game.advance(7);
    game.tap({row: 1, col: 0});
    expect(game.status).toBe('stuck');
    expect(game.undo()).toBe(true);
    expect(game.status).toBe('playing');
    expect(game.turn).toEqual(previous);
    expect(game.result()).toMatchObject({total: 100, moves: 1, elapsed: 7, undoUsed: 1});

    game.tap({row: 0, col: 1});
    game.drag({row: 0, col: 2}, DIR.VERTICAL, 1);
    game.drag({row: 0, col: 4}, DIR.HORIZONTAL, -4);
    game.drag({row: 0, col: 5}, DIR.HORIZONTAL, -3);
    expect(game.status).toBe('won');
  });

  test('主动重排消耗库存且可撤销，死局重排免费', () => {
    saveItems({...loadItems(), reshuffle: 1});
    const game = new Session();
    const initial = game.turn;
    expect(game.reshuffle()).toBe(true);
    expect(game.undo()).toBe(true);
    expect(game.turn).toEqual(initial);
    expect(game.reshuffle()).toBe(false);
    expect(loadItems().reshuffle).toBe(0);

    const stuck = withBoard([[0, 1, 0, 1]]);
    expect(stuck.status).toBe('stuck');
    expect(stuck.hint()).toBeNull();
    expect(stuck.reshuffle()).toBe(true);
    expect(stuck.status).toBe('playing');
    expect(stuck.turn.moves).toBe(0);
    expect(stuck.undo()).toBe(false);
  });

  test('只保留最近 20 次操作，经过 10 秒间隔后连击重计', () => {
    const game = withBoard([Array.from({length: 44}, (_, i) => Math.floor(i / 2))]);
    for (let i = 0; i < 21; i++) {
      game.advance(11);
      playStep(game);
    }
    expect(game.turn.score).toMatchObject({maxCombo: 1, total: 2100});
    expect(game.history).toHaveLength(MAX_UNDO_STEPS);
    for (let i = 0; i < MAX_UNDO_STEPS; i++) expect(game.undo()).toBe(true);
    expect(game.undo()).toBe(false);
    expect(game.turn.moves).toBe(1);
  });
});

describe('结算与持久化', () => {
  test('限时超时后冻结操作，失败局只结算一次，清除续局', () => {
    const game = begin('timed60');
    playStep(game);
    for (const dt of [0, -1, NaN, Infinity]) game.advance(dt);
    expect(game.elapsed).toBe(0);
    game.advance(59.9);
    expect(game.remainingSeconds).toBe(1);
    game.advance(1.2);
    expect(game.status).toBe('timeout');
    expect(game.remainingSeconds).toBe(0);
    game.advance(10);
    expect(game.result()).toMatchObject({won: false, elapsed: 60, stars: 0});
    expect(game.hint()).toBeNull();
    expect(game.undo()).toBe(false);
    expect(game.tap({row: 0, col: 0})).toEqual([]);
    expect(game.reshuffle()).toBe(false);
    finish(game);
    finish(game);
    expect(getRecap(game)).toEqual({isNewBest: false, achievements: [], reward: null});
    save(game);
    expect(resume()).toBeNull();
    expect(loadStats()).toMatchObject({gamesStarted: 1, victories: 0, totalPairs: 1});
  });

  test.each([[2, 580], [11, 500]])('续玩时上一次消除已经过去 %i 秒，保持连击计时', (gap, total) => {
    const game = begin('classic', 1);
    for (let i = 0; i < 4; i++) {
      game.advance(4);
      playStep(game);
    }
    game.advance(gap);
    save(game);
    const restored = resume();
    playStep(game);
    playStep(restored);
    expect(restored.turn.score).toEqual(game.turn.score);
    expect(restored.turn.score.total).toBe(total);
  });

  test('最后一步清空棋盘仍获胜，未清空则步数耗尽', () => {
    const game = withBoard([[1, 1, 2, 2]], 'moves30');
    game.turn.moves = 29;
    playStep(game);
    expect(game.remainingMoves).toBe(0);
    expect(game.status).toBe('outOfMoves');
    expect(game.result().breakdown.steps).toBe(0);

    const win = withBoard([[1, 1]], 'moves30');
    win.turn.moves = 29;
    playStep(win);
    expect(win.status).toBe('won');
    const timed = withBoard([[1, 1]], 'timed60');
    timed.advance(5);
    playStep(timed);
    expect(timed.result()).toMatchObject({total: 210, breakdown: {time: 110}});
  });

  test('每日挑战按本地日期复现，重启后恢复对局、计时与撤销记录', () => {
    const day = new Date(2026, 11, 17, 12);
    const game = new Session('daily', undefined, day);
    expect(game.dailyDate).toBe('2026-12-17');
    expect(game.board).toEqual(new Session('daily', undefined, day).board);
    game.tap(game.hint().start);
    game.undo();
    game.advance(12.5);
    playStep(game);
    save(game);
    const restored = resume();
    expect(restored).toMatchObject({dailyDate: game.dailyDate, hints: 1, undos: 1, elapsed: 12.5});
    expect(restored.turn).toEqual(game.turn);
    expect(restored.history).toEqual(game.history);
    expect(restored.undo()).toBe(true);
    expect(restored.turn).toEqual(game.history[0]);
  });

  test('完整通关第一关，途中退出续玩，结束时解锁第二关并写入成就与最高分', () => {
    expect(() => new Session('classic', 99)).toThrow();
    expect(() => begin('classic', 2)).toThrow();
    let game = begin('classic', 1);
    expect(game.title).toContain('初来乍到');
    finish(game);
    expect(getRecap(game)).toBeUndefined();
    expect(resume().board).toEqual(game.board);
    for (let i = 0; i < 50 && game.status !== 'won'; i++) {
      if (game.status === 'stuck') {
        expect(game.reshuffle()).toBe(true);
        continue;
      }
      expect(game.status).toBe('playing');
      game.advance(2);
      expect(playStep(game).length).toBeGreaterThan(0);
      if (game.turn.moves === 4) {
        save(game);
        const restored = resume();
        expect(restored.turn).toEqual(game.turn);
        game = restored;
      }
    }
    expect(game.status).toBe('won');
    expect(game.result()).toMatchObject({won: true, stars: 3, pairs: 25, mode: 'level-1'});
    finish(game);
    const recap = getRecap(game);
    finish(game);
    expect(getRecap(game)).toBe(recap);
    expect(recap).toEqual({
      isNewBest: true, reward: 'hint',
      achievements: expect.arrayContaining(['初露锋芒', '完美主义者', '无懈可击']),
    });
    expect(loadItems().hint).toBe(6);
    expect(resume()).toBeNull();
    expect(getBestScore('level-1').total).toBe(game.result().total);
    expect(loadStats()).toMatchObject({gamesStarted: 1, victories: 1, totalPairs: 25});
    expect(loadProgress()).toEqual({unlocked: 2, stars: {1: 3}});
    expect(loadAchievements().unlocked).toMatchObject({
      first_victory: true, level_3star: true, clean_win: true,
    });
    expect(begin('classic', 2).level.id).toBe(2);
  });

  test('已有星级的旧进度重玩可刷新成绩，首通奖励和成就不会重复发放', () => {
    saveProgress({unlocked: 2, stars: {1: 1}});
    const initial = loadItems();
    for (const points of [5000, 6000, 6000, 2400]) {
      const game = begin('classic', 1);
      game.turn.board = withBoard([[1, 1]]).board;
      game.turn.score.total = points;
      playStep(game);
      const previous = getBestScore('level-1');
      finish(game);
      const recap = getRecap(game);
      expect(recap.reward).toBeNull();
      expect(recap.isNewBest).toBe(!previous || game.result().total > previous.total);
      if (previous) expect(recap.achievements).toEqual([]);
      expect(loadItems()).toEqual(initial);
      expect(loadProgress()).toEqual({unlocked: 2, stars: {1: 3}});
    }
  });

  test('每日题奖励按开局日期发放，同日重玩、旧记录和日期回退都不会重领', () => {
    saveAchievements({unlocked: {}, notified: {}, daily: {lastDate: '2026-12-16', streak: 1}});
    for (const [day, expected] of [[16, null], [17, 'reshuffle'], [17, null], [16, null], [18, 'reshuffle']]) {
      const game = new Session('daily', undefined, new Date(2026, 11, day, 12));
      save(game);
      const restored = resume();
      restored.turn.board = withBoard([[1, 1]]).board;
      playStep(restored);
      finish(restored);
      finish(restored);
      expect(getRecap(restored).reward).toBe(expected);
    }
    expect(loadItems().reshuffle).toBe(5);
    expect(loadAchievements().daily).toEqual({lastDate: '2026-12-18', streak: 3});
  });

  test('普通模式完成后显示成绩和新成就，不发首通道具', () => {
    const game = withBoard([[1, 1]]);
    const stock = game.stock;
    playStep(game);
    finish(game);
    expect(getRecap(game)).toMatchObject({isNewBest: true, reward: null});
    expect(getRecap(game).achievements).toContain('初露锋芒');
    expect(loadItems()).toEqual(stock);
  });

  test.each([
    ['模式无效', d => { d.mode = 'unknown'; }],
    ['关卡锁定', d => { d.level = 2; }],
    ['负用时', d => { d.elapsed = -1; }],
    ['时间耗尽', d => { d.mode = 'timed60'; d.elapsed = 60; }],
    ['日期缺失', d => { d.mode = 'daily'; d.dailyDate = null; }],
    ['非整数步数', d => { d.turn.moves = 1.2; }],
    ['棋盘尺寸不符', d => { d.turn.cells.pop(); }],
    ['重复实例编号', d => { d.turn.cells[0] = d.turn.cells[1]; }],
    ['牌数和得分不符', d => { d.turn.score.pairs++; }],
    ['损坏的历史记录', d => { d.history = [null]; }],
    ['历史超长', d => { d.history = Array(MAX_UNDO_STEPS + 1).fill(d.turn); }],
  ])('拒绝损坏存档：%s', (_, corrupt) => {
    begin('classic');
    const key = 'mahjong-native-v1';
    const data = JSON.parse(storage.getItem(key));
    corrupt(data);
    storage.setItem(key, JSON.stringify(data));
    expect(resume()).toBeNull();
  });
});

describe('竖屏牌桌', () => {
  test.each([790, 1132, 1380])('可用高度 %i 下，所有关卡都能准确点中每张牌', height => {
    for (let id = 1; id <= 12; id++) {
      const game = new Session('classic', id);
      const grid = layout(game.board, height, true);
      expect(grid.width).toBeLessThanOrEqual(704.001);
      expect(grid.height).toBeLessThanOrEqual(height + .001);
      game.board.grid.forEach((line, row) => line.forEach((_, col) =>
        expect(grid.hit(grid.center({row, col}))).toEqual({row, col})));
    }
  });

  test('宽关卡转置后，向右的逻辑提示在屏幕上向下拖可以消除', () => {
    const game = withBoard([[2, null, null], [1, 2, 1]]);
    const grid = layout(game.board, 800, true);
    const hint = game.hint();
    expect(grid.axis(hint.direction)).toBe('vertical');
    const drag = motion(game.board, hint.start, grid, 0, -grid.dy);
    expect(drag.direction).toBe(hint.direction);
    expect(drag.delta).toBe(hint.delta);
    expect(game.drag(hint.start, drag.direction, drag.delta)).toHaveLength(2);
    expect(game.status).toBe('won');
  });
});

test('桌面版横向显示 17 列 8 行，鼠标命中及拖动方向与提示一致', () => {
  const s = new Session();
  const desktop = layout(s.board, 845, false, 1640);
  expect(desktop.width / desktop.dx).toBeCloseTo(17);
  expect(desktop.height / desktop.dy).toBeCloseTo(8);
  const a = s.hint().start;
  expect(desktop.hit(desktop.center(a))).toEqual({ row: a.row, col: a.col });
  const game = withBoard([[1, null], [2, 1], [1, 2]]);
  const grid = layout(game.board, 845, false, 1640);
  const drag = motion(game.board, {row: 0, col: 0}, grid, 0, -grid.dy);
  expect(drag).toMatchObject({direction: 'horizontal', delta: 1});
});
