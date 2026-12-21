// 应用入口与页面切换：对应桌面端 MahjongGame.ts（水墨界面 + 屏幕状态机）。
import { begin, resume, save } from './progress.js';
import { Sound } from './sound.js';
import { LEVEL_COUNT } from './levels.js';
import { dateSeed } from './modes.js';
import { loadSettings, saveSettings } from './settings.js';
import { Menu } from './menu.js';
import { Table } from './table.js';
import { palettes } from './kit.js';
import { registerServiceWorker } from './sw-register.js';

export class App {
  constructor(root, options = {}) {
    this.root = root;
    this.sound = options.sound || new Sound();
    this.settings = loadSettings();
    this.session = null;
    this.table = null;
    this.menu = null;
    this.screen = 'home';
    this.back = 'home';
    this.question = null;
    this.practice = { lesson: 0, completed: new Set() };
    this.selectedLevel = 1;
    this.height = 0;
    this.width = 0;
    this.scale = 1;
    this.desktop = true;
    this.loaded = false;
    this.raf = 0;
    this.lastTime = 0;
    this.stage = root.querySelector('#stage');
    this.content = root.querySelector('#content');
    this.wash = root.querySelector('#backdrop-wash');
    this.handlers = {};
    this.loop = this.loop.bind(this);
    this.onKey = this.onKey.bind(this);
    this.onVisibility = this.onVisibility.bind(this);
    this.onResize = this.onResize.bind(this);
  }

  start() {
    this.layoutStage();
    this.sound.apply(this.settings);
    this.root.dataset.theme = this.settings.theme;
    this.session = resume();
    this.loaded = true;
    this.show('home');
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('pagehide', this.onVisibility);
    document.addEventListener('visibilitychange', this.onVisibility);
    registerServiceWorker();
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    this.loaded = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pagehide', this.onVisibility);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.table) { this.table.destroy(); this.table = null; }
  }

  layoutStage() {
    const vw = Math.max(1, window.innerWidth || 1100);
    const vh = Math.max(1, window.innerHeight || 700);
    this.desktop = vw >= vh;
    if (this.desktop) {
      this.width = 1800;
      this.height = 1145;
      this.scale = Math.min(vw / 1800, vh / 1145) || 1;
    } else {
      this.width = 750;
      this.scale = Math.min(vw / 750, vh / 1170) || 1;
      this.height = Math.min(1760, vh / this.scale);
    }
    this.root.classList.toggle('landscape', this.desktop);
    this.root.classList.toggle('portrait', !this.desktop);
    this.stage.style.width = this.width + 'px';
    this.stage.style.height = this.height + 'px';
    this.stage.style.transform = 'translate(-50%, -50%) scale(' + this.scale + ')';
  }

  onResize() {
    if (!this.loaded) return;
    this.layoutStage();
    this.show(this.screen);
  }

  onVisibility(e) {
    if ((e && e.type === 'pagehide') || document.hidden) {
      // 切到后台：保存并停在暂停页，和桌面端 Game.EVENT_HIDE 一致。
      this.onHide();
    }
  }

  onHide() {
    if (this.session) save(this.session);
    if (this.table && this.session?.status === 'playing') this.show('pause');
  }

  loop(now) {
    if (!this.loaded) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    if (this.table) this.table.tick(dt);
    this.raf = requestAnimationFrame(this.loop);
  }

  onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.keyDown(e);
  }

  keyDown(e) {
    if (!this.loaded) return;
    const key = e.key;
    const lower = typeof key === 'string' ? key.toLowerCase() : '';
    if (this.table) {
      let handled = true;
      switch (lower) {
        case 'h': this.table.shortcut('hint'); break;
        case 'u': this.table.shortcut('undo'); break;
        case 'r': this.table.shortcut('shuffle'); break;
        case 'b': this.table.shortcut('hammer'); break;
        case 'escape': this.table.shortcut('cancel'); break;
        case ' ': this.table.shortcut('pause'); break;
        default: handled = false;
      }
      if (handled) e.preventDefault();
      return;
    }
    if (lower === 'u' && this.screen === 'play' && this.session?.status === 'stuck') {
      e.preventDefault();
      return this.undoDeadlock(this.session);
    }
    if ((key === ' ' || e.code === 'Space') && this.screen === 'pause') {
      e.preventDefault();
      return this.show('play');
    }
    if (key === 'Enter' && this.screen === 'home') {
      e.preventDefault();
      if (this.session) this.show('play');
      else this.newRound('classic');
      return;
    }
    if (key !== 'Escape' || this.screen === 'home') return;
    e.preventDefault();
    this.sound.play('tap');
    switch (this.screen) {
      case 'confirm': return this.show(this.question.cancel);
      case 'level': return this.show('levels');
      case 'tools': return this.show('rules');
      case 'settings': case 'rules': return this.show(this.back);
      case 'achievements': return this.show('records');
      case 'pause': return this.show('play');
      default: this.show('home');
    }
  }

  applyBackdrop(scene, theme) {
    this.root.dataset.scene = scene;
    const wash = scene === 'play' ? theme.base + 'e7'
      : scene === 'page' ? '#e4ece695'
        : this.desktop ? '#e9f6f55f' : '#eff8f4ad';
    this.wash.style.background = wash;
  }

  show(screen, deal = false) {
    const previous = this.screen;
    if (screen === 'home' && this.session && this.session.status !== 'playing' && this.session.status !== 'stuck')
      this.session = null;
    this.screen = screen;
    if (this.table) { this.table.destroy(); this.table = null; }
    this.content.innerHTML = '';
    const theme = palettes[this.settings.theme] || palettes.default;
    const scene = screen === 'home' ? 'home' : screen === 'play' && this.session?.status === 'playing' ? 'play' : 'page';
    this.applyBackdrop(scene, theme);
    this.content.classList.remove('page-enter');
    if (scene === 'page' && previous !== screen) {
      void this.content.offsetWidth;
      this.content.classList.add('page-enter');
    }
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
          this.settings = saveSettings({ ...this.settings, ...patch });
          this.sound.apply(this.settings);
          this.root.dataset.theme = this.settings.theme;
          this.show('settings');
        }, () => this.show(this.back));
        break;
      case 'records': menu.records(() => this.show('achievements'), home); break;
      case 'achievements': menu.achievements(() => this.show('records')); break;
      case 'rules': menu.rules(() => this.show(this.back), () => this.show('tools'), this.practice); break;
      case 'tools': menu.tools(() => this.show('rules')); break;
      case 'confirm': {
        const { title, detail, yes, cancel } = this.question;
        menu.choices(title, detail, [['确定', yes], ['取消', () => this.show(cancel)]]);
        break;
      }
      case 'pause':
        menu.choices('已暂停', this.session.title, [['继续游戏', play], ['玩法练习', () => this.info('rules')],
          ['设置', () => this.info('settings')], ['保存并返回大厅', home]],
          this.session.turn.score.total + ' 分    ·    ' + this.session.turn.moves + ' 步    ·    进度已保存');
        break;
      case 'play': this.showTable(deal); break;
    }
  }

  info(page) {
    this.back = this.screen;
    this.show(page);
  }

  confirm(title, detail, yes) {
    this.question = { title, detail, yes, cancel: this.screen };
    this.show('confirm');
  }

  newRound(mode, level) {
    const start = () => {
      this.session = begin(mode, level);
      this.show('play', true);
    };
    if (this.session && (this.session.status === 'playing' || this.session.status === 'stuck'))
      this.confirm('开始新对局', '当前牌局的存档会被替换。', start);
    else start();
  }

  // 死局弹窗没有 Table，按钮和 U 键共用此入口。撤销次数、库存和棋盘都由 Session 管理。
  undoDeadlock(s) {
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

  showTable(deal) {
    const s = this.session;
    const redraw = () => this.show('play');
    if (s.status === 'playing') {
      this.table = new Table(this.content, this.height, s, this.settings, this.sound, {
        pause: () => { save(s); this.show('pause'); },
        redraw,
        confirm: (title, detail, yes) => this.confirm(title, detail, yes),
        useCard: id => this.table?.useAid(id, true),
      }, deal, this.desktop);
    } else if (s.status === 'stuck') {
      const options = [];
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
      const options = [];
      const level = s.level?.id;
      if (result.won && level && level < LEVEL_COUNT && result.stars) {
        options.push(['下一关', () => this.newRound('classic', level + 1)]);
      }
      options.push(['再来一局', () => this.newRound(s.mode.id, level)], ['返回大厅', () => this.show('home')]);
      this.menu.result(s, options);
    }
  }
}