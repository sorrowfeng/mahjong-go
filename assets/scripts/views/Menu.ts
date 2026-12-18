import { Color, Graphics, Node } from 'cc';
import { createTile } from '../core/tileDefinitions';
import { Session } from '../game/Session';
import { LEVELS, loadProgress } from '../systems/levels';
import { MODES, MODE_IDS, ModeId, dateSeed } from '../systems/modes';
import { ACHIEVEMENTS, isUnlocked, loadAchievements } from '../systems/achievements';
import { buildStatRows, loadStats } from '../systems/stats';
import { Settings, THEMES } from '../systems/settings';
import { Palette, box, button, cream, gold, label, node, tileNode } from './kit';

type Action = () => void;
type Option = [string, Action];

// 桌面版在 1800×1145 的设计区域内排版，竖屏版保留单列布局。
export class Menu {
  constructor(private root: Node, private theme: Palette, private tap: Action, private desktop = false) {}

  private option(text: string, action: Action | null, y: number, primary = false, x = 0, w = 548,
                 h = 96, size = 34) {
    return button(this.root, this.theme, text, x, y, w, h, action && (() => {
      this.tap();
      action();
    }), primary, size);
  }

  private heading(name: string, subtitle: string) {
    label(this.root, name, 0, 477, 56, cream, 650, true);
    label(this.root, subtitle, 0, 395, 26, gold);
  }

  private back(action: Action) {
    this.option('返回', action, -477, false, 0, 350, 84);
  }

