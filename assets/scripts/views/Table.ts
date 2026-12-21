import { Color, EventMouse, EventTouch, Graphics, Label, Node, UITransform, Vec3, tween } from 'cc';
import { PlacedTile, Position, getTile } from '../core/boardState';
import { Wave, applyOneWave } from '../core/gameLogic';
import { applySlide } from '../core/movementLogic';
import { findAllPairs, hasAnyPair, pairKey } from '../core/pairDetection';
import { Session } from '../game/Session';
import { Point, layout, motion } from '../game/gesture';
import { finish, save } from '../game/progress';
import { Sound } from '../platform/Sound';
import { ITEM_META, TOOLBAR } from '../systems/items';
import { wavePoints } from '../systems/score';
import type { Settings } from '../systems/settings';
import { box, button, cream, gold, hintArrow, icon, label, node, palettes, tileNode } from './kit';
import { drawHintPath, drawTray, TableEffects } from './TableEffects';

type Drag = NonNullable<ReturnType<typeof motion>>;
type Gesture = {
  id: number | null;
  start: Position;
  origin: Point;
  drag: Drag | null;
};

type Tool = typeof TOOLBAR[number]['glyph'];
const warning = '#ff9b78', jade = '#98f1c9';
const color = (hex: string) => new Color().fromHEX(hex);

export interface Navigation {
  pause(): void;
  redraw(): void;
  useCard(id: 'hint' | 'undo'): void;
  confirm(title: string, detail: string, yes: () => void): void;
}

export class Table {
  private grid;
  private board: Node;
  private fx: TableEffects;
  private tiles = new Map<number, ReturnType<typeof tileNode>>();
  private touch: Gesture | null = null;
  private marks: PlacedTile[] = [];
  private arrow: Node | null = null;
  private path: Graphics;
  private busy = false;
  private dealing = false;
  private hammer = false;
  private message: Label;
  private clock: Label;
  private score: Label;
  private steps: Label;
  private left: Label;
  private comboBar: Node;
  private progress: Node;
  private noticeUntil = 0;
  private toolLabels = new Map<Tool, Label>();
  private savedAt: number;

  constructor(root: Node, height: number, private session: Session, private settings: Settings,
              private sound: Sound, private nav: Navigation, deal: boolean, desktop = false) {
    const theme = palettes[settings.theme];
    const top = height / 2;
    this.savedAt = session.elapsed;
    const y = top - 67;
    const w = desktop ? 1692 : 718, h = desktop ? 94 : 166;
    const head = node(root, 'Scoreboard', w, h, 0, y - (h - 94) / 2);
    const lacquer = head.addComponent(Graphics);
    box(lacquer, w, h, 26, theme.base + 'f5');
    box(lacquer, w - 3, h - 3, 25, '#d2dfd333', 0, 0, 2);
    if (desktop) {
      for (const x of [-466, -244, -50, 112, 470, 656])
        box(lacquer, 1.5, 52, .75, '#d2dfd33b', x);
    } else box(lacquer, w - 55, 1.5, .75, '#d2dfd33b', 0, 5);

    const titleX = desktop ? -660 : -190;
    const title = session.dailyDate ? '每日挑战 · ' + session.dailyDate.slice(5).replace('-', '/')
      : !session.level && session.mode.id === 'classic' ? '经典模式' : session.title;
    label(root, title, titleX, y + 7, desktop ? 34 : 29, cream, desktop ? 361 : 300, true);
    this.progress = this.meter(root, titleX, y - 24, desktop ? 268 : 243, jade);
    const statsY = desktop ? y : y - 76;
    const stat = (name: string, x: number, width: number, c = cream) => {
      label(root, name, x, statsY + 21, 21, theme.pale, width);
      return label(root, '', x, statsY - 13, desktop ? 36 : 31, c, width, true);
    };
    this.score = stat('得分', desktop ? -355 : -272, desktop ? 190 : 149, gold);
    this.steps = stat(session.remainingMoves === null ? '步数' : '剩余步数', desktop ? -146 : -120, 136);
    this.left = stat('余牌', desktop ? 31 : 0, desktop ? 136 : 91);
    const msgX = desktop ? 291 : 201;
    this.message = label(root, '', msgX, statsY + 4, desktop ? 28 : 25,
      theme.pale, desktop ? 338 : 291, true);
    this.comboBar = this.meter(root, msgX, statsY - 23, desktop ? 246 : 215, gold);
    const clockX = desktop ? 564 : 75;
    icon(root, 'clock', clockX - 55, y + 20, 23, theme.pale);
    label(root, session.remainingSeconds === null ? '用时' : '倒计时', clockX + 13, y + 20, 21, theme.pale, 97);
    this.clock = label(root, '', clockX, y - 14, 35, cream, 174, true);
    const pause = button(root, theme, '暂停', desktop ? 750 : 260, y, 153, 64,
      () => this.shortcut('pause'), false, 28, 'table');
    pause.node.setPosition(20, 0);
    icon(pause.node.parent!, 'pause', -38, 0, 26, theme.pale);

    this.grid = desktop ? layout(session.board, height - 304, false, 1650)
      : layout(session.board, height - 387, true, 678);
    const grid = this.grid;
    this.board = node(root, 'Board', grid.width, grid.height, 0, desktop ? 0 : -21);
    drawTray(this.board, grid, theme);
    this.path = node(this.board, 'HintPath', grid.width, grid.height).addComponent(Graphics);
    session.board.grid.forEach((line, row) => line.forEach((tile, col) => {
      if (!tile) return;
      const visual = tileNode(this.board, tile, grid.dx * .94, grid.dy * .96, settings.colorBlind);
      const { x, y } = grid.center({row, col});
      visual.node.setPosition(x, y);
      this.tiles.set(tile.instanceId, visual);
      if (deal) {
        // 沿屏幕对角线依次落牌，横竖屏以实际位置决定顺序。
        const time = .10 * (1 - y / grid.height - x / grid.width);
        visual.node.setScale(.8, .01, 1);
        tween(visual.node).delay(time / settings.animSpeed)
          .to(.19 / settings.animSpeed, {scale: Vec3.ONE.clone()}, {easing: 'backOut'}).start();
      }
    }));
    if (deal) {
      this.dealing = true;
      this.sound.play('deal');
      tween(this.board).delay(.39 / settings.animSpeed).call(() => { this.dealing = false; }).start();
    }
    this.fx = new TableEffects(this.board, grid, settings.animSpeed);
    this.board.on(Node.EventType.TOUCH_START, this.press, this);
    this.board.on(Node.EventType.TOUCH_MOVE, this.move, this);
    this.board.on(Node.EventType.TOUCH_END, this.release, this);
    this.board.on(Node.EventType.TOUCH_CANCEL, this.cancel, this);
    this.board.on(Node.EventType.MOUSE_MOVE, this.hover, this);
    this.board.on(Node.EventType.MOUSE_LEAVE, () => this.fx.hover(null));

    const spacing = (desktop ? 322 : 176) * (settings.leftHanded ? -1 : 1);
    TOOLBAR.forEach(({id, glyph: key, key: shortcut}, i) => {
      const text = button(root, theme, ITEM_META[id].name, (i - 1.5) * spacing, -top + 73,
        desktop ? 294 : 161, 86, () => this.shortcut(key), false, desktop ? 30 : 27, 'table');
      const face = text.node.parent!;
      text.node.getComponent(UITransform)!.setContentSize(desktop ? 148 : 142, 48);
      this.toolLabels.set(key, text);
      if (desktop) {
        icon(face, key, -106, 0, 40, theme.pale);
        const cap = node(face, 'Key', 38, 38, 107, 0);
        box(cap.addComponent(Graphics), 38, 38, 9, '#ffffff44', 0, 0, 1.7);
        label(cap, shortcut, 0, 0, 21, theme.pale, 32, true);
      }
    });
    this.updateHud();
  }

  private get ready() { return !this.touch && !this.dealing && !this.busy && this.session.status === 'playing'; }

  // 从左端缩放填充条，逐帧更新时不重建图形。
  private meter(parent: Node, x: number, y: number, width: number, tint: string) {
    const track = node(parent, 'Meter', width, 5, x, y);
    box(track.addComponent(Graphics), width, 5, 2.5, '#ffffff23');
    const fill = node(track, 'Fill', width, 5, -width / 2, 0);
    box(fill.addComponent(Graphics), width, 5, 2.5, tint, width / 2);
    return fill;
  }

  private updateHud(message = '') {
    const s = this.session;
    const capacity = s.board.width * s.board.height;
    this.left.string = String(capacity - s.turn.score.pairs * 2);
    this.progress.setScale(s.turn.score.pairs * 2 / capacity, 1, 1);
    this.score.string = String(s.turn.score.total);
    this.steps.string = String(s.remainingMoves ?? s.turn.moves);
    this.steps.color = color((s.remainingMoves ?? Infinity) <= 5 ? warning : cream);
    const tool = (id: Tool, text: string, enabled: boolean) => {
      const l = this.toolLabels.get(id)!;
      l.string = text;
      l.color = color(!enabled ? '#b6c4bf99' : id === 'hammer' && this.hammer ? gold : cream);
    };
    for (const id of ['hint', 'undo'] as const) {
      const limit = id === 'hint' ? s.limits.hintLimit : s.limits.undoLimit;
      const used = id === 'hint' ? s.hints : s.undos;
      const name = id === 'hint' ? '提示' : '撤销';
      const card = s.needsCard(id);
      const suffix = card ? '卡 ×' + s.stock[id] : limit == null ? '' : ' ' + (limit - used);
      tool(id, name + suffix, (!card || s.stock[id] > 0) && (id !== 'undo' || s.history.length > 0));
    }
    tool('hammer', this.hammer ? '取消锤子' : '锤子 ×' + s.stock.hammer, !!s.stock.hammer);
    tool('shuffle', '洗牌 ×' + s.stock.reshuffle, !!s.stock.reshuffle);
    this.updateClock();
    this.say(message);
  }

  private say(text: string, duration = Infinity, tint = gold) {
    this.message.string = text;
    this.message.color = color(tint);
    this.noticeUntil = text ? this.session.elapsed + duration : 0;
    this.updateCombo();
  }

  private updateCombo() {
    const s = this.session;
    const ratio = s.combo ? Math.max(0, 1 - (s.elapsed - s.lastMatch) / 10) : 0;
    if (this.comboBar.parent!.active !== !!ratio) this.comboBar.parent!.active = !!ratio;
    if (ratio) this.comboBar.setScale(ratio, 1, 1);
    if (s.elapsed < this.noticeUntil) return;
    const best = s.turn.score.maxCombo;
    const prompt = this.hammer ? '点击一对牌连消' : ratio ? '连击 × ' + s.combo :
      best > 1 ? '最高连击 × ' + best : '点击配对 · 拖动连消';
    if (this.message.string !== prompt) {
      this.message.string = prompt;
      this.message.color = color(this.hammer || ratio ? gold : palettes[this.settings.theme].pale);
    }
  }

  private updateClock() {
    const left = this.session.remainingSeconds;
    const t = left ?? Math.floor(this.session.elapsed);
    this.clock.string = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    this.clock.color = color(left !== null && t <= 10 ? warning : cream);
  }

  tick(dt: number) {
    const s = this.session;
    // 发牌时尚未开放输入，计时从最后一张牌落定开始。
    if (this.dealing || s.status !== 'playing') return;
    const previous = Math.floor(s.elapsed);
    s.advance(dt);
    this.updateCombo();
    if (s.remainingSeconds === 0) {
      finish(s);
      this.nav.redraw();
    } else if (Math.floor(s.elapsed) !== previous) {
      this.updateClock();
      if (s.remainingSeconds !== null && s.remainingSeconds <= 5) this.sound.play('tick');
      if (s.elapsed - this.savedAt >= 5) {
        this.savedAt = s.elapsed;
        save(s);
      }
    }
  }

  shortcut(key: Tool | 'pause' | 'cancel'): void {
    if (key === 'cancel' && this.touch) {
      this.resetGesture();
      return;
    }
    if (!this.ready) return;
    this.fx.hover(null);
    if (key === 'cancel' && this.hammer) key = 'hammer';
    if (key === 'pause' || key === 'cancel') {
      this.sound.play('tap');
      return this.nav.pause();
    }
    if (key === 'hint' || key === 'undo') return this.assist(key);
    const s = this.session;
    this.highlight([]);
    this.sound.play('tap');
    if (key === 'shuffle') {
      this.hammer = false;
      this.updateHud();
      if (!s.stock.reshuffle) return this.say('洗牌卡已用完', 2);
      this.nav.confirm('重新洗牌', '消耗 1 张洗牌卡，随机调换剩余牌面。', () => {
        if (s.reshuffle()) {
          this.sound.play('shuffle');
          save(s);
        }
        this.nav.redraw();
      });
      return;
    }
    if (!s.stock.hammer) return this.say('锤子已用完', 2);
    if (!hasAnyPair(s.board)) return this.say('请先移动牌', 2);
    this.hammer = !this.hammer;
    this.updateHud();
  }

  private assist(id: 'hint' | 'undo') {
    const s = this.session;
    this.hammer = false;
    this.highlight([]);
    this.updateHud();
    if (id === 'undo' && !s.history.length) return this.say('暂无可撤销步骤', 2);
    if (s.needsCard(id)) {
      const name = id === 'hint' ? '提示卡' : '撤销卡';
      if (!s.stock[id]) return this.say(name + '已用完', 2);
      this.nav.confirm('使用' + name, '本关免费次数已用完，剩余 ' + s.stock[id] + ' 张。', () => {
        this.nav.redraw();
        this.nav.useCard(id);
      });
    } else this.useAid(id);
  }

  useAid(id: 'hint' | 'undo', card = false) {
    const s = this.session;
    if (id === 'undo') {
      if (s.undo(card)) {
        this.sound.play('undo');
        save(s);
        this.nav.redraw();
      }
      return;
    }
    const hint = s.hint(card);
    if (!hint) return;
    this.highlight(hint.group);
    if (hint.direction) {
      const dir = this.direction(hint.direction, hint.delta);
      const start = this.tiles.get(hint.start.tile.instanceId)!.node;
      this.arrow = hintArrow(start, dir);
      drawHintPath(this.path, this.grid, hint);
      this.updateHud('向' + dir + '拖 ' + Math.abs(hint.delta) + ' 格');
    } else this.updateHud('点击金色牌');
    this.sound.play('hint');
    save(s);
  }

  private direction(axis: Drag['direction'], delta: number) {
    const horizontal = this.grid.axis(axis) === 'horizontal';
    return horizontal ? (delta > 0 ? '右' : '左') : (delta > 0 ? '下' : '上');
  }

  private local(e: EventTouch | EventMouse) {
    const p = e.getUILocation();
    return this.board.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
  }

  private hover(e: EventMouse) {
    if (!this.ready) return;
    const pos = this.grid.hit(this.local(e));
    const tile = getTile(this.session.board, pos.row, pos.col);
    if (tile) this.fx.hover(tile.instanceId, pos);
    else this.fx.hover(null);
  }

  private press(e: EventTouch) {
    if (!this.ready) return;
    const origin = this.local(e);
    const start = this.grid.hit(origin);
    const tile = getTile(this.session.board, start.row, start.col);
    if (!tile) return;
    this.fx.hover(null);
    this.touch = { id: e.getID(), start, origin, drag: null };
    // 按住提示起点时保留整组高亮，直到拖动方向确定。
    const keep = this.arrow ? this.arrow.parent === this.tiles.get(tile.instanceId)!.node :
      this.marks.some(mark => mark.tile === tile);
    if (!keep) {
      this.highlight([{ ...start, tile }]);
      this.say('');
    }
  }

  private highlight(group: PlacedTile[], keepPath = false) {
    if (!keepPath) this.path.clear();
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
    const changed = !t.drag || t.drag.group[0]?.tile !== next.group[0]?.tile ||
      t.drag.group.length !== next.group.length;
    if (changed) {
      if (t.drag) this.translate(t.drag, 0);
      this.highlight(next.group, true);
    }
    // 同一格内连续移动只改变位置。跨格后用核心规则计算落点，不提前消耗道具或提交分数。
    if (changed || t.drag?.delta !== next.delta) this.preview(next);
    t.drag = next;
    this.translate(next, next.offset);
  }

