// tests/gameLogic.test.js

import { DIR } from '../js/constants.js';
import { generateDeck } from '../js/tileDefinitions.js';
import { countRemainingTiles, createBoardFromDeck, createEmptyBoard, setTile } from '../js/boardState.js';
import { applySlide } from '../js/movementLogic.js';
import { scanLineForPairs, applyOneWave, checkVictory, findAllPairs, resolveChainElimination, resolveNewPairChain, reshuffleRemainingTiles, isDeadlock } from '../js/gameLogic.js';


// ─── 辅助函数 ────────────────────────────────────────────────────────────────

/** 创建一张最简牌，只需 tileTypeId（instanceId 随便给） */
function makeTile(tileTypeId, instanceId = tileTypeId) {
  return { instanceId, tileTypeId, type: 'wan', value: 1, label: 'test', topChar: '', bottomChar: '' };
}

/**
 * 构建小型棋盘用于测试，grid 是二维数组（null 或 tileTypeId 数字）
 * 例如: buildBoard([[1, null, 1], [null, 2, null]]) 生成 2行3列
 */
function buildBoard(grid2d) {
  const height = grid2d.length;
  const width = grid2d[0].length;
  const grid = grid2d.map((row, r) =>
    row.map((v, col) => (v === null ? null : makeTile(v, r * width + col)))
  );
  return { grid, width, height };
}

/** 将 tiles 数组格式化为 scanLineForPairs 期望的输入 */
function makeLineItems(items) {
  // items: [{row, col, typeId}]
  return items.map(({ row, col, typeId }, i) => ({
    row,
    col,
    tile: makeTile(typeId, i),
  }));
}

// ─── scanLineForPairs ────────────────────────────────────────────────────────
describe('scanLineForPairs()', () => {
  test('空行返回空数组', () => {
    expect(scanLineForPairs([])).toEqual([]);
  });

  test('单张牌无配对', () => {
    const tiles = makeLineItems([{ row: 0, col: 0, typeId: 1 }]);
    expect(scanLineForPairs(tiles)).toHaveLength(0);
  });

  test('两张不同牌无配对', () => {
    const tiles = makeLineItems([
      { row: 0, col: 0, typeId: 1 },
      { row: 0, col: 1, typeId: 2 },
    ]);
    expect(scanLineForPairs(tiles)).toHaveLength(0);
  });

  test('两张相同牌配对', () => {
    const tiles = makeLineItems([
      { row: 0, col: 0, typeId: 5 },
      { row: 0, col: 3, typeId: 5 }, // 中间有空格，但已是有序序列的相邻项
    ]);
    const pairs = scanLineForPairs(tiles);
    expect(pairs).toHaveLength(1);
    expect(pairs[0][0].col).toBe(0);
    expect(pairs[0][1].col).toBe(3);
  });

  test('[A, A, B] — 只有一对 AA', () => {
    const tiles = makeLineItems([
      { row: 0, col: 0, typeId: 1 },
      { row: 0, col: 1, typeId: 1 },
      { row: 0, col: 2, typeId: 2 },
    ]);
    const pairs = scanLineForPairs(tiles);
    expect(pairs).toHaveLength(1);
  });

  test('[A, B, A] — 中间有 B，AA 不相邻，无配对', () => {
    const tiles = makeLineItems([
      { row: 0, col: 0, typeId: 1 },
      { row: 0, col: 1, typeId: 2 },
      { row: 0, col: 2, typeId: 1 },
    ]);
    expect(scanLineForPairs(tiles)).toHaveLength(0);
  });

  test('[A, A, A, A] — 返回所有相邻候选对', () => {
    const tiles = makeLineItems([
      { row: 0, col: 0, typeId: 3 },
      { row: 0, col: 1, typeId: 3 },
      { row: 0, col: 2, typeId: 3 },
      { row: 0, col: 3, typeId: 3 },
    ]);
    // 0-1、1-2、2-3 都是无遮挡相邻同牌候选；真正消除时再去重。
    expect(scanLineForPairs(tiles)).toHaveLength(3);
  });

  test('[A, A, A] — 三连中的后半对也应作为合法候选', () => {
    const tiles = makeLineItems([
      { row: 0, col: 0, typeId: 7 },
      { row: 0, col: 1, typeId: 7 },
      { row: 0, col: 2, typeId: 7 },
    ]);
    const pairs = scanLineForPairs(tiles);
    expect(pairs).toHaveLength(2);
    expect(pairs.some(([a, b]) => a.col === 1 && b.col === 2)).toBe(true);
  });
});

