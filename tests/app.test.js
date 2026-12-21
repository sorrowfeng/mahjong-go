import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '../js/app.js';
import { begin, resume, save, finish } from '../js/progress.js';
import { createTile } from '../js/tileDefinitions.js';
import { loadItems, saveItems } from '../js/items.js';
import { saveProgress, loadProgress } from '../js/levels.js';
import { loadSettings } from '../js/settings.js';

const html = readFileSync(join(__dirname, '../index.html'), 'utf8');
let app;
let sound;

function boot() {
  document.body.innerHTML = html.split('<body>')[1].split('</body>')[0];
  sound = { play: jest.fn(), apply: jest.fn() };
  app = new App(document.getElementById('app'), { sound });
  app.start();
  return app;
}
function hit(name) {
  return [...document.querySelectorAll('.hit[data-name]')].find(el => el.dataset.name === name);
}
function click(name) {
  const el = hit(name);
  if (!el) throw new Error('找不到按钮 ' + name + '，当前屏幕 ' + app.screen);
  el.click();
}
function clickStarts(prefix) {
  const el = [...document.querySelectorAll('.hit[data-name]')].find(el => el.dataset.name.startsWith(prefix));
  if (!el) throw new Error('找不到按钮 ' + prefix);
  el.click();
}
function press(key) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(7);
  jest.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
  localStorage.clear();
  app = null;
});
afterEach(() => {
  if (app) app.destroy();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function saveDeadlock(level = 1) {
  saveProgress({ unlocked: level, stars: {} });
  const session = begin('classic', level);
  const { width, height, grid } = session.board;
  for (const row of grid) row.fill(null);
  [0, 1, 2, 0, 1, 2].forEach((type, col) => { grid[0][col] = createTile(type, col); });
  grid[1][0] = createTile(3, 6);
  grid[1][1] = createTile(3, 7);
  session.turn.score.pairs = width * height / 2 - 4;
  session.turn.score.total = session.turn.score.pairs * 100;
  session.turn.moves = 10;
  session.advance(37);
  const previous = session.turn;
  session.tap({ row: 1, col: 0 });
  expect(session.status).toBe('stuck');
  save(session);
  return { session, previous };
}

test('大厅、模式、关卡、战绩、成就入口与文案复刻桌面端', () => {
  boot();
  expect(app.screen).toBe('home');
  expect(document.querySelector('.title-art').getAttribute('src')).toBe('assets/art/title.png');
  expect(document.body.textContent).toContain('开始游戏');
  expect(document.body.textContent).toContain('第 1 关  ·  0 星');

  click('更多模式');
  expect(app.screen).toBe('modes');
  for (const name of ['经典模式', '限时 60 秒', '限时 120 秒', '30 步挑战', '50 步挑战', '每日挑战']) {
    expect(document.querySelector('.hit[data-name="' + name + '"]')).toBeTruthy();
  }
  click('返  回');
  click('关卡挑战');
  expect(app.screen).toBe('levels');
  expect(document.querySelectorAll('.hit[data-name^="Level"]')).toHaveLength(12);
  expect(document.querySelector('.hit[data-name="Level2"]').classList.contains('action')).toBe(false);
  click('Level1');
  expect(app.screen).toBe('level');
  expect(document.body.textContent).toContain('初来乍到');
  expect(document.body.textContent).toContain('首次通关奖励   提示 × 1');
  expect(document.body.textContent).toContain('2800 分');
  click('返回选关');
  click('返  回');
  click('战绩');
  expect(app.screen).toBe('records');
  expect(document.body.textContent).toContain('我的战绩');
  expect(document.body.textContent).toContain('累计星级  0 / 36');
  clickStarts('查看成就');
  expect(app.screen).toBe('achievements');
  expect(document.body.textContent).toContain('成就图鉴');
  expect(document.querySelectorAll('.n.first_victory').length).toBe(1);
  click('返  回');
  expect(app.screen).toBe('records');
  click('返  回');
  expect(app.screen).toBe('home');
});

test('开始游戏后进入牌桌；暂停停止计时，继续与保存返回大厅都保留对局', () => {
  boot();
  app.settings.animSpeed = 2;
  click('开始游戏');
  expect(app.screen).toBe('play');
  expect(app.session).toBeInstanceOf(Object);
  expect(app.session.board.grid.flat().filter(Boolean)).toHaveLength(136);
  expect(document.querySelectorAll('#content .tile')).toHaveLength(136);
  expect(app.table.dealing).toBe(true);
  jest.advanceTimersByTime(1000);
  expect(app.table.dealing).toBe(false);
  app.table.tick(5);
  expect(app.session.elapsed).toBeGreaterThanOrEqual(5);
  expect(app.table.clock.string).toBe('00:05');

  click('暂停');
  expect(app.screen).toBe('pause');
  expect(app.table).toBeNull();
  expect(document.body.textContent).toContain('已暂停');
  const elapsed = app.session.elapsed;
  jest.advanceTimersByTime(5000);
  expect(app.session.elapsed).toBe(elapsed);

  click('继续游戏');
  expect(app.screen).toBe('play');
  expect(app.table).toBeTruthy();
  app.table.tick(2);
  expect(app.session.elapsed).toBeGreaterThanOrEqual(elapsed + 2);
  expect(app.table.clock.string).toBe('00:07');

  click('暂停');
  click('保存并返回大厅');
  expect(app.screen).toBe('home');
  expect(document.body.textContent).toContain('继续游戏');
  expect(document.body.textContent).toContain('余 136 张');
  const saved = resume();
  expect(saved).toBeTruthy();
  expect(saved.status).toBe('playing');
  expect(saved.elapsed).toBeGreaterThanOrEqual(elapsed + 2);
});

test('设置页的主题、音量、动画速度、大字牌面与左手顺序立即生效并保存', () => {
  boot();
  click('设置');
  expect(app.screen).toBe('settings');
  expect(document.body.textContent).toContain('游戏设置');
  expect(document.body.textContent).toContain('背景音乐');
  expect(document.body.textContent).toContain('18%');
  expect(document.body.textContent).toContain('42%');

  click('暗夜');
  expect(app.settings.theme).toBe('dark');
  expect(document.getElementById('app').dataset.theme).toBe('dark');
  expect(sound.apply).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'dark', bgmVolume: 0.18 }));
  expect(document.body.textContent).toContain('游戏设置');

  let plus = [...document.querySelectorAll('.hit[data-name="+"]')];
  plus[0].click();
  expect(app.settings.bgmVolume).toBeCloseTo(0.28);
  expect(document.body.textContent).toContain('28%');
  plus = [...document.querySelectorAll('.hit[data-name="+"]')];
  plus[1].click();
  expect(app.settings.soundVolume).toBeCloseTo(0.52);
  let minus = [...document.querySelectorAll('.hit[data-name="−"]')];
  minus[0].click();
  expect(app.settings.bgmVolume).toBeCloseTo(0.18);

  click('2 倍');
  expect(app.settings.animSpeed).toBe(2);
  click('大字');
  expect(app.settings.colorBlind).toBe(true);
  click('左手');
  expect(app.settings.leftHanded).toBe(true);
  expect(loadSettings()).toMatchObject({ theme: 'dark', bgmVolume: 0.18, soundVolume: 0.52,
    animSpeed: 2, colorBlind: true, leftHanded: true });
  expect(document.body.textContent).toContain('18%');
  expect(document.body.textContent).toContain('52%');

  // 进入牌桌后大字与左手顺序生效。
  click('返  回');
  click('开始游戏');
  jest.advanceTimersByTime(600);
  expect(document.querySelectorAll('.tile-label').length).toBe(136);
  expect(document.querySelectorAll('.tile-face').length).toBe(0);
  // 左手模式下，工具顺序从右往左：第一项「提示」的逻辑 x 为正。
  const hintHit = document.querySelector('.hit[data-name="提示"]');
  expect(hintHit).toBeTruthy();
  expect(hintHit.style.left).toContain('+ 483px');
  expect(document.querySelector('.hit[data-name="提示"] .label').textContent).toContain('提示');
});

