import { EventTouch, Graphics, Label, Node, UITransform, Vec3, tween } from 'cc';
import { PlacedTile, Position, getTile } from '../core/boardState';
import type { Wave } from '../core/gameLogic';
import { hasAnyPair } from '../core/pairDetection';
import { Session } from '../game/Session';
import { Point, layout, motion } from '../game/gesture';
import { finish, save } from '../game/progress';
import { Sound } from '../platform/Sound';
import type { Settings } from '../systems/settings';
import { box, button, cream, gold, hintArrow, label, node, palettes, tileNode } from './kit';

type Gesture = {
  id: number | null;
  start: Position;
  origin: Point;
  drag: ReturnType<typeof motion>;
};

export interface Navigation {
  pause(): void;
  redraw(): void;
  useCard(id: 'hint' | 'undo'): void;
  confirm(title: string, detail: string, yes: () => void): void;
}

export class Table {
  private grid;
  private board: Node;
  private tiles = new Map<number, ReturnType<typeof tileNode>>();
  private touch: Gesture | null = null;
  private marks: PlacedTile[] = [];
  private arrow: Node | null = null;
  private busy = false;
  private hammer = false;
  private message: Label;
  private clock: Label;
  private score: Label;
  private steps: Label;
  private hammerText: Label;
  private hintText: Label;
  private savedAt: number;

  constructor(root: Node, height: number, private session: Session, private settings: Settings,
              private sound: Sound, private nav: Navigation, deal: boolean, desktop = false) {
    const theme = palettes[settings.theme];
    const top = height / 2;
    this.savedAt = session.elapsed;
    const titleY = top - 66;
    label(root, session.title, desktop ? -651 : -155, titleY, 36, cream, 355, true);
    this.clock = label(root, '', desktop ? 454 : 91, titleY, 34, gold, 160, true);
    button(root, theme, '暂停', desktop ? 718 : 269, titleY, desktop ? 192 : 130, 68, () => {
      if (this.ready) nav.pause();
    }, false, 28);

    const line = root.addComponent(Graphics);
    box(line, desktop ? 1660 : 675, 2, 1, '#ffffff26', 0, top - 115);
    const hudY = desktop ? titleY : top - 154;
    this.score = label(root, '', desktop ? -306 : -210, hudY, 29, gold, 250, true);
    this.steps = label(root, '', desktop ? -70 : 0, hudY, 28, cream, 205);
    this.message = label(root, '', desktop ? 171 : 207, hudY, 26, theme.pale, 244);

    this.grid = desktop ? layout(session.board, height - 300, false, 1640) : layout(session.board, height - 380, true);
    const grid = this.grid;
    this.board = node(root, 'Board', grid.width, grid.height, 0, desktop ? 10 : -14);
    const tray = this.board.addComponent(Graphics);
    box(tray, grid.width + 20, grid.height + 20, 18, theme.base);
    box(tray, grid.width + 20, grid.height + 20, 18, '#ffdd943d', 0, 0, 2);
    session.board.grid.forEach((line, row) => line.forEach((tile, col) => {
      if (!tile) return;
      const visual = tileNode(this.board, tile, grid.dx * .94, grid.dy * .96, settings.colorBlind);
      const { x, y } = grid.center({row, col});
      visual.node.setPosition(x, y);
      this.tiles.set(tile.instanceId, visual);
      if (deal) {
        visual.node.setScale(1, .01, 1);
        tween(visual.node).delay(row * .016 / settings.animSpeed)
          .to(.16 / settings.animSpeed, {scale: Vec3.ONE.clone()}, {easing: 'quadOut'}).start();
      }
    }));
    if (deal) {
      this.busy = true;
      tween(this.board).delay((.16 + session.board.height * .016) / settings.animSpeed)
        .call(() => { this.busy = false; }).start();
    }
    this.board.on(Node.EventType.TOUCH_START, this.press, this);
    this.board.on(Node.EventType.TOUCH_MOVE, this.move, this);
    this.board.on(Node.EventType.TOUCH_END, this.release, this);
    this.board.on(Node.EventType.TOUCH_CANCEL, this.cancel, this);

    const spacing = (desktop ? 291 : 176) * (settings.leftHanded ? -1 : 1);
    const tool = (i: number, name: string, run: () => void) =>
      button(root, theme, name, (i - 1.5) * spacing, -top + 84,
        desktop ? 256 : 161, 88, () => { if (this.ready) run(); }, false, 29);
    this.hintText = tool(0, '提示', () => this.assist('hint'));
    tool(1, '撤销', () => this.assist('undo'));
    tool(2, '洗牌 ' + session.stock.reshuffle, () => {
      if (!session.stock.reshuffle) return this.say('洗牌卡已用完');
      nav.confirm('重新洗牌', '消耗 1 张洗牌卡，随机调换剩余牌面。', () => {
        session.reshuffle();
        save(session);
        nav.redraw();
      });
    });
    this.hammerText = tool(3, '锤子', () => {
      if (!session.stock.hammer) return this.say('锤子已用完');
      if (!hasAnyPair(session.board)) return this.say('请先移动牌');
      this.hammer = !this.hammer;
      this.highlight([]);
      this.updateHud(this.hammer ? '点击一对牌连消' : '');
    });
    this.updateHud();
  }