// ─── findAllPairs ────────────────────────────────────────────────────────────
describe('findAllPairs()', () => {
  test('空棋盘无配对', () => {
    const board = createEmptyBoard();
    expect(findAllPairs(board)).toHaveLength(0);
  });

  test('同行相邻相同牌配对', () => {
    // row0: [1, 1, null...]
    const board = buildBoard([
      [1, 1, null, null],
      [null, null, null, null],
    ]);
    const pairs = findAllPairs(board);
    expect(pairs.length).toBeGreaterThanOrEqual(1);
    // 验证行配对
    const rowPair = pairs.find(p => p.a.row === 0 && p.b.row === 0);
    expect(rowPair).toBeDefined();
  });

  test('同列相邻相同牌配对', () => {
    // col0: row0=typeId5, row1=typeId5
    const board = buildBoard([
      [5, null],
      [5, null],
    ]);
    const pairs = findAllPairs(board);
    const colPair = pairs.find(p => p.a.col === 0 && p.b.col === 0);
    expect(colPair).toBeDefined();
  });

  test('同行无遮挡相同牌配对（中间有空格）', () => {
    // row0: [2, null, null, 2] → 有序序列只有 col0 和 col3，相邻且相同
    const board = buildBoard([
      [2, null, null, 2],
    ]);
    const pairs = findAllPairs(board);
    expect(pairs).toHaveLength(1);
  });

  test('中间有遮挡不配对（规则2不满足）', () => {
    // row0: [2, 3, 2] → 有序序列 [2,3,2]，2和3不同，3和2不同 → 无配对
    const board = buildBoard([
      [2, 3, 2],
    ]);
    expect(findAllPairs(board)).toHaveLength(0);
  });

  test('三连同牌时，末尾牌也能找到可点击消除对', () => {
    const board = buildBoard([
      [7, 7, 7],
    ]);
    const pairs = findAllPairs(board);
    expect(pairs.some(({ a, b }) =>
      (a.col === 2 || b.col === 2) && a.tile.tileTypeId === b.tile.tileTypeId
    )).toBe(true);
  });
});

// ─── applyOneWave ─────────────────────────────────────────────────────────────
describe('applyOneWave()', () => {
  test('无配对时返回空 eliminated', () => {
    const board = createEmptyBoard();
    const { eliminated } = applyOneWave(board);
    expect(eliminated).toHaveLength(0);
  });

  test('有配对时消除并返回新 state', () => {
    const board = buildBoard([[1, 1, null]]);
    const { newState, eliminated } = applyOneWave(board);
    expect(eliminated).toHaveLength(1);
    expect(newState.grid[0][0]).toBeNull();
    expect(newState.grid[0][1]).toBeNull();
  });

  test('原 state 不变（不可变性）', () => {
    const board = buildBoard([[1, 1, null]]);
    applyOneWave(board);
    expect(board.grid[0][0]).not.toBeNull();
  });

  test('去重：同一张牌同时参与行和列配对，只消其中一对', () => {
    const board = buildBoard([
      [1, 1],
      [1, null],
    ]);
    const { eliminated, newState } = applyOneWave(board);
    expect(eliminated).toHaveLength(1);
    expect(newState.grid[0]).toEqual([null, null]);
    expect(newState.grid[1][0]).not.toBeNull();
  });

  test('三连同牌与横向配对重叠，未参与横向配对的两张仍可消除', () => {
    const board = buildBoard([
      [1, 1],
      [1, null],
      [1, null],
    ]);
    const { eliminated, newState } = applyOneWave(board);
    expect(eliminated).toHaveLength(2);
    expect(checkVictory(newState)).toBe(true);
  });

  test('三连同牌批量消除时仍避免同一张牌被重复消除', () => {
    const board = buildBoard([[7, 7, 7]]);
    const { eliminated, newState } = applyOneWave(board);
    expect(eliminated).toHaveLength(1);
    expect(countRemainingTiles(newState)).toBe(1);
  });
});

