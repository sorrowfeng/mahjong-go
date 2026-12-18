import { setTiles } from './boardState.js';
import { countRemainingTiles } from './boardState.js';
import { findHint, pairKey } from './hintSystem.js';
import { TILE_TYPES, shuffleDeck } from './tileDefinitions.js';
import { scanLineForPairs, findAllPairs, hasAnyPair } from './pairDetection.js';

// gameLogic.js — 消除规则1/2统一实现 + 连锁消除
//
// 配对判定（scanLineForPairs / findAllPairs / hasAnyPair）已抽到
// 叶子模块 pairDetection.js，此处 import 后再 re-export，
// 以保持对 gameController / keyboardNav / 测试的向后兼容，
// 并消除 gameLogic ↔ hintSystem 的循环依赖。

// re-export：配对判定归 pairDetection 所有，这里转发给旧引用方
export { scanLineForPairs, findAllPairs, hasAnyPair };

// 消除一批牌（给定位置列表），返回新 BoardState
function eliminateTiles(state, positions) {
  const ops = positions.map(({ row, col }) => ({ row, col, tile: null }));
  return setTiles(state, ops);
}

// 执行一波消除：找到所有配对，消除它们，返回 { newState, eliminated }
// eliminated: [{a,b}] 本波消除的配对
// 注意：去重处理同一张牌同时参与行和列配对的情况，保证每张牌最多参与一个配对
function applyOneWave(state) {
  const pairs = findAllPairs(state);
  if (pairs.length === 0) return { newState: state, eliminated: [] };

  const usedIds = new Set();
  const validPairs = [];

  for (const { a, b } of pairs) {
    const idA = a.tile.instanceId;
    const idB = b.tile.instanceId;
    if (!usedIds.has(idA) && !usedIds.has(idB)) {
      validPairs.push({ a, b });
      usedIds.add(idA);
      usedIds.add(idB);
    }
  }

  const positions = [];
  for (const { a, b } of validPairs) {
    positions.push({ row: a.row, col: a.col });
    positions.push({ row: b.row, col: b.col });
  }
  const newState = eliminateTiles(state, positions);
  return { newState, eliminated: validPairs };
}

/**
 * 连锁消除：循环消除直到无更多配对
 * 返回 waves: [{ eliminated: [{a,b}], stateAfter: BoardState }]
 * waves[0] 是第一波消除，waves[n-1] 是最后一波
 */
function resolveChainElimination(state) {
  const waves = [];
  let current = state;

  while (true) {
    const { newState, eliminated } = applyOneWave(current);
    if (eliminated.length === 0) break;
    waves.push({ eliminated, stateAfter: newState });
    current = newState;
  }

  return waves;
}

// 检查是否胜利（棋盘全空）
function checkVictory(state) {
  return countRemainingTiles(state) === 0;
}

/**
 * 死局判定：既没有可直接点击消除的配对，也不存在任何能产生配对的移动。
 *
 * 注意两个条件缺一不可 —— 只看 findHint(state) === null 会漏判
 * "整行填满、无法移动，但行内本身就有相邻同类牌"的情况，
 * 那时玩家点一下就能消，游戏却会误报"无可消除步骤"。
 */
function isDeadlock(state) {
  return !hasAnyPair(state) && findHint(state) === null;
}

/**
 * 拖动后专用的连锁消除：
 * 只消除"拖动前不存在"的配对，不碰用户尚未手动处理的存量配对。
 * 用 instanceId 而非坐标识别配对（坐标会因移动而改变）。
 *
 * stateBefore:    拖动前的棋盘状态
 * stateAfterDrag: 拖动后（尚未消除）的棋盘状态
 * 返回 waves: [{ eliminated, stateAfter }]，若无新配对则返回 []
 */
function resolveNewPairChain(stateBefore, stateAfterDrag) {
  // 构建拖动前存量配对的 key 集合（instanceId 排序后拼接）
  const beforeKeys = new Set(findAllPairs(stateBefore).map(pairKey));

  function isNewPair(pair) {
    return !beforeKeys.has(pairKey(pair));
  }

  // 第一波：拖动后新出现的配对
  let toEliminate = findAllPairs(stateAfterDrag).filter(isNewPair);
  if (toEliminate.length === 0) return []; // 无新配对 → 移动无效

  const waves = [];
  let current = stateAfterDrag;

  while (toEliminate.length > 0) {
    // 去重：每张牌只参与一对
    const usedIds = new Set();
    const validPairs = [];
    for (const pair of toEliminate) {
      const idA = pair.a.tile.instanceId;
      const idB = pair.b.tile.instanceId;
      if (!usedIds.has(idA) && !usedIds.has(idB)) {
        validPairs.push(pair);
        usedIds.add(idA);
        usedIds.add(idB);
      }
    }
    if (validPairs.length === 0) break;

    const positions = validPairs.flatMap(({ a, b }) => [
      { row: a.row, col: a.col },
      { row: b.row, col: b.col },
    ]);
    const newState = eliminateTiles(current, positions);
    waves.push({ eliminated: validPairs, stateAfter: newState });

    // 下一波：消除后全局扫描，只取新出现的配对（不在 beforeKeys 中）
    toEliminate = findAllPairs(newState).filter(isNewPair);
    current = newState;
  }

  return waves;
}

// 死局重排：保留所有牌的位置，随机重新分配剩余牌型
// 保证合法的非空棋盘至少有一步可走（点击或拖动）。
function reshuffleRemainingTiles(state, rng = Math.random) {
  const occupied = [];
  for (let r = 0; r < state.height; r++) {
    for (let c = 0; c < state.width; c++) {
      const tile = state.grid[r][c];
      if (tile !== null) occupied.push({ row: r, col: c, tile });
    }
  }
  if (occupied.length === 0) return state;

  const typeIds = occupied.map(o => o.tile.tileTypeId);

  function buildState(shuffledIds) {
    const ops = occupied.map((o, i) => {
      const def = TILE_TYPES[shuffledIds[i]];
      return {
        row: o.row, col: o.col,
        tile: {
          instanceId: o.tile.instanceId,
          tileTypeId: def.id,
          type: def.type,
          value: def.value,
          label: def.label,
          topChar: def.topChar,
          bottomChar: def.bottomChar,
          image: def.image,
        },
      };
    });
    return setTiles(state, ops);
  }

  for (let attempt = 0; attempt < 200; attempt++) {
    const newState = buildState(shuffleDeck(typeIds, rng));
    // 可解性检查：重排后必须不是死局（有直接配对，或存在能产生配对的移动）
    if (!isDeadlock(newState)) return newState;
  }

  // 若随机序列反复给出死局，将相同的两张牌放在同行或同列无遮挡的位置。
  // occupied 按行优先排列，向后找到的第一张同行或同列的牌与当前牌之间没有遮挡。
  for (let i = 0; i < occupied.length; i++) {
    const { row, col } = occupied[i];
    const j = occupied.findIndex((other, k) => k > i && (other.row === row || other.col === col));
    if (j < 0) continue;
    const match = typeIds.findIndex((id, k) => k !== i && id === typeIds[i]);
    if (match < 0) continue;
    [typeIds[j], typeIds[match]] = [typeIds[match], typeIds[j]];
    return buildState(typeIds);
  }
  return state;
}

export { applyOneWave, eliminateTiles, resolveChainElimination, checkVictory, isDeadlock, resolveNewPairChain, reshuffleRemainingTiles };
