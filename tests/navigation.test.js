import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { game, input, sys } from 'cc';
import { begin, resume, save } from '../assets/scripts/game/progress';
import { createTile } from '../assets/scripts/core/tileDefinitions';
import { loadItems, saveItems } from '../assets/scripts/systems/items';
import { saveProgress } from '../assets/scripts/systems/levels';
import { useMemoryStorage } from './memoryStorage';

// 只替换引擎、音效和界面，保留真正的键盘分派、牌局、存档与页面回调。
jest.mock('cc', () => {
  const emitter = () => ({
    on(event, fn, target) { this[event] = fn.bind(target); },
    off(event) { delete this[event]; },
  });
  const size = {width: 1100, height: 700};
  return {
    _decorator: {ccclass: () => target => target},
    Component: class { isValid = true; node = {}; },
    Input: {EventType: {KEY_DOWN: 'press'}}, Game: {EVENT_HIDE: 'hide'},
    KeyCode: new Proxy({}, {get: (_, key) => key}),
    game: emitter(), input: emitter(), view: {...emitter(), getVisibleSize: () => size},
    sys: {getSafeAreaRect: () => ({...size, x: 0, y: 0})},
  };
}, {virtual: true});
jest.mock('../assets/scripts/views/kit', () => ({
  node: () => ({destroy() {}, setScale() {}}), label() {}, palettes: {default: {}},
  loadFaces: () => Promise.resolve(),
}));
jest.mock('../assets/scripts/views/Scenery', () => ({
  landscape: () => ({destroy() {}, setScale() {}}), appear() {},
}));
jest.mock('../assets/scripts/platform/Sound', () => ({Sound: class { apply() {} play() {} }}));

let mockPage;
jest.mock('../assets/scripts/views/Menu', () => ({
  Menu: class {
    home(session, actions) { mockPage = {name: 'home', session, ...actions}; }
    modes(choose) { mockPage = {name: 'modes', choose}; }
    levels(choose) { mockPage = {name: 'levels', choose}; }
    level(id, play) { mockPage = {name: 'level', id, play}; }
    records(achievements) { mockPage = {name: 'records', achievements}; }
    achievements() { mockPage = {name: 'achievements'}; }
    settings() { mockPage = {name: 'settings'}; }
    rules(back, tools, progress) { mockPage = {name: 'rules', back, tools, progress}; }
    tools(back) { mockPage = {name: 'tools', back}; }
    choices(title, _, options, caption) { mockPage = {name: title, caption, ...Object.fromEntries(options)}; }
  },
}));
jest.mock('../assets/scripts/views/Table', () => ({
  Table: class {
    constructor(_, height, session, settings, sound, nav) {
      mockPage = {name: 'table', session, shortcut: jest.fn()};
      this.shortcut = key => key === 'pause' ? nav.pause() : mockPage.shortcut(key);
    }
    tick(dt) { mockPage.session.advance(dt); }
  },
}));

// Jest 的 Babel 配置不处理 Creator 装饰器。仅入口使用项目已有的 TypeScript 编译器。
const entry = readFileSync(require.resolve('../assets/scripts/MahjongGame.ts'), 'utf8');
const {outputText} = ts.transpileModule(entry, {compilerOptions: {
  experimentalDecorators: true, target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.CommonJS,
}});
const compiled = {};
runInNewContext(outputText, {exports: compiled, require: id =>
  id === 'cc' ? require('cc') : require('../assets/scripts/' + id)});

const press = keyCode => input.press({keyCode});
let app;
async function boot() {
  app = new compiled.MahjongGame();
  app.start();
  await Promise.resolve();
}
beforeEach(() => { sys.localStorage = useMemoryStorage(); });
afterEach(() => { app.onDestroy(); });

// 保留真实关卡尺寸与存档校验。消掉第二行的一对后，第一行交错的三对无法移动配对。
function saveDeadlock(level = 1) {
  saveProgress({unlocked: level, stars: {}});
  const session = begin('classic', level);
  const {width, height, grid} = session.board;
  for (const row of grid) row.fill(null);
  [0, 1, 2, 0, 1, 2].forEach((type, col) => { grid[0][col] = createTile(type, col); });
  grid[1][0] = createTile(3, 6);
  grid[1][1] = createTile(3, 7);
  session.turn.score.pairs = width * height / 2 - 4;
  session.turn.score.total = session.turn.score.pairs * 100;
  session.turn.moves = 10;
  session.advance(37);
  const previous = session.turn;
  session.tap({row: 1, col: 0});
  expect(session.status).toBe('stuck');
  save(session);
  return {session, previous};
}

test.each(['按钮', '快捷键'])('死局续玩可用%s撤销并立即保存，恢复后仍可走', async entry => {
  const {previous, session} = saveDeadlock();
  await boot();
  mockPage.play();
  expect(mockPage.name).toBe('暂无可走的步骤');
  expect(mockPage.caption).toContain('U');
  expect(mockPage.免费洗牌).toBeDefined();
  if (entry === '按钮') mockPage.撤销上一步();
  else press('KEY_U');
  expect(mockPage.name).toBe('table');
  expect(mockPage.session.turn).toEqual(previous);
  expect(resume()).toMatchObject({
    status: 'playing', turn: previous, undos: 1, history: [], elapsed: 37, stock: session.stock,
  });
});