// ─── resolveChainElimination ──────────────────────────────────────────────────
describe('resolveChainElimination()', () => {
  test('无配对返回空 waves', () => {
    const board = createEmptyBoard();
    const waves = resolveChainElimination(board);
    expect(waves).toHaveLength(0);
  });

  test('单波消除返回1个 wave', () => {
    const board = buildBoard([[1, 1, 2, 3]]);
    const waves = resolveChainElimination(board);
    expect(waves).toHaveLength(1);
    expect(waves[0].eliminated).toHaveLength(1);
  });

  test('连锁消除：消除后产生新配对', () => {
    const board = buildBoard([[2, 1, 1, 2]]);
    const waves = resolveChainElimination(board);
    expect(waves).toHaveLength(2);
    // 最终 state 应该全空
    const finalState = waves[waves.length - 1].stateAfter;
    expect(countRemainingTiles(finalState)).toBe(0);
  });

  test('每个 wave 的 stateAfter 反映消除后的棋盘', () => {
    const board = buildBoard([[1, 1, null, null]]);
    const waves = resolveChainElimination(board);
    expect(waves[0].stateAfter.grid[0][0]).toBeNull();
    expect(waves[0].stateAfter.grid[0][1]).toBeNull();
  });
});

// ─── resolveNewPairChain ─────────────────────────────────────────────────────
describe('resolveNewPairChain()', () => {
  test('拖动后形成三连时，可以消除新出现的后半对', () => {
    const before = buildBoard([
      [1, 1, null],
      [null, null, 1],
    ]);
    const group = [{ row: 1, col: 2, tile: before.grid[1][2] }];
    const afterDrag = applySlide(before, group, DIR.VERTICAL, -1);
    const waves = resolveNewPairChain(before, afterDrag);

    expect(waves).toHaveLength(1);
    expect(waves[0].eliminated.some(({ a, b }) =>
      (a.col === 1 && b.col === 2) || (a.col === 2 && b.col === 1)
    )).toBe(true);
  });
});

// ─── checkVictory ─────────────────────────────────────────────────────────────
describe('checkVictory()', () => {
  test('空棋盘返回 true（胜利）', () => {
    expect(checkVictory(createEmptyBoard())).toBe(true);
  });

  test('满棋盘返回 false', () => {
    expect(checkVictory(createBoardFromDeck(generateDeck()))).toBe(false);
  });

  test('有一张牌返回 false', () => {
    let board = createEmptyBoard();
    board = setTile(board, 0, 0, makeTile(1));
    expect(checkVictory(board)).toBe(false);
  });

  test('消除所有牌后返回 true', () => {
    // 构造只有一对牌的棋盘
    let board = createEmptyBoard();
    board = setTile(board, 0, 0, makeTile(5, 100));
    board = setTile(board, 0, 1, makeTile(5, 101));
    const { newState } = applyOneWave(board);
    expect(checkVictory(newState)).toBe(true);
  });
});

test('拖动产生两波消除时，两波均不触及存量配对', () => {
  const before = buildBoard([
    [1, 2, 1],
    [2, null, null],
    [3, 3, null],
  ]);
  const group = [{ row: 1, col: 0, tile: before.grid[1][0] }];
  const after = applySlide(before, group, DIR.HORIZONTAL, 1);
  const waves = resolveNewPairChain(before, after);
  expect(waves.map(w => w.eliminated[0].a.tile.tileTypeId)).toEqual([2, 1]);
  expect(countRemainingTiles(waves[1].stateAfter)).toBe(2);
  expect(waves[1].stateAfter.grid[2]).toEqual(before.grid[2]);
});

test('重排在随机结果重复时仍能解除死局，不更改原有的牌型数量和实例编号', () => {
  const before = buildBoard([[0, 1, 0, 1]]);
  expect(isDeadlock(before)).toBe(true);
  const rng = jest.fn(() => 0.999); // Fisher-Yates 每次都原位交换
  const result = reshuffleRemainingTiles(before, rng);
  expect(rng).toHaveBeenCalled();
  expect(isDeadlock(result)).toBe(false);
  expect(result.grid[0].map(t => t.instanceId)).toEqual([0, 1, 2, 3]);
  expect(result.grid[0].map(t => t.tileTypeId).sort()).toEqual([0, 0, 1, 1]);
  expect(before.grid[0].map(t => t.tileTypeId)).toEqual([0, 1, 0, 1]);
});
