import { AudioClip, AudioSource, Game, Node, game, resources } from 'cc';
import type { Settings } from '../systems/settings';

const TRACKS = 9;
// 牌碰声是前景，音阶只标记连锁层次。给扫牌、倒计时和 BGM 同时播放留出余量。
const gains: Record<string, number> = {
  tap: .28, miss: .38, win: .41, match0: .25, match1: .25, match2: .24, match3: .24,
  tile: .61, deal: .68, slide: .49, undo: .56, shuffle: .62, hint: .59, hammer: .38, tick: .35,
};

export class Sound {
  private readonly source: AudioSource;
  private readonly fx: AudioSource;
  private effects = new Map<string, AudioClip>();
  private previous = new Map<string, number>();
  private index = 0;
  private loading = false;
  private hidden = false;
  private requested = false;

  constructor(node: Node) {
    const fx = new Node('SoundEffects');
    fx.parent = node;
    this.fx = fx.addComponent(AudioSource);
    this.fx.playOnAwake = false;
    this.fx.volume = 0;
    this.source = node.addComponent(AudioSource);
    this.source.playOnAwake = false;
    this.source.volume = 0;
    node.on(AudioSource.EventType.ENDED, () => {
      this.requested = false;
      this.source.clip = null;
      this.index = (this.index + 1) % TRACKS;
      this.syncMusic();
    });
    game.on(Game.EVENT_HIDE, this.onHide, this);
    game.on(Game.EVENT_SHOW, this.onShow, this);
    node.once(Node.EventType.NODE_DESTROYED, () => {
      game.off(Game.EVENT_HIDE, this.onHide, this);
      game.off(Game.EVENT_SHOW, this.onShow, this);
    });
    for (const key of Object.keys(gains)) {
      resources.load('audio/' + key, AudioClip, (err, clip) => {
        if (!err && this.fx.isValid) this.effects.set(key, clip);
      });
    }
  }

  private onHide() {
    this.hidden = true;
    this.syncMusic();
  }

  private onShow() {
    this.hidden = false;
    this.syncMusic();
  }

  apply(settings: Settings) {
    this.fx.volume = settings.soundVolume;
    this.source.volume = settings.bgmVolume * .64;
    this.syncMusic();
  }

  // AudioSource 在音频解码完成前会排队执行 play()，重复调用会使乐曲重头播放。
  private syncMusic(tries = TRACKS) {
    if (this.hidden || this.source.volume === 0) {
      if (this.requested) this.source.pause();
      this.requested = false;
      return;
    }
    if (this.requested || this.loading) return;
    if (this.source.clip) {
      this.requested = true;
      this.source.play();
      return;
    }
    if (!tries) return;
    this.loading = true;
    resources.load('audio/track' + this.index, AudioClip, (err, clip) => {
      this.loading = false;
      if (!this.source.isValid) return;
      if (err || !clip) this.index = (this.index + 1) % TRACKS;
      else this.source.clip = clip;
      // 解码期间可能切到后台、静音，或单曲缺失。按当前状态继续，最多尝试一轮。
      this.syncMusic(tries - 1);
    });
  }

  play(key: string) {
    if (this.hidden || !this.fx.isValid || this.fx.volume <= 0) return;
    const now = Date.now();
    const elapsed = now - (this.previous.get(key) ?? -Infinity);
    if (elapsed >= 0 && elapsed < (key === 'tick' ? 500 : 65)) return;
    this.previous.set(key, now);
    // 锤子已有敲击声，同时触发连消时只叠加音阶。
    if (key.startsWith('match') && now - (this.previous.get('hammer') ?? -Infinity) > 85) this.oneShot('tile');
    this.oneShot(key);
  }

  private oneShot(key: string) {
    const clip = this.effects.get(key);
    if (clip) this.fx.playOneShot(clip, gains[key]);
  }
}
