import { Color, Graphics, Node, UIOpacity, Vec3, tween } from 'cc';
import type { Position } from '../core/boardState';
import type { Hint } from '../core/hintSystem';
import type { Pair } from '../core/pairDetection';
import type { layout } from '../game/gesture';
import type { Palette } from './kit';
import { box, cream, gold, label, node } from './kit';

type Grid = ReturnType<typeof layout>;

// 在牌与牌之间的空隙留一排定位点，方便看清隔行、隔列的长距离拖动。
export function drawTray(board: Node, grid: Grid, theme: Palette, showCells = true) {
  const { width: w, height: h, dx, dy } = grid;
  const g = board.addComponent(Graphics);
  box(g, w + 38, h + 38, 26, '#07191677', 0, -6);
  box(g, w + 36, h + 36, 25, theme.base);
  box(g, w + 29, h + 29, 21, '#deead643', 0, 0, 1.8);
  box(g, w + 15, h + 15, 15, theme.felt);
  box(g, w + 15, h + 15, 15, '#15282123');
  box(g, w + 14, h + 14, 15, '#02171d66', 0, 0, 4);
  // 仅在正式牌桌上留浅色空槽，残局时仍能看清每一格的边界。
  if (showCells) {
    for (let x = dx / 2; x < w; x += dx) {
      for (let y = dy / 2; y < h; y += dy)
        box(g, dx * .93, dy * .95, dx * .12, '#dfffe70f', x - w / 2, y - h / 2, 1.6);
    }
  }
  g.fillColor = new Color().fromHEX('#fff4ca42');
  for (let x = dx; x < w - 1; x += dx) {
    for (let y = dy; y < h - 1; y += dy) {
      g.circle(x - w / 2, y - h / 2, 1.9);
    }
  }
  g.fill();
}

// 以整组最前端的牌为准，从第一个空格画到终点。路径在牌下方，拖动时逐格露出或遮住。
export function drawHintPath(g: Graphics, grid: Grid, {group, direction, delta}: Hint) {
  const front = group[delta > 0 ? group.length - 1 : 0];
  const {dx, dy} = grid;
  const from = grid.center(front);
  const end = grid.center({
    row: front.row + (direction === 'vertical' ? delta : 0),
    col: front.col + (direction === 'horizontal' ? delta : 0),
  });
  const steps = Math.abs(delta);
  const sx = (end.x - from.x) / steps, sy = (end.y - from.y) / steps;
  g.fillColor = new Color().fromHEX('#ffda87b0');
  for (let i = 1; i < steps; i++) {
    const x = from.x + i * sx, y = from.y + i * sy;
    g.moveTo(x + sx * .09, y + sy * .09);
    g.lineTo(x - sx * .06 + sy * .09, y - sy * .06 + sx * .09);
    g.lineTo(x - sx * .06 - sy * .09, y - sy * .06 - sx * .09);
    g.close(); g.fill();
  }
  box(g, dx * .9, dy * .92, dx * .12, '#ffda8720', end.x, end.y);
  box(g, dx * .9, dy * .92, dx * .12, gold, end.x, end.y, 3.5);
  box(g, dx * .81, dy * .84, dx * .09, '#ffda8788', end.x, end.y, 1.5);
}

// 临时特效都依附于本局面板。切换场景时由 Cocos 统一回收，不持有 Session。
export class TableEffects {
  private cursor: Node;
  private guide: Graphics;
  private hovered: number | null = null;

  constructor(private board: Node, private grid: Grid, private speed: number) {
    const {dx, dy, width, height} = grid;
    this.cursor = node(board, 'Cursor', dx, dy);
    const g = this.cursor.addComponent(Graphics);
    box(g, dx * .94, dy * .96, dx * .12, '#fff7c529');
    box(g, dx * .96, dy * .97, dx * .12, '#142d2a91', 0, 0, 4);
    box(g, dx * .94, dy * .95, dx * .12, '#fff1ac', 0, 0, 3);
    this.cursor.active = false;
    this.guide = node(board, 'Landing', width, height).addComponent(Graphics);
  }

  hover(id: number | null, pos?: Position) {
    if (id === this.hovered) return;
    this.hovered = id;
    this.cursor.active = !!pos;
    if (pos) {
      const { x, y } = this.grid.center(pos);
      this.cursor.setPosition(x, y);
    }
  }

