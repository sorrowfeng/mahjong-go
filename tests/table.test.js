import { Session } from '../js/session.js';
import { Table } from '../js/table.js';
import { createTile } from '../js/tileDefinitions.js';
import { useMemoryStorage } from './memoryStorage.js';
import { mulberry32 } from '../js/modes.js';
import paths from './levelPaths.json';

let root;
let table;

beforeEach(() => {
  useMemoryStorage();
  jest.useFakeTimers();
  document.body.innerHTML = '';
  root = document.createElement('div');
  root.className = 'test-stage';
  document.body.appendChild(root);
  table = null;
});
afterEach(() => {
  if (table) table.destroy();
  jest.restoreAllMocks();
  jest.useRealTimers();
  document.body.innerHTML = '';
});

function mountSession(session, desktop = true) {
  if (table) table.destroy();
  root.innerHTML = '';
  const nav = { pause: jest.fn(), redraw: jest.fn(), confirm: jest.fn(), useCard: jest.fn() };
  const sound = { play: jest.fn() };
  table = new Table(root, 1145, session, { theme: 'default', animSpeed: 1, colorBlind: false, leftHanded: false },
    sound, nav, false, desktop);
  table.local = e => e.point;
  const event = (row, col) => ({ pointerId: 1, button: 0, point: table.grid.center({ row, col }), preventDefault() {} });
  return { session, table, nav, sound, event };
}

function mount(rows, mode = 'classic', desktop = true) {
  const session = new Session(mode);
  const width = rows[0].length;
  const grid = rows.map((line, row) => line.map((type, col) => type === null ? null : createTile(type, row * width + col)));
  session.turn.board = { width, height: grid.length, grid };
  session.evaluate();
  return mountSession(session, desktop);
}

const litIds = () => [...root.querySelectorAll('.tile.lit')].map(el => Number(el.dataset.instanceId));
const arrowRot = () => root.querySelector('.hint-arrow')?.style.getPropertyValue('--arrow-rot');

test('提示高亮整组、箭头与文案；转置后箭头朝上，直消提示不带箭头', () => {
  let m = mount([[1, 2, null, 3], [2, 1, 3, null]]);
  m.table.useAid('hint');
  expect(litIds()).toEqual([0, 1]);
  expect(arrowRot()).toBe('0deg');
  expect(root.querySelector('.hint-arrow').parentElement.dataset.instanceId).toBe('0');
  expect(m.table.message.string).toBe('向右拖 1 格');

  m = mount([[null, 1, 2, 3], [null, 2, 3, 1]]);
  m.table.useAid('hint');
  expect(litIds()).toEqual([1, 2]);
  expect(arrowRot()).toBe('180deg');
  expect(m.table.message.string).toBe('向左拖 1 格');

  m = mount([[null, 1, 2, 3], [null, 2, 3, 1], [null, null, null, null], [null, null, null, null], [null, null, null, null]]);
  m.table.useAid('hint');
  expect(litIds()).toEqual([1, 2]);
  expect(m.table.grid.transpose).toBe(true);
  expect(arrowRot()).toBe('-90deg');
  expect(m.table.message.string).toBe('向上拖 1 格');

  m = mount([[1, null, 1, 2, 2]]);
  m.table.useAid('hint');
  expect(litIds()).toEqual([0, 2]);
  expect(root.querySelector('.hint-arrow')).toBeNull();
  expect(m.table.message.string).toBe('点击金色牌');
});

test('提示路径标记整组前端的落点；按住和拖动时保留，取消时清除且不提交', () => {
  const { table, event, session, nav, sound } = mount([[1, 2, null, 3], [2, 1, 3, null]]);
  const { x, y } = table.grid.center({ row: 0, col: 2 });
  table.shortcut('hint');
  expect(sound.play).toHaveBeenLastCalledWith('hint');
  const boxes = [...root.querySelectorAll('.hint-layer .box')];
  expect(boxes).toHaveLength(3);
  for (const el of boxes) {
    expect(el.style.left).toBe('calc(50% + ' + x + 'px)');
    expect(el.style.top).toBe('calc(50% - ' + y + 'px)');
  }
  const turn = session.turn;
  table.press(event(0, 0));
  expect(litIds()).toEqual([0, 1]);
  table.move(event(0, 1));
  expect(table.message.string).toContain('松开消除');
  expect(session.turn).toBe(turn);
  table.shortcut('cancel');
  expect(root.querySelectorAll('.hint-layer .box')).toHaveLength(0);
  expect(litIds()).toEqual([]);
  table.release(event(0, 1));
  expect(session.turn).toBe(turn);
  expect(nav.redraw).not.toHaveBeenCalled();
  const tile = root.querySelector('.tile[data-instance-id="0"]');
  expect(tile.style.getPropertyValue('--tx')).toBe('0px');
});

test('残局长距离拖动指向另一张牌正上方的空格', () => {
  const { table } = mount([[null, null, null, null, null, null, null, null, 1],
    [null, 1, null, null, null, null, null, null, null]]);
  table.shortcut('hint');
  const { x, y } = table.grid.center({ row: 0, col: 1 });
  expect(table.message.string).toContain('向左拖 7 格');
  const last = [...root.querySelectorAll('.hint-layer .box')][0];
  expect(last.style.left).toBe('calc(50% + ' + x + 'px)');
  expect(last.style.top).toBe('calc(50% - ' + y + 'px)');
  expect(root.querySelectorAll('.hint-path-svg polygon').length).toBe(6);
});

test('已有配对不能作为移动成功预览，松手回弹并在 tick 后恢复提示', () => {
  const { table, event, session } = mount([[1, 1, null], [3, 4, 5]]);
  const turn = session.turn;
  table.press(event(0, 0));
  table.move(event(0, 1));
  expect(table.message.string).toContain('未配对');
  table.release(event(0, 1));
  expect(session.turn).toBe(turn);
  expect(table.message.string).toContain('未形成新配对');
  expect(table.busy).toBe(true);
  jest.advanceTimersByTime(500);
  expect(table.busy).toBe(false);
  table.tick(2);
  expect(table.message.string).not.toContain('未形成新配对');
});

test('旋转后的拖动预判与实际连消一致，连击条衰减，撤销还原并重绘', () => {
  const { table, event, session, nav, sound } = mount([[1, 2, 1], [2, null, null], [3, 3, null], [null, null, null]]);
  expect(table.grid.transpose).toBe(true);
  const match = jest.spyOn(table.fx, 'match');
  table.press(event(1, 0));
  table.move(event(1, 1));
  expect(table.message.string).toContain('向下 1 格');
  expect(table.message.string).toContain('松开消除');
  table.release(event(1, 1));
  jest.advanceTimersByTime(3000);
  expect(match.mock.calls.map(call => call[1])).toEqual([100, 150]);
  expect(session.turn.score.total).toBe(250);
  expect(table.score.string).toBe('250');
  expect(table.steps.string).toBe('1');
  expect(sound.play.mock.calls.map(call => call[0])).toEqual(expect.arrayContaining(['slide', 'match0', 'match1']));
  table.tick(5);
  expect(table.comboBar.el.style.width).toBe('50%');
  expect(table.comboBar.active()).toBe(true);
  expect(table.message.string).toContain('连击');
  table.tick(5.1);
  expect(table.comboBar.active()).toBe(false);
  expect(table.message.string).toBe('最高连击 × 2');
  table.shortcut('undo');
  expect(session.turn.moves).toBe(0);
  expect(nav.redraw).toHaveBeenCalledTimes(1);
  expect(table.toolLabels.get('undo').string).toBe('撤销');
});

test('Esc 优先取消锤子，确认后才扣洗牌卡，倒计时最后 5 秒每秒提醒且超时只结算一次', () => {
  let m = mount([[1, 1], [2, 2]], 'classic', false);
  const stock = { ...m.session.stock };
  m.table.shortcut('hammer');
  expect(m.table.hammer).toBe(true);
  m.table.shortcut('cancel');
  expect(m.table.hammer).toBe(false);
  expect(m.nav.pause).not.toHaveBeenCalled();
  m.table.shortcut('cancel');
  expect(m.nav.pause).toHaveBeenCalledTimes(1);
  m.table.shortcut('shuffle');
  expect(m.session.stock).toEqual(stock);
  expect(m.nav.confirm.mock.calls[0][0]).toBe('重新洗牌');
  jest.spyOn(Math, 'random').mockReturnValue(0.37);
  m.nav.confirm.mock.calls[0][2]();
  expect(m.session.stock.reshuffle).toBe(stock.reshuffle - 1);
  expect(m.nav.redraw).toHaveBeenCalledTimes(1);

  m = mount([[1, 1], [2, 2]], 'timed60', true);
  m.table.tick(54);
  expect(m.sound.play).not.toHaveBeenCalled();
  for (let i = 0; i < 20; i++) m.table.tick(0.25);
  expect(m.table.clock.string).toBe('00:01');
  expect(m.sound.play.mock.calls).toEqual(Array(5).fill(['tick']));
  m.table.tick(1);
  m.table.tick(1);
  expect(m.session.status).toBe('timeout');
  expect(m.nav.redraw).toHaveBeenCalledTimes(1);
});

test.each([true, false])('12 关完整手势回放，预判和实际提交一致，横屏=%s', desktop => {
  const random = jest.spyOn(Math, 'random');
  try {
    for (const { id, seed, steps } of paths) {
      random.mockImplementation(mulberry32(seed));
      const session = new Session('classic', id);
      let mounted = mountSession(session, desktop);
      for (const [action, index, delta] of steps) {
        const { table: t, event, nav } = mounted;
        if (action === 'shuffle') {
          if (session.status === 'stuck') session.reshuffle();
          else {
            t.shortcut('shuffle');
            nav.confirm.mock.calls[0][2]();
          }
          mounted = mountSession(session, desktop);
          continue;
        }
        const { moves, board } = session.turn;
        const row = Math.floor(index / board.width), col = index % board.width;
        const start = event(row, col);
        if (action === 'hammer') t.shortcut('hammer');
        t.press(start);
        if (delta) {
          const end = action === 'horizontal' ? event(row, col + delta) : event(row + delta, col);
          t.move(end);
          expect(t.message.string).toContain('松开消除');
          t.release(end);
        } else t.release(start);
        expect(session.turn.moves).toBe(moves + 1);
        jest.advanceTimersByTime(5000);
        // 动画计时器走完后，DOM 中保留的牌与逻辑棋盘一致。
        expect(t.tiles.size).toBe(session.board.grid.flat().filter(Boolean).length);
        expect(t.busy).toBe(false);
      }
      expect(session.status).toBe('won');
      mounted.table.destroy();
      table = null;
    }
  } finally {
    random.mockRestore();
  }
});