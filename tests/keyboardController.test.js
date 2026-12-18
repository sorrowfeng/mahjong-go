// keyboardController.test.js — 键盘控制器（DOM 层）jsdom 测试
import { createKeyboardController } from '../js/keyboardNav.js';
import { DIR } from '../js/constants.js';
import { getTileElement, renderBoard } from '../js/renderer.js';
import { findHint } from '../js/hintSystem.js';

afterEach(() => {
  document.body.innerHTML = '';
});

// 构造一个可控的 state 与 fake DOM 元素
function makeEnv() {
  // 2×3 棋盘，所有格有牌
  const grid = [];
  let n = 0;
  for (let r = 0; r < 2; r++) {
    const row = [];
    for (let c = 0; c < 3; c++) {
      row.push({
        instanceId: 100 + n,
        tileTypeId: 0,
        type: 'wan', value: 1, label: '1',
        topChar: '一', bottomChar: '万', image: null,
      });
      n++;
    }
    grid.push(row);
  }
  const state = { width: 3, height: 2, grid };

  // fake DOM 元素：提供 classList / getBoundingClientRect / style
  const els = new Map();
  for (const row of grid) for (const t of row) {
    if (!t) continue;
    const el = {
      instanceId: t.instanceId,
      classList: { _set: new Set(),
        add(c) { this._set.add(c); }, remove(c) { this._set.delete(c); },
        toggle(c, on) { on ? this._set.add(c) : this._set.delete(c); },
        contains(c) { return this._set.has(c); } },
      style: {},
      isConnected: true,
      getBoundingClientRect() {
        // 模拟 60×80 牌，从 10,10 起排
        return { left: 10 + t.instanceId * 70, top: 10 + t.instanceId * 90, width: 60, height: 80 };
      },
    };
    els.set(t.instanceId, el);
  }

  const boardEl = document.createElement('div');
  boardEl.id = 'board';
  boardEl.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 });
  document.body.appendChild(boardEl);

  return { state, els, boardEl };
}

// 构造一个所有格 typeId 相同（可配对）的状态：便于 Enter 直接消除
function makeEnvDirectPair() {
  const env = makeEnv();
  // 让每个 tile 的 tileTypeId 都不同会破坏配对；这里全部用 0 → 任意两格可配对
  return env;
}

