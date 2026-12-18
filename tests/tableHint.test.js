import { createTile } from '../assets/scripts/core/tileDefinitions';
import { Session } from '../assets/scripts/game/Session';
import { Table } from '../assets/scripts/views/Table';
import { hintArrow, tileNode } from '../assets/scripts/views/kit';

// 保留实际的提示搜索和桌面坐标转换，只替换引擎绘制。
jest.mock('cc', () => ({Node: {EventType: {}}}), {virtual: true});
jest.mock('../assets/scripts/views/kit', () => ({
  palettes: {default: {}},
  box: () => {},
  label: () => ({}),
  button: () => ({}),
  node: () => ({addComponent: () => ({}), on: () => {}}),
  tileNode: jest.fn(),
  hintArrow: jest.fn(),
}));

function showHint(rows) {
  const session = new Session();
  const width = rows[0].length;
  const grid = rows.map((line, row) => line.map((type, col) =>
    type === null ? null : createTile(type, row * width + col)));
  session.turn.board = {width, height: grid.length, grid};
  const lit = new Set();
  tileNode.mockImplementation((_, tile) => ({
    node: {id: tile.instanceId, setPosition: () => {}},
    paint: active => active ? lit.add(tile.instanceId) : lit.delete(tile.instanceId),
  }));
  hintArrow.mockClear();
  const table = new Table({addComponent: () => ({})}, 1145, session, {theme: 'default'},
    {play: () => {}}, {}, false, true);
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
