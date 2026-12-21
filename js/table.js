// 牌桌：完整移植桌面端 views/Table.ts（HUD、拖动、提示、道具、动画与死局入口）。
import { getTile } from './boardState.js';
import { applyOneWave } from './gameLogic.js';
import { applySlide } from './movementLogic.js';
import { findAllPairs, hasAnyPair, pairKey } from './pairDetection.js';
import { layout, motion } from './gesture.js';
import { finish, save } from './progress.js';
import { ITEM_META, TOOLBAR } from './items.js';
import { wavePoints } from './score.js';
import { box, button, cream, gold, hintArrow, icon, label, node, palettes, tileNode, setPos } from './kit.js';
import { drawHintPath, drawTray, TableEffects } from './effects.js';

const warning = '#ff9b78', jade = '#98f1c9';

export class Table {
  constructor(root, height, session, settings, sound, nav, deal, desktop = false) {
    this.root = root;
    this.height = height;
    this.session = session;
    this.settings = settings;
    this.sound = sound;
    this.nav = nav;
    this.desktop = desktop;
    this.theme = palettes[settings.theme] || palettes.default;
    this.tiles = new Map();
    this.touch = null;
    this.marks = [];
    this.arrow = null;
    this.busy = false;
    this.dealing = false;
    this.hammer = false;
    this.noticeUntil = 0;
    this.toolLabels = new Map();
    this.timers = new Set();
    this.alive = true;
    this.savedAt = session.elapsed;

    const theme = this.theme;
    const top = height / 2;
    const y = top - 67;
    const w = desktop ? 1692 : 718, h = desktop ? 94 : 166;
    const head = node(root, 'Scoreboard', w, h, 0, y - (h - 94) / 2);
    head.classList.add('scoreboard');
    head.style.background = theme.base + 'f5';
    head.style.setProperty('--border', '#d2dfd333');
    if (desktop) {
      for (const x of [-466, -244, -50, 112, 470, 656]) box(head, 1.5, 52, 0.75, '#d2dfd33b', x);
    } else box(head, w - 55, 1.5, 0.75, '#d2dfd33b', 0, 5);

    const titleX = desktop ? -660 : -190;
    const title = session.dailyDate ? '每日挑战 · ' + session.dailyDate.slice(5).replace('-', '/')
      : !session.level && session.mode.id === 'classic' ? '经典模式' : session.title;
    label(root, title, titleX, y + 7, desktop ? 34 : 29, cream, desktop ? 361 : 300, true);
    this.progress = this.meter(root, titleX, y - 24, desktop ? 268 : 243, jade);
    const statsY = desktop ? y : y - 76;
    const stat = (name, x, width, c = cream) => {
      label(root, name, x, statsY + 21, 21, theme.pale, width);
      return label(root, '', x, statsY - 13, desktop ? 36 : 31, c, width, true);
    };
    this.score = stat('得分', desktop ? -355 : -272, desktop ? 190 : 149, gold);
    this.steps = stat(session.remainingMoves === null ? '步数' : '剩余步数', desktop ? -146 : -120, 136);
    this.left = stat('余牌', desktop ? 31 : 0, desktop ? 136 : 91);
    const msgX = desktop ? 291 : 201;
    this.message = label(root, '', msgX, statsY + 4, desktop ? 28 : 25, theme.pale, desktop ? 338 : 291, true);
    this.comboBar = this.meter(root, msgX, statsY - 23, desktop ? 246 : 215, gold);
    const clockX = desktop ? 564 : 75;
    icon(root, 'clock', clockX - 55, y + 20, 23, theme.pale);
    label(root, session.remainingSeconds === null ? '用时' : '倒计时', clockX + 13, y + 20, 21, theme.pale, 97);
    this.clock = label(root, '', clockX, y - 14, 35, cream, 174, true);
    const pause = button(root, theme, '暂停', desktop ? 750 : 260, y, 153, 64,
      () => this.shortcut('pause'), false, 28, 'table');
    pause.node.setPosition(20, 0);
    icon(pause.node.parentNode, 'pause', -38, 0, 26, theme.pale);

    this.grid = desktop ? layout(session.board, height - 304, false, 1650)
      : layout(session.board, height - 387, true, 678);
    const grid = this.grid;
    this.board = node(root, 'Board', grid.width, grid.height, 0, desktop ? 0 : -21);
    this.board.classList.add('board');
    drawTray(this.board, grid, theme);
    this.path = node(this.board, 'HintPath', grid.width, grid.height);
    this.path.classList.add('hint-layer');
    session.board.grid.forEach((line, row) => line.forEach((tile, col) => {
      if (!tile) return;
      const visual = tileNode(this.board, tile, grid.dx * 0.94, grid.dy * 0.96, settings.colorBlind);
      const { x, y: cy } = grid.center({ row, col });
      setPos(visual.node, x, cy);
      // 记录节点在 DOM 中的初始基准位置；后续位移都换算成相对这个基准的偏移，
      // 这样同一张牌连续被拖动多次也不会丢失上一次的位移。
      visual.baseX = x;
      visual.baseY = cy;
      this.tiles.set(tile.instanceId, visual);
      if (deal) {
        // 沿屏幕对角线依次落牌，横竖屏以实际位置决定顺序。
        const time = 0.10 * (1 - cy / grid.height - x / grid.width);
        visual.node.classList.add('dealing');
        visual.node.style.setProperty('--delay', (time / settings.animSpeed) + 's');
        visual.node.style.setProperty('--deal-dur', (0.19 / settings.animSpeed) + 's');
        this.after((time + 0.19) / settings.animSpeed * 1000 + 30, () => visual.node.classList.remove('dealing'));
      }
    }));
    if (deal) {
      this.dealing = true;
      this.sound.play('deal');
      this.after(0.39 / settings.animSpeed * 1000, () => { this.dealing = false; });
    }
    this.fx = new TableEffects(this.board, grid, settings.animSpeed);
    this.board.addEventListener('pointerdown', e => this.press(e));
    this.board.addEventListener('pointermove', e => { if (this.touch) this.move(e); else this.hover(e); });
    this.board.addEventListener('pointerup', e => this.release(e));
    this.board.addEventListener('pointercancel', e => this.cancel(e));
    this.board.addEventListener('pointerleave', () => { if (!this.touch) this.fx.hover(null); });

    const spacing = (desktop ? 322 : 176) * (settings.leftHanded ? -1 : 1);
    TOOLBAR.forEach(({ id, glyph: key, key: shortcut }, i) => {
      const text = button(root, theme, ITEM_META[id].name, (i - 1.5) * spacing, -top + 73,
        desktop ? 294 : 161, 86, () => this.shortcut(key), false, desktop ? 30 : 27, 'table');
      const face = text.node.parentNode;
      text.node.style.width = (desktop ? 148 : 142) + 'px';
      text.node.style.height = '48px';
      this.toolLabels.set(key, text);
      if (desktop) {
        icon(face, key, -106, 0, 40, theme.pale);
        const cap = node(face, 'Key', 38, 38, 107, 0);
        box(cap, 38, 38, 9, '#ffffff44', 0, 0, 1.7);
        label(cap, shortcut, 0, 0, 21, theme.pale, 32, true);
      }
    });
    this.updateHud();
  }

