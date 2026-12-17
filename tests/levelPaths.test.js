import paths from './levelPaths.json';
import { useMemoryStorage } from './memoryStorage';
import { begin, finish } from '../assets/scripts/game/progress';
import { loadProgress, LEVEL_COUNT } from '../assets/scripts/systems/levels';
import { loadAchievements } from '../assets/scripts/systems/achievements';
import { loadItems } from '../assets/scripts/systems/items';
import { mulberry32 } from '../assets/scripts/systems/modes';

// 只使用玩家能执行的操作，并沿用同一个背包。每步的第二项是逻辑棋盘上的行优先序号。
// 随机种子只固定洗牌结果。第 11、12 关各使用一张洗牌卡和一把锤子。
test('从初始库存出发，按关卡顺序在步数限制内通关并解锁全关成就', () => {
  useMemoryStorage();
  const random = jest.spyOn(Math, 'random');
  try {
    expect(paths).toHaveLength(LEVEL_COUNT);
    for (const { id, seed, steps } of paths) {
      random.mockImplementation(mulberry32(seed));
      const session = begin('classic', id);
      for (const [action, index, delta] of steps) {
        if (action === 'shuffle') {
          expect(session.reshuffle()).toBe(true);
          continue;
        }
        const width = session.board.width;
        const start = {row: Math.floor(index / width), col: index % width};
        const waves = delta ? session.drag(start, action, delta) : session.tap(start, action === 'hammer');
        expect(waves.length).toBeGreaterThan(0);
      }
      expect(session.status).toBe('won');
      finish(session);
      expect(loadProgress().stars[id]).toBeGreaterThan(0);
    }
    expect(loadItems()).toMatchObject({reshuffle: 1, hammer: 0});
    expect(loadAchievements().unlocked.level_all).toBe(true);
  } finally {
    random.mockRestore();
  }
});
