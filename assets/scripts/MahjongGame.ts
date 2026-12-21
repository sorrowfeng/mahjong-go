import { _decorator, Component, EventKeyboard, Game, Input, KeyCode, Node, game, input, sys, view } from 'cc';
import { Session } from './game/Session';
import { begin, resume, save } from './game/progress';
import { Sound } from './platform/Sound';
import { LEVEL_COUNT } from './systems/levels';
import { ModeId, dateSeed } from './systems/modes';
import { Settings, loadSettings, saveSettings } from './systems/settings';
import { setStorage } from './systems/storage';
import { Menu } from './views/Menu';
import { Table } from './views/Table';
import { label, loadFaces, node, palettes } from './views/kit';
import { appear, landscape } from './views/Scenery';

const { ccclass } = _decorator;

type Screen = 'home' | 'modes' | 'levels' | 'settings' | 'rules' | 'records' | 'achievements' |
  'level' | 'play' | 'pause' | 'confirm' | 'tools';

@ccclass('MahjongGame')
export class MahjongGame extends Component {
  private session: Session | null = null;
  private table: Table | null = null;
  private screen: Screen = 'home';
  private back: Screen = 'home';
  private question?: { title: string; detail: string; yes: () => void; cancel: Screen };
  private sound!: Sound;
  private settings!: Settings;
  private background?: Node;
  private backdropKey = '';
  private practice = { lesson: 0, completed: new Set<number>() };
  private content!: Node;
  private menu!: Menu;
  private selectedLevel = 1;
  private height = 0;
  private desktop = false;
  private loaded = false;

  protected start() {
    setStorage(sys.localStorage);
    this.settings = loadSettings();
    this.sound = new Sound(this.node);
    this.session = resume();
    this.content = node(this.node, 'Content', 1, 1);
    label(this.content, '正在整理牌桌…', 0, 0, 30);
    game.on(Game.EVENT_HIDE, this.onHide, this);
    input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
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
    input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
    view.off('canvas-resize', this.resize, this);
    if (this.session) save(this.session);
  }

  private onHide() {
    if (this.session) save(this.session);
    if (this.table && this.session?.status === 'playing') this.show('pause');
  }