  get ready() {
    return this.alive && !this.touch && !this.dealing && !this.busy && this.session.status === 'playing';
  }

  after(ms, fn) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (this.alive) fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  destroy() {
    this.alive = false;
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    if (this.fx) this.fx.destroy();
  }

  // 从左端填充条；DOM 用百分比宽度实现，结构保持与桌面端一致。
  meter(parent, x, y, width, tint) {
    const track = node(parent, 'Meter', width, 5, x, y);
    track.classList.add('meter-track');
    const fill = document.createElement('div');
    fill.className = 'meter-fill';
    fill.style.background = tint;
    track.appendChild(fill);
    return {
      el: fill,
      set(ratio) { fill.style.width = Math.max(0, Math.min(1, ratio)) * 100 + '%'; },
      show(on) { track.style.display = on ? 'block' : 'none'; },
      active() { return track.style.display !== 'none'; },
    };
  }

  updateHud(message = '') {
    const s = this.session;
    const capacity = s.board.width * s.board.height;
    this.left.string = String(capacity - s.turn.score.pairs * 2);
    this.progress.set(s.turn.score.pairs * 2 / capacity);
    this.score.string = String(s.turn.score.total);
    this.steps.string = String(s.remainingMoves ?? s.turn.moves);
    this.steps.color = (s.remainingMoves ?? Infinity) <= 5 ? warning : cream;
    const tool = (id, text, enabled) => {
      const l = this.toolLabels.get(id);
      if (!l) return;
      l.string = text;
      l.color = !enabled ? '#b6c4bf99' : id === 'hammer' && this.hammer ? gold : cream;
    };
    for (const id of ['hint', 'undo']) {
      const limit = id === 'hint' ? s.limits.hintLimit : s.limits.undoLimit;
      const used = id === 'hint' ? s.hints : s.undos;
      const name = id === 'hint' ? '提示' : '撤销';
      const card = s.needsCard(id);
      const suffix = card ? '卡 ×' + s.stock[id] : limit == null ? '' : ' ' + (limit - used);
      tool(id, name + suffix, (!card || s.stock[id] > 0) && (id !== 'undo' || s.history.length > 0));
    }
    tool('hammer', this.hammer ? '取消锤子' : '锤子 ×' + s.stock.hammer, !!s.stock.hammer);
    tool('shuffle', '洗牌 ×' + s.stock.reshuffle, !!s.stock.reshuffle);
    this.updateClock();
    this.say(message);
  }