  // 只标记松手后新产生的第一波配对，避免把已有配对或后续连锁当成拖动目标。
  preview(pairs: Pair[]) {
    this.guide.clear();
    const { dx, dy } = this.grid;
    for (const pair of pairs) {
      this.link(this.guide, pair, '#8effd1');
      for (const target of [pair.a, pair.b]) {
        const { x, y } = this.grid.center(target);
        box(this.guide, dx * .93, dy * .96, dx * .12, '#17473cc9', x, y, 6);
        box(this.guide, dx * .93, dy * .96, dx * .12, '#8effd1', x, y, 3.5);
      }
    }
  }

  // 光带只铺在两张牌之间，保持牌面的字样可读。
  private link(g: Graphics, pair: Pair, color: string) {
    const a = this.grid.center(pair.a);
    const b = this.grid.center(pair.b);
    const { dx, dy } = this.grid;
    const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    for (const thickness of [12, 4]) {
      box(g, w ? Math.max(thickness, w - dx * .89) : thickness,
        h ? Math.max(thickness, h - dy * .89) : thickness,
        thickness * .45, thickness === 4 ? color : color + '52', x, y);
    }
  }

  miss(pos: Position) {
    const { dx, dy } = this.grid;
    const { x, y } = this.grid.center(pos);
    const flash = node(this.board, 'Miss', dx, dy, x, y);
    box(flash.addComponent(Graphics), dx * .92, dy * .93, dx * .12, '#ff906e', 0, 0, 5);
    tween(flash).by(.045, {position: new Vec3(-4, 0, 0)})
      .by(.065, {position: new Vec3(8, 0, 0)}).delay(.05).call(() => flash.destroy()).start();
  }

  match(pairs: Pair[], points: number) {
    const {dx, dy, width, height} = this.grid;
    const fx = node(this.board, 'Match', width, height);
    const lines = fx.addComponent(Graphics);
    const scale = Math.min(dx, dy) / 100;
    for (const pair of pairs) this.link(lines, pair, cream);
    this.fade(fx, .105, .16);

    // 每波限制粒子总数，大面积消除时也不会因特效阻塞输入。
    for (const {a, b} of pairs.slice(0, 3)) {
      for (const target of [a, b]) {
        const {x, y} = this.grid.center(target);
        const burst = node(this.board, 'Spark', dx, dy, x, y);
        const g = burst.addComponent(Graphics);
        for (let i = 0; i < 7; i++) {
          const angle = i * 2 * Math.PI / 7 + target.col * .59;
          const r = (i % 2 ? 40 : 54) * scale;
          const cx = Math.cos(angle) * r, cy = Math.sin(angle) * r;
          const size = (i % 2 ? 7 : 4) * scale;
          g.fillColor = new Color().fromHEX(i % 2 ? gold : cream);
          g.moveTo(cx, cy + size * 1.7);
          g.lineTo(cx + size * .68, cy);
          g.lineTo(cx, cy - size * 1.7);
          g.lineTo(cx - size * .68, cy);
          g.close(); g.fill();
        }
        burst.setScale(.5, .5, 1);
        tween(burst).to(.30 / this.speed, {scale: new Vec3(1.34, 1.34, 1), angle: 16}, {easing: 'quadOut'}).start();
        this.fade(burst, .11, .2);
      }
    }
    // 得分取这波的完整积分，只显示一处，留出下一手的视野。
    const a = this.grid.center(pairs[0].a), b = this.grid.center(pairs[0].b);
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    const size = Math.min(32, Math.max(22, dx * .35));
    const w = size * (String(points).length * .66 + 1.7);
    const cx = Math.max((-width + w) / 2, Math.min((width - w) / 2, x));
    const popup = node(this.board, 'Gain', w, size * 1.42, cx, y - size * .30);
    box(popup.addComponent(Graphics), w, size * 1.42, size * .56, '#092924ef');
    label(popup, '+' + points, 0, 0, size, gold, w - 6, true);
    popup.setScale(.5, .5, 1);
    tween(popup).to(.12 / this.speed, {scale: Vec3.ONE.clone()}, {easing: 'backOut'})
      .by(.38 / this.speed, {position: new Vec3(0, size * .93, 0)}, {easing: 'quadOut'}).start();
    this.fade(popup, .31, .21);
  }

  private fade(effect: Node, hold: number, duration: number) {
    tween(effect.addComponent(UIOpacity)).delay(hold / this.speed)
      .to(duration / this.speed, {opacity: 0}).call(() => effect.destroy()).start();
  }
}
