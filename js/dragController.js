import { DIR, DRAG_THRESHOLD, GAME_STATE, TILE_WIDTH, TILE_HEIGHT, TILE_GAP } from './constants.js';
import { collectDragGroup, calcMaxSlide, pixelsToCells, snapOffsetToGrid, clampDelta } from './movementLogic.js';
import { clearAllHints, getTileElement, setTileSelected, setGroupTransform, resetGroupTransform } from './renderer.js';

function selectTiles(group, selected) {
  for (const { tile } of group) {
    const el = getTileElement(tile.instanceId);
    if (el) setTileSelected(el, selected);
  }
}

function initDragController(boardEl, { getState, getPhase, onDragEnd, onTileClick }) {
  let drag = null;

  function onPointerDown(e) {
    if (drag || e.button > 0) return;
    const tile = e.target.closest('.tile');
    if (!tile) return;
    const point = e.changedTouches?.[0] ?? e.touches?.[0] ?? e;
    e.preventDefault();
    drag = {
      tile,
      touchId: point === e ? null : point.identifier,
      startX: point.clientX,
      startY: point.clientY,
      row: Number(tile.dataset.row),
      col: Number(tile.dataset.col),
      direction: DIR.NONE,
      sign: 0,
      group: null,
      // 在动画中按下的牌仅排队点击，不参与拖动。
      lockedOut: getPhase() !== GAME_STATE.IDLE,
    };
  }

  // 只追踪按下起点的那根手指，其他手指松开时不能提交这一步。
  function activePoint(e) {
    const points = e.changedTouches ?? e.touches;
    if (drag.touchId === null) return points ? null : e;
    return points && Array.from(points).find(point => point.identifier === drag.touchId);
  }

  function clearGroup() {
    selectTiles(drag.group, false);
    resetGroupTransform(drag.group);
  }

  function cancelDrag() {
    if (!drag) return;
    if (drag.group) clearGroup();
    if (boardEl.contains(drag.tile) && !drag.lockedOut) clearAllHints(boardEl);
    drag = null;
  }

  // 轴锁定后仍允许反向拖动。跨过起点时，按提示算法的单向规则重新选组。
  function updateDrag(point) {
    if (getPhase() !== GAME_STATE.IDLE || !boardEl.contains(drag.tile)) return cancelDrag();
    const dx = point.clientX - drag.startX;
    const dy = point.clientY - drag.startY;
    if (drag.direction === DIR.NONE) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < DRAG_THRESHOLD) return;
      drag.direction = Math.abs(dx) >= Math.abs(dy) ? DIR.HORIZONTAL : DIR.VERTICAL;
    }

    const horizontal = drag.direction === DIR.HORIZONTAL;
    const offset = horizontal ? dx : dy;
    const sign = offset < 0 ? -1 : 1;
    if (drag.sign !== sign) {
      const state = getState();
      if (!state) return cancelDrag();
      const group = collectDragGroup(state, drag.row, drag.col, drag.direction, sign);
      if (!group.length) return cancelDrag();

      if (drag.group) clearGroup();
      else clearAllHints(boardEl);
      drag.group = group;
      drag.sign = sign;
      drag.bounds = calcMaxSlide(state, group, drag.direction);
      selectTiles(group, true);
    }

    const pitch = (horizontal ? TILE_WIDTH : TILE_HEIGHT) + TILE_GAP;
    const { maxPositive, maxNegative } = drag.bounds;
    const clamped = Math.max(-maxNegative * pitch, Math.min(maxPositive * pitch, offset));
    const snapped = snapOffsetToGrid(clamped, drag.direction);
    drag.delta = clampDelta(pixelsToCells(snapped, drag.direction), maxPositive, maxNegative);
    setGroupTransform(drag.group, horizontal ? snapped : 0, horizontal ? 0 : snapped);
  }

  function onPointerMove(e) {
    if (!drag || drag.lockedOut) return;
    const point = activePoint(e);
    if (!point) return;
    e.preventDefault();
    updateDrag(point);
  }

  function onPointerUp(e) {
    if (!drag) return;
    const point = activePoint(e);
    if (!point) return;
    e.preventDefault();
    // 释放点可能已反向，或浏览器合并了最后一次移动事件。
    if (!drag.lockedOut) updateDrag(point);
    if (!drag) return;

    const { row, col, group, direction, delta } = drag;
    drag = null;
    if (!group) {
      onTileClick?.({ row, col });
      return;
    }
    // 保留当前位置，交给消除或回弹动画接手。
    selectTiles(group, false);
    onDragEnd({ group, direction, delta });
  }

  boardEl.addEventListener('mousedown', onPointerDown);
  document.addEventListener('mousemove', onPointerMove);
  document.addEventListener('mouseup', onPointerUp);
  boardEl.addEventListener('touchstart', onPointerDown, { passive: false });
  document.addEventListener('touchmove', onPointerMove, { passive: false });
  document.addEventListener('touchend', onPointerUp, { passive: false });
  document.addEventListener('touchcancel', e => {
    if (drag && drag.touchId !== null && (!e.changedTouches?.length || activePoint(e))) cancelDrag();
  });
  window.addEventListener('blur', cancelDrag);
}

export { initDragController };