  say(text, duration = Infinity, tint = gold) {
    this.message.string = text;
    this.message.color = tint;
    this.noticeUntil = text ? this.session.elapsed + duration : 0;
    this.updateCombo();
  }

  updateCombo() {
    const s = this.session;
    const ratio = s.combo ? Math.max(0, 1 - (s.elapsed - s.lastMatch) / 10) : 0;
    if (this.comboBar.active() !== !!ratio) this.comboBar.show(!!ratio);
    if (ratio) this.comboBar.set(ratio);
    if (s.elapsed < this.noticeUntil) return;
    const best = s.turn.score.maxCombo;
    const prompt = this.hammer ? '点击一对牌连消' : ratio ? '连击 × ' + s.combo :
      best > 1 ? '最高连击 × ' + best : '点击配对 · 拖动连消';
    if (this.message.string !== prompt) {
      this.message.string = prompt;
      this.message.color = this.hammer || ratio ? gold : this.theme.pale;
    }
  }

  updateClock() {
    const left = this.session.remainingSeconds;
    const t = left ?? Math.floor(this.session.elapsed);
    this.clock.string = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    this.clock.color = left !== null && t <= 10 ? warning : cream;
  }

  tick(dt) {
    const s = this.session;
    // 发牌时尚未开放输入，计时从最后一张牌落定开始。
    if (this.dealing || s.status !== 'playing') return;
    const previous = Math.floor(s.elapsed);
    s.advance(dt);
    this.updateCombo();
    if (s.remainingSeconds === 0) {
      finish(s);
      this.nav.redraw();
    } else if (Math.floor(s.elapsed) !== previous) {
      this.updateClock();
      if (s.remainingSeconds !== null && s.remainingSeconds <= 5) this.sound.play('tick');
      if (s.elapsed - this.savedAt >= 5) {
        this.savedAt = s.elapsed;
        save(s);
      }
    }
  }

  shortcut(key) {
    if (key === 'cancel' && this.touch) {
      this.resetGesture();
      return;
    }
    if (!this.ready) return;
    this.fx.hover(null);
    if (key === 'cancel' && this.hammer) key = 'hammer';
    if (key === 'pause' || key === 'cancel') {
      this.sound.play('tap');
      return this.nav.pause();
    }
    if (key === 'hint' || key === 'undo') return this.assist(key);
    const s = this.session;
    this.highlight([]);
    this.sound.play('tap');
    if (key === 'shuffle') {
      this.hammer = false;
      this.updateHud();
      if (!s.stock.reshuffle) return this.say('洗牌卡已用完', 2);
      this.nav.confirm('重新洗牌', '消耗 1 张洗牌卡，随机调换剩余牌面。', () => {
        if (s.reshuffle()) {
          this.sound.play('shuffle');
          save(s);
        }
        this.nav.redraw();
      });
      return;
    }
    if (!s.stock.hammer) return this.say('锤子已用完', 2);
    if (!hasAnyPair(s.board)) return this.say('请先移动牌', 2);
    this.hammer = !this.hammer;
    this.updateHud();
  }