  private keyDown(event: EventKeyboard) {
    if (!this.loaded) return;
    const key = event.keyCode;
    if (this.table) {
      switch (key) {
        case KeyCode.KEY_H: return this.table.shortcut('hint');
        case KeyCode.KEY_U: return this.table.shortcut('undo');
        case KeyCode.KEY_R: return this.table.shortcut('shuffle');
        case KeyCode.KEY_B: return this.table.shortcut('hammer');
        case KeyCode.ESCAPE: return this.table.shortcut('cancel');
        case KeyCode.SPACE: return this.table.shortcut('pause');
      }
      return;
    }
    if (key === KeyCode.KEY_U && this.screen === 'play' && this.session?.status === 'stuck')
      return this.undoDeadlock(this.session);
    if (key === KeyCode.SPACE && this.screen === 'pause') return this.show('play');
    if (key === KeyCode.ENTER && this.screen === 'home') {
      if (this.session) this.show('play');
      else this.newRound('classic');
      return;
    }
    if (key !== KeyCode.ESCAPE || this.screen === 'home') return;
    this.sound.play('tap');
    switch (this.screen) {
      case 'confirm': return this.show(this.question!.cancel);
      case 'level': return this.show('levels');
      case 'tools': return this.show('rules');
      case 'settings': case 'rules': return this.show(this.back);
      case 'achievements': return this.show('records');
      case 'pause': return this.show('play');
      default: this.show('home');
    }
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
    const previous = this.screen;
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
    const scene = screen === 'home' ? 'home' : screen === 'play' && this.session?.status === 'playing' ? 'play' : 'page';
    const backdropKey = [scene, this.settings.theme, visible.width, visible.height].join('/');
    if (this.backdropKey !== backdropKey) {
      if (this.background) {
        this.background.active = false;
        this.background.destroy();
      }
      this.background = landscape(this.node, visible.width, visible.height, theme, scene);
      this.backdropKey = backdropKey;
    }
    this.content = node(this.node, screen, width, this.height, safe.x + safe.width / 2 - visible.width / 2,
      safe.y + safe.height / 2 - visible.height / 2);
    this.content.setScale(scale, scale, 1);
    if (scene === 'page' && previous !== screen) appear(this.content, 0, -9 * scale);
    const menu = this.menu = new Menu(this.content, theme, key => this.sound.play(key), this.desktop);
    const home = () => this.show('home');
    const play = () => this.show('play');
    switch (screen) {
      case 'home': {
        const classic = () => this.newRound('classic');
        menu.home(this.session, {
          play: this.session ? play : classic,
          daily: () => this.session?.dailyDate === dateSeed() ? play() : this.newRound('daily'),
          levels: () => this.show('levels'), modes: () => this.show('modes'),
          rules: () => this.info('rules'), settings: () => this.info('settings'),
          records: () => this.show('records'),
        });
        break;
      }
      case 'modes': menu.modes(id => this.newRound(id), home); break;
      case 'levels': menu.levels(id => { this.selectedLevel = id; this.show('level'); }, home); break;
      case 'level':
        menu.level(this.selectedLevel, () => this.newRound('classic', this.selectedLevel), () => this.show('levels'));
        break;
      case 'settings':
        menu.settings(this.settings, patch => {
          this.settings = saveSettings({...this.settings, ...patch});
          this.sound.apply(this.settings);
          this.show('settings');
        }, () => this.show(this.back));
        break;
      case 'records': menu.records(() => this.show('achievements'), home); break;
      case 'achievements': menu.achievements(() => this.show('records')); break;
      case 'rules': menu.rules(() => this.show(this.back), () => this.show('tools'), this.practice); break;
      case 'tools': menu.tools(() => this.show('rules')); break;
      case 'confirm': {
        const {title, detail, yes, cancel} = this.question!;
        menu.choices(title, detail, [['确定', yes], ['取消', () => this.show(cancel)]]);
        break;
      }
      case 'pause':
        menu.choices('已暂停', this.session!.title, [['继续游戏', play], ['玩法练习', () => this.info('rules')],
          ['设置', () => this.info('settings')], ['保存并返回大厅', home]],
          this.session!.turn.score.total + ' 分    ·    ' + this.session!.turn.moves + ' 步    ·    进度已保存');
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

  // 死局弹窗没有 Table，按钮和 U 键共用此入口。撤销次数、库存和棋盘都由 Session 管理。
  private undoDeadlock(s: Session) {
    if (!s.history.length || s.status !== 'stuck') return;
    const needsCard = s.needsCard('undo');
    const undo = () => {
      if (s.status !== 'stuck' || !s.undo(needsCard)) return;
      save(s);
      this.sound.play('undo');
      this.show('play');
    };
    if (!needsCard) return undo();
    if (s.stock.undo) {
      this.confirm('使用撤销卡', '撤回上一步将消耗 1 张撤销卡，当前有 ' + s.stock.undo + ' 张。', undo);
    }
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
      const options: [string, () => void][] = [];
      const needsCard = s.needsCard('undo');
      let detail = '可以退回上一步换个走法，或免费洗牌。';
      let caption = '';
      if (!s.history.length) detail = '没有可撤销的记录，可以免费洗牌。';
      else if (needsCard && !s.stock.undo) detail = '撤销次数和撤销卡已用完，可以免费洗牌。';
      else {
        options.push(['撤销上一步', () => this.undoDeadlock(s)]);
        caption = needsCard ? '撤销需使用 1 张撤销卡' : '按 U 键也可撤销';
      }
      options.push(['免费洗牌', () => { s.reshuffle(); this.sound.play('shuffle'); save(s); redraw(); }],
        ['返回大厅', () => this.show('home')]);
      this.menu.choices('暂无可走的步骤', detail, options, caption);
    } else {
      const result = s.result();
      const options: [string, () => void][] = [];
      const level = s.level?.id;
      if (result.won && level && level < LEVEL_COUNT && result.stars) {
        options.push(['下一关', () => this.newRound('classic', level + 1)]);
      }
      options.push(['再来一局', () => this.newRound(s.mode.id, level)], ['返回大厅', () => this.show('home')]);
      this.menu.result(s, options);
    }
  }
}
