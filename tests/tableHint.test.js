import { createTile } from '../assets/scripts/core/tileDefinitions';
import { Session } from '../assets/scripts/game/Session';
import { Table } from '../assets/scripts/views/Table';
import { box, hintArrow, tileNode, node } from '../assets/scripts/views/kit';
import { useMemoryStorage } from './memoryStorage';
import { mulberry32 } from '../assets/scripts/systems/modes';
import paths from './levelPaths.json';

// 保留真实提示、拖动、计分和桌面坐标转换。替换 Cocos 绘制和动画时钟。
jest.mock('cc', () => ({
  Node: {EventType: {}},
  Color: class { fromHEX(value) { return value; } },
  Vec3: class {
    constructor(x, y) { this.x = x; this.y = y; }
    static ONE = {clone: () => ({x: 1, y: 1})};
  },
  tween: () => ({
    delay() { return this; }, to() { return this; }, by() { return this; },
    call(callback) { callback(); return this; }, start() {},
  }),
}), {virtual: true});
jest.mock('../assets/scripts/views/kit', () => {
  function node(parent) {
    return {
      parent, activeInHierarchy: true, on() {}, destroy() {},
      setPosition(x, y) { this.pos = typeof x === 'object' ? x : {x, y}; },
      setScale(x) { this.scaleX = x; },
      addComponent: () => ({
        clear() {}, circle() {}, fill() {}, moveTo() {}, lineTo() {}, close() {},
      }),
      getComponent: () => ({setContentSize() {}, convertToNodeSpaceAR: p => p}),
    };
  }
  return {
    palettes: {default: {}}, node, icon: () => {}, box: jest.fn(),
    label: (parent, string) => ({node: node(parent), string}),
    button: parent => ({node: node(node(parent))}),
    tileNode: jest.fn(),
    hintArrow: jest.fn(parent => node(parent)),
  };
});

beforeEach(() => {
  useMemoryStorage();
  jest.clearAllMocks();
});

function mount(rows, mode = 'classic', desktop = true) {
  const session = new Session(mode);
  const width = rows[0].length;
  const grid = rows.map((line, row) => line.map((type, col) =>
    type === null ? null : createTile(type, row * width + col)));
  session.turn.board = {width, height: grid.length, grid};
  return mountSession(session, desktop);
}

function mountSession(session, desktop) {
  const lit = new Set();
  tileNode.mockImplementation((parent, tile) => ({
    node: { ...node(parent), id: tile.instanceId },
    paint: active => active ? lit.add(tile.instanceId) : lit.delete(tile.instanceId),
  }));
  const nav = {pause: jest.fn(), redraw: jest.fn(), confirm: jest.fn()};
  const sound = {play: jest.fn()};
  const table = new Table(node(), 1145, session, {theme: 'default', animSpeed: 1},
    sound, nav, false, desktop);
  const event = (row, col) => ({getID: () => 1, getUILocation: () => table.grid.center({row, col})});
  return {session, lit, nav, sound, table, event};
}

function showHint(rows) {
  const { table, lit } = mount(rows);
  table.useAid('hint');
  return [...lit];
}

test('右移提示点亮整段，在空格处停止，箭头标记最左侧起点', () => {
  expect(showHint([[1, 2, null, 3], [2, 1, 3, null]])).toEqual([0, 1]);
  expect(hintArrow).toHaveBeenCalledWith(expect.objectContaining({id: 0}), '右');
});

test('左移提示不点亮起点右侧的相邻牌，桌面转置后箭头朝上', () => {
  const rows = [[null, 1, 2, 3], [null, 2, 3, 1]];
  expect(showHint(rows)).toEqual([1, 2]);
  expect(hintArrow).toHaveBeenCalledWith(expect.objectContaining({id: 2}), '左');
  const blank = [null, null, null, null];
  expect(showHint([...rows, blank, blank, blank])).toEqual([1, 2]);
  expect(hintArrow).toHaveBeenCalledWith(expect.objectContaining({id: 2}), '上');
});

test('直接消除提示仍只点亮一对，不显示拖动箭头', () => {
  expect(showHint([[1, null, 1, 2, 2]])).toEqual([0, 2]);
  expect(hintArrow).not.toHaveBeenCalled();
});

test.each([true, false])('提示框标记整组前端的落点，按住和拖动时保留，取消时清除。横屏=%s', desktop => {
  const rows = [[1, 2, null, 3], [2, 1, 3, null]];
  const {table, event} = mount(rows, 'classic', desktop);
  const {x, y} = table.grid.center({row: 0, col: 2});
  const clear = jest.spyOn(table.path, 'clear');
  table.shortcut('hint');
  const outlines = box.mock.calls.filter(args => args[0] === table.path);
  expect(outlines).toHaveLength(3);
  expect(outlines.every(args => args[5] === x && args[6] === y)).toBe(true);
  clear.mockClear();
  table.press(event(0, 0));
  table.move(event(0, 1));
  expect(clear).not.toHaveBeenCalled();
  table.shortcut('cancel');
  expect(clear).toHaveBeenCalled();
});

test('残局长距离拖动指向另一张牌正上方的空格', () => {
  const {table} = mount([[null, null, null, null, null, null, null, null, 1],
    [null, 1, null, null, null, null, null, null, null]]);
  table.shortcut('hint');
  const {x, y} = table.grid.center({row: 0, col: 1});
  expect(table.message.string).toContain('向左拖 7 格');
  expect(box.mock.calls.find(args => args[0] === table.path).slice(5, 7)).toEqual([x, y]);
});

