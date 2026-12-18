/**
 * dragController 测试 —— 依赖注入 + 指针事件流转（jsdom 真 DOM）
 *
 * 验证架构债修复后的关键契约：
 *   - initDragController(boardEl, { getState, getPhase, onDragEnd, onTileClick })
 *   - phase 非 IDLE 时只转发排队点击
 *   - 拖动沿运动方向单向收集牌组（与 hintSystem 共用 collectDragGroup）
 */

import { initDragController } from '../js/dragController.js';
import { animateHint } from '../js/animationController.js';
import { findHint } from '../js/hintSystem.js';
import { renderBoard } from '../js/renderer.js';
import { TILE_WIDTH, TILE_HEIGHT, TILE_GAP } from '../js/constants.js';

function makeTile(instanceId) {
  return {
    instanceId,
    tileTypeId: 0,
    type: 'wan',
    value: 1,
    label: '一万',
    topChar: '一',
    bottomChar: '万',
    image: 'assets/images/tiles/wan_1.png',
  };
}

// 2×3 棋盘，整行铺满 3 张牌
function makeState() {
  const t0 = makeTile(1);
  const t1 = makeTile(2);
  const t2 = makeTile(3);
  return {
    width: 3,
    height: 2,
    grid: [[t0, t1, t2], [null, null, null]],
  };
}

function mountBoard(state = makeState()) {
  document.body.innerHTML = '<div id="board"></div>';
  const boardEl = document.getElementById('board');
  renderBoard(state, boardEl);
  return boardEl;
}

function mouse(type, x, y, target) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  (target || document.getElementById('board')).dispatchEvent(e);
}

test('横向拖动：向拖动侧单向收集牌组并回调 onDragEnd', () => {
  const boardEl = mountBoard();
  const onDragEnd = jest.fn();
  const onTileClick = jest.fn();

  initDragController(boardEl, {
    getState: makeState,
    getPhase: () => 'IDLE',
    onDragEnd,
    onTileClick,
  });

  const startTile = boardEl.querySelector('[data-col="0"]'); // 从段首向右拖

  mouse('mousedown', 100, 100, startTile);
  mouse('mousemove', 130, 100); // 超过阈值，锁定横向、向右收集
  mouse('mouseup', 130, 100);

  expect(onDragEnd).toHaveBeenCalledTimes(1);
  const arg = onDragEnd.mock.calls[0][0];
  expect(arg.direction).toBe('horizontal');
  // 从段首(col0)向右拖：整行 3 张一起动（与 hintSystem 同源 collectDragGroup）
  expect(arg.group.length).toBe(3);
  expect(onTileClick).not.toHaveBeenCalled();
});

test('只点击不拖动：触发 onTileClick', () => {
  const boardEl = mountBoard();
  const onDragEnd = jest.fn();
  const onTileClick = jest.fn();

  initDragController(boardEl, {
    getState: makeState,
    getPhase: () => 'IDLE',
    onDragEnd,
    onTileClick,
  });

  mouse('mousedown', 100, 100, boardEl.querySelector('[data-col="1"]'));
  mouse('mouseup', 100, 100); // 未超过阈值

  expect(onTileClick).toHaveBeenCalledTimes(1);
  expect(onTileClick).toHaveBeenCalledWith({ row: 0, col: 1 });
  expect(onDragEnd).not.toHaveBeenCalled();
});

test('phase 非 IDLE（动画中）：不进入拖拽，但点击会转发（供排队跟手）', () => {
  const boardEl = mountBoard();
  const onDragEnd = jest.fn();
  const onTileClick = jest.fn();

  initDragController(boardEl, {
    getState: makeState,
    getPhase: () => 'ANIMATING',
    onDragEnd,
    onTileClick,
  });

  // 动画期间按下后拖动：lockedOut 使拖拽被忽略，不触发 onDragEnd
  mouse('mousedown', 100, 100, boardEl.querySelector('[data-col="0"]'));
  mouse('mousemove', 130, 100);
  mouse('mouseup', 130, 100);

  expect(onDragEnd).not.toHaveBeenCalled();
  // 动画期间的点按被转发为排队点击（handleTileClick 会缓存到动画结束后执行）
  expect(onTileClick).toHaveBeenCalledTimes(1);
  expect(onTileClick).toHaveBeenCalledWith({ row: 0, col: 0 });
});

test('phase 非 IDLE（动画中）：纯点击同样转发为排队点击', () => {
  const boardEl = mountBoard();
  const onDragEnd = jest.fn();
  const onTileClick = jest.fn();

  initDragController(boardEl, {
    getState: makeState,
    getPhase: () => 'ANIMATING',
    onDragEnd,
    onTileClick,
  });

  mouse('mousedown', 100, 100, boardEl.querySelector('[data-col="1"]'));
  mouse('mouseup', 100, 100);

  expect(onDragEnd).not.toHaveBeenCalled();
  expect(onTileClick).toHaveBeenCalledTimes(1);
  expect(onTileClick).toHaveBeenCalledWith({ row: 0, col: 1 });
});

test('负方向拖动：只收集起点左侧的牌（单向）', () => {
  const boardEl = mountBoard();
  const onDragEnd = jest.fn();
  const onTileClick = jest.fn();

  initDragController(boardEl, {
    getState: makeState,
    getPhase: () => 'IDLE',
    onDragEnd,
    onTileClick,
  });

  const startTile = boardEl.querySelector('[data-col="2"]'); // 从段尾向左拖

  mouse('mousedown', 200, 100, startTile);
  mouse('mousemove', 170, 100); // 向左
  mouse('mouseup', 170, 100);

  const arg = onDragEnd.mock.calls[0][0];
  expect(arg.direction).toBe('horizontal');
  expect(arg.group.length).toBe(3); // col0/1/2 整段（起点是段尾，左侧全相邻）
});