  private desktopTrim() {
    const g = node(this.root, 'CornerInlay', 1680, 1020).addComponent(Graphics);
    g.strokeColor = new Color().fromHEX('#f7cd7899');
    g.lineWidth = 3;
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        g.moveTo(x * 680, y * 502);
        g.lineTo(x * 795, y * 502);
        g.lineTo(x * 795, y * 465);
        g.lineTo(x * 832, y * 465);
        g.lineTo(x * 832, y * 350);
        g.stroke();
        box(g, 16, 16, 3, gold, x * 820, y * 490);
      }
    }
  }

  home(session: Session | null, actions: {
    play: Action; classic: Action; levels: Action; modes: Action; rules: Action; records: Action; settings: Action;
  }) {
    if (this.desktop) this.desktopTrim();
    const titleX = this.desktop ? -395 : 0;
    const art = node(this.root, 'Hand', 500, 340, titleX, this.desktop ? 129 : 353);
    if (this.desktop) art.setScale(1.32, 1.32, 1);
    const g = art.addComponent(Graphics);
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const x = sign * (253 + j * 22);
        const y = 44 - j * 23;
        g.fillColor = new Color().fromHEX(gold);
        g.moveTo(x - 7, y); g.lineTo(x, y + 15); g.lineTo(x + 7, y); g.lineTo(x, y - 15);
        g.close(); g.fill();
      }
    }
    for (const [type, x, angle] of [[18, -131, 19], [9, 131, -19], [31, 0, 0]]) {
      const face = tileNode(art, createTile(type, type), 156, 203);
      face.node.setPosition(x, x ? 0 : 36);
      face.node.angle = angle;
    }
    if (this.desktop) {
      label(this.root, '麻将消消乐', titleX, -152, 106, cream, 710, true);
      label(this.root, '点击配对，拖动连消', titleX, -265, 35, gold);
      const x = 417;
      const y = session ? 177 : 163;
      if (session) {
        label(this.root, session.title + '   ·   已走 ' + session.turn.moves + ' 步', x, 309, 30, gold);
      }
      this.option(session ? '继续对局' : '开始游戏', actions.play, y, true, x, 614, 126, 46);
      this.option('关卡挑战', actions.levels, y - 148, false, x - 160, 294, 106, 36);
      this.option('更多模式', actions.modes, y - 148, false, x + 160, 294, 106, 36);
      if (session) this.option('新开经典局', actions.classic, -102, false, x, 614, 98, 33);
      const bottom = session ? -263 : -155;
      this.option('玩法', actions.rules, bottom, false, x - 212, 190, 88, 31);
      this.option('战绩', actions.records, bottom, false, x, 190, 88, 31);
      this.option('设置', actions.settings, bottom, false, x + 212, 190, 88, 31);
      return;
    }
    label(this.root, '麻将消消乐', 0, 141, 81, cream, 690, true);
    label(this.root, session ? session.title + '   ·   已走 ' + session.turn.moves + ' 步' : '点按配对，拖动连消', 0, 47, 29, gold);
    this.option(session ? '继续对局' : '开始游戏', actions.play, -75, true, 0, 560, 114, 40);
    this.option('关卡挑战', actions.levels, -221, false, -145, 270);
    this.option('更多模式', actions.modes, -221, false, 145, 270);
    if (session) this.option('新开经典局', actions.classic, -341, false, 0, 560, 82, 30);
    const y = session ? -476 : -374;
    this.option('玩法', actions.rules, y, false, -193, 173, 80, 29);
    this.option('战绩', actions.records, y, false, 0, 173, 80, 29);
    this.option('设置', actions.settings, y, false, 193, 173, 80, 29);
  }

  modes(play: (id: ModeId) => void, back: Action) {
    this.heading('选择模式', '每日挑战  ·  ' + dateSeed());
    MODE_IDS.forEach((id, i) => {
      const x = this.desktop ? (i % 2 ? 232 : -232) : 0;
      const y = this.desktop ? 192 - Math.floor(i / 2) * 202 : 272 - i * 125;
      this.option(MODES[id].name, () => play(id), y, id === 'daily', x,
        this.desktop ? 424 : 548, this.desktop ? 134 : 96);
    });
    this.back(back);
  }

  levels(play: (id: number) => void, back: Action) {
    const progress = loadProgress();
    this.heading('关卡挑战', '已解锁  ' + progress.unlocked + ' / ' + LEVELS.length);
    LEVELS.forEach((level, i) => {
      const open = level.id <= progress.unlocked;
      const x = this.desktop ? (i % 4 - 1.5) * 312 : (i % 3 - 1) * 221;
      const y = this.desktop ? 239 - Math.floor(i / 4) * 223 : 243 - Math.floor(i / 3) * 176;
      this.option(String(level.id).padStart(2, '0') + '  ' + (open ? level.name : '未解锁'),
        open ? () => play(level.id) : null, y, level.id === progress.unlocked, x,
        this.desktop ? 278 : 202, 99, this.desktop ? 32 : 27);
      if (open) {
        const stars = progress.stars[level.id] ?? 0;
        label(this.root, stars ? '★'.repeat(stars) : '未通关', x, y - 82, 23, gold, 210);
      }
    });
    this.back(back);
  }

  records(showAchievements: Action, back: Action) {
    this.heading('我的战绩', '本机记录');
    buildStatRows(loadStats()).forEach(([name, value], i) => {
      label(this.root, name, -153, 290 - i * 77, 31, this.theme.pale, 305);
      label(this.root, value, 153, 290 - i * 77, 32, cream, 305, true);
    });
    this.option('查看成就', showAchievements, -338, true, 0, 410, 89);
    this.back(back);
  }

  achievements(back: Action) {
    const acc = loadAchievements();
    this.heading('成就', '已获得  ' + ACHIEVEMENTS.filter(a => isUnlocked(acc, a.id)).length + ' / ' + ACHIEVEMENTS.length);
    ACHIEVEMENTS.forEach((a, i) => {
      const done = isUnlocked(acc, a.id);
      const y = 287 - i * 73;
      label(this.root, (done ? '★ ' : '☆ ') + a.name, -203, y, 28, done ? gold : cream, 217, true);
      label(this.root, a.desc, 118, y, 26, this.theme.pale, 409);
    });
    this.back(back);
  }

  settings(s: Settings, change: (values: Partial<Settings>) => void, back: Action) {
    this.heading('设置', '偏好自动保存在本机');
    const index = THEMES.findIndex(t => t.id === s.theme);
    const volume = (n: number) => Math.round(n * 100) + '%';
    const next = (n: number) => n >= 1 ? 0 : Math.min(1, (Math.floor(n * 4) + 1) / 4);
    const options: [string, string, Partial<Settings>][] = [
      ['牌桌主题', THEMES[index].name, {theme: THEMES[(index + 1) % THEMES.length].id}],
      ['音乐', volume(s.bgmVolume), {bgmVolume: next(s.bgmVolume)}],
      ['音效', volume(s.soundVolume), {soundVolume: next(s.soundVolume)}],
      ['动画速度', s.animSpeed + ' 倍', {animSpeed: s.animSpeed >= 2 ? .5 : s.animSpeed * 2}],
      ['文字牌面', s.colorBlind ? '开' : '关', {colorBlind: !s.colorBlind}],
      ['左手模式', s.leftHanded ? '开' : '关', {leftHanded: !s.leftHanded}],
    ];
    options.forEach(([title, value, patch], i) =>
      this.option(title + '     ' + value + '  ›', () => change(patch), 263 - i * 121));
    this.back(back);
  }

  rules(back: Action) {
    this.heading('怎么玩', '清空牌桌即可通关');
    const guide = [
      ['点一下，消一对', '同行或同列的两张相同牌，中间没有其他牌，', '点击其中任意一张即可消除。'],
      ['拖一拖，换个位置', '沿横向或纵向拖动，前方紧邻的牌会一起移动。', '松手没有形成新配对，牌会回到原位。'],
      ['制造连锁', '拖动产生的新配对会依次消除。原本就能消的', '牌会保留，使用锤子可以一次消除更多配对。'],
      ['卡住时', '提示会点亮一对牌或整组要移动的牌。', '按箭头从标记处拖动。无路可走时可免费洗牌。'],
    ];
    guide.forEach(([title, row1, row2], i) => {
      const y = 279 - i * 184;
      label(this.root, title, 0, y, 34, cream, 620, true);
      label(this.root, row1, 0, y - 54, 27, this.theme.pale);
      label(this.root, row2, 0, y - 95, 27, this.theme.pale);
    });
    this.back(back);
  }

  choices(title: string, detail: string, options: Option[], caption = '') {
    label(this.root, title, 0, 334, 62, cream, 665, true);
    label(this.root, detail, 0, 219, 32, gold);
    if (caption) label(this.root, caption, 0, 149, 30, this.theme.pale);
    options.forEach(([text, run], i) => this.option(text, run, 9 - i * 133, i === 0));
  }
}
