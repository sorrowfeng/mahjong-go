// DOM 版 UI 工具箱：对应桌面端 views/kit.ts 与 Scenery.ts 的节点/图形/按钮/图标。
// 所有坐标沿用桌面端逻辑：相对父节点中心，x 向右为正，y 向上为正。
export const cream = '#fbfaf3';
export const gold = '#f5d18a';
export const ink = '#263e38';
export const pine = '#2e584f';
export const muted = '#52665f';
export const cinnabar = '#a44a36';

export const palettes = {
  default: { base: '#1f3f3a', felt: '#346459', light: '#3b6c60', pale: '#c6dbd2' },
  dark:    { base: '#0d162b', felt: '#1b2a43', light: '#314767', pale: '#becfe9' },
  fresh:   { base: '#1c4942', felt: '#276459', light: '#397d71', pale: '#defff1' },
  sunset:  { base: '#3d2033', felt: '#693446', light: '#8d4753', pale: '#ffd8c5' },
};

export function node(parent, name, width, height, x = 0, y = 0) {
  const el = document.createElement('div');
  el.className = 'n ' + name;
  el.dataset.name = name;
  el.style.width = width + 'px';
  el.style.height = height + 'px';
  el.style.left = 'calc(50% + ' + x + 'px)';
  el.style.top = 'calc(50% - ' + y + 'px)';
  if (parent) parent.appendChild(el);
  return el;
}

export function setPos(el, x, y) {
  el.style.left = 'calc(50% + ' + x + 'px)';
  el.style.top = 'calc(50% - ' + y + 'px)';
  return el;
}

export function byName(parent, selector) {
  return parent.querySelector(selector);
}

// 与桌面 box(graphics,...) 等价：在 parent 中心偏移 (x,y) 处放一块圆角矩形。
export function box(parent, w, h, r, color, x = 0, y = 0, line = 0) {
  const el = document.createElement('div');
  el.className = 'n box';
  el.style.width = w + 'px';
  el.style.height = h + 'px';
  el.style.left = 'calc(50% + ' + x + 'px)';
  el.style.top = 'calc(50% - ' + y + 'px)';
  el.style.borderRadius = r + 'px';
  if (line) {
    el.style.border = line + 'px solid ' + color;
    el.style.boxSizing = 'border-box';
  } else {
    el.style.background = color;
  }
  el.style.pointerEvents = 'none';
  parent.appendChild(el);
  return el;
}

function estimateWidth(value, size) {
  let w = 0;
  for (const ch of String(value)) {
    if (/[\u2e80-\uffef]/.test(ch)) w += size;
    else if (ch === ' ') w += size * 0.3;
    else if (ch === '·' || ch === '×' || ch === '—') w += size * 0.62;
    else w += size * 0.6;
  }
  return w;
}

// 对应 Cocos Label.Overflow.SHRINK：文字超宽时按比例缩小字号，保持单行。
function fitLabel(el, value, size, width, bold) {
  const est = estimateWidth(value, size) * (bold ? 1.04 : 1);
  const next = est > width ? Math.max(8, size * width / est) : size;
  el.style.fontSize = next.toFixed(2) + 'px';
}

export function label(parent, text, x, y, size, color = cream, width = 640, bold = false) {
  const el = node(parent, 'Text', width, size * 1.48, x, y);
  el.classList.add('label');
  el.style.fontSize = size + 'px';
  el.style.color = color;
  el.dataset.color = color;
  el.dataset.baseSize = String(size);
  el.dataset.fitWidth = String(width);
  el.dataset.bold = bold ? '1' : '0';
  el.style.fontWeight = bold ? '700' : '400';
  el.textContent = text;
  fitLabel(el, text, size, width, bold);
  el.node = el;
  el.setPosition = (px, py) => setPos(el, px, py);
  Object.defineProperty(el, 'string', {
    configurable: true,
    get() { return el.textContent; },
    set(v) {
      el.textContent = v;
      fitLabel(el, v, Number(el.dataset.baseSize), Number(el.dataset.fitWidth), el.dataset.bold === '1');
    },
  });
  Object.defineProperty(el, 'color', {
    configurable: true,
    get() { return el.dataset.color; },
    set(v) { el.style.color = v; el.dataset.color = v; },
  });
  el.node = el;
  return el;
}

export function control(parent, name, x, y, w, h, run) {
  const hit = node(parent, name, w, h, x, y);
  hit.classList.add('hit');
  const face = node(hit, 'ButtonFace', w, h);
  face.classList.add('face');
  if (!run) return face;
  hit.classList.add('action');
  hit.setAttribute('role', 'button');
  hit.setAttribute('aria-label', name);
  hit.tabIndex = 0;
  hit.addEventListener('click', ev => {
    ev.stopPropagation();
    run();
  });
  hit.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      run();
    }
  });
  return face;
}