  assist(id) {
    const s = this.session;
    this.hammer = false;
    this.highlight([]);
    this.updateHud();
    if (id === 'undo' && !s.history.length) return this.say('暂无可撤销步骤', 2);
    if (s.needsCard(id)) {
      const name = id === 'hint' ? '提示卡' : '撤销卡';
      if (!s.stock[id]) return this.say(name + '已用完', 2);
      this.nav.confirm('使用' + name, '本关免费次数已用完，剩余 ' + s.stock[id] + ' 张。', () => {
        this.nav.redraw();
        this.nav.useCard(id);
      });
    } else this.useAid(id);
  }

  useAid(id, card = false) {
    const s = this.session;
    if (id === 'undo') {
      if (s.undo(card)) {
        this.sound.play('undo');
        save(s);
        this.nav.redraw();
      }
      return;
    }
    const hint = s.hint(card);
    if (!hint) return;
    this.highlight(hint.group);
    if (hint.direction) {
      const dir = this.direction(hint.direction, hint.delta);
      const start = this.tiles.get(hint.start.tile.instanceId).node;
      this.arrow = hintArrow(start, dir);
      drawHintPath(this.path, this.grid, hint);
      this.updateHud('向' + dir + '拖 ' + Math.abs(hint.delta) + ' 格');
    } else this.updateHud('点击金色牌');
    this.sound.play('hint');
    save(s);
  }

  direction(axis, delta) {
    const horizontal = this.grid.axis(axis) === 'horizontal';
    return horizontal ? (delta > 0 ? '右' : '左') : (delta > 0 ? '下' : '上');
  }

