import { practice } from '../assets/scripts/views/Practice';
import { node } from '../assets/scripts/views/kit';
import { useMemoryStorage } from './memoryStorage';

// 只跳过绘制和缓动时间。测试使用实际移动边界、新配对判定和逐波连锁。
jest.mock('cc', () => ({
  Node: {EventType: {TOUCH_START: 'press', TOUCH_MOVE: 'move', TOUCH_END: 'release', TOUCH_CANCEL: 'cancel'}},
  Vec3: class { constructor(x, y) { this.x = x; this.y = y; } },
  tween: () => ({delay() { return this; }, to() { return this; }, call(f) { f(); return this; }, start() {}}),
}), {virtual: true});
jest.mock('../assets/scripts/views/TableEffects', () => ({
  TableEffects: class { miss() {} match() {} }, drawTray() {},
}));
jest.mock('../assets/scripts/views/kit', () => {
  function node(parent, name, width, height) {
    const view = {
      parent, name, width, height, children: [], activeInHierarchy: true,
      on(type, f) { this[type] = f; },
      addComponent() { return {clear() {}}; },
      getComponent() { return {convertToNodeSpaceAR: p => p}; },
      setPosition(x, y) { this.x = x; this.y = y; },
      destroy() { this.activeInHierarchy = false; },
    };
    parent?.children.push(view);
    return view;
  }
  return {
    node, hintArrow: () => ({}), box() {},
    label: (parent, string) => Object.assign(node(parent, 'label'), {string}),
    button: (parent, _, string, x, y, w, h, click) => Object.assign(node(parent, 'button'), {string, click}),
    tileNode: (parent, tile) => ({node: node(parent, tile.label), paint() {}}),
  };
});

test.each([true, false])('三节可以分别切换或重练，演示不算完成，练习不动存档。横屏=%s', desktop => {
  const storage = useMemoryStorage();
  const writes = jest.spyOn(storage, 'setItem');
  const deletes = jest.spyOn(storage, 'removeItem');
  const root = node(null);
  const sound = jest.fn();
  practice(root, {}, desktop, sound);
  const page = () => root.children.find(item => item.activeInHierarchy);
  const tray = () => page().children.find(item => item.name === 'Exercise');
  const buttons = () => page().children.filter(item => item.name === 'button');
  const event = (name, steps = 0, cols = 4) => {
    const candidates = tray().children.filter(tile => tile.name === name);
    const {x, y} = name === '三万' ? candidates[1] : candidates[0];
    return {getID: () => 1, getUILocation: () => ({x: x + steps * tray().width / cols, y})};
  };

  buttons()[3].click();
  expect(buttons()[0].string).toBe('1  点击配对');
  tray().press(event('中'));
  tray().release(event('中', 1));
  expect(buttons()[0].string).not.toContain('★');
  tray().press(event('中'));
  tray().release(event('中'));
  expect(buttons()[0].string).toContain('★');
  expect(buttons()[3].string).toBe('再练本节');

  buttons()[2].click();
  tray().press(event('一筒'));
  tray().release(event('一筒', 1, 5));
  expect(sound).toHaveBeenCalledWith('match1');
  expect(buttons()[2].string).toContain('★');
  buttons()[4].click();
  expect(buttons()[1].string).toBe('2  整组移动');
  sound.mockClear();
  tray().press(event('三万'));
  tray().release(event('三万', 1));
  expect(sound).toHaveBeenCalledWith('miss');
  expect(buttons()[1].string).not.toContain('★');
  sound.mockClear();
  const start = event('三万');
  const end = event('三万', 2);
  tray().press(start);
  tray().move(end);
  tray().cancel(end);
  tray().press(start);
  tray().move(end);
  tray().release(end);
  expect(buttons().slice(0, 3).every(tab => tab.string.startsWith('★'))).toBe(true);
  expect(tray().children.find(item => item.string === '全部练习完成')).toBeDefined();
  buttons()[3].click();
  expect(buttons()[3].string).toBe('看演示');
  expect(writes).not.toHaveBeenCalled();
  expect(deletes).not.toHaveBeenCalled();
});