  private get ready() { return !this.touch && !this.busy && this.session.status === 'playing'; }

  private updateHud(message = '') {
    const s = this.session;
    this.score.string = '得分  ' + s.turn.score.total;
    this.steps.string = s.remainingMoves == null ? s.turn.moves + ' 步' : '剩 ' + s.remainingMoves + ' 步';
    this.hammerText.string = this.hammer ? '取消锤子' : '锤子 ' + s.stock.hammer;
    this.hintText.string = s.needsCard('hint') ? '提示卡 ' + s.stock.hint : '提示';
    this.say(message || '余 ' + (s.board.width * s.board.height - s.turn.score.pairs * 2) + ' 张');
    this.updateClock();
  }

  private say(text: string) { this.message.string = text; }
  private updateClock() {
    const t = this.session.remainingSeconds ?? Math.floor(this.session.elapsed);
    this.clock.string = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  }

  tick(dt: number) {
    const s = this.session;
    if (s.status !== 'playing') return;
    const previous = Math.floor(s.elapsed);
    s.advance(dt);
    if (s.remainingSeconds === 0) {
      finish(s);
      this.nav.redraw();
    } else if (Math.floor(s.elapsed) !== previous) {
      this.updateClock();
      if (s.elapsed - this.savedAt >= 5) {
        this.savedAt = s.elapsed;
        save(s);
      }
    }
  }

  private assist(id: 'hint' | 'undo') {
    const s = this.session;
    this.hammer = false;
    this.highlight([]);
    this.updateHud();
    if (id === 'undo' && !s.history.length) return this.say('暂无可撤销步骤');
    if (s.needsCard(id)) {
      const name = id === 'hint' ? '提示卡' : '撤销卡';
      if (!s.stock[id]) return this.say(name + '已用完');
      this.nav.confirm('使用' + name, '本关免费次数已用完，剩余 ' + s.stock[id] + ' 张。', () => {
        this.nav.redraw();
        // 确认窗口关闭后在新牌桌上显示提示。
        this.nav.useCard(id);
      });
    } else this.useAid(id);
  }

  useAid(id: 'hint' | 'undo', card = false) {
    const s = this.session;
    if (id === 'undo') {
      if (s.undo(card)) {
        save(s);
        this.nav.redraw();
      }
      return;
    }
    const hint = s.hint(card);
    if (!hint) return;
    this.highlight(hint.group);
    if (hint.direction) {
      const horizontal = this.grid.axis(hint.direction) === 'horizontal';
      const dir = horizontal ? (hint.delta > 0 ? '右' : '左') : (hint.delta > 0 ? '下' : '上');
      const start = this.tiles.get(hint.start.tile.instanceId)!.node;
      this.arrow = hintArrow(start, dir);
      this.updateHud('向' + dir + '拖 ' + Math.abs(hint.delta) + ' 格');
    } else this.updateHud('点击金色牌');
    this.sound.play('tap');
    save(s);
  }

  private local(e: EventTouch) {
    const p = e.getUILocation();
    return this.board.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
  }

  private press(e: EventTouch) {
    if (!this.ready) return;
    const origin = this.local(e);
    const start = this.grid.hit(origin);
    const tile = getTile(this.session.board, start.row, start.col);
    if (!tile) return;
    this.touch = { id: e.getID(), start, origin, drag: null };
    // 按住提示起点时保留整组高亮，直到拖动方向确定。
    if (this.arrow?.parent !== this.tiles.get(tile.instanceId)!.node) this.highlight([{ ...start, tile }]);
  }

  private highlight(group: PlacedTile[]) {
    this.arrow?.destroy();
    this.arrow = null;
    for (const item of this.marks) this.tiles.get(item.tile.instanceId)?.paint(false);
    this.marks = group;
    for (const item of group) this.tiles.get(item.tile.instanceId)?.paint(true);
  }

  private move(e: EventTouch) {
    const t = this.touch;
    if (!t || t.id !== e.getID()) return;
    const p = this.local(e);
    const next = motion(this.session.board, t.start, this.grid, p.x - t.origin.x, p.y - t.origin.y, t.drag?.direction);
    if (!next) return;
    if (!t.drag || Math.sign(next.offset) !== Math.sign(t.drag.offset) ||
        t.drag.group[0]?.tile !== next.group[0]?.tile ||
        t.drag.group.length !== next.group.length) {
      if (t.drag) this.translate(t.drag, 0);
      this.highlight(next.group);
    }
    t.drag = next;
    this.translate(next, next.offset);
  }

  private translate(drag: NonNullable<Gesture['drag']>, offset: number, duration = 0) {
    const horizontal = this.grid.axis(drag.direction) === 'horizontal';
    for (const item of drag.group) {
      const n = this.tiles.get(item.tile.instanceId)!.node;
      const base = this.grid.center(item);
      const position = new Vec3(base.x + (horizontal ? offset : 0), base.y - (horizontal ? 0 : offset), 0);
      if (duration) tween(n).to(duration, {position}, {easing: 'quadOut'}).start();
      else n.setPosition(position);
    }
  }

  private cancel(e: EventTouch) {
    if (!this.touch || this.touch.id !== e.getID()) return;
    if (this.touch.drag) this.translate(this.touch.drag, 0);
    this.highlight([]);
    this.touch = null;
  }

  private release(e: EventTouch) {
    const t = this.touch;
    if (!t || t.id !== e.getID()) return;
    this.move(e);
    this.touch = null;
    const { drag, start } = t;
    const s = this.session;
    this.highlight([]);
    const waves = drag ? s.drag(start, drag.direction, drag.delta) : s.tap(start, this.hammer);
    if (!waves.length && !drag) {
      this.sound.play('miss');
      this.say(this.hammer ? '需选可消除的牌' : '这张牌不能直消');
      return;
    }
    this.busy = true;
    let delay = 0;
    if (drag) {
      delay = .12 / this.settings.animSpeed;
      const pitch = this.grid.axis(drag.direction) === 'horizontal' ? this.grid.dx : this.grid.dy;
      this.translate(drag, waves.length ? drag.delta * pitch : 0, delay);
    }
    if (!waves.length) {
      this.sound.play('miss');
      tween(this.board).delay(delay).call(() => { this.busy = false; }).start();
      return;
    }
    this.hammer = false;
    if (s.status === 'playing' || s.status === 'stuck') save(s);
    else finish(s);
    this.animate(waves, delay);
  }

  private animate(waves: Wave[], delay: number) {
    const speed = this.settings.animSpeed;
    waves.forEach((wave, i) => {
      const at = delay + i * .22 / speed;
      tween(this.board).delay(at).call(() => {
        this.sound.play('match' + Math.min(i, 3));
        if (i > 0) this.say((i + 1) + ' 段连锁');
      }).start();
      for (const {a, b} of wave.eliminated) {
        for (const {tile} of [a, b]) {
          const visual = this.tiles.get(tile.instanceId)!;
          tween(visual.node).delay(at).call(() => visual.paint(true))
            .to(.065 / speed, {scale: new Vec3(1.10, 1.10, 1)})
            .to(.12 / speed, {scale: new Vec3(.03, .03, 1)}, {easing: 'quadIn'})
            .call(() => { visual.node.destroy(); this.tiles.delete(tile.instanceId); }).start();
        }
      }
    });
    tween(this.board).delay(delay + waves.length * .22 / speed).call(() => {
      if (!this.board.activeInHierarchy) return;
      this.busy = false;
      if (this.session.status !== 'playing') {
        if (this.session.status === 'won') this.sound.play('win');
        this.nav.redraw();
      } else this.updateHud();
    }).start();
  }
}
