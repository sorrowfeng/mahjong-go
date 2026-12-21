// 牌桌底板、提示路径与临时特效。对应桌面端 views/TableEffects.ts。
import { box, node, label, setPos, cream, gold } from './kit.js';

// 在牌与牌之间的空隙留一排定位点，方便看清隔行、隔列的长距离拖动。
export function drawTray(board, grid, theme, showCells = true) {
  const { width: w, height: h, dx, dy } = grid;
  board.style.setProperty('--base', theme.base);
  board.style.setProperty('--felt', theme.felt);
  board.style.setProperty('--pale', theme.pale);
  board.style.setProperty('--light', theme.light);
  const add = (name, W, H, r, color, x, y, line = 0) => {
    const el = box(board, W, H, r, color, x, y, line);
    el.classList.add('tray-layer', name);
    return el;
  };
  add('tray-shadow', w + 38, h + 38, 26, '#07191677', 0, -6);
  add('tray-base', w + 36, h + 36, 25, theme.base, 0, 0);
  add('tray-rim', w + 29, h + 29, 21, '#deead643', 0, 0, 1.8);
  add('tray-felt', w + 15, h + 15, 15, theme.felt, 0, 0);
  add('tray-inner', w + 15, h + 15, 15, '#15282123', 0, 0);
  add('tray-edge', w + 14, h + 14, 15, '#02171d66', 0, 0, 4);

  if (showCells) {
    for (let x = dx / 2; x < w; x += dx) {
      for (let y = dy / 2; y < h; y += dy) {
        const slot = box(board, dx * 0.93, dy * 0.95, dx * 0.12, '#dfffe70f', x - w / 2, h / 2 - y, 1.6);
        slot.classList.add('tray-layer', 'slot');
      }
    }
  }
  const dots = node(board, 'Dots', w, h);
  dots.classList.add('tray-layer', 'tray-dots');
  dots.style.backgroundImage = 'radial-gradient(circle, rgba(255,244,202,.26) 1.9px, transparent 2.4px)';
  dots.style.backgroundSize = dx + 'px ' + dy + 'px';
  dots.style.backgroundPosition = dx + 'px ' + dy + 'px';
}

// 以整组最前端的牌为准，从第一个空格画到终点。路径在牌下方，拖动时逐格露出或遮住。
export function drawHintPath(pathEl, grid, hint) {
  pathEl.innerHTML = '';
  const { group, direction, delta } = hint;
  if (!delta) return;
  const { dx, dy, width: w, height: h } = grid;
  const front = group[delta > 0 ? group.length - 1 : 0];
  const from = grid.center(front);
  const end = grid.center({
    row: front.row + (direction === 'vertical' ? delta : 0),
    col: front.col + (direction === 'horizontal' ? delta : 0),
  });
  const steps = Math.abs(delta);
  const sx = (end.x - from.x) / steps, sy = (end.y - from.y) / steps;
  const pts = [];
  for (let i = 1; i < steps; i++) {
    const x = from.x + i * sx, y = from.y + i * sy;
    // 转换成 SVG 的左上角原点坐标。
    const px = x + w / 2, py = h / 2 - y;
    const ux = sx, uy = -sy; // CSS 坐标方向（y 向下）
    const nx = -uy, ny = ux;
    const tipX = px + ux * 0.09, tipY = py + uy * 0.09;
    const bx = px - ux * 0.06, by = py - uy * 0.06;
    pts.push('<polygon points="' + [tipX, tipY, bx + nx * 0.09, by + ny * 0.09, bx - nx * 0.09, by - ny * 0.09]
      .map(n => n.toFixed(2)).join(' ') + '" fill="rgba(255,218,135,.69)"/>');
  }
  pathEl.innerHTML = '<svg class="hint-path-svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' + pts.join('') + '</svg>';
  box(pathEl, dx * 0.9, dy * 0.92, dx * 0.12, '#ffda8720', end.x, end.y);
  box(pathEl, dx * 0.9, dy * 0.92, dx * 0.12, gold, end.x, end.y, 3.5);
  box(pathEl, dx * 0.81, dy * 0.84, dx * 0.09, '#ffda8788', end.x, end.y, 1.5);
}

// 临时特效都依附于当前牌桌。切换场景时统一回收。
export class TableEffects {
  constructor(board, grid, speed) {
    this.board = board;
    this.grid = grid;
    this.speed = speed;
    this.hovered = null;
    this.timers = new Set();
    const { dx, dy } = grid;
    this.cursor = node(board, 'Cursor', dx, dy);
    this.cursor.classList.add('hover-cursor');
    this.cursor.style.borderRadius = (dx * 0.12) + 'px';
    this.cursor.style.display = 'none';
    this.guide = node(board, 'Landing', grid.width, grid.height);
    this.guide.classList.add('guide-layer');
  }

  after(ms, fn) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (this.board.isConnected) fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  destroy() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
  }

  hover(id, pos) {
    if (id === this.hovered) return;
    this.hovered = id;
    this.cursor.style.display = pos ? 'block' : 'none';
    if (pos) setPos(this.cursor, pos.x, pos.y);
  }

  // 只标记松手后新产生的第一波配对，避免把已有配对或后续连锁当成拖动目标。
  preview(pairs) {
    this.guide.innerHTML = '';
    const { dx, dy } = this.grid;
    for (const pair of pairs) {
      this.link(this.guide, pair, '#8effd1');
      for (const target of [pair.a, pair.b]) {
        const { x, y } = this.grid.center(target);
        box(this.guide, dx * 0.93, dy * 0.96, dx * 0.12, '#17473cc9', x, y, 6);
        box(this.guide, dx * 0.93, dy * 0.96, dx * 0.12, '#8effd1', x, y, 3.5);
      }
    }
  }

  // 光带只铺在两张牌之间，保持牌面的字样可读。
  link(g, pair, color) {
    const a = this.grid.center(pair.a);
    const b = this.grid.center(pair.b);
    const { dx, dy } = this.grid;
    const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    for (const thickness of [12, 4]) {
      box(g, w ? Math.max(thickness, w - dx * 0.89) : thickness,
        h ? Math.max(thickness, h - dy * 0.89) : thickness,
        thickness * 0.45, thickness === 4 ? color : color + '52', x, y);
    }
  }

  miss(pos) {
    const { dx, dy } = this.grid;
    const { x, y } = this.grid.center(pos);
    const flash = node(this.board, 'Miss', dx, dy, x, y);
    const inner = document.createElement('div');
    inner.className = 'miss-frame';
    inner.style.width = (dx * 0.92) + 'px';
    inner.style.height = (dy * 0.93) + 'px';
    inner.style.borderRadius = (dx * 0.12) + 'px';
    flash.appendChild(inner);
    flash.classList.add('miss-flash');
    flash.style.setProperty('--dur', (0.16 / this.speed) + 's');
    this.after(220 / this.speed, () => flash.remove());
  }

  match(pairs, points) {
    const { dx, dy, width, height } = this.grid;
    const fx = node(this.board, 'Match', width, height);
    fx.classList.add('fx-match');
    for (const pair of pairs) this.link(fx, pair, cream);
    fx.style.setProperty('--dur', (0.265 / this.speed) + 's');
    this.after((0.265 / this.speed) * 1000 + 40, () => fx.remove());

    // 每波限制粒子总数，大面积消除时也不会因特效阻塞输入。
    const scale = Math.min(dx, dy) / 100;
    for (const { a, b } of pairs.slice(0, 3)) {
      for (const target of [a, b]) {
        const { x, y } = this.grid.center(target);
        const burst = node(this.board, 'Spark', dx, dy, x, y);
        burst.classList.add('spark');
        burst.style.setProperty('--dur', (0.30 / this.speed) + 's');
        let shapes = '';
        for (let i = 0; i < 7; i++) {
          const angle = i * 2 * Math.PI / 7 + target.col * 0.59;
          const r = (i % 2 ? 40 : 54) * scale;
          const cx = Math.cos(angle) * r, cy = Math.sin(angle) * r;
          const size = (i % 2 ? 7 : 4) * scale;
          shapes += '<polygon points="' + [cx, cy + size * 1.7, cx + size * 0.68, cy, cx, cy - size * 1.7, cx - size * 0.68, cy]
            .map(n => n.toFixed(2)).join(' ') + '" fill="' + (i % 2 ? gold : cream) + '"/>';
        }
        burst.innerHTML = '<svg viewBox="-70 -70 140 140" width="140" height="140" aria-hidden="true">' + shapes + '</svg>';
        this.after((0.8 / this.speed) * 1000, () => burst.remove());
      }
    }
    // 得分取这波的完整积分，只显示一处，留出下一手的视野。
    const a = this.grid.center(pairs[0].a), b = this.grid.center(pairs[0].b);
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    const size = Math.min(32, Math.max(22, dx * 0.35));
    const w = size * (String(points).length * 0.66 + 1.7);
    const cx = Math.max((-width + w) / 2, Math.min((width - w) / 2, x));
    const popup = node(this.board, 'Gain', w, size * 1.42, cx, y - size * 0.30);
    popup.classList.add('gain');
    popup.style.width = w + 'px';
    popup.style.height = (size * 1.42) + 'px';
    popup.style.borderRadius = (size * 0.56) + 'px';
    popup.style.setProperty('--rise', (size * 0.93) + 'px');
    popup.style.setProperty('--dur', (0.52 / this.speed) + 's');
    label(popup, '+' + points, 0, 0, size, gold, w - 6, true);
    this.after((0.60 / this.speed) * 1000, () => popup.remove());
  }
}
