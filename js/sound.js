// 桌面端 platform/Sound.ts 的 Web 实现：同一批 mp3、相同增益、轮播与前后台暂停。
const TRACKS = 9;
// 牌碰声是前景，音阶只标记连锁层次。
const gains = {
  tap: 0.28, miss: 0.38, win: 0.41, match0: 0.25, match1: 0.25, match2: 0.24, match3: 0.24,
  tile: 0.61, deal: 0.68, slide: 0.49, undo: 0.56, shuffle: 0.62, hint: 0.59, hammer: 0.38, tick: 0.35,
};

function audioAvailable() {
  return typeof Audio === 'function' && typeof window !== 'undefined'
    && !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''));
}

export class Sound {
  constructor() {
    this.fxVolume = 0;
    this.bgmVolume = 0;
    this.index = 0;
    this.track = null;
    this.hidden = typeof document !== 'undefined' && document.hidden === true;
    this.previous = new Map();
    this.effects = new Map();
    this.available = audioAvailable();
    if (!this.available) return;
    for (const key of Object.keys(gains)) {
      const a = new Audio('assets/audio/' + key + '.mp3');
      a.preload = 'auto';
      this.effects.set(key, a);
    }
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.hidden;
      this.syncMusic();
    });
    window.addEventListener('pagehide', () => { this.hidden = true; this.syncMusic(); });
    // 浏览器自动播放策略：首次用户手势后再继续背景音乐。
    const unlock = () => this.syncMusic();
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
  }

  apply(settings) {
    this.fxVolume = settings.soundVolume;
    this.bgmVolume = settings.bgmVolume * 0.64;
    if (this.track) this.track.volume = Math.max(0, Math.min(1, this.bgmVolume));
    this.syncMusic();
  }

  syncMusic() {
    if (!this.available) return;
    if (this.hidden || this.bgmVolume <= 0) {
      if (this.track && !this.track.paused) this.track.pause();
      return;
    }
    if (!this.track) this.createTrack();
    if (this.track && this.track.paused) {
      const p = this.track.play();
      if (p && p.catch) p.catch(() => { /* 等待用户手势后由 unlock 再试 */ });
    }
  }

  createTrack() {
    const a = new Audio('assets/audio/track' + this.index + '.mp3');
    a.preload = 'auto';
    a.volume = Math.max(0, Math.min(1, this.bgmVolume));
    a.addEventListener('ended', () => {
      this.index = (this.index + 1) % TRACKS;
      this.track = null;
      this.syncMusic();
    });
    a.addEventListener('error', () => {
      this.index = (this.index + 1) % TRACKS;
      this.track = null;
      this.syncMusic();
    });
    this.track = a;
  }

  play(key) {
    if (!this.available || this.hidden || this.fxVolume <= 0) return;
    const now = Date.now();
    const elapsed = now - (this.previous.get(key) ?? -Infinity);
    if (elapsed >= 0 && elapsed < (key === 'tick' ? 500 : 65)) return;
    this.previous.set(key, now);
    // 锤子已有敲击声，同时触发连消时只叠加音阶。
    if (key.startsWith('match') && now - (this.previous.get('hammer') ?? -Infinity) > 85) this.oneShot('tile');
    this.oneShot(key);
  }

  oneShot(key) {
    const gain = gains[key];
    const source = this.effects.get(key);
    if (!gain || !source) return;
    const a = source.cloneNode(true);
    a.volume = Math.max(0, Math.min(1, this.fxVolume * gain));
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
  }
}