test.each(['按钮', '快捷键'])('死局续玩可用%s撤销并立即保存，恢复后仍可走', async entry => {
  const { previous, session } = saveDeadlock();
  boot();
  click('继续游戏');
  expect(app.screen).toBe('play');
  expect(app.table).toBeNull();
  expect(document.body.textContent).toContain('暂无可走的步骤');
  expect(document.body.textContent).toContain('按 U 键也可撤销');
  expect(hit('免费洗牌')).toBeTruthy();
  if (entry === '按钮') click('撤销上一步');
  else press('u');
  expect(app.screen).toBe('play');
  expect(app.table).toBeTruthy();
  expect(app.session.turn).toEqual(previous);
  expect(resume()).toMatchObject({
    status: 'playing', turn: previous, undos: 1, history: [], elapsed: 37, stock: session.stock,
  });
});

test('死局耗卡必须确认，取消保留原局，确定只扣一张撤销卡', () => {
  const { previous, session } = saveDeadlock(11);
  boot();
  click('继续游戏');
  expect(document.body.textContent).toContain('1 张撤销卡');
  click('撤销上一步');
  expect(app.screen).toBe('confirm');
  expect(document.body.textContent).toContain('使用撤销卡');
  press('Escape');
  expect(app.screen).toBe('play');
  expect(document.body.textContent).toContain('暂无可走的步骤');
  expect(resume().turn).toEqual(session.turn);
  expect(loadItems()).toEqual(session.stock);
  press('u');
  expect(app.screen).toBe('confirm');
  click('确定');
  expect(app.screen).toBe('play');
  expect(app.table).toBeTruthy();
  expect(resume()).toMatchObject({ turn: previous, undos: 1,
    stock: { ...session.stock, undo: session.stock.undo - 1 } });
});

