import { countRemainingTiles, setTiles } from './boardState';
import type { BoardState, PlacedTile, Position } from './boardState';
import { findHint } from './hintSystem';
import { createTile, shuffleDeck } from './tileDefinitions';
import { findAllPairs, hasAnyPair, pairKey } from './pairDetection';
import type { Pair } from './pairDetection';

export { scanLineForPairs, findAllPairs, hasAnyPair } from './pairDetection';
export type { Pair } from './pairDetection';

export interface Wave {
  eliminated: Pair[];
  stateAfter: BoardState;
}

export function eliminateTiles(state: BoardState, positions: readonly Position[]): BoardState {
  return setTiles(state, positions.map(({ row, col }) => ({ row, col, tile: null })));
}

// 一张牌在同一波中至多消除一次。保留拖动前的配对，即使它们已移动至新位置。
export function applyOneWave(state: BoardState, existing?: ReadonlySet<string>) {
  const used = new Set<number>();
  const eliminated: Pair[] = [];
  const positions: Position[] = [];
  for (const pair of findAllPairs(state)) {
    if (existing?.has(pairKey(pair))) continue;
    const { a, b } = pair;
    if (used.has(a.tile.instanceId) || used.has(b.tile.instanceId)) continue;
    used.add(a.tile.instanceId);
    used.add(b.tile.instanceId);
    eliminated.push(pair);
    positions.push(a, b);
  }
  const newState = eliminated.length ? eliminateTiles(state, positions) : state;
  return { newState, eliminated };
}

export function resolveChainElimination(state: BoardState, existing?: ReadonlySet<string>): Wave[] {
  const waves: Wave[] = [];
  let current = state;
  while (true) {
    const { newState, eliminated } = applyOneWave(current, existing);
    if (eliminated.length === 0) return waves;
    waves.push({ eliminated, stateAfter: newState });
    current = newState;
  }
}

// 拖动前就能点选的配对在整条连锁中均排除。没有新配对返回 []，调用方执行回弹。
export function resolveNewPairChain(stateBefore: BoardState, stateAfterDrag: BoardState): Wave[] {
  const existing = new Set(findAllPairs(stateBefore).map(pairKey));
  return resolveChainElimination(stateAfterDrag, existing);
}

export function checkVictory(state: BoardState): boolean {
  return countRemainingTiles(state) === 0;
}

export function isDeadlock(state: BoardState): boolean {
  return !hasAnyPair(state) && findHint(state) === null;
}

// 仅打乱牌面，保留每块牌的位置和实例编号，以便表现层复用节点。
export function reshuffleRemainingTiles(state: BoardState, rng = Math.random): BoardState {
  const occupied: PlacedTile[] = [];
  state.grid.forEach((line, row) => line.forEach((tile, col) => {
    if (tile) occupied.push({ row, col, tile });
  }));
  if (occupied.length === 0) return state;

  const ids = occupied.map(t => t.tile.tileTypeId);
  const build = (faces: number[]) => setTiles(state, occupied.map(({ row, col, tile }, i) => ({
    row, col, tile: createTile(faces[i], tile.instanceId),
  })));
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = build(shuffleDeck(ids, rng));
    if (!isDeadlock(result)) return result;
  }

  // 极端情况下随机序列会反复给出同一死局。将一对相同牌安排在首张牌所在行或列的
  // 最近两个位置；若首张牌孤立，则选择下一张。牌面始终来自原棋盘。
  for (let i = 0; i < occupied.length; i++) {
    const { row, col } = occupied[i];
    const j = occupied.findIndex((other, k) => k > i && (other.row === row || other.col === col));
    if (j < 0) continue;
    const match = ids.findIndex((id, k) => k !== i && id === ids[i]);
    if (match < 0) continue;
    [ids[j], ids[match]] = [ids[match], ids[j]];
    return build(ids);
  }
  return state;
}
