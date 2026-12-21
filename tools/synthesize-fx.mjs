// 可选的离线制作工具。构建游戏直接读取仓库中的 MP3。
// 重做音效时安装 npm install --no-save --package-lock=false @breezystack/lamejs@1.2.7，
// 然后执行 node tools/synthesize-fx.mjs。也可以传入编码器的 ESM 文件绝对路径。
import { writeFileSync } from 'node:fs';
const { Mp3Encoder } = await import(process.argv[2] || '@breezystack/lamejs');

const rate = 44100;
const tau = 2 * Math.PI;
let seed;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

// 叠加单个声源。与 BGM 同为 44.1kHz 单声道，预留 MP3 编码峰值空间。
function render(key, seconds, peak, compose) {
  seed = 17;
  const pcm = new Float64Array(Math.ceil(seconds * rate));
  function layer(at, duration, signal) {
    const first = Math.round(at * rate);
    const last = Math.min(first + Math.round(duration * rate), pcm.length);
    for (let i = first; i < last; i++) {
      pcm[i] += signal((i - first) / rate) * Math.min(1, (last - i) / 200);
    }
  }

  // 短促碰撞激发牌体、尖角、桌面的非整数倍振动。高频更快衰减。
  function knock(at, pitch, strength) {
    const modes = [[283, .42, .016], [625, .5, .008], [1240, .36, .009],
      [1990, .41, .006], [2870, .32, .008], [4480, .18, .005]];
    for (const [hz, amp, decay] of modes) {
      const f = hz * pitch * (.985 + random() * .03);
      layer(at, .104, t => strength * amp * Math.sin(tau * f * t) *
        Math.exp(-t / decay) * Math.min(1, t * 4200));
    }
    layer(at, .026, t => strength * (random() - .5) * .85 * Math.min(1, t * 3800) * Math.exp(-t / .004));
  }

  // 薄绒摩擦声。两个一阶低通相减构造带通，模拟速度带来的音色变化。
  function brush(at, length, gain) {
    let lo = 0, hi = 0;
    layer(at, length, t => {
      const pressure = Math.sin(Math.PI * t / length);
      const noise = random() * 2 - 1;
      lo += (noise - lo) * .036;
      hi += (noise - hi) * (.082 + .128 * pressure);
      return (hi - lo) * gain * pressure * (1 + .12 * Math.cos(tau * 39 * t));
    });
  }

  // 泛音带轻微拍频，音尾逐渐变暗。
  function pluck(at, hz, gain, decay) {
    for (const [f, amp, life] of [[1, .8, 1], [1.004, .17, .92], [2.01, .25, .48], [3.03, .09, .31]]) {
      layer(at, decay * 6, t => gain * amp * Math.sin(tau * f * hz * t) *
        Math.min(1, t * 260) * Math.exp(-t / (decay * life)));
    }
  }

  compose({knock, brush, pluck});
  // 木质室内的三次早期反射，给近场碰撞留一点空间。
  for (const [seconds, gain] of [[.014, .12], [.021, .08], [.031, .048]]) {
    const delay = Math.round(seconds * rate);
    for (let i = pcm.length - 1; i >= delay; i--) pcm[i] += pcm[i - delay] * gain;
  }
  // 高通移除碰撞脉冲的直流偏置，末尾淡出，避免循环点击出现爆音。
  let bass = 0;
  for (let i = 0; i < pcm.length; i++) {
    bass += .008 * (pcm[i] - bass);
    pcm[i] = (pcm[i] - bass) * Math.min(1, (pcm.length - i) / 510);
  }
  const max = pcm.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
  const samples = Int16Array.from(pcm, value => Math.round(32767 * peak * value / max));
  const encoder = new Mp3Encoder(1, rate, 128);
  const packets = [];
  for (let i = 0; i < samples.length; i += 1152) {
    packets.push(Buffer.from(encoder.encodeBuffer(samples.subarray(i, i + 1152))));
  }
  packets.push(Buffer.from(encoder.flush()));
  writeFileSync(new URL('../assets/resources/audio/' + key + '.mp3', import.meta.url), Buffer.concat(packets));
}

render('tile', .155, .65, ({knock}) => {
  knock(0, 1.03, .94);
  knock(.012, .87, .67);
  knock(.046, .92, .18);
});

render('deal', .375, .58, ({knock, brush}) => {
  brush(0, .305, .26);
  [.01, .061, .101, .174, .203, .264].forEach((time, i) =>
    knock(time, .77 + random() * .14 + i * .024, .44 + i * .056));
});

render('slide', .162, .46, ({knock, brush}) => {
  brush(0, .14, .92);
  knock(.098, .74, .32);
});

render('undo', .363, .46, ({knock, brush, pluck}) => {
  brush(0, .138, .53);
  pluck(.003, 784, .39, .051);
  pluck(.074, 523.25, .48, .064);
  knock(.101, .81, .26);
});

render('shuffle', .64, .61, ({knock, brush}) => {
  brush(0, .57, .48);
  for (let i = 0; i < 18; i++) {
    const u = (i + random()) / 18;
    knock(.52 * u, .68 + .31 * random(), (.27 + .37 * random()) * Math.sin(Math.PI * u));
  }
  knock(.518, .91, .38);
  knock(.542, .78, .61);
});

render('hint', .7, .44, ({pluck}) => {
  pluck(0, 659.25, .52, .087);
  pluck(.085, 880, .51, .126);
  pluck(.09, 1320, .09, .082);
});

render('hammer', .325, .67, ({knock, pluck}) => {
  knock(0, .54, 1);
  knock(.008, 1.18, .66);
  pluck(0, 146.83, .62, .048);
  pluck(.006, 293.66, .42, .053);
  knock(.062, .96, .38);
  knock(.098, .81, .2);
});

render('tick', .113, .42, ({knock, pluck}) => {
  knock(0, .69, .43);
  pluck(.003, 587.33, .68, .016);
});
