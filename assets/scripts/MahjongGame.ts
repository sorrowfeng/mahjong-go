import { _decorator, Component, Game, Graphics, Node, game, sys, view } from 'cc';
import { Session } from './game/Session';
import { begin, resume, save } from './game/progress';
import { Sound } from './platform/Sound';
import { LEVEL_COUNT } from './systems/levels';
import type { ModeId } from './systems/modes';
import { Settings, loadSettings, saveSettings } from './systems/settings';
import { setStorage } from './systems/storage';
import { Menu } from './views/Menu';
import { Table } from './views/Table';
import { box, label, loadFaces, node, palettes } from './views/kit';

const { ccclass } = _decorator;

type Screen = 'home' | 'modes' | 'levels' | 'settings' | 'rules' | 'records' | 'achievements' |
  'play' | 'pause' | 'confirm';

@ccclass('MahjongGame')
export class MahjongGame extends Component {
  private session: Session | null = null;
  private table: Table | null = null;
  private screen: Screen = 'home';
  private back: Screen = 'home';
  private question?: { title: string; detail: string; yes: () => void; cancel: Screen };
  private sound!: Sound;
  private settings!: Settings;
  private background!: Node;
  private content!: Node;
  private menu!: Menu;
  private height = 0;
  private desktop = false;
  private loaded = false;

  protected start() {
    setStorage(sys.localStorage);
    this.settings = loadSettings();
    this.sound = new Sound(this.node);
    this.session = resume();
    this.background = node(this.node, 'Background', 1, 1);
    this.background.addComponent(Graphics);
    this.content = node(this.node, 'Content', 1, 1);
    label(this.content, '正在整理牌桌…', 0, 0, 30);
    game.on(Game.EVENT_HIDE, this.onHide, this);
    view.on('canvas-resize', this.resize, this);
    loadFaces().then(() => {
      if (!this.isValid) return;
      this.loaded = true;
      this.sound.apply(this.settings);
      this.show('home');
    });
  }

  protected onDestroy() {
    game.off(Game.EVENT_HIDE, this.onHide, this);
    view.off('canvas-resize', this.resize, this);
    if (this.session) save(this.session);
  }

  private onHide() {
    if (this.session) save(this.session);
    if (this.table && this.session?.status === 'playing') this.show('pause');
  }

  private resize() {
    if (this.loaded) this.show(this.screen);
  }

  protected update(dt: number) {
    this.table?.tick(dt);
  }

  private show(screen: Screen, deal = false) {
    if (screen === 'home' && this.session && this.session.status !== 'playing' && this.session.status !== 'stuck')
      this.session = null;
    this.screen = screen;
    this.table = null;
    this.content.active = false;
    this.content.destroy();
    const theme = palettes[this.settings.theme];
    const visible = view.getVisibleSize();
    const safe = sys.getSafeAreaRect(false);
    this.desktop = safe.width >= safe.height;
    const width = this.desktop ? 1800 : 750;
    const scale = Math.min(safe.width / width, safe.height / (this.desktop ? 1145 : 1170)) || 1;
    this.height = this.desktop ? 1145 : Math.min(1760, safe.height / scale);
    const g = this.background.getComponent(Graphics)!;
    g.clear();
    box(g, visible.width + 4, visible.height + 4, 0, theme.base);

    this.content = node(this.node, screen, width, this.height, safe.x + safe.width / 2 - visible.width / 2,
      safe.y + safe.height / 2 - visible.height / 2);
    this.content.setScale(scale, scale, 1);
    const panel = node(this.content, 'Felt', width, this.height).addComponent(Graphics);
    box(panel, width - 6, this.height - 8, 42, theme.felt);
    box(panel, width - 16, this.height - 18, 39, '#ffd47766', 0, 0, 2);
    if (screen !== 'play') box(panel, width - 33, this.height - 35, 33, '#ffd47733', 0, 0, 2);

    const menu = this.menu = new Menu(this.content, theme, () => this.sound.play('tap'), this.desktop);
    const home = () => this.show('home');
    const play = () => this.show('play');
    switch (screen) {
      case 'home': {
        const classic = () => this.newRound('classic');
        menu.home(this.session, {
          play: this.session ? play : classic, classic,
          levels: () => this.show('levels'), modes: () => this.show('modes'),
          rules: () => this.info('rules'), settings: () => this.info('settings'),
          records: () => this.show('records'),
        });
        break;
      }
      case 'modes': menu.modes(id => this.newRound(id), home); break;
      case 'levels': menu.levels(id => this.newRound('classic', id), home); break;
      case 'settings':
        menu.settings(this.settings, patch => {
          this.settings = saveSettings({...this.settings, ...patch});
          this.sound.apply(this.settings);
          this.show('settings');
        }, () => this.show(this.back));
        break;
      case 'records': menu.records(() => this.show('achievements'), home); break;
      case 'achievements': menu.achievements(() => this.show('records')); break;
      case 'rules': menu.rules(() => this.show(this.back)); break;
      case 'confirm': {
        const {title, detail, yes, cancel} = this.question!;
        menu.choices(title, detail, [['确定', yes], ['取消', () => this.show(cancel)]]);
        break;
      }
      case 'pause':
        menu.choices('已暂停', this.session!.title, [['继续游戏', play], ['玩法说明', () => this.info('rules')],
          ['设置', () => this.info('settings')], ['保存并返回大厅', home]]);
        break;
      case 'play': this.showTable(deal); break;
    }
  }

  private info(page: 'rules' | 'settings') {
    this.back = this.screen;
    this.show(page);
  }

  private confirm(title: string, detail: string, yes: () => void) {
    this.question = { title, detail, yes, cancel: this.screen };
    this.show('confirm');
  }

  private newRound(mode: ModeId, level?: number) {
    const start = () => {
      this.session = begin(mode, level);
      this.show('play', true);
    };
    if (this.session && (this.session.status === 'playing' || this.session.status === 'stuck')) this.confirm('开始新对局', '当前牌局的存档会被替换。', start);
    else start();
  }

  private showTable(deal: boolean) {
    const s = this.session!;
    const redraw = () => this.show('play');
    if (s.status === 'playing') {
      this.table = new Table(this.content, this.height, s, this.settings, this.sound, {
        pause: () => { save(s); this.show('pause'); },
        redraw, confirm: (title, detail, yes) => this.confirm(title, detail, yes),
        useCard: id => this.table?.useAid(id, true),
      }, deal, this.desktop);
    } else if (s.status === 'stuck') {
      this.menu.choices('暂无可走的步骤', '剩余牌会保留原位置，免费重排牌面。', [
        ['免费洗牌', () => { s.reshuffle(); save(s); redraw(); }],
        ['返回大厅', () => this.show('home')],
      ]);
    } else {
      const result = s.result();
      const title = result.won ? '清桌成功' : s.status === 'timeout' ? '时间到' : '步数用完';
      const options: [string, () => void][] = [];
      const level = s.level?.id;
      if (result.won && level && level < LEVEL_COUNT && result.stars) {
        options.push(['下一关', () => this.newRound('classic', level + 1)]);
      }
      options.push(['再来一局', () => this.newRound(s.mode.id, level)], ['返回大厅', () => this.show('home')]);
      this.menu.choices(title, result.total + ' 分   ·   ' + result.moves + ' 步   ·   ' + result.elapsed + ' 秒',
        options, '★ '.repeat(result.stars));
    }
  }
}