  local(e) {
    const rect = this.board.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: e.clientX || 0, y: e.clientY || 0 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * this.grid.width - this.grid.width / 2,
      y: this.grid.height / 2 - ((e.clientY - rect.top) / rect.height) * this.grid.height,
    };
  }

  hover(e) {
    if (!this.ready) return;
    const pos = this.grid.hit(this.local(e));
    const tile = getTile(this.session.board, pos.row, pos.col);
    if (tile) this.fx.hover(tile.instanceId, pos);
    else this.fx.hover(null);
  }

  press(e) {
    if (!this.ready) return;
    if (e.button != null && e.button !== 0) return;
    const origin = this.local(e);
    const start = this.grid.hit(origin);
    const tile = getTile(this.session.board, start.row, start.col);
    if (!tile) return;
    if (e.preventDefault) e.preventDefault();
    this.fx.hover(null);
    const id = e.pointerId ?? 1;
    this.touch = { id, start, origin, drag: null };
    // 按住提示起点时保留整组高亮，直到拖动方向确定。
    const keep = this.arrow ? this.arrow.parentNode === this.tiles.get(tile.instanceId).node :
      this.marks.some(mark => mark.tile === tile);
    if (!keep) {
      this.highlight([{ ...start, tile }]);
      this.say('');
    }
    try { this.board.setPointerCapture(e.pointerId); } catch { /* 测试环境忽略 */ }
  }

  highlight(group, keepPath = false) {
    if (!keepPath) this.path.innerHTML = '';
    if (this.arrow) this.arrow.remove();
    this.arrow = null;
    for (const item of this.marks) this.tiles.get(item.tile.instanceId)?.paint(false);
    this.marks = group;
    for (const item of group) this.tiles.get(item.tile.instanceId)?.paint(true);
  }

  move(e) {
    const t = this.touch;
    if (!t || t.id !== (e.pointerId ?? 1)) return;
    const p = this.local(e);
    const next = motion(this.session.board, t.start, this.grid, p.x - t.origin.x, p.y - t.origin.y, t.drag?.direction);
    if (!next) return;
    const changed = !t.drag || t.drag.group[0]?.tile !== next.group[0]?.tile ||
      t.drag.group.length !== next.group.length;
    if (changed) {
      if (t.drag) this.translate(t.drag, 0);
      this.highlight(next.group, true);
    }
    // 同一格内连续移动只改变位置。跨格后用核心规则计算落点，不提前消耗道具或提交分数。
    if (changed || t.drag?.delta !== next.delta) this.preview(next);
    t.drag = next;
    this.translate(next, next.offset);
  }

  preview(drag) {
    const { delta, direction, group } = drag;
    if (!delta) {
      this.fx.preview([]);
      this.say('拖至相邻空位', 1.5);
      return;
    }
    const board = this.session.board;
    const moved = applySlide(board, group, direction, delta);
    const existing = new Set(findAllPairs(board).map(pairKey));
    const { eliminated } = applyOneWave(moved, existing);
    this.fx.preview(eliminated);
    const move = '向' + this.direction(direction, delta) + ' ' + Math.abs(delta) + ' 格';
    if (eliminated.length) this.say(move + ' · 松开消除', Infinity, jade);
    else this.say(move + ' · 未配对', Infinity, warning);
  }

  translate(drag, offset, duration = 0) {
    const horizontal = this.grid.axis(drag.direction) === 'horizontal';
    for (const item of drag.group) {
      const visual = this.tiles.get(item.tile.instanceId);
      if (!visual) continue;
      const n = visual.node;
      const base = this.grid.center(item);
      const targetX = base.x + (horizontal ? offset : 0);
      const targetY = base.y - (horizontal ? 0 : offset);
      if (duration) n.style.transition = 'transform ' + duration + 's ease-out';
      else n.style.transition = '';
      n.style.setProperty('--tx', (targetX - visual.baseX) + 'px');
      n.style.setProperty('--ty', (visual.baseY - targetY) + 'px');
      if (duration) {
        this.after(duration * 1000 + 40, () => { n.style.transition = ''; });
      }
    }
  }

  resetGesture() {
    if (this.touch?.drag) this.translate(this.touch.drag, 0);
    this.fx.preview([]);
    this.highlight([]);
    this.touch = null;
    this.say('');
  }

  cancel(e) {
    if (this.touch && this.touch.id === (e.pointerId ?? 1)) this.resetGesture();
  }

  release(e) {
    const t = this.touch;
    if (!t || t.id !== (e.pointerId ?? 1)) return;
    this.move(e);
    this.touch = null;
    const { drag, start } = t;
    const s = this.session;
    this.fx.preview([]);
    this.highlight([]);
    const waves = drag ? s.drag(start, drag.direction, drag.delta) : s.tap(start, this.hammer);
    if (!waves.length) {
      this.sound.play('miss');
      this.fx.miss(start);
      if (drag) {
        this.busy = true;
        const duration = 0.14 / this.settings.animSpeed;
        this.translate(drag, 0, duration);
        this.say(drag.delta ? '未形成新配对' : '请拖至空位', 1.5, warning);
        this.after(duration * 1000, () => { this.busy = false; });
      } else this.say(this.hammer ? '需选可消除的牌' : '这张牌不能直消', 1.5, warning);
      return;
    }
    this.busy = true;
    let delay = 0;
    if (drag) {
      delay = 0.12 / this.settings.animSpeed;
      const pitch = this.grid.axis(drag.direction) === 'horizontal' ? this.grid.dx : this.grid.dy;
      this.translate(drag, drag.delta * pitch, delay);
      this.sound.play('slide');
    } else if (this.hammer) this.sound.play('hammer');
    this.hammer = false;
    if (s.status === 'playing' || s.status === 'stuck') save(s);
    else finish(s);
    this.animate(waves, delay);
  }

  animate(waves, delay) {
    const speed = this.settings.animSpeed;
    this.updateHud();
    waves.forEach((wave, i) => {
      const at = delay + i * 0.24 / speed;
      this.after(at * 1000, () => {
        if (!this.alive) return;
        this.sound.play('match' + Math.min(i, 3));
        const { points } = wavePoints({ pairs: wave.eliminated.length, chainIndex: i + 1, comboCount: this.session.combo });
        this.fx.match(wave.eliminated, points);
        if (i > 0) this.say((i + 1) + ' 段连锁', 1.25);
      });
      for (const { a, b } of wave.eliminated) {
        for (const { tile } of [a, b]) {
          const visual = this.tiles.get(tile.instanceId);
          if (!visual) continue;
          this.after(at * 1000, () => {
            if (!visual.node.isConnected) return;
            visual.paint(true);
            visual.node.classList.add('eliminating');
            visual.node.style.setProperty('--elim-dur', (0.185 / speed) + 's');
          });
          this.after(at * 1000 + (0.185 / speed) * 1000 + 30, () => {
            visual.node.remove();
            this.tiles.delete(tile.instanceId);
          });
        }
      }
    });
    const ending = this.session.status !== 'playing';
    this.after((delay + (waves.length * 0.24 + (ending ? 0.24 : 0)) / speed) * 1000, () => {
      if (!this.alive || !this.board.isConnected) return;
      this.busy = false;
      if (this.session.status !== 'playing') {
        if (this.session.status === 'won') this.sound.play('win');
        this.nav.redraw();
      }
    });
  }
}