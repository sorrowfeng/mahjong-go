import { EventTouch, Graphics, Node, UITransform, Vec3, tween } from 'cc';
import { BoardState, Position, getTile } from '../core/boardState';
import { eliminateTiles, findAllPairs, resolveNewPairChain } from '../core/gameLogic';
import { applySlide, collectDragGroup } from '../core/movementLogic';
import { createTile } from '../core/tileDefinitions';
import { layout, motion } from '../game/gesture';
import { wavePoints } from '../systems/score';
import { Palette, box, button, cinnabar, gold, ink, muted, hintArrow, label, node, tileNode } from './kit';
import { drawTray, TableEffects } from './TableEffects';

interface Lesson {
  title: string;
  task: string;
  rule: string;
  cells: (number | null)[][];
  start: Position;
  steps: number;
  success: string;
}

const lessons: Lesson[] = [
  {
    title: '点击配对', task: '点击任意一张红中',
    rule: '同行或同列的相同牌，中间没有遮挡就能消除。',
    cells: [[31, null, null, 31]],
    start: {row: 0, col: 0}, steps: 0, success: '一对红中，点一次就够了',
  },
  {
    title: '整组移动', task: '按住左下角的三万，向右拖 2 格',
    rule: '前方紧挨着的四筒会一起移动，松手时两列都能配对。',
    cells: [[null, null, 2, 21], [2, 21, null, null]],
    start: {row: 1, col: 0}, steps: 2, success: '一次移动，同时消除两对',
  },
  {
    title: '连锁消除', task: '按住上排的一筒，向右拖 1 格',
    rule: '先消除一筒，下排的两张七万就能自动配对。',
    cells: [[null, 18, null, null, null], [6, null, 18, null, 6]],
    start: {row: 0, col: 1}, steps: 1, success: '两段连锁，清空牌桌',
  },
];

type Input = { id: number | null; origin: Vec3; drag: ReturnType<typeof motion> };

