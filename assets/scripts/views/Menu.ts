import { Graphics, Node, tween } from 'cc';
import { createTile } from '../core/tileDefinitions';
import type { Session } from '../game/Session';
import { DAILY_REWARD, getRecap, levelReward } from '../game/progress';
import { LEVELS, loadProgress } from '../systems/levels';
import { MODES, MODE_IDS, ModeId, dateSeed } from '../systems/modes';
import { ACHIEVEMENTS, isUnlocked, loadAchievements } from '../systems/achievements';
import { buildStatRows, loadStats } from '../systems/stats';
import { ITEM_META, TOOLBAR, loadItems } from '../systems/items';
import { getBestScore } from '../systems/score';
import { Settings, THEMES } from '../systems/settings';
import { Palette, box, button, control, cinnabar, cream, icon, ink, label, muted, node, palettes, picture, pine, tileNode } from './kit';
import { appear, frame } from './Scenery';
import { practice } from './Practice';

type Action = () => void;
type Option = [string, Action];
const washed = '#3557470d';
const clock = (seconds: number) => String(Math.floor(seconds / 60)).padStart(2, '0') + ':' +
  String(Math.floor(seconds % 60)).padStart(2, '0');
const totalStars = (stars: Record<number, number>) => Object.values(stars).reduce((sum, n) => sum + n, 0);

function stars(parent: Node, count: number, x: number, y: number, size: number, animate = false) {
  for (let i = 0; i < 3; i++) {
    const star = icon(parent, 'star', x + (i - 1) * size * 1.18, y + (animate && i === 1 ? 12 : 0),
      size, i < count ? '#bd8434' : '#d8dbce');
    if (animate && i < count) {
      const scale = star.scale.clone();
      star.setScale(.01, .01, 1);
      tween(star).delay(.12 * i + .08).to(.29, {scale}, {easing: 'backOut'}).start();
    }
  }
}

export class Menu {
  constructor(private root: Node, private theme: Palette, private sound: (key: string) => void, private desktop = false) {}

  private tap(action: Action) {
    return () => { this.sound('tap'); action(); };
  }

  private option(text: string, action: Action | null, y: number, primary = false, x = 0, w = 488,
                 h = 93, size = 34) {
    return button(this.root, this.theme, text, x, y, w, h, action && this.tap(action), primary, size);
  }

  private heading(name: string, subtitle: string, width = 1220) {
    frame(this.root, this.desktop ? width : 708, 1050);
    label(this.root, name, 0, 427, 54, ink, 546, true);
    label(this.root, subtitle, 0, 351, 26, muted, this.desktop ? width - 100 : 597);
  }

  private back(action: Action) {
    this.option('返  回', action, -433, false, 0, 278, 82, 30);
  }

