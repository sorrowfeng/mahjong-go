import paths from './levelPaths.json';
import { useMemoryStorage } from './memoryStorage';
import { begin, finish, getRecap } from '../assets/scripts/game/progress';
import { loadProgress, LEVEL_COUNT } from '../assets/scripts/systems/levels';
import { loadAchievements } from '../assets/scripts/systems/achievements';
import { loadItems } from '../assets/scripts/systems/items';
import { mulberry32 } from '../assets/scripts/systems/modes';

// 只使用玩家能执行的操作，并沿用同一个背包。每步的第二项是逻辑棋盘上的行优先序号。
// 随机种子只固定洗牌结果。第 11、12 关各使用一张洗牌卡和一把锤子。
// 手势和牌局保持不变，仅改变思考时间。连击组内每步花 4 秒，组间间隔 11 秒。
test.each([[1, 1], [4, 2], [8, 3]])('每 %i 步中断连击，12 关都可获得 %i 星并解锁全关成就', (interval, stars) => {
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
        session.advance(session.turn.moves % interval === 0 ? 11 : 4);
        const waves = delta ? session.drag(start, action, delta) : session.tap(start, action === 'hammer');
        expect(waves.length).toBeGreaterThan(0);
      }
      expect(session.status).toBe('won');
      finish(session);
      expect(loadProgress().stars[id]).toBe(stars);
      expect(getRecap(session).reward).toBe(['hint', 'undo', 'reshuffle', 'hammer'][(id - 1) % 4]);
      expect(loadItems()).toEqual(session.stock);
    }
    // 12 次首通每种道具各补充 3 件，扣除真实消耗的洗牌卡、锤子各 2 件。
    expect(loadItems()).toEqual({hint: 8, undo: 6, reshuffle: 4, hammer: 3});
    expect(loadAchievements().unlocked.level_all).toBe(true);
  } finally {
    random.mockRestore();
  }
});