test('按下起点时整组提示保持，移动和取消不提交分数与牌面', () => {
  const { table, event, session, lit } = mount([[1, 2, null, 3], [2, 1, 3, null]]);
  const turn = session.turn;
  table.shortcut('hint');
  expect(table.message.string).toContain('向右拖 1 格');
  table.press(event(0, 0));
  expect([...lit]).toEqual([0, 1]);
  table.move(event(0, 1));
  expect(table.message.string).toContain('松开消除');
  expect(session.turn).toBe(turn);
  table.shortcut('cancel');
  table.release(event(0, 1));
  expect([...lit]).toEqual([]);
  expect(session.turn).toBe(turn);
  expect(table.tiles.get(0).node.pos).toEqual(table.grid.center({row: 0, col: 0}));
});

test('已有配对不能当作移动成功的预览，松手后恢复', () => {
  const { table, event, session } = mount([[1, 1, null], [3, 4, 5]]);
  const turn = session.turn;
  table.press(event(0, 0));
  table.move(event(0, 1));
  expect(table.message.string).toContain('未配对');
  table.release(event(0, 1));
  expect(session.turn).toBe(turn);
  expect(table.message.string).toContain('未形成新配对');
  table.tick(2);
  expect(table.message.string).not.toContain('未形成新配对');
});

test('旋转后的拖动预判与实际连消、飘分逐波一致，撤销还原', () => {
  const { table, event, session, nav } = mount([[1, 2, 1], [2, null, null], [3, 3, null], [null, null, null]]);
  const match = jest.spyOn(table.fx, 'match');
  table.press(event(1, 0));
  table.move(event(1, 1));
  expect(table.message.string).toContain('向下 1 格');
  table.release(event(1, 1));
  expect(match.mock.calls.map(([, points]) => points)).toEqual([100, 150]);
  expect(session.turn.score.total).toBe(250);
  expect(table.score.string).toBe('250');
  expect(table.steps.string).toBe('1');
  table.tick(5);
  expect(table.comboBar.scaleX).toBeCloseTo(.5);
  expect(table.message.string).toContain('连击');
  table.tick(5.1);
  expect(table.comboBar.parent.active).toBe(false);
  expect(table.message.string).toBe('最高连击 × 2');
  table.shortcut('undo');
  expect(session.turn.moves).toBe(0);
  expect(nav.redraw).toHaveBeenCalledTimes(1);
});

test('Esc 优先取消锤子，洗牌需确认后才扣道具', () => {
  const {table, session, nav} = mount([[1, 1], [2, 2]], 'classic', false);
  const stock = {...session.stock};
  table.shortcut('hammer');
  table.shortcut('cancel');
  expect(session.stock).toEqual(stock);
  expect(nav.pause).not.toHaveBeenCalled();
  table.shortcut('cancel');
  expect(nav.pause).toHaveBeenCalledTimes(1);
  table.shortcut('shuffle');
  expect(session.stock).toEqual(stock);
  nav.confirm.mock.calls[0][2]();
  expect(session.stock.reshuffle).toBe(stock.reshuffle - 1);
  expect(nav.redraw).toHaveBeenCalledTimes(1);
});

test('倒计时最后 5 秒每秒一次提醒，归零后只结算一次', () => {
  const {table, session, sound, nav} = mount([[1, 1], [2, 2]], 'timed60');
  table.tick(54);
  expect(sound.play).not.toHaveBeenCalled();
  for (let i = 0; i < 20; i++) table.tick(.25);
  expect(table.clock.string).toBe('00:01');
  expect(sound.play.mock.calls).toEqual(Array(5).fill(['tick']));
  table.tick(1);
  table.tick(1);
  expect(session.status).toBe('timeout');
  expect(nav.redraw).toHaveBeenCalledTimes(1);
});

// 从实际起点和终点生成按下、拖动、松开事件，覆盖单独调用 Session.drag 测不到的坐标和预览。
test.each([true, false])('12 关完整手势回放，预判和实际提交一致，横屏=%s', desktop => {
  const random = jest.spyOn(Math, 'random');
  try {
    for (const { id, seed, steps } of paths) {
      random.mockImplementation(mulberry32(seed));
      const session = new Session('classic', id);
      let {table, event, nav} = mountSession(session, desktop);
      for (const [action, index, delta] of steps) {
        if (action === 'shuffle') {
          if (session.status === 'stuck') session.reshuffle();
          else {
            table.shortcut('shuffle');
            nav.confirm.mock.calls[0][2]();
          }
          ({table, event, nav} = mountSession(session, desktop));
          continue;
        }
        const {moves, board} = session.turn;
        const row = Math.floor(index / board.width), col = index % board.width;
        const start = event(row, col);
        if (action === 'hammer') table.shortcut('hammer');
        table.press(start);
        if (delta) {
          const end = action === 'horizontal' ? event(row, col + delta) : event(row + delta, col);
          table.move(end);
          expect(table.message.string).toContain('松开消除');
          table.release(end);
        } else table.release(start);
        expect(session.turn.moves).toBe(moves + 1);
        expect(table.tiles.size).toBe(session.board.grid.flat().filter(Boolean).length);
      }
      expect(session.status).toBe('won');
    }
  } finally {
    random.mockRestore();
  }
});