test('死局耗卡必须确认，取消保留原局，确定只扣一张撤销卡', async () => {
  const {previous, session} = saveDeadlock(11);
  await boot();
  mockPage.play();
  expect(mockPage.caption).toContain('1 张撤销卡');
  mockPage.撤销上一步();
  expect(mockPage.name).toBe('使用撤销卡');
  press('ESCAPE');
  expect(mockPage.name).toBe('暂无可走的步骤');
  expect(resume().turn).toEqual(session.turn);
  expect(loadItems()).toEqual(session.stock);
  press('KEY_U');
  mockPage.确定();
  expect(mockPage.name).toBe('table');
  expect(resume()).toMatchObject({turn: previous, undos: 1, stock: {...session.stock, undo: session.stock.undo - 1}});
});

test.each(['无历史', '无卡'])('死局%s时不显示不可用的撤销操作，仍可返回大厅或免费洗牌', async reason => {
  saveItems({...loadItems(), undo: 0, reshuffle: 0});
  const {session} = saveDeadlock(reason === '无卡' ? 11 : 1);
  if (reason === '无历史') { session.history = []; save(session); }
  await boot();
  mockPage.play();
  expect(mockPage.撤销上一步).toBeUndefined();
  press('KEY_U');
  expect(mockPage.name).toBe('暂无可走的步骤');
  mockPage.返回大厅();
  expect(mockPage.session.status).toBe('stuck');
  mockPage.play();
  mockPage.免费洗牌();
  expect(mockPage.name).toBe('table');
  expect(resume()).toMatchObject({status: 'playing', stock: session.stock, undos: 0});
});

test('回车开局、对局键位、暂停时不把快捷键传给牌桌', async () => {
  await boot();
  press('ENTER');
  expect(mockPage.session.mode.id).toBe('classic');
  const {shortcut} = mockPage;
  ['KEY_H', 'KEY_U', 'KEY_R', 'KEY_B', 'ESCAPE', 'SPACE', 'KEY_H'].forEach(press);
  expect(shortcut.mock.calls.flat()).toEqual(['hint', 'undo', 'shuffle', 'hammer', 'cancel']);
  expect(mockPage.name).toBe('已暂停');
  press('SPACE');
  expect(mockPage.name).toBe('table');
});

test('覆盖已有存档须明确确认，取消或 Esc 都保留原对局与选择页', async () => {
  const original = begin('timed120');
  original.advance(17);
  save(original);
  await boot();
  mockPage.modes();
  mockPage.choose('moves30');
  expect(resume().elapsed).toBe(17);
  mockPage.取消();
  expect(mockPage.name).toBe('modes');
  mockPage.choose('moves30');
  press('ESCAPE');
  expect(mockPage.name).toBe('modes');
  expect(resume().turn).toEqual(original.turn);
  mockPage.choose('moves30');
  mockPage.确定();
  expect(mockPage.session.mode.id).toBe('moves30');
  expect(resume().elapsed).toBe(0);
});

test('暂停后设置可原路返回，保存回大厅后重启可继续', async () => {
  await boot();
  mockPage.play();
  app.update(8);
  press('SPACE');
  mockPage.设置();
  expect(mockPage.name).toBe('settings');
  press('ESCAPE');
  app.update(5);
  mockPage.保存并返回大厅();
  expect(mockPage.session.elapsed).toBe(8);
  app.onDestroy();
  await boot();
  press('ENTER');
  expect(mockPage.name).toBe('table');
  expect(mockPage.session.elapsed).toBe(8);
});

test('切后台自动保存并暂停，重复隐藏及后台帧不消耗时间', async () => {
  await boot();
  mockPage.modes();
  mockPage.choose('timed60');
  app.update(7);
  game.hide();
  game.hide();
  app.update(9);
  expect(mockPage.name).toBe('已暂停');
  expect(resume().remainingSeconds).toBe(53);
  press('ESCAPE');
  expect(mockPage.name).toBe('table');
  expect(mockPage.session.remainingSeconds).toBe(53);
});

test('大厅的每日挑战接续今天的进度，跨日开新题需确认', async () => {
  const daily = begin('daily');
  daily.advance(18);
  save(daily);
  await boot();
  mockPage.daily();
  expect(mockPage.name).toBe('table');
  expect(mockPage.session.elapsed).toBe(18);
  app.onDestroy();
  daily.dailyDate = '2020-01-01';
  save(daily);
  await boot();
  mockPage.daily();
  expect(mockPage.name).toBe('开始新对局');
  mockPage.取消();
  expect(resume().dailyDate).toBe('2020-01-01');
});

test('暂停时翻阅道具手册保留练习进度和牌局，Esc 逐层返回', async () => {
  await boot();
  mockPage.play();
  app.update(7);
  press('SPACE');
  mockPage.玩法练习();
  mockPage.progress.lesson = 2;
  mockPage.tools();
  expect(mockPage.name).toBe('tools');
  app.update(10);
  press('ESCAPE');
  expect(mockPage.progress.lesson).toBe(2);
  press('ESCAPE');
  expect(mockPage.name).toBe('已暂停');
  press('SPACE');
  expect(mockPage.session.elapsed).toBe(7);
});

test('关卡详情和成就页使用 Esc 逐级返回，不会启动新局', async () => {
  await boot();
  mockPage.levels();
  mockPage.choose(1);
  press('ESCAPE');
  expect(mockPage.name).toBe('levels');
  press('ESCAPE');
  mockPage.records();
  mockPage.achievements();
  press('ESCAPE');
  expect(mockPage.name).toBe('records');
  press('ESCAPE');
  expect(mockPage.name).toBe('home');
  expect(resume()).toBeNull();
});