test.each(['无历史', '无卡'])('死局%s时不显示不可用的撤销操作，仍可返回大厅或免费洗牌', reason => {
  saveItems({ ...loadItems(), undo: 0, reshuffle: 0 });
  const { session } = saveDeadlock(reason === '无卡' ? 11 : 1);
  if (reason === '无历史') { session.history = []; save(session); }
  boot();
  click('继续游戏');
  expect(hit('撤销上一步')).toBeUndefined();
  expect(document.body.textContent).toContain('可以免费洗牌');
  press('u');
  expect(app.screen).toBe('play');
  expect(app.table).toBeNull();
  click('返回大厅');
  expect(app.screen).toBe('home');
  expect(app.session.status).toBe('stuck');
  click('继续游戏');
  click('免费洗牌');
  expect(app.screen).toBe('play');
  expect(app.table).toBeTruthy();
  expect(resume()).toMatchObject({ status: 'playing', stock: session.stock, undos: 0 });
});

test('结算页展示首通奖励、星级与成就，下一关正确解锁并开局', () => {
  saveProgress({ unlocked: 1, stars: {} });
  const s = begin('classic', 1);
  const { width, height, grid } = s.board;
  for (const row of grid) row.fill(null);
  s.turn.score.pairs = width * height / 2;
  s.turn.score.total = 2500;
  s.turn.moves = 20;
  s.elapsed = 30;
  s.evaluate();
  expect(s.status).toBe('won');
  finish(s);
  app = boot();
  app.session = s;
  app.show('play');
  expect(app.screen).toBe('play');
  expect(document.body.textContent).toContain('清桌成功');
  expect(document.body.textContent).toContain('2500 分');
  expect(document.body.textContent).toContain('关卡首通   提示 × 1');
  expect(document.body.textContent).toContain('初露锋芒');
  expect(hit('下一关')).toBeTruthy();
  expect(hit('再来一局')).toBeTruthy();
  expect(hit('返回大厅')).toBeTruthy();
  expect(loadProgress()).toEqual({ unlocked: 2, stars: { 1: 1 } });
  expect(loadItems().hint).toBe(6);
  click('下一关');
  expect(app.screen).toBe('play');
  expect(app.session.level.id).toBe(2);
  expect(app.table).toBeTruthy();
});

test('有存档时回大厅展示继续今日牌局，每日挑战沿用开局日期', () => {
  const s = begin('daily');
  const { findAllPairs } = require('../js/pairDetection.js');
  const pair = findAllPairs(s.board)[0];
  s.tap(pair.a);
  save(s);
  boot();
  expect(app.session.dailyDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(document.body.textContent).toContain('继续今日牌局');
  click('每日挑战');
  expect(app.screen).toBe('play');
  expect(app.session.dailyDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  jest.advanceTimersByTime(1000);
  expect(document.body.textContent).toContain('每日挑战 ·');
});
test('不包含键盘焦点选取和旧 Web 额外 UI：按钮不进入 Tab 顺序、回车/空格不激活，无播报区与更新提示', () => {
  boot();
  expect(document.getElementById('sr-live')).toBeNull();
  expect(document.getElementById('toast-msg')).toBeNull();
  expect(document.querySelector('link[rel="manifest"]')).toBeNull();
  expect(document.querySelectorAll('[tabindex]')).toHaveLength(0);
  expect(document.querySelectorAll('[role="button"]')).toHaveLength(0);
  expect(document.querySelectorAll('button')).toHaveLength(0);
  click('设置');
  const night = hit('暗夜');
  expect(night).toBeTruthy();
  expect(night.hasAttribute('tabindex')).toBe(false);
  expect(night.hasAttribute('role')).toBe(false);
  night.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  night.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
  expect(app.settings.theme).toBe('default');
  expect(app.screen).toBe('settings');
  for (const key of ['ArrowRight', 'ArrowDown', 'Tab', 'a']) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }
  expect(app.screen).toBe('settings');
  expect(app.settings.theme).toBe('default');
});
