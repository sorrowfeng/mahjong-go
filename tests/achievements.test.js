import { useMemoryStorage } from './memoryStorage';
import { ACHIEVEMENTS, ACHIEVEMENT_IDS, defaultAchievements, loadAchievements, saveAchievements, isUnlocked, unlockCount, evaluateEvent, recordEvent } from '../assets/scripts/systems/achievements';

const storage = useMemoryStorage();

describe('achievements', () => {
  beforeEach(() => {
    storage.clear();
  });

  test('定义了 10 个成就且 id 唯一', () => {
    expect(ACHIEVEMENTS.length).toBe(10);
    expect(new Set(ACHIEVEMENT_IDS).size).toBe(10);
  });

  test('defaultAchievements 为空', () => {
    expect(defaultAchievements()).toEqual({ unlocked: {}, notified: {} });
  });

  test('loadAchievements 空存档返回默认', () => {
    expect(loadAchievements()).toEqual({ unlocked: {}, notified: {} });
  });

  test('loadAchievements 损坏容错', () => {
    storage.setItem('mahjong-achievements-v1', '{bad');
    expect(loadAchievements()).toEqual({ unlocked: {}, notified: {} });
  });

  test('saveAchievements/loadAchievements 往返', () => {
    const acc = { unlocked: { first_victory: true }, notified: {} };
    saveAchievements(acc);
    expect(loadAchievements()).toEqual(acc);
  });

  describe('evaluateEvent', () => {
    test('首次胜利解锁 first_victory', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'victory' }, { victories: 0, totalPairs: 0 });
      expect(newly).toContain('first_victory');
    });

    test('常胜将军需累计 10 次胜利', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'victory' }, { victories: 10, totalPairs: 0 });
      expect(newly).toContain('veteran_10');
    });

    test('累计消除 100 对', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'victory' }, { victories: 0, totalPairs: 100 });
      expect(newly).toContain('pairs_100');
    });

    test('累计消除 500 对', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'victory' }, { victories: 0, totalPairs: 500 });
      expect(newly).toContain('pairs_500');
    });

    test('单局 5 段连锁', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'chain', maxChain: 5 }, {});
      expect(newly).toContain('chain_5');
    });

    test('无提示无撤销通关', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'victory', moves: 5, hints: 0, undoUsed: 0 }, {});
      expect(newly).toContain('clean_win');
    });

    test('用了提示不触发无懈可击', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'victory', moves: 5, hints: 1, undoUsed: 0 }, {});
      expect(newly).not.toContain('clean_win');
    });

    test('失败的结算不解锁胜利类成就', () => {
      const { newly, acc } = evaluateEvent(defaultAchievements(), {
        event: 'victory', won: false, isDaily: true, dailyDate: '2026-09-01', moves: 1, hints: 0, undoUsed: 0,
      }, {});
      expect(newly).toEqual([]);
      expect(acc.daily).toBeUndefined();
    });

    test('每日挑战累计连续 7 天且同日重复胜利不累加，跨年有效', () => {
      const daily = dailyDate => recordEvent({ event: 'victory', isDaily: true, dailyDate }, {});
      for (const day of ['2026-12-27', '2026-12-28', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']) {
        expect(daily(day)).not.toContain('daily_streak_7');
      }
      expect(loadAchievements().daily.streak).toBe(6);
      expect(daily('2027-01-02')).toEqual(['daily_streak_7']);
      expect(daily('2027-01-02')).toEqual([]);
    });

    test('每日挑战断签从 1 开始，非法日期与更早日期不影响记录', () => {
      const daily = dailyDate => recordEvent({ event: 'victory', isDaily: true, dailyDate }, {});
      daily('2026-02-27');
      daily('2026-02-28');
      daily('2026-02-29');
      expect(loadAchievements().daily.streak).toBe(2);
      daily('2026-03-02');
      daily('2026-03-01');
      expect(loadAchievements().daily).toEqual({ lastDate: '2026-03-02', streak: 1 });
    });

    test('关卡 3 星', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'level', starsCount: 3 }, {});
      expect(newly).toContain('level_3star');
    });

    test('全关卡通关', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'level', allLevelsDone: true }, {});
      expect(newly).toContain('level_all');
    });

    test('30 步内通关', () => {
      const { newly } = evaluateEvent(defaultAchievements(), { event: 'victory', moves: 20 }, {});
      expect(newly).toContain('move_swift');
    });

    test('已解锁成就不再重复返回', () => {
      const acc = { unlocked: { first_victory: true }, notified: {} };
      const { newly } = evaluateEvent(acc, { event: 'victory' }, {});
      expect(newly).not.toContain('first_victory');
    });

    test('不修改入参 acc', () => {
      const acc = defaultAchievements();
      evaluateEvent(acc, { event: 'victory' }, {});
      expect(acc.unlocked).toEqual({});
    });
  });

  describe('recordEvent', () => {
    test('达成时持久化并通知', () => {
      const notified = [];
      const newly = recordEvent({ event: 'victory' }, { victories: 0, totalPairs: 0 }, (ach) => notified.push(ach));
      expect(newly).toContain('first_victory');
      expect(notified.length).toBeGreaterThan(0);
      expect(notified[0].name).toBe('初露锋芒');
      // 已持久化
      expect(isUnlocked(loadAchievements(), 'first_victory')).toBe(true);
    });

    test('未达成不通知', () => {
      const notified = [];
      const newly = recordEvent({ event: 'victory' }, { victories: 0, totalPairs: 0 }, (ach) => notified.push(ach));
      // 只有 first_victory（和可能的 clean_win 等）达成
      expect(notified.length).toBeGreaterThan(0);
      // 之后再次触发不再通知（已解锁）
      recordEvent({ event: 'victory' }, { victories: 0, totalPairs: 0 }, (ach) => notified.push(ach));
      expect(notified).toHaveLength(1);
      expect(loadAchievements().notified.first_victory).toBe(true);
    });

    test('unlockCount', () => {
      const acc = { unlocked: { first_victory: true, chain_5: true }, notified: {} };
      expect(unlockCount(acc)).toBe(2);
    });
  });
});
