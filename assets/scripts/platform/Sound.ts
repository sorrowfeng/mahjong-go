import { AudioClip, AudioSource, Node, resources } from 'cc';
import type { Settings } from '../systems/settings';

export class Sound {
  private readonly source: AudioSource;
  private readonly fx: AudioSource;
  private effects = new Map<string, AudioClip>();
  private index = 0;
  private loading = false;
  private volume = 0;

  constructor(node: Node) {
    const fx = new Node('SoundEffects');
    fx.parent = node;
    this.fx = fx.addComponent(AudioSource);
    this.fx.playOnAwake = false;
    this.source = node.addComponent(AudioSource);
    this.source.playOnAwake = false;
    node.on(AudioSource.EventType.ENDED, () => {
      this.index = (this.index + 1) % 9;
      this.playTrack();
    });
    for (const key of ['tap', 'miss', 'win', 'match0', 'match1', 'match2', 'match3']) {
      resources.load('audio/' + key, AudioClip, (err, clip) => {
        if (!err) this.effects.set(key, clip);
      });
    }
  }

  apply(settings: Settings) {
    this.volume = settings.soundVolume;
    this.source.volume = settings.bgmVolume;
    if (this.source.volume === 0) this.source.pause();
    else if (!this.source.clip) this.playTrack();
    else if (!this.source.playing) this.source.play();
  }

  private playTrack() {
    if (this.loading || this.source.volume === 0) return;
    this.loading = true;
    resources.load('audio/track' + this.index, AudioClip, (err, clip) => {
      this.loading = false;
      if (!err && this.source.isValid) {
        this.source.clip = clip;
        if (this.source.volume > 0) this.source.play();
      }
    });
  }

  play(key: string) {
    const clip = this.effects.get(key);
    if (clip && this.volume > 0) this.fx.playOneShot(clip, this.volume);
  }
}