function startGame(rows) {
  let id = 0;
  const grid = rows.map(row => row.map(type => type === null ? null : { ...makeTile(id++), tileTypeId: type }));
  const state = { grid, height: grid.length, width: grid[0].length };
  const board = mountBoard(state);
  const onDragEnd = jest.fn();
  const onTileClick = jest.fn();
  initDragController(board, { getState: () => state, getPhase: () => 'IDLE', onDragEnd, onTileClick });
  return { state, board, onDragEnd, onTileClick };
}

const right = [[1, 2, null, 3], [2, 1, 3, null]];
const left = [[null, 1, 2, 3], [null, 2, 3, 1]];
const transpose = rows => rows[0].map((_, c) => rows.map(row => row[c]));

test.each([
  ['right', 2, right],
  ['right', 1, [[1, null, null], [null, null, 1]]],
  ['left', 2, left],
  ['down', 2, transpose(right)],
  ['up', 2, transpose(left)],
  ['left', 1, [[null, 2, 1], [2, 1, null]]],
])('从 %s 箭头拖动时，真实选组与提示的 %i 张牌一致', (direction, count, rows) => {
  const { state, board, onDragEnd } = startGame(rows);
  const hint = findHint(state);
  expect(hint.group).toHaveLength(count);
  animateHint(hint.group, hint);
  const origin = board.querySelector('.tile--hint-origin');
  expect(origin.querySelector('.tile__hint-arrow').dataset.dir).toBe(direction);
  const lit = Array.from(board.querySelectorAll('.tile--hint'));
  expect(lit).toHaveLength(count);
  mouse('mousedown', 100, 100, origin);
  mouse('mousemove', 101, 101);
  expect(Array.from(board.querySelectorAll('.tile--hint'))).toEqual(lit);
  const dx = hint.direction === 'horizontal' ? hint.delta * (TILE_WIDTH + TILE_GAP) : 0;
  const dy = hint.direction === 'vertical' ? hint.delta * (TILE_HEIGHT + TILE_GAP) : 0;
  mouse('mousemove', 100 + dx, 100 + dy);
  expect(board.querySelector('.tile--hint,.tile--hint-origin,.tile__hint-arrow')).toBeNull();
  expect(Array.from(board.querySelectorAll('.tile--selected'))).toEqual(lit);
  mouse('mouseup', 100 + dx, 100 + dy);
  expect(onDragEnd).toHaveBeenCalledWith({ group: hint.group, direction: hint.direction, delta: hint.delta });
  expect(board.querySelector('.tile--selected')).toBeNull();
});

test.each([true, false])('反向拖过起点后，旧组复位且只提交新组（收到反向移动事件 %s）', move => {
  const { board, onDragEnd } = startGame([[null, 1, 2, 3, null]]);
  const [first, middle, last] = board.children;
  mouse('mousedown', 100, 100, middle);
  mouse('mousemove', 164, 100);
  expect(Array.from(board.querySelectorAll('.tile--selected'))).toEqual([middle, last]);
  if (move) {
    mouse('mousemove', 36, 100);
    expect(Array.from(board.querySelectorAll('.tile--selected'))).toEqual([first, middle]);
  }
  mouse('mouseup', 36, 100);
  expect(last.style.transform).toBe('');
  expect(last.classList.contains('tile--dragging')).toBe(false);
  expect(onDragEnd.mock.calls[0][0].group.map(t => t.col)).toEqual([1, 2]);
  expect(onDragEnd.mock.calls[0][0].delta).toBe(-1);
});

test('次指松开不会提交拖动，触摸取消后可再次正常点击', () => {
  const { board, onDragEnd, onTileClick } = startGame(transpose(right));
  const origin = board.firstElementChild;
  const touch = (type, identifier, y) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    e.changedTouches = [{ identifier, clientX: 100, clientY: y }];
    origin.dispatchEvent(e);
  };
  touch('touchstart', 0, 100);
  touch('touchmove', 0, 184);
  touch('touchend', 1, 100);
  expect(board.querySelectorAll('.tile--dragging')).toHaveLength(2);
  touch('touchcancel', 0, 184);
  expect(board.querySelector('.tile--dragging,.tile--selected,.tile--composited')).toBeNull();
  expect(origin.style.transform).toBe('');
  expect(onDragEnd).not.toHaveBeenCalled();
  expect(onTileClick).not.toHaveBeenCalled();
  touch('touchstart', 2, 100);
  touch('touchend', 2, 100);
  expect(onTileClick).toHaveBeenCalledWith({ row: 0, col: 0 });
  touch('touchstart', 3, 100);
  touch('touchend', 3, 184);
  expect(onDragEnd).toHaveBeenCalledWith(expect.objectContaining({ direction: 'vertical', delta: 1 }));
});

test('窗口失焦应回收拖动，不执行松手动作', () => {
  const { board, onDragEnd, onTileClick } = startGame(right);
  mouse('mousedown', 100, 100, board.firstElementChild);
  mouse('mousemove', 164, 100);
  window.dispatchEvent(new Event('blur'));
  mouse('mouseup', 164, 100);
  expect(board.querySelector('.tile--dragging,.tile--selected,.tile--composited')).toBeNull();
  expect(onDragEnd).not.toHaveBeenCalled();
  expect(onTileClick).not.toHaveBeenCalled();
});
