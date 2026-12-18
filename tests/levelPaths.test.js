import paths from './levelPaths.json';
import {
  initNewGame, getState, getResultInfo, handleTileClick, handleDragEnd, useItem, doReshuffle,
} from '../js/gameController.js';
import { countRemainingTiles } from '../js/boardState.js';
import { isDeadlock } from '../js/gameLogic.js';
import { collectDragGroup } from '../js/movementLogic.js';
import { LEVEL_COUNT, loadProgress } from '../js/levels.js';
import { loadAchievements } from '../js/achievements.js';
import { loadItems } from '../js/items.js';
import { mulberry32 } from '../js/modes.js';

jest.mock('../js/soundController.js');
jest.mock('../js/imagePreload.js');
jest.mock('../js/animationController.js', () => ({
  runDealAnimation() {},
  clearHintAnimation() {},
  animateSlide() {},
  animateRevert() {},
  animateInvalidTile() {},
  runEliminationSequence() {},
}));

// 使用桌面版同一组行优先坐标和洗牌种子。死局可免费重排，主动洗牌扣卡。
test('共用初始库存，按桌面版通关路径依次完成全部关卡', async () => {
  document.body.innerHTML = '<div id="board"></div>';
  localStorage.clear();
  const random = jest.spyOn(Math, 'random');
  try {
    expect(paths).toHaveLength(LEVEL_COUNT);
    for (const { id, seed, steps } of paths) {
      expect(loadProgress().unlocked).toBe(id);
      random.mockImplementation(mulberry32(seed));
      await initNewGame({ level: id });
      let moves = 0;
      for (const [action, index, delta] of steps) {
        const board = getState();
        if (action === 'shuffle') {
          if (isDeadlock(board)) doReshuffle();
          else expect(useItem('reshuffle')).toBe(true);
          continue;
        }
        const row = Math.floor(index / board.width), col = index % board.width;
        if (delta) {
          const group = collectDragGroup(board, row, col, action, Math.sign(delta));
          await handleDragEnd({ group, direction: action, delta });
        } else {
          if (action === 'hammer') expect(useItem('hammer')).toBe(true);
          await handleTileClick({ row, col });
        }
        moves++;
        expect(countRemainingTiles(getState())).toBeLessThan(countRemainingTiles(board));
      }
      expect(getResultInfo()).toMatchObject({ levelId: id, won: true, moves });
      expect(loadProgress().stars[id]).toBeGreaterThan(0);
    }
    expect(loadItems()).toEqual({ reshuffle: 1, hammer: 0, hint: 5, undo: 3 });
    expect(loadAchievements().unlocked.level_all).toBe(true);
  } finally {
    random.mockRestore();
  }
});
