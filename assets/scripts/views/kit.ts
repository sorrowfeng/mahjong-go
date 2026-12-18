import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform, Vec3, resources } from 'cc';
import { Tile } from '../core/boardState';
import { TILE_TYPES } from '../core/tileDefinitions';
import type { ThemeId } from '../systems/settings';

export const cream = '#fff5d9', gold = '#f7cd78', ink = '#25392f';
export const palettes = {
  default: { base: '#072f2b', felt: '#105044', light: '#23715c', pale: '#b5dace' },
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

export function button(parent: Node, theme: Palette, title: string, x: number, y: number,
  w: number, h: number, action: (() => void) | null, primary = false, size = 32) {
  const n = node(parent, title, w, h, x, y);
  // 按下时只缩放外观，保留完整的鼠标命中区域。
  const face = node(n, 'ButtonFace', w, h);
  const g = face.addComponent(Graphics);
  const r = Math.min(26, h * .32);
  box(g, w, h, r, primary ? '#a9692f' : theme.base, 0, -6);
  box(g, w, h, r, primary ? gold : action ? theme.light : theme.base);
  box(g, w - 5, h - 5, r - 2, primary ? '#ffe9ad' : '#ffffff2a', 0, 0, 2);
  const text = label(face, title, 0, 0, size, primary ? ink : action ? cream : theme.pale, w - 16, true);
  if (action) {
    n.on(Node.EventType.TOUCH_START, () => face.setScale(.96, .96, 1));
    n.on(Node.EventType.TOUCH_CANCEL, () => face.setScale(Vec3.ONE));
    n.on(Node.EventType.TOUCH_END, () => {
      face.setScale(Vec3.ONE);
      if (n.activeInHierarchy) action();
    });
  }
  return text;
}

const faces = new Map<number, SpriteFrame>();
export function loadFaces() {
  return Promise.all(TILE_TYPES.map(t => new Promise<void>(resolve => {
    resources.load(t.image + '/spriteFrame', SpriteFrame, (err, frame) => {
      if (!err && frame) faces.set(t.id, frame);
      resolve();
    });
  })));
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
  const g = n.addComponent(Graphics);
  const r = w * .125;
  const paint = (active: boolean) => {
    g.clear();
    box(g, w, h, r, active ? '#e8992b' : '#609e85');
    box(g, w, h * .94, r, active ? '#ffba43' : '#cfc5a7', 0, h * .03);
    box(g, w, h * .90, r, active ? '#ffe17b' : '#fffae9', 0, h * .05);
    box(g, w - 3, h * .90 - 3, r - 1, active ? '#fffacc' : '#ffffff', 0, h * .05, 1.5);
  };
  paint(false);
  const frame = faces.get(tile.tileTypeId);
  if (frame && !textOnly) {
    const figure = node(n, 'Face', w * .89, h * .84, 0, h * .05);
    const sprite = figure.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
  } else {
    label(n, tile.label, 0, h * .05, tile.label.length > 1 ? w * .40 : w * .63, ink, w * .94, true);
  }
  return { node: n, paint };
}