describe('createKeyboardController', () => {
  test('enable 后光标默认隐藏，首次方向键才点亮', () => {
    const { state, els } = makeEnv();
    const calls = { click: [], drag: [] };
    const ctrl = createKeyboardController({
      getState: () => state,
      getPhase: () => 'IDLE',
      getTileElement: (id) => els.get(id) || null,
      handleTileClick: (p) => { calls.click.push(p); },
      handleDragEnd: (d) => { calls.drag.push(d); },
    });
    ctrl.enable();
    expect(ctrl.isEnabled()).toBe(true);
    // 默认隐藏：鼠标玩家看不到棋盘中央的闪烁框
    expect(document.getElementById('kb-cursor')).toBeNull();
    // 首次按下方向键 → 光标点亮
    ctrl.handleKey({ key: 'ArrowRight', preventDefault: () => {} });
    expect(document.getElementById('kb-cursor')).not.toBeNull();
    ctrl.disable();
    expect(document.getElementById('kb-cursor')).toBeNull();
  });

  test('方向键移动光标（箭头处理返回非 false）', () => {
    const { state, els } = makeEnv();
    const ctrl = createKeyboardController({
      getState: () => state,
      getPhase: () => 'IDLE',
      getTileElement: (id) => els.get(id) || null,
      handleTileClick: () => {},
      handleDragEnd: () => {},
    });
    ctrl.enable();
    ctrl.setCursor(0, 0);
    const e = { key: 'ArrowRight', preventDefault: () => {} };
    const result = ctrl.handleKey(e);
    // 方向键被处理（不会 undefined/没拦截）
    expect(result).not.toBe(false);
    ctrl.disable();
  });

  test('对可配对格按 Enter 触发 handleTileClick', () => {
    const { state, els } = makeEnvDirectPair();
    const calls = { click: [], drag: [] };
    const ctrl = createKeyboardController({
      getState: () => state,
      getPhase: () => 'IDLE',
      getTileElement: (id) => els.get(id) || null,
      handleTileClick: (p) => { calls.click.push(p); },
      handleDragEnd: (d) => { calls.drag.push(d); },
    });
    ctrl.enable();
    ctrl.setCursor(0, 0);
    ctrl.handleKey({ key: 'Enter', preventDefault: () => {} });
    // 有直接配对 → 走点击消除
    expect(calls.click.length).toBe(1);
    expect(calls.click[0]).toEqual({ row: 0, col: 0 });
    expect(calls.drag.length).toBe(0);
    ctrl.disable();
  });

  test('非对局阶段（ANIMATING）不响应键盘', () => {
    const { state, els } = makeEnv();
    const calls = { click: [], drag: [] };
    const ctrl = createKeyboardController({
      getState: () => state,
      getPhase: () => 'ANIMATING',
      getTileElement: (id) => els.get(id) || null,
      handleTileClick: (p) => { calls.click.push(p); },
      handleDragEnd: (d) => { calls.drag.push(d); },
    });
    ctrl.enable();
    ctrl.setCursor(0, 0);
    ctrl.handleKey({ key: 'Enter', preventDefault: () => {} });
    expect(calls.click.length).toBe(0);
    ctrl.disable();
  });

  test('disable 后键盘事件被忽略', () => {
    const { state, els } = makeEnvDirectPair();
    const calls = { click: [] };
    const ctrl = createKeyboardController({
      getState: () => state,
      getPhase: () => 'IDLE',
      getTileElement: (id) => els.get(id) || null,
      handleTileClick: (p) => { calls.click.push(p); },
      handleDragEnd: () => {},
    });
    ctrl.disable();
    ctrl.handleKey({ key: 'Enter', preventDefault: () => {} });
    expect(calls.click.length).toBe(0);
  });

  test('无直接配对时 Enter 选中起点，方向键+回车执行拖拽', () => {
    // 构造 1×4 棋盘，牌各不同（无直接配对），有空格制造移动空间：
    // [T0][T1][空][T2]  → 起点 T0 向左无牌可拖，向右 group=[T0,T1] 可右移1格
    const grid = [[]];
    const types = [0, 1, 2];
    for (let c = 0; c < 4; c++) {
      if (c === 2) { grid[0].push(null); continue; }
      const tid = types[c];
      grid[0].push({
        instanceId: 200 + c, tileTypeId: tid, type: 'wan', value: tid + 1,
        label: String(tid + 1), topChar: '一', bottomChar: '万', image: null,
      });
    }
    const state = { width: 4, height: 1, grid };
    const els = new Map();
    const boardEl = document.createElement('div');
    boardEl.id = 'board';
    boardEl.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 100 });
    document.body.appendChild(boardEl);
    for (let c = 0; c < 4; c++) {
      const t = grid[0][c];
      if (!t) continue;
      const el = {
        classList: { _set: new Set(), add(x) { this._set.add(x); }, remove(x) { this._set.delete(x); }, toggle(x, on) { on ? this._set.add(x) : this._set.delete(x); }, contains(x) { return this._set.has(x); } },
        style: {}, isConnected: true,
        getBoundingClientRect: () => ({ left: 10 + c * 70, top: 10, width: 60, height: 80 }),
      };
      els.set(t.instanceId, el);
    }

    const calls = { click: [], drag: [] };
    const ctrl = createKeyboardController({
      getState: () => state,
      getPhase: () => 'IDLE',
      getTileElement: (id) => els.get(id) || null,
      handleTileClick: (p) => { calls.click.push(p); },
      handleDragEnd: (d) => { calls.drag.push(d); },
    });
    ctrl.enable();
    ctrl.setCursor(0, 0); // T0 无直接配对

    // 第一次 Enter：选中起点（不消除）
    ctrl.handleKey({ key: 'Enter', preventDefault: () => {} });
    expect(calls.click.length).toBe(0);
    expect(calls.drag.length).toBe(0);

    // 方向键向右：预选拖拽方向
    ctrl.handleKey({ key: 'ArrowRight', preventDefault: () => {} });

    // 回车：执行拖拽
    ctrl.handleKey({ key: 'Enter', preventDefault: () => {} });
    expect(calls.drag.length).toBe(1);
    const drag = calls.drag[0];
    expect(drag.direction).toBe(DIR.HORIZONTAL);
    expect(drag.delta).toBeGreaterThan(0);

    ctrl.disable();
  });

  test('Esc 取消起点选中', () => {
    const { state, els } = makeEnv(); // 全部同 typeId 可配对，但用无配对语义构造
    // 用 distinct types 棋盘避免 Enter 直接消除
    const grid = [[]];
    for (let c = 0; c < 4; c++) {
      if (c === 2) { grid[0].push(null); continue; }
      grid[0].push({ instanceId: 300 + c, tileTypeId: c, type: 'wan', value: c + 1, label: String(c + 1), topChar: '一', bottomChar: '万', image: null });
    }
    const s2 = { width: 4, height: 1, grid };
    const els2 = new Map();
    document.body.appendChild(Object.assign(document.createElement('div'), { id: 'board', getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 100 }) }));
    for (let c = 0; c < 4; c++) {
      const t = grid[0][c];
      if (!t) continue;
      els2.set(t.instanceId, { classList: { _set: new Set(), add() {}, remove() {}, toggle() {}, contains: () => false }, style: {}, isConnected: true, getBoundingClientRect: () => ({ left: 10 + c * 70, top: 10, width: 60, height: 80 }) });
    }
    const calls = { drag: [] };
    const ctrl = createKeyboardController({
      getState: () => s2,
      getPhase: () => 'IDLE',
      getTileElement: (id) => els2.get(id) || null,
      handleTileClick: () => {},
      handleDragEnd: (d) => { calls.drag.push(d); },
    });
    ctrl.enable();
    ctrl.setCursor(0, 0);
    ctrl.handleKey({ key: 'Enter', preventDefault: () => {} }); // 选中起点
    ctrl.handleKey({ key: 'Escape', preventDefault: () => {} }); // 取消
    ctrl.handleKey({ key: 'ArrowRight', preventDefault: () => {} }); // 取消后方向键应只移动光标/不执行
    ctrl.handleKey({ key: 'Enter', preventDefault: () => {} }); // 无起点时 Enter 只是重选起点
    expect(calls.drag.length).toBe(0);
    ctrl.disable();
  });
});

