import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform, Tween, Vec3, resources, tween, warn } from 'cc';
import { Tile } from '../core/boardState';
import { TILE_TYPES } from '../core/tileDefinitions';
import type { ThemeId } from '../systems/settings';

export const cream = '#fbfaf3', gold = '#f5d18a';
export const ink = '#263e38', pine = '#2e584f', muted = '#52665f', cinnabar = '#a44a36';
export const palettes = {
  default: { base: '#1f3f3a', felt: '#346459', light: '#3b6c60', pale: '#c6dbd2' },
  dark:    { base: '#0d162b', felt: '#1b2a43', light: '#314767', pale: '#becfe9' },
  fresh:   { base: '#1c4942', felt: '#276459', light: '#397d71', pale: '#defff1' },
  sunset:  { base: '#3d2033', felt: '#693446', light: '#8d4753', pale: '#ffd8c5' },
};
export type Palette = typeof palettes[ThemeId];

export function node(parent: Node, name: string, width: number, height: number, x = 0, y = 0) {
  const child = new Node(name);
  child.layer = parent.layer;
  child.parent = parent;
  child.addComponent(UITransform).setContentSize(width, height);
  child.setPosition(x, y);
  return child;
}

export function box(g: Graphics, w: number, h: number, r: number, color: string, x = 0, y = 0, line = 0) {
  g.roundRect(x - w / 2, y - h / 2, w, h, r);
  if (line) {
    g.lineWidth = line;
    g.strokeColor = new Color().fromHEX(color);
    g.stroke();
  } else {
    g.fillColor = new Color().fromHEX(color);
    g.fill();
  }
}

export function label(parent: Node, text: string, x: number, y: number, size: number, color = cream,
  width = 640, bold = false) {
  const n = node(parent, 'Text', width, size * 1.48, x, y);
  const l = n.addComponent(Label);
  l.overflow = Label.Overflow.SHRINK;
  l.enableWrapText = false;
  l.horizontalAlign = Label.HorizontalAlign.CENTER;
  l.verticalAlign = Label.VerticalAlign.CENTER;
  l.fontSize = size;
  l.lineHeight = Math.round(size * 1.24);
  l.color = new Color().fromHEX(color);
  l.isBold = bold;
  l.string = text;
  n.getComponent(UITransform)!.setContentSize(width, size * 1.48);
  return l;
}

type Action = () => void;
export function control(parent: Node, name: string, x: number, y: number, w: number, h: number, run: Action | null) {
  const hit = node(parent, name, w, h, x, y);
  const face = node(hit, 'ButtonFace', w, h);
  if (!run) return face;
  // 固定命中范围；悬停、按下时只变换外观。
  let down = false;
  function scale(to: number) {
    Tween.stopAllByTarget(face);
    tween(face).to(.095, {scale: new Vec3(to, to, 1)}, {easing: 'quadOut'}).start();
  }
  hit.on(Node.EventType.MOUSE_ENTER, () => { if (!down) scale(1.035); });
  hit.on(Node.EventType.MOUSE_LEAVE, () => { if (!down) scale(1); });
  hit.on(Node.EventType.TOUCH_START, () => { down = true; scale(.958); });
  hit.on(Node.EventType.TOUCH_CANCEL, () => { down = false; scale(1); });
  hit.on(Node.EventType.TOUCH_END, () => {
    if (!down) return;
    down = false;
    scale(1);
    if (hit.activeInHierarchy) run();
  });
  return face;
}

export const ART = ['lake', 'title', 'ivory', 'honey'] as const;
type Art = typeof ART[number];
const images = new Map<Art, SpriteFrame>();
const faces = new Map<number, SpriteFrame>();

function readFrame(path: string, set: (frame: SpriteFrame) => void) {
  return new Promise<void>(resolve => {
    resources.load(path + '/spriteFrame', SpriteFrame, (err, frame) => {
      if (!err && frame) set(frame);
      else warn('无法载入图像 ' + path);
      resolve();
    });
  });
}