// 外部用 hit 节点做测试/查询时的便捷访问器。
export function hitOf(face) {
  return face && face.parentNode && face.parentNode.classList.contains('hit') ? face.parentNode : face;
}

// 桌面端 icon 的 SVG 版本（48 单位网格）。颜色用 currentColor。
function starPath() {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 11 : 22;
    const a = i * Math.PI / 5;
    const x = Math.sin(a) * r, y = -Math.cos(a) * r;
    d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
  }
  return d + 'Z';
}

const ICONS = (() => {
  const icons = {
    play: '<path d="M-11 17L16 0L-11 -17Z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="-12.5" y="-17" width="9" height="34" rx="3" fill="currentColor" stroke="none"/><rect x="3.5" y="-17" width="9" height="34" rx="3" fill="currentColor" stroke="none"/>',
    clock: '<circle r="19"/><path d="M0 12V-1L9 -7"/>',
    daily: '<rect x="-18" y="-18" width="36" height="34" rx="4"/><path d="M-17 5H17M-9 10V20M9 10V20M-8 -5L-2 -11L9 0"/>',
    undo: '<path d="M-6 19L-18 8L-6 -3"/><path d="M-17 8H5C23 8 23 -15 6 -15H-7"/>',
    hint: '<circle cy="5" r="14"/><path d="M-8 -13H8M-5 -19H5M-5 6L0 0L5 6M0 0V-9"/>',
    hammer: '<path d="M-6 20L17 -3L7 -13L-16 10Z"/><path d="M-7 1L-21 -14L-15 -20L0 -5"/>',
    shuffle: [-1, 1].map(s => '<path d="M-20 ' + (11 * s) + 'H-11L7 ' + (-11 * s) + 'H19M11 ' + (-3 * s) + 'L19 ' + (-11 * s) + 'L11 ' + (-19 * s) + '"/>').join(''),
    trophy: '<path d="M-13 16H13C13 -16 -13 -16 -13 16Z"/><path d="M-13 12H-21L-19 2L-10 -3M13 12H21L19 2L10 -3M0 -8V-18M-10 -18H10"/>',
    levels: '<path d="M-22 -14L-5 15L11 -14H-22Z"/><path d="M3 1L11 11L23 -14H9"/><path d="M-13 2L-6 -2L1 3"/>',
    book: '<path d="M0 -17L7 -13L20 -13L20 15L7 15L0 11L0 -17Z"/><path d="M0 -17L-7 -13L-20 -13L-20 15L-7 15L0 11"/>',
    settings: [-1, 0, 1].map(i => {
      const cx = i === 0 ? 7 : -6, cy = i * 14;
      return '<path d="M-20 ' + cy + 'H' + (cx - 5) + 'M' + (cx + 5) + ' ' + cy + 'H20"/><circle cx="' + cx + '" cy="' + cy + '" r="4.5"/>';
    }).join(''),
    lock: '<rect x="-15.5" y="-17.5" width="31" height="23" rx="4"/><path d="M-10 5.5C-10 23.5 10 23.5 10 5.5"/><circle cy="-5.5" r="3" fill="currentColor" stroke="none"/>',
    modes: [-11, 11].map(dx => [-11, 11].map(dy => '<rect x="' + (dx - 7.5) + '" y="' + (dy - 7.5) + '" width="15" height="15" rx="4"/>').join('')).join(''),
    check: '<path d="M-17 0L-5 -12L19 13"/>',
    back: '<path d="M7 14L-7 0L7 -14"/>',
    next: '<path d="M-7 14L7 0L-7 -14"/>',
    star: '<path d="' + starPath() + '" fill="currentColor" stroke="none"/>',
  };
  return icons;
})();

export function icon(parent, name, x, y, size, tint = gold) {
  const el = node(parent, name, 48, 48, x, y);
  el.classList.add('icon');
  el.dataset.icon = name;
  el.style.color = tint;
  el.style.setProperty('--s', String(size / 48));
  el.innerHTML = '<svg viewBox="-24 -24 48 48" width="48" height="48" fill="none" stroke="currentColor" stroke-width="2.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  return el;
}

export function button(parent, theme, title, x, y, w, h, action, primary = false, size = 32, surface = 'paper') {
  const face = control(parent, title, x, y, w, h, action);
  const hit = face.parentNode;
  const r = Math.min(19, h * 0.21);
  face.classList.add('ui-button');
  face.style.borderRadius = r + 'px';
  face.style.setProperty('--fill', surface === 'table' ? theme.base : primary ? pine : '#fdfbf5');
  face.style.setProperty('--text', surface === 'table' || primary ? cream : ink);
  face.style.setProperty('--border', surface === 'table' ? '#d7e9da51' : primary ? 'transparent' : '#365d5039');
  face.style.setProperty('--shadow', surface === 'table' ? '#0c201e38' : '#1d342a12');
  const l = label(face, title, 0, 1, size, surface === 'table' || primary ? cream : ink, w - 20, primary);
  l.hit = hit;
  l.face = face;
  return l;
}

export function frame(parent, width, height) {
  const el = node(parent, 'Paper', width, height);
  el.classList.add('paper-frame');
  el.style.width = width + 'px';
  el.style.height = height + 'px';
  return el;
}

export function appear(el, wait = 0, offset = -10) {
  if (!el) return;
  el.classList.add('appear-up');
  el.style.setProperty('--wait', wait + 's');
  el.style.setProperty('--rise', (-offset) + 'px');
  return el;
}

export function tileNode(parent, tile, w, h, textOnly = false) {
  const el = node(parent, tile.label, w, h);
  el.classList.add('tile');
  el.dataset.instanceId = String(tile.instanceId);
  el.dataset.tileType = String(tile.tileTypeId);
  el.style.backgroundImage = 'url(assets/art/ivory.png)';
  el.style.backgroundSize = '100% 100%';
  const n = Math.max(1, Math.min(3, tile.label ? tile.label.length : 1));
  if (!textOnly) {
    const img = document.createElement('img');
    img.className = 'tile-face';
    img.src = tile.image;
    img.alt = tile.label;
    img.draggable = false;
    img.style.left = (w * 0.055) + 'px';
    img.style.top = (h * 0.03) + 'px';
    img.style.width = (w * 0.89) + 'px';
    img.style.height = (h * 0.84) + 'px';
    el.appendChild(img);
  } else {
    const t = label(el, tile.label, 0, h * 0.05, tile.label.length > 1 ? w * 0.40 : w * 0.63, '#132c31', w * 0.94, true);
    t.classList.add('tile-label');
  }
  const paint = active => {
    el.classList.toggle('lit', !!active);
    el.style.backgroundImage = 'url(assets/art/' + (active ? 'honey' : 'ivory') + '.png)';
  };
  paint(false);
  return { node: el, paint };
}

export function stars(parent, count, x, y, size, animate = false) {
  for (let i = 0; i < 3; i++) {
    const star = icon(parent, 'star', x + (i - 1) * size * 1.18, y + (animate && i === 1 ? 12 : 0),
      size, i < count ? '#bd8434' : '#d8dbce');
    star.classList.add('star');
    if (animate && i < count) {
      star.classList.add('star-pop');
      star.style.setProperty('--delay', (0.12 * i + 0.08) + 's');
    }
  }
}

export function clock(seconds) {
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' +
    String(Math.floor(seconds % 60)).padStart(2, '0');
}

export function totalStars(starsMap) {
  return Object.values(starsMap).reduce((sum, n) => sum + n, 0);
}

// 提示箭头徽标：贴在起始牌的右下角，方向由 CSS 旋转。
export function hintArrow(tileEl, direction) {
  const width = parseFloat(tileEl.style.width) || 60;
  const height = parseFloat(tileEl.style.height) || 76;
  const size = Math.min(width, height) * 0.38;
  const badge = document.createElement('div');
  badge.className = 'hint-arrow';
  badge.style.width = size + 'px';
  badge.style.height = size + 'px';
  badge.style.left = 'calc(50% + ' + (width * 0.28) + 'px)';
  badge.style.top = 'calc(50% + ' + (height * 0.27) + 'px)';
  badge.style.borderRadius = '50%';
  badge.style.setProperty('--arrow-size', size + 'px');
  badge.style.setProperty('--arrow-rot', ({ 右: 0, 左: 180, 上: -90, 下: 90 }[direction] || 0) + 'deg');
  badge.innerHTML = '<svg viewBox="-24 -24 48 48" width="' + (size * 0.78) + '" height="' + (size * 0.78) + '" aria-hidden="true">' +
    '<path d="M-13 0H11M0 11L11 0L0 -11" fill="none" stroke="#fbfaf3" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  tileEl.appendChild(badge);
  return badge;
}

// 棋盘内以左上角为原点的定位（DOM 的 y 向下）。
export function placeLocal(el, centerX, centerY, x, y) {
  el.style.left = (centerX + x) + 'px';
  el.style.top = (centerY - y) + 'px';
  return el;
}