function keyboardGame(rows) {
  let id = 0;
  const grid = rows.map(row => row.map(t => t === null ? null : { instanceId: id++, tileTypeId: t, type: 'wan' }));
  const state = { grid, height: grid.length, width: grid[0].length };
  document.body.innerHTML = '<div id="board"></div>';
  const board = document.getElementById('board');
  renderBoard(state, board);
  const handleDragEnd = jest.fn();
  const announce = jest.fn();
  const ctrl = createKeyboardController({
    getState: () => state, getPhase: () => 'IDLE', getTileElement, handleDragEnd, announce,
  });
  ctrl.enable();
  const press = (...keys) => keys.forEach(key => ctrl.handleKey({ key, preventDefault() {} }));
  return { state, board, ctrl, handleDragEnd, announce, press };
}

const rightTwo = [[1, 2, null, null], [2, null, 1, null]];
const downTwo = rightTwo[0].map((_, i) => rightTwo.map(row => row[i]));
test.each([
  ['ArrowRight', '右', rightTwo],
  ['ArrowDown', '下', downTwo],
])('重复按 %s 可执行两格提示，超过边界时维持两格', (key, label, rows) => {
  const { state, board, ctrl, handleDragEnd, announce, press } = keyboardGame(rows);
  const { start, group, direction, delta } = findHint(state);
  expect(delta).toBe(2);
  ctrl.setCursor(start.row, start.col);
  press('Enter', key);
  expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('向' + label + '拖 1 格，无法消除'));
  press(key, key);
  expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('向' + label + '拖 2 格，可消除'));
  expect(board.querySelectorAll('.tile--hint')).toHaveLength(2);
  expect(board.querySelectorAll('.tile__hint-arrow')).toHaveLength(1);
  expect(handleDragEnd).not.toHaveBeenCalled();
  press('Enter');
  expect(handleDragEnd).toHaveBeenCalledWith({ group, direction, delta });
  expect(board.querySelector('.tile--hint,.tile__hint-arrow,.kb-origin')).toBeNull();
});

test('反向重选从一格开始，旧高亮和取消后的箭头清除', () => {
  const { board, ctrl, announce, press, handleDragEnd } = keyboardGame([[null, null, 1, 2, 3, null, null]]);
  ctrl.setCursor(0, 3);
  press('Enter', 'ArrowRight', 'ArrowRight', 'ArrowLeft');
  expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('向左拖 1 格'));
  const cols = Array.from(board.querySelectorAll('.tile--hint'), el => el.dataset.col);
  expect(cols).toEqual(['2', '3']);
  expect(board.querySelector('.tile__hint-arrow').dataset.dir).toBe('left');
  press('Escape');
  expect(board.querySelector('.tile--hint,.tile__hint-arrow,.kb-origin')).toBeNull();
  expect(handleDragEnd).not.toHaveBeenCalled();
});

test('改选受阻方向后，不会提交上一次预览，随后可向上移动两格', () => {
  const { board, ctrl, announce, press, handleDragEnd } = keyboardGame([[null], [null], [1]]);
  ctrl.setCursor(2, 0);
  press('Enter', 'ArrowUp', 'ArrowDown', 'Enter');
  expect(announce).toHaveBeenLastCalledWith('无法向下移动');
  expect(board.querySelector('.tile__hint-arrow')).toBeNull();
  expect(handleDragEnd).not.toHaveBeenCalled();
  press('ArrowUp', 'ArrowUp', 'Enter');
  expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('向上拖 2 格'));
  expect(handleDragEnd).toHaveBeenCalledWith(expect.objectContaining({ direction: DIR.VERTICAL, delta: -2 }));
});