export function loadFaces() {
  return Promise.all([
    ...TILE_TYPES.map(t => readFrame(t.image, f => faces.set(t.id, f))),
    ...ART.map(key => readFrame('art/' + key, f => images.set(key, f))),
  ]);
}

export function picture(parent: Node, key: Art, x: number, y: number, w: number, h?: number) {
  const frame = images.get(key);
  if (!frame) return null;
  const height = h ?? w * frame.originalSize.height / frame.originalSize.width;
  const n = node(parent, key, w, height, x, y);
  const sprite = n.addComponent(Sprite);
  sprite.sizeMode = Sprite.SizeMode.CUSTOM;
  sprite.spriteFrame = frame;
  return sprite;
}

export function button(parent: Node, theme: Palette, title: string, x: number, y: number,
  w: number, h: number, action: Action | null, primary = false, size = 32, surface: 'paper' | 'table' = 'paper') {
  const face = control(parent, title, x, y, w, h, action);
  const r = Math.min(19, h * .21);
  const g = face.addComponent(Graphics);
  const dark = surface === 'table';
  const fill = dark ? theme.base : primary ? pine : '#fdfbf5';
  box(g, w, h, r, dark ? '#0c201e38' : '#1d342a12', 0, -3);
  box(g, w, h, r, fill);
  if (!primary) box(g, w - 1, h - 1, r, dark ? '#d7e9da51' : '#365d5039', 0, 0, 1.6);
  return label(face, title, 0, 1, size, primary || dark ? cream : ink, w - 20, primary);
}

// 图标按 48 单位的方形网格绘制，不依赖系统表情或外部字体。
export function icon(parent: Node, name: string, x: number, y: number, size: number, tint = gold) {
  const n = node(parent, name, 48, 48, x, y);
  n.setScale(size / 48, size / 48, 1);
  const g = n.addComponent(Graphics);
  g.lineWidth = 2.65;
  g.strokeColor = g.fillColor = new Color().fromHEX(tint);
  const line = (...points: number[]) => {
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
    g.stroke();
  };
  const ring = (cx: number, cy: number, r: number, solid = false) => {
    g.circle(cx, cy, r);
    if (solid) g.fill(); else g.stroke();
  };
  const rect = (cx: number, cy: number, w: number, h: number) => box(g, w, h, 4, tint, cx, cy, 3);
  switch (name) {
    case 'play':
      g.moveTo(-11, 17); g.lineTo(16, 0); g.lineTo(-11, -17); g.close(); g.fill(); break;
    case 'pause':
      for (const cx of [-8, 8]) box(g, 9, 34, 3, tint, cx);
      break;
    case 'clock': ring(0, 0, 19); line(0, 12, 0, -1, 9, -7); break;
    case 'daily':
      rect(0, -1, 36, 34); line(-17, 6, 17, 6); line(-9, 11, -9, 21); line(9, 11, 9, 21);
      line(-8, -5, -2, -11, 9, 0); break;
    case 'undo':
      line(-6, 19, -18, 8, -6, -3);
      g.moveTo(-17, 8); g.lineTo(5, 8); g.bezierCurveTo(23, 8, 23, -15, 6, -15); g.lineTo(-7, -15); g.stroke(); break;
    case 'hint':
      ring(0, 5, 14); line(-8, -13, 8, -13); line(-5, -19, 5, -19); line(-5, 6, 0, 0, 5, 6); line(0, 0, 0, -9); break;
    case 'hammer':
      line(-6, 20, 17, -3, 7, -13, -16, 10, -6, 20); line(-7, 1, -21, -14, -15, -20, 0, -5); break;
    case 'shuffle':
      for (const s of [-1, 1]) {
        line(-20, 11*s, -11, 11*s, 7, -11*s, 19, -11*s);
        line(11, -3*s, 19, -11*s, 11, -19*s);
      }
      break;
    case 'trophy':
      g.moveTo(-13, 16); g.lineTo(13, 16); g.bezierCurveTo(13, -16, -13, -16, -13, 16); g.stroke();
      line(-13, 12, -21, 12, -19, 2, -10, -3); line(13, 12, 21, 12, 19, 2, 10, -3);
      line(0, -8, 0, -18); line(-10, -18, 10, -18); break;
    case 'levels':
      line(-22, -14, -5, 15, 11, -14, -22, -14); line(3, 1, 11, 11, 23, -14, 9, -14);
      line(-13, 2, -6, -2, 1, 3); break;
    case 'book':
      for (const s of [1,-1]) line(0,-17, 7*s,-13, 20*s,-13, 20*s,15, 7*s,15, 0,11, 0,-17);
      break;
    case 'settings':
      for (let i = -1; i <= 1; i++) {
        const cx = i === 0 ? 7 : -6, cy = i * 14;
        line(-20, cy, cx-5, cy); line(cx+5, cy, 20, cy); ring(cx, cy, 4.5);
      } break;
    case 'lock':
      rect(0, -6, 31, 23); g.moveTo(-10, 6); g.bezierCurveTo(-10, 24, 10, 24, 10, 6); g.stroke(); ring(0, -5, 3, true); break;
    case 'modes':
      for (const dx of [-11,11]) for (const dy of [-11,11]) rect(dx, dy, 15, 15);
      break;
    case 'check': line(-17, 0, -5, -12, 19, 13); break;
    case 'back': line(7, 14, -7, 0, 7, -14); break;
    case 'next': line(-7, 14, 7, 0, -7, -14); break;
    case 'star':
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 11 : 22, a = i * Math.PI / 5;
        const dx = Math.sin(a)*r, dy = Math.cos(a)*r;
        if (i) g.lineTo(dx,dy); else g.moveTo(dx,dy);
      }
      g.close(); g.fill();
      break;
  }
  return n;
}