  private preview(drag: Drag) {
    const {delta, direction, group} = drag;
    if (!delta) {
      this.fx.preview([]);
      this.say('拖至相邻空位', 1.5);
      return;
    }
    const board = this.session.board;
    const moved = applySlide(board, group, direction, delta);
    const existing = new Set(findAllPairs(board).map(pairKey));
    const { eliminated } = applyOneWave(moved, existing);
    this.fx.preview(eliminated);
    const move = '向' + this.direction(direction, delta) + ' ' + Math.abs(delta) + ' 格';
    if (eliminated.length) this.say(move + ' · 松开消除', Infinity, jade);
    else this.say(move + ' · 未配对', Infinity, warning);
  }

  private translate(drag: Drag, offset: number, duration = 0) {
    const horizontal = this.grid.axis(drag.direction) === 'horizontal';
    for (const item of drag.group) {
      const n = this.tiles.get(item.tile.instanceId)!.node;
      const base = this.grid.center(item);
      const position = new Vec3(base.x + (horizontal ? offset : 0), base.y - (horizontal ? 0 : offset), 0);
      if (duration) tween(n).to(duration, {position}, {easing: 'quadOut'}).start();
      else n.setPosition(position);
    }
  }

  private resetGesture() {
    if (this.touch?.drag) this.translate(this.touch.drag, 0);
    this.fx.preview([]);
    this.highlight([]);
    this.touch = null;
    this.say('');
  }

  private cancel(e: EventTouch) {
    if (this.touch && this.touch.id === e.getID()) this.resetGesture();
  }

  private release(e: EventTouch) {
    const t = this.touch;
    if (!t || t.id !== e.getID()) return;
    this.move(e);
    this.touch = null;
    const { drag, start } = t;
    const s = this.session;
    this.fx.preview([]);
    this.highlight([]);
    const waves = drag ? s.drag(start, drag.direction, drag.delta) : s.tap(start, this.hammer);
    if (!waves.length) {
      this.sound.play('miss');
      this.fx.miss(start);
      if (drag) {
        this.busy = true;
        const duration = .14 / this.settings.animSpeed;
        this.translate(drag, 0, duration);
        this.say(drag.delta ? '未形成新配对' : '请拖至空位', 1.5, warning);
        tween(this.board).delay(duration).call(() => { this.busy = false; }).start();
      } else this.say(this.hammer ? '需选可消除的牌' : '这张牌不能直消', 1.5, warning);
      return;
    }
    this.busy = true;
    let delay = 0;
    if (drag) {
      delay = .12 / this.settings.animSpeed;
      const pitch = this.grid.axis(drag.direction) === 'horizontal' ? this.grid.dx : this.grid.dy;
      this.translate(drag, drag.delta * pitch, delay);
      this.sound.play('slide');
    } else if (this.hammer) this.sound.play('hammer');
    this.hammer = false;
    if (s.status === 'playing' || s.status === 'stuck') save(s);
    else finish(s);
    this.animate(waves, delay);
  }

  private animate(waves: Wave[], delay: number) {
    const speed = this.settings.animSpeed;
    this.updateHud();
    waves.forEach((wave, i) => {
      const at = delay + i * .24 / speed;
      tween(this.board).delay(at).call(() => {
        if (!this.board.activeInHierarchy) return;
        this.sound.play('match' + Math.min(i, 3));
        const { points } = wavePoints({pairs: wave.eliminated.length, chainIndex: i + 1,
          comboCount: this.session.combo});
        this.fx.match(wave.eliminated, points);
        if (i > 0) this.say((i + 1) + ' 段连锁', 1.25);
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
    const ending = this.session.status !== 'playing';
    tween(this.board).delay(delay + (waves.length * .24 + (ending ? .24 : 0)) / speed).call(() => {
      if (!this.board.activeInHierarchy) return;
      this.busy = false;
      if (this.session.status !== 'playing') {
        if (this.session.status === 'won') this.sound.play('win');
        this.nav.redraw();
      }
    }).start();
  }
}
