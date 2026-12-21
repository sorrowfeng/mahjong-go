import { Graphics, Node, UIOpacity, tween } from 'cc';
import { box, node, picture } from './kit';
import type { Palette } from './kit';

// 远山在画纸下半部。锁住小舟的位置，避免超宽屏把船裁掉。
export function landscape(parent: Node, width: number, height: number, theme: Palette, scene: 'home' | 'page' | 'play') {
  const layer = node(parent, 'InkLake', width, height);
  box(layer.addComponent(Graphics), width + 4, height + 4, 0, '#f6f3e9');
  const ratio = 1586 / 992;
  const w = Math.ceil(Math.max(width, height * ratio)) + 2;
  const boatOffset = (w / ratio - height) * .29;
  picture(layer, 'lake', width < height ? (w - width) * .3 : 0, boatOffset, w);
  const tint = scene === 'play' ? theme.base + 'e7'
    : scene === 'page' ? '#e4ece695' : width < height ? '#eff8f4ad' : '#e9f6f55f';
  box(node(layer, 'Wash', width, height).addComponent(Graphics), width + 4, height + 4, 0, tint);
  return layer;
}

export function appear(n: Node, wait = 0, offset = -10) {
  const to = n.position.clone();
  n.setPosition(to.x, to.y + offset);
  const opacity = n.addComponent(UIOpacity);
  opacity.opacity = 0;
  tween(opacity).delay(wait).to(.26, {opacity: 255}).start();
  tween(n).delay(wait).to(.34, {position: to}, {easing: 'cubicOut'}).start();
}

// 弱化边框，只留纸面和一条淡淡的阴影。
export function frame(parent: Node, width: number, height: number) {
  const g = node(parent, 'Paper', width, height).addComponent(Graphics);
  box(g, width + 12, height + 10, 34, '#2b493612', 0, -8);
  box(g, width, height, 29, '#fbf9f1f9');
  box(g, width - 1, height - 1, 28, '#445d482d', 0, 0, 1.5);
}