  home(session: Session | null, actions: {
    play: Action; levels: Action; modes: Action; daily: Action; rules: Action; records: Action; settings: Action;
  }) {
    const wide = this.desktop;
    const progress = loadProgress();
    const daily = loadAchievements().daily;
    const today = dateSeed();
    const count = totalStars(progress.stars);
    const title = node(this.root, 'Wordmark', 732, 244, wide ? -395 : 0, wide ? 234 : 415);
    if (!picture(title, 'title', 0, 0, wide ? 706 : 514))
      label(title, '麻将消消乐', 0, 0, wide ? 102 : 79, ink, wide ? 716 : 548);
    appear(title, 0, 9);

    // 大厅和牌桌用同一套牌面。牌组静置，避免分散注意力。
    const x = wide ? 454 : 0;
    const rack = node(this.root, 'Hand', 320, 170, x, wide ? 324 : 217);
    const unit = wide ? 102 : 80;
    for (const [id, side] of [[9, -1], [18, 1], [31, 0]]) {
      const tile = node(rack, 'Piece', unit, unit * 1.27, side * unit * .98, side ? -9 : 5);
      tile.angle = -side * 11;
      box(tile.addComponent(Graphics), unit, unit * 1.27, unit * .1, '#32493d21', 0, -4);
      tileNode(tile, createTile(id, id), unit, unit * 1.27);
    }
    appear(rack, .04);
    const y = wide ? 134 : 47;
    const w = wide ? 510 : 542;
    const main = this.option(session ? '继续游戏' : '开始游戏', actions.play, y, true, x, w, 118, 39);
    const face = main.node.parent!;
    main.node.setPosition(19, session ? 19 : 1);
    icon(face, 'play', -88, session ? 19 : 1, 31, cream);
    if (session) {
      const remaining = session.board.width * session.board.height - session.turn.score.pairs * 2;
      label(face, session.title + '   ·   余 ' + remaining + ' 张', 0, -28, 23, '#e2ece3', w - 65);
    }
    appear(face.parent!, .07);

    const options: [string, string, string, Action][] = [
      ['levels', '关卡挑战', count === 36 ? '满星通关' : '第 ' + progress.unlocked + ' 关  ·  ' + count + ' 星', actions.levels],
      ['daily', '每日挑战', session?.dailyDate === today ? '继续今日牌局' :
        daily?.lastDate === today ? '今日已完成' : today.slice(5).replace('-', ' 月 ') + ' 日', actions.daily],
      ['modes', '更多模式', '经典 · 限时 · 步数', actions.modes],
    ];
    const list = node(this.root, 'PlayOptions', w, 344, x, y - 245);
    const rules = list.addComponent(Graphics);
    options.forEach(([glyph, name, detail, run], i) => {
      const cy = 112 - i * 112;
      const row = control(list, name, 0, cy, w, 105, this.tap(run));
      icon(row, glyph, -220, 0, 39, pine);
      label(row, name, -109, 0, 33, ink, 161);
      label(row, detail, 100, 0, 23, muted, 194);
      icon(row, 'next', 224, 0, 24, muted);
      box(rules, w - 22, 1.6, .8, '#34564b37', 0, cy - 56);
    });
    appear(list, .11);

    const quick: [string, string, Action][] = [
      ['book', '玩法', actions.rules], ['trophy', '战绩', actions.records], ['settings', '设置', actions.settings],
    ];
    const footer = node(this.root, 'Shortcuts', w, 84, x, y - 498);
    quick.forEach(([glyph, name, run], i) => {
      const item = control(footer, name, (i - 1) * 184, 0, 156, 84, this.tap(run));
      icon(item, glyph, -40, 0, 34, pine);
      label(item, name, 22, 0, 26, ink, 75);
    });
    appear(footer, .16);
  }

  modes(play: (id: ModeId) => void, back: Action) {
    this.heading('选择模式', '选择一种节奏，清空 136 张牌');
    const wide = this.desktop;
    MODE_IDS.forEach((id, i) => {
      const mode = MODES[id];
      const x = wide ? (i % 2 ? 270 : -270) : 0;
      const y = wide ? 187 - Math.floor(i / 2) * 191 : 240 - i * 106;
      const best = getBestScore(id);
      const detail = best ? '最佳 ' + best.total + ' 分' : id === 'daily' ? '每日首胜送洗牌卡'
        : mode.timeBudget ? '剩余每秒加 2 分' : mode.moveBudget ? '剩余每步加 10 分' : '不限时 · 不限步数';
      const name = mode.moveBudget ? mode.moveBudget + ' 步挑战' : id === 'classic' ? '经典模式' : mode.name;
      const l = this.option(name, () => play(id), y, false, x, wide ? 505 : 582, wide ? 157 : 92, wide ? 38 : 30);
      l.node.setPosition(wide ? 35 : -94, wide ? 26 : 2);
      const f = l.node.parent!;
      icon(f, id === 'daily' ? 'daily' : mode.timeBudget ? 'clock' : mode.moveBudget ? 'levels' : 'play',
        wide ? -167 : -225, 2, wide ? 56 : 39, pine);
      label(f, detail, wide ? 35 : 129, wide ? -28 : 2, wide ? 27 : 22, muted, wide ? 324 : 196);
    });
    this.back(back);
  }

  levels(play: (id: number) => void, back: Action) {
    const progress = loadProgress();
    const wide = this.desktop;
    this.heading('关卡挑战', '已解锁  ' + progress.unlocked + ' / 12      ·      已收集  ' + totalStars(progress.stars) + ' / 36  星', 1440);
    LEVELS.forEach((level, i) => {
      const open = level.id <= progress.unlocked;
      const starCount = progress.stars[level.id] || 0;
      const current = open && !starCount;
      const x = wide ? (i % 4 - 1.5) * 323 : (i % 3 - 1) * 210;
      const y = wide ? 197 - Math.floor(i / 4) * 210 : 219 - Math.floor(i / 3) * 155;
      const w = wide ? 298 : 192, h = wide ? 181 : 138;
      const face = control(this.root, 'Level' + level.id, x, y, w, h, open ? this.tap(() => play(level.id)) : null);
      const g = face.addComponent(Graphics);
      box(g, w, h, 26, current ? '#dceae0' : open ? '#fffdf7' : washed);
      box(g, w - 2, h - 2, 25, current ? pine : open ? '#58776374' : '#52685f1c', 0, 0, 2);
      const color = open ? ink : '#76827c';
      const text = String(level.id).padStart(2, '0');
      label(face, text, 0, wide ? 53 : 39, wide ? 29 : 23, open ? pine : color, 96, true);
      label(face, level.name, 0, wide ? 5 : 0, wide ? 35 : 29, color, w - 12, true);
      const row = wide ? -49 : -40;
      if (!open) icon(face, 'lock', 0, row, wide ? 31 : 27, color);
      else if (starCount) stars(face, starCount, 0, row, wide ? 38 : 30);
      else label(face, '开始挑战', 0, row, wide ? 25 : 22, cinnabar, 170);
    });
    this.back(back);
  }

  level(id: number, play: Action, back: Action) {
    const lv = LEVELS[id - 1];
    const best = getBestScore('level-' + id);
    const score = loadProgress().stars[id] || 0;
    frame(this.root, this.desktop ? 901 : 704, 968);
    label(this.root, '第 ' + id + ' 关', 0, 397, 30, cinnabar);
    label(this.root, lv.name, 0, 311, 65, ink, 470, true);
    label(this.root, lv.cols * lv.rows + ' 张牌    ·    ' + (lv.moveBudget ? '限 ' + lv.moveBudget + ' 步' : '不限步数') +
      '    ·    ' + (lv.hintLimit ? '免费提示 ' + lv.hintLimit + ' 次' : '无免费提示'), 0, 218, 27, muted, 605);
    lv.stars?.forEach((target, i) => {
      const y = 118 - i * 79;
      stars(this.root, i + 1, -164, y, 39);
      label(this.root, i ? target + ' 分' : '清空牌桌', 111, y, 31, score > i ? cinnabar : ink, 229, true);
      if (score > i) icon(this.root, 'check', 265, y, 33, pine);
    });
    label(this.root, score ? '个人最佳  ' + (best ? best.total + ' 分' : score + ' 星') :
      '首次通关奖励   ' + ITEM_META[levelReward(id)].name + ' × 1', 0, -153, 29, cinnabar);
    this.option(score ? '再次挑战' : '开始挑战', play, -267, true, 0, 466, 99, 37);
    this.option('返回选关', back, -388, false, 0, 340, 76, 28);
  }

  records(showAchievements: Action, back: Action) {
    const stats = loadStats();
    const unlocks = loadAchievements();
    const amount = ACHIEVEMENTS.filter(a => isUnlocked(unlocks, a.id)).length;
    this.heading('我的战绩', '累计星级  ' + totalStars(loadProgress().stars) + ' / 36     ·     最近连续通关  ' +
      (unlocks.daily?.streak ?? 0) + ' 天');
    const wide = this.desktop;
    buildStatRows(stats).forEach(([name, value], i) => {
      const x = (i % 2 - .5) * (wide ? 530 : 300), y = 220 - Math.floor(i / 2) * 135;
      const metric = node(this.root, 'Metric', 300, 118, x, y);
      box(metric.addComponent(Graphics), wide ? 500 : 282, 117, 19, washed);
      label(metric, name, 0, 26, 25, muted, 256);
      label(metric, value, 0, -21, 38, i < 2 ? cinnabar : ink, 259, true);
    });
    this.option('查看成就    ' + amount + ' / ' + ACHIEVEMENTS.length, showAchievements, -319, true, 0, 424, 84, 30);
    this.back(back);
  }

  achievements(back: Action) {
    const acc = loadAchievements();
    this.heading('成就图鉴', '已获得  ' + ACHIEVEMENTS.filter(a => isUnlocked(acc, a.id)).length + ' / ' + ACHIEVEMENTS.length);
    const wide = this.desktop;
    ACHIEVEMENTS.forEach((a, i) => {
      const done = isUnlocked(acc, a.id);
      const x = wide ? (i % 2 - .5) * 534 : 0;
      const y = wide ? 225 - Math.floor(i / 2) * 128 : 265 - i * 64;
      const item = node(this.root, a.id, 502, 100, x, y);
      const g = item.addComponent(Graphics);
      box(g, wide ? 508 : 602, wide ? 108 : 58, 17, done ? '#e1ebe1' : washed);
      icon(item, done ? 'trophy' : 'lock', wide ? -189 : -255, 0, wide ? 53 : 32, done ? cinnabar : '#8c9993');
      label(item, a.name, wide ? 40 : -149, wide ? 20 : 0, wide ? 31 : 26, done ? pine : ink, 190, true);
      label(item, a.desc, wide ? 40 : 104, wide ? -24 : 0, wide ? 24 : 23, muted, wide ? 360 : 334);
    });
    this.back(back);
  }

  settings(s: Settings, change: (values: Partial<Settings>) => void, back: Action) {
    const wide = this.desktop;
    this.heading('游戏设置', '更改立即生效，偏好保存在本机');
    const cx = wide ? 149 : 82, span = wide ? 700 : 432;
    const heading = (i: number, name: string) => {
      const y = 237 - 110 * i;
      label(this.root, name, wide ? -378 : -231, y, wide ? 33 : 27, ink, wide ? 231 : 143, true);
      return y;
    };
    const select = (i: number, title: string, values: string[], current: number, action: (index: number) => void) => {
      const y = heading(i, title);
      values.forEach((name, j) => {
        const w = span / values.length;
        const face = control(this.root, name, cx + (j - (values.length - 1) / 2) * w, y, w - 10, 69,
          this.tap(() => { if (j !== current) action(j); }));
        const g = face.addComponent(Graphics);
        box(g, w - 10, 69, 18, current === j ? pine : washed);
        if (i === 0) {
          const swatch = palettes[THEMES[j].id];
          box(g, 26, 26, 13, swatch.felt, wide ? -48 : 0, wide ? 0 : 19);
          box(g, 26, 26, 13, '#fff6d8af', wide ? -48 : 0, wide ? 0 : 19, 2);
        }
        label(face, name, i === 0 && wide ? 22 : 0, i === 0 && !wide ? -13 : 0,
          wide ? 28 : 24, current === j ? cream : ink, w - 24, current === j);
      });
    };
    select(0, '牌桌主题', THEMES.map(t => t.name), THEMES.findIndex(t => t.id === s.theme), i => change({theme: THEMES[i].id}));
    const audio = (i: number, title: string, key: 'soundVolume'|'bgmVolume') => {
      const y = heading(i, title), value = Math.round(s[key] * 100);
      const adjust = (by: number) => change({[key]: Math.max(0, Math.min(100, value + by)) / 100});
      const side = span / 2 - 38;
      this.option('−', () => adjust(-10), y, false, cx - side, 70, 66, 35);
      this.option('+', () => adjust(10), y, false, cx + side, 70, 66, 35);
      const bar = span - 290, x = cx - 53;
      for (let j = 1; j <= 10; j++) {
        const segment = control(this.root, title + j, x + (j - 5.5) * bar / 10, y, bar / 10, 70,
          this.tap(() => change({[key]: j / 10})));
        box(segment.addComponent(Graphics), bar / 10 - 4, 27, 4, j <= Math.round(value / 10) ? pine : '#d7e0d6');
      }
      label(this.root, value + '%', cx + side - 98, y, 26, ink, 97, true);
    };
    audio(1, '背景音乐', 'bgmVolume');
    audio(2, '操作音效', 'soundVolume');
    const speeds = [.5, 1, 2];
    select(3, '动画速度', ['0.5 倍', '正常', '2 倍'], speeds.indexOf(s.animSpeed), i => change({animSpeed: speeds[i]}));
    select(4, '牌面样式', ['图案', '大字'], Number(s.colorBlind), i => change({colorBlind: !!i}));
    select(5, '工具顺序', ['右手', '左手'], Number(s.leftHanded), i => change({leftHanded: !!i}));
    this.back(back);
  }

  rules(back: Action, tools: Action, progress: {lesson: number; completed: Set<number>}) {
    this.heading('玩法练习', '');
    practice(this.root, this.theme, this.desktop, this.sound, progress);
    this.option('返  回', back, -433, false, -130, 236, 74, 28);
    this.option('道具与计分', tools, -433, false, 130, 236, 74, 28);
  }

  tools(back: Action) {
    this.heading('道具与计分', '关卡首通奖励道具，每日挑战首胜奖励洗牌卡');
    const wide = this.desktop, stock = loadItems();
    TOOLBAR.forEach(({id, glyph, key, description}, i) => {
      const w = wide ? 1030 : 596;
      const row = node(this.root, glyph, w, 118, 0, 232 - i * 136);
      const g = row.addComponent(Graphics);
      box(g, w, 118, 19, washed);
      icon(row, glyph, wide ? -448 : -242, wide ? 0 : 25, wide ? 51 : 36, pine);
      const y = wide ? 0 : 26;
      label(row, ITEM_META[id].name, wide ? -346 : -163, y, 31, ink, 90, true);
      if (wide) {
        box(g, 43, 43, 10, '#27483f40', -251, 0, 2);
        label(row, key, -251, 0, 24, muted, 39, true);
      }
      label(row, description, wide ? 76 : 0, wide ? 0 : -24, wide ? 27 : 24, muted, wide ? 533 : 541);
      label(row, '库存  ' + stock[id], wide ? 422 : 193, y, 25, cinnabar, 142, true);
    });
    label(this.root, '提示和撤销优先使用本局免费次数', 0, -278, 26, muted, 581);
    label(this.root, '每对 100 分，10 秒内再消可续连击，连锁另加分', 0, -331, 26, cinnabar, wide ? 830 : 594);
    this.option('返回练习', back, -433, false, 0, 305, 82, 30);
  }

  choices(title: string, detail: string, options: Option[], caption = '') {
    const count = options.length;
    const h = 366 + count * 121 + (caption ? 45 : 0);
    const top = h / 2;
    frame(this.root, this.desktop ? 830 : 696, h);
    label(this.root, title, 0, top - 112, 53, ink, 576, true);
    label(this.root, detail, 0, top - 211, 30, muted, this.desktop ? 716 : 597);
    if (caption) label(this.root, caption, 0, top - 266, 26, cinnabar, 592);
    options.forEach(([text, run], i) => this.option(text, run, -top + 142 + (count - i - 1) * 121, i === 0));
  }

  result(session: Session, actions: Option[]) {
    const score = session.result(), recap = getRecap(session);
    const title = score.won ? '清桌成功' : session.status === 'timeout' ? '时间到' : '步数用完';
    frame(this.root, this.desktop ? 910 : 700, 1028);
    label(this.root, session.title, 0, 427, 29, muted, 523);
    label(this.root, title, 0, 342, 65, ink, 513, true);

    if (score.won) stars(this.root, score.stars, 0, 225, 86, true);
    else label(this.root, '还剩 ' + (session.board.width * session.board.height - score.pairs * 2) + ' 张牌', 0, 231, 32, muted);
    label(this.root, score.total + ' 分', 0, 102, 74, cinnabar, 610, true);
    const best = getBestScore(score.mode);
    const high = recap?.isNewBest ? '新纪录' : best ? '最佳  ' + best.total + ' 分' : '本局得分';
    label(this.root, high, 0, 26, 25, pine, 520, true);
    const metrics = [clock(score.elapsed), score.moves + ' 步', '最高连击 × ' + score.maxCombo];
    metrics.forEach((v, i) => label(this.root, v, (i - 1) * 207, -55, 28, ink, 197));
    const reward = recap?.reward;
    if (reward) {
      const name = ITEM_META[reward].name;
      const txt = (reward === DAILY_REWARD && session.dailyDate ? '每日首胜' : '关卡首通') + '   ' + name + ' × 1';
      label(this.root, txt, 0, -139, 31, cinnabar, 560, true);
    } else if (score.won && session.level && score.stars < 3) {
      label(this.root, '距离下一颗星还差 ' + (session.level.stars![score.stars] - score.total) + ' 分', 0, -139, 28, cinnabar);
    } else if (!score.won) {
      label(this.root, '试着一次移动多张牌，触发连锁消除', 0, -139, 26, muted, 570);
    }
    if (recap?.achievements.length) {
      const extra = recap.achievements.length - 2;
      const text = recap.achievements.slice(0, 2).join('  ·  ') + (extra > 0 ? ' 等 ' + (extra + 2) + ' 项' : '');
      label(this.root, '获得成就    ' + text, 0, -199, 26, pine, 606);
    }
    const [[primary, run], ...rest] = actions;
    this.option(primary, run, -300, true, 0, 516, 99, 36);
    rest.forEach(([text, action], i) => this.option(text, action, -413, false,
      (i - (rest.length - 1) * .5) * 277, rest.length === 2 ? 254 : 359, 78, 28));
  }
}