// 练习只使用独立的小棋盘，直接复用牌桌的命中、位移和连锁逻辑，不创建或改写正式对局。
export function practice(root: Node, theme: Palette, desktop: boolean, play: (key: string) => void,
  progress = { lesson: 0, completed: new Set<number>() }): void {
  const {completed} = progress;
  let page: Node | undefined;
  function show(index: number, note = '') {
    progress.lesson = index;
    if (page) {
      page.active = false;
      page.destroy();
    }
    const width = desktop ? 1060 : 604;
    const panel = page = node(root, 'Practice', width, 700);
    const lesson = lessons[index];
    const {steps, start} = lesson;
    let busy = false, done = false;
    let input: Input | null = null;
    const tabs = lessons.map((item, i) => button(panel, theme, item.title, (i - 1) * (desktop ? 300 : 199), 302,
      desktop ? 276 : 187, 71, () => { play('tap'); show(i); }, index === i, desktop ? 30 : 25));
    function updateTabs() {
      tabs.forEach((tab, i) => {
        tab.string = (completed.has(i) ? '★' : i + 1) + '  ' + lessons[i].title;
      });
    }
    updateTabs();
    label(panel, lesson.task, 0, 213, 35, ink, width, true);
    label(panel, lesson.rule, 0, 165, 26, muted, width - 12);
    const status = label(panel, note || (steps ? '从带箭头的牌开始' : '试着点一下金色牌'),
      0, -229, 27, cinnabar, width - 10, true);
    const board: BoardState = {
      width: lesson.cells[0].length, height: lesson.cells.length,
      grid: lesson.cells.map((line, r) => line.map((id, c) =>
        id === null ? null : createTile(id, r * line.length + c))),
    };
    const grid = layout(board, 290, false, board.width * (desktop ? 133 : 110));
    const tray = node(panel, 'Exercise', grid.width, grid.height, 0, -33);
    drawTray(tray, grid, theme, false);
    const slots = node(tray, 'Slots', grid.width, grid.height).addComponent(Graphics);
    const tiles = new Map<number, ReturnType<typeof tileNode>>();
    board.grid.forEach((line, row) => line.forEach((tile, col) => {
      const p = grid.center({row, col});
      if (tile) {
        const visual = tileNode(tray, tile, grid.dx * .91, grid.dy * .93);
        visual.node.setPosition(p.x, p.y);
        tiles.set(tile.instanceId, visual);
      } else {
        const target = steps && row === start.row && col === start.col + steps;
        box(slots, grid.dx * .88, grid.dy * .9, 13, target ? '#f9d790b0' : '#fbefcd23', p.x, p.y, 2);
      }
    }));
    const pair = findAllPairs(board)[0];
    const group = steps ? collectDragGroup(board, start.row, start.col, 'horizontal', 1) : [pair.a, pair.b];
    const marked = group.map(item => tiles.get(item.tile.instanceId)!);
    marked.forEach(visual => visual.paint(true));
    const arrow = steps ? hintArrow(marked[0].node, '右') : null;
    const fx = new TableEffects(tray, grid, 1);
    const demo = button(panel, theme, '看演示', -130, -300, 236, 70, () => {
      if (done) { play('tap'); show(index); }
      else if (!busy && !input) resolve(true);
    }, false, 28);
    const next = button(panel, theme, index === 2 ? '回到第一节' : '下一节', 130, -300, 236, 70, () => {
      play('tap');
      const pending = lessons.findIndex((_, i) => !completed.has(i));
      if (index === 2 && done && pending < 0) completed.clear();
      show(index < 2 ? index + 1 : Math.max(0, pending));
    }, true, 28);

    function moveGroup(offset: number, duration = 0) {
      group.forEach((item, i) => {
        const {x, y} = grid.center(item);
        const n = marked[i].node;
        if (duration) tween(n).to(duration, {position: new Vec3(x + offset, y, 0)}, {easing: 'quadOut'}).start();
        else n.setPosition(x + offset, y);
      });
    }

    function resolve(automatic: boolean) {
      busy = true;
      if (arrow) arrow.active = false;
      const delay = steps ? (automatic ? .78 : .13) : (automatic ? .4 : .02);
      // 手势达到指定格数后才提交。演示和实际操作共用同一条结算路径。
      const waves = steps ? resolveNewPairChain(board, applySlide(board, group, 'horizontal', steps))
        : [{eliminated: [pair], stateAfter: eliminateTiles(board, group)}];
      const combo = waves.reduce((sum, wave) => sum + wave.eliminated.length, 0);
      if (steps) {
        play('slide');
        moveGroup(steps * grid.dx, delay);
      } else play('tap');
      status.string = automatic ? '演示中' : '配对成功';
      waves.forEach((wave, i) => {
        tween(tray).delay(delay + i * .67).call(() => {
          if (!panel.activeInHierarchy) return;
          play('match' + i);
          status.string = waves.length === 1 ? lesson.success : i ? '第二段 · 七万之间已无遮挡' : '第一段 · 一筒对齐';
          fx.match(wave.eliminated, wavePoints({pairs: wave.eliminated.length, chainIndex: i + 1, comboCount: combo}).points);
          for (const {a, b} of wave.eliminated) {
            for (const {tile} of [a, b]) {
              const visual = tiles.get(tile.instanceId)!;
              visual.paint(true);
              tween(visual.node).to(.1, {scale: new Vec3(1.06, 1.06, 1)})
                .to(.18, {scale: new Vec3(.01, .01, 1)}).call(() => visual.node.destroy()).start();
            }
          }
        }).start();
      });
      tween(tray).delay(delay + waves.length * .67).call(() => {
        if (!panel.activeInHierarchy) return;
        if (automatic) return show(index, '轮到你了 · ' + lesson.task);
        completed.add(index);
        done = true;
        updateTabs();
        slots.clear();
        const all = completed.size === lessons.length;
        label(tray, lesson.success, 0, 18, 32, gold, grid.width - 20, true);
        label(tray, all ? '全部练习完成' : '已掌握  ' + completed.size + ' / ' + lessons.length,
          0, -29, 24, theme.pale, grid.width - 20);
        status.string = all ? '可以回到大厅开一局了' : '点上方标签也可以切换练习';
        demo.string = '再练本节';
        if (index === 2) next.string = all ? '再练一轮' : '补练未完成项';
      }).start();
    }

    function local(e: EventTouch) {
      const p = e.getUILocation();
      return tray.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
    }
    function move(e: EventTouch) {
      if (!input || e.getID() !== input.id) return;
      const p = local(e);
      const dx = p.x - input.origin.x, dy = p.y - input.origin.y;
      const drag = motion(board, start, grid, dx, dy, input.drag?.direction);
      input.drag = drag;
      if (!steps) {
        if (drag) status.string = '轻点即可，不用拖动';
        return;
      }
      if (!drag) return;
      const offset = drag.direction === 'horizontal' ? drag.offset : 0;
      moveGroup(Math.max(0, offset));
      status.string = drag.direction === 'horizontal' && drag.delta === steps ? '松开即可消除' : lesson.task;
    }
    tray.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      if (input || busy) return;
      const origin = local(e);
      const pos = grid.hit(origin);
      const tile = getTile(board, pos.row, pos.col);
      if (!tile || (steps && tile !== group[0].tile)) {
        status.string = steps ? '请从带箭头的牌开始' : lesson.task;
        if (tile) fx.miss(pos);
        return;
      }
      input = {id: e.getID(), origin, drag: null};
      status.string = steps ? '向右拖 ' + steps + ' 格' : '松开即可消除';
    });
    tray.on(Node.EventType.TOUCH_MOVE, move);
    tray.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
      if (!input || input.id !== e.getID()) return;
      move(e);
      const drag = input.drag;
      input = null;
      if (steps ? drag?.direction === 'horizontal' && drag.delta === steps : !drag) resolve(false);
      else {
        moveGroup(0);
        play('miss');
        status.string = steps ? '再试一次 · 向右拖 ' + steps + ' 格' : '轻点即可，不用拖动';
      }
    });
    tray.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => {
      if (input && input.id === e.getID()) {
        input = null;
        moveGroup(0);
        status.string = lesson.task;
      }
    });
  }
  show(progress.lesson);
}