export function hintArrow(tile: Node, direction: '右' | '左' | '上' | '下') {
  const { width, height } = tile.getComponent(UITransform)!.contentSize;
  const size = Math.min(width, height) * .38;
  const badge = node(tile, 'HintArrow', size, size, width * .28, -height * .27);
  badge.angle = { 右: 0, 左: 180, 上: 90, 下: -90 }[direction];
  const g = badge.addComponent(Graphics);
  box(g, size, size, size / 2, '#073f37');
  box(g, size, size, size / 2, cream, 0, 0, size * .05);
  g.strokeColor = new Color().fromHEX(cream);
  g.lineWidth = size * .1;
  g.moveTo(-size * .27, 0);
  g.lineTo(size * .23, 0);
  g.moveTo(0, size * .23);
  g.lineTo(size * .23, 0);
  g.lineTo(0, -size * .23);
  g.stroke();
  return badge;
}

export function tileNode(parent: Node, tile: Tile, w: number, h: number, textOnly = false) {
  const n = node(parent, tile.label, w, h);
  const body = picture(n, 'ivory', 0, 0, w, h);
  const fallback = body ? null : n.addComponent(Graphics);
  const paint = (active: boolean) => {
    if (body) body.spriteFrame = images.get(active ? 'honey' : 'ivory') ?? images.get('ivory')!;
    else if (fallback) {
      fallback.clear();
      box(fallback, w, h, w * .125, active ? '#ffbe39' : cream);
    }
  };
  paint(false);
  const frame = faces.get(tile.tileTypeId);
  if (frame && !textOnly) {
    const figure = node(n, 'Face', w * .89, h * .84, 0, h * .05);
    const sprite = figure.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
  } else {
    label(n, tile.label, 0, h * .05, tile.label.length > 1 ? w * .40 : w * .63, '#132c31', w * .94, true);
  }
  return { node: n, paint };
}
