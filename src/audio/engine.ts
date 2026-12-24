// A tiny generative music engine (Web Audio). Every track here is original and
// synthesised live in the browser — royalty-free by construction, no downloads.
import { rng } from '../lib/util';

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

type Voice = (time: number, step: number, bar: number, r: () => number) => void;

export interface TrackInfo {
  title: string;
  artist: string;
  bpm: number;
  length: number; // seconds
  color: string; // label colour on the disc
}

interface TrackDef extends TrackInfo {
  swing: number;
  make: (k: Kit) => Voice;
}

/** Instruments bound to an output node. */
class Kit {
  private noise: AudioBuffer;
  constructor(public ctx: AudioContext, public out: AudioNode, public verb: AudioNode) {
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  private env(t: number, a: number, peak: number, d: number, sus: number, rel: number, end: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(peak * sus, t + a, d);
    g.gain.setValueAtTime(peak * sus, end);
    g.gain.setTargetAtTime(0.0001, end, rel);
    return g;
  }

  private send(node: AudioNode, wet: number) {
    node.connect(this.out);
    if (wet > 0) {
      const s = this.ctx.createGain();
      s.gain.value = wet;
      node.connect(s).connect(this.verb);
    }
  }

  /** Soft electric-piano-ish keys. */
  keys(midi: number, t: number, dur: number, vel = 0.5, bright = 2400) {
    const { ctx } = this;
    const f = mtof(midi);
    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
    const o2g = ctx.createGain(); o2g.gain.value = 0.25;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = bright;
    const g = this.env(t, 0.008, vel * 0.22, 0.35, 0.35, 0.25, t + dur);
    o1.connect(lp); o2.connect(o2g).connect(lp); lp.connect(g);
    this.send(g, 0.35);
    o1.start(t); o2.start(t); o1.stop(t + dur + 1.5); o2.stop(t + dur + 1.5);
  }

  /** Warm detuned pad. */
  pad(midis: number[], t: number, dur: number, vol = 0.05, cutoff = 900) {
    const { ctx } = this;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; lp.Q.value = 0.7;
    const g = this.env(t, 1.1, vol, 1, 0.9, 1.2, t + dur);
    lp.connect(g);
    this.send(g, 0.6);
    for (const m of midis) {
      for (const det of [-8, 7]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = mtof(m); o.detune.value = det;
        o.connect(lp); o.start(t); o.stop(t + dur + 5);
      }
    }
  }

  bass(midi: number, t: number, dur: number, vel = 0.6) {
    const { ctx } = this;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(midi);
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = mtof(midi);
    const o2g = ctx.createGain(); o2g.gain.value = 0.2;
    const g = this.env(t, 0.01, vel * 0.32, 0.3, 0.6, 0.08, t + dur);
    o.connect(g); o2.connect(o2g).connect(g);
    this.send(g, 0);
    o.start(t); o2.start(t); o.stop(t + dur + 0.6); o2.stop(t + dur + 0.6);
  }

  /** FM bell. */
  bell(midi: number, t: number, vel = 0.4) {
    const { ctx } = this;
    const f = mtof(midi);
    const car = ctx.createOscillator(); car.frequency.value = f;
    const mod = ctx.createOscillator(); mod.frequency.value = f * 3.5;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.4, t);
    mg.gain.exponentialRampToValueAtTime(1, t + 1.4);
    mod.connect(mg).connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.12, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    car.connect(g);
    this.send(g, 0.55);
    car.start(t); mod.start(t); car.stop(t + 2.4); mod.stop(t + 2.4);
  }

  /** Woody mallet. */
  mallet(midi: number, t: number, vel = 0.5) {
    const { ctx } = this;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(midi);
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = mtof(midi) * 4.02;
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(vel * 0.05, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.25, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g); o2.connect(g2).connect(g);
    this.send(g, 0.3);
    o.start(t); o2.start(t); o.stop(t + 0.8); o2.stop(t + 0.8);
  }

  kick(t: number, vel = 0.8) {
    const { ctx } = this;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g); this.send(g, 0);
    o.start(t); o.stop(t + 0.4);
  }

  private noiseHit(t: number, type: BiquadFilterType, freq: number, decay: number, vol: number, wet = 0.1) {
    const { ctx } = this;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f).connect(g);
    this.send(g, wet);
    src.start(t, Math.random() * 0.5); src.stop(t + decay + 0.05);
  }

  hat(t: number, vel = 0.5) { this.noiseHit(t, 'highpass', 7500, 0.045, vel * 0.09); }
  rim(t: number, vel = 0.5) { this.noiseHit(t, 'bandpass', 1900, 0.09, vel * 0.18, 0.25); }
  brush(t: number, vel = 0.5) { this.noiseHit(t, 'bandpass', 4200, 0.22, vel * 0.05, 0.2); }
}

// Chord voicings (MIDI)
const C = {
  Fmaj7: [53, 57, 60, 64], Em7: [52, 55, 59, 62], Dm9: [50, 53, 57, 60, 64], Cmaj7G: [55, 60, 64, 71],
  Am9: [57, 60, 64, 67, 71], D9: [50, 54, 57, 60, 64], Gmaj7: [55, 59, 62, 66], Cmaj7: [48, 55, 59, 64],
  Ebmaj7: [51, 55, 58, 62], Cm9: [48, 51, 55, 58, 62], Abmaj7: [44, 51, 55, 60], Bb6: [46, 53, 55, 58, 62],
};

const TRACKS: TrackDef[] = [
  {
    title: 'Marginalia', artist: 'Shelf Life House Band', bpm: 76, length: 151, color: '#FF4D2E', swing: 0.12,
    make: (k) => {
      const prog = [C.Fmaj7, C.Em7, C.Dm9, C.Cmaj7G];
      return (t, s, bar, r) => {
        const ch = prog[bar % 4];
        const sd = 60 / 76 / 4;
        if (s === 0) { ch.forEach((m) => k.keys(m, t, sd * 9, 0.42)); k.bass(ch[0] - 12, t, sd * 6); }
        if (s === 10) { ch.slice(1).forEach((m) => k.keys(m + 12, t, sd * 3, 0.22)); k.bass(ch[0] - 12, t, sd * 4, 0.45); }
        if (s % 2 === 0 && s > 0 && r() < 0.45) k.keys(ch[Math.floor(r() * ch.length)] + 12, t, sd * 2, 0.18 + r() * 0.12);
        if (s === 0 || s === 7 || (s === 10 && bar % 2)) k.kick(t, 0.7);
        if (s === 4 || s === 12) k.rim(t, 0.6);
        if (s % 2 === 0) k.hat(t, 0.4 + r() * 0.3);
        if (s === 0 && bar % 4 === 0) k.pad(ch.map((m) => m + 12), t, sd * 60, 0.025, 1300);
      };
    },
  },
  {
    title: 'Dust Jacket', artist: 'Shelf Life House Band', bpm: 86, length: 134, color: '#4255FF', swing: 0.18,
    make: (k) => {
      const prog = [C.Am9, C.D9, C.Gmaj7, C.Cmaj7];
      const penta = [69, 72, 74, 76, 79, 81, 84];
      return (t, s, bar, r) => {
        const ch = prog[bar % 4];
        const sd = 60 / 86 / 4;
        if (s === 0) { ch.forEach((m) => k.keys(m, t, sd * 14, 0.35, 1600)); k.bass(ch[0] - 12, t, sd * 3); }
        if (s === 6) k.bass(ch[0] - 12, t, sd * 2, 0.4);
        if (s === 8) k.bass(ch[2] - 12, t, sd * 4, 0.5);
        if ((s === 3 || s === 11 || s === 14) && r() < 0.6) k.bell(penta[Math.floor(r() * penta.length)], t, 0.35);
        if (s === 0 || s === 9) k.kick(t, 0.8);
        if (s === 4 || s === 12) k.rim(t, 0.7);
        if (s % 2 === 0) k.hat(t, s % 4 === 2 ? 0.7 : 0.35);
        if (s === 15 && r() < 0.3) k.hat(t, 0.3);
      };
    },
  },
  {
    title: 'Overdue Notice', artist: 'Shelf Life House Band', bpm: 62, length: 155, color: '#C8F560', swing: 0,
    make: (k) => {
      const prog = [C.Ebmaj7, C.Cm9, C.Abmaj7, C.Bb6];
      return (t, s, bar, r) => {
        const ch = prog[bar % 4];
        const sd = 60 / 62 / 4;
        if (s === 0) { k.pad(ch, t, sd * 16, 0.05, 800); k.bass(ch[0] - 12, t, sd * 14, 0.4); }
        if (s % 4 === 2 && r() < 0.55) k.bell(ch[Math.floor(r() * ch.length)] + 24, t, 0.3 + r() * 0.2);
        if (s === 8 && r() < 0.5) k.keys(ch[1] + 12, t, sd * 6, 0.2, 1200);
        if (s % 8 === 4) k.brush(t, 0.6);
      };
    },
  },
  {
    title: 'Night Stacks', artist: 'Shelf Life House Band', bpm: 98, length: 127, color: '#FF9EC4', swing: 0.08,
    make: (k) => {
      const prog = [C.Dm9, C.Gmaj7, C.Cmaj7, C.Am9];
      const scale = [62, 64, 67, 69, 72, 74, 76];
      let motif: number[] = [];
      return (t, s, bar, r) => {
        const ch = prog[bar % 4];
        const sd = 60 / 98 / 4;
        if (s === 0 && bar % 2 === 0) motif = Array.from({ length: 16 }, () => (r() < 0.55 ? scale[Math.floor(r() * scale.length)] : 0));
        if (motif[s]) k.mallet(motif[s], t, 0.35 + r() * 0.25);
        if (s === 0) { k.pad(ch, t, sd * 16, 0.03, 1000); k.bass(ch[0] - 12, t, sd * 6, 0.55); }
        if (s === 10) k.bass(ch[0] - 5, t, sd * 4, 0.4);
        if (s === 0 || s === 8) k.kick(t, 0.6);
        if (s === 4 || s === 12) k.rim(t, 0.4);
        if (s % 2 === 1) k.hat(t, 0.3);
      };
    },
  },
];

export const TRACK_LIST: TrackInfo[] = TRACKS.map(({ title, artist, bpm, length, color }) => ({ title, artist, bpm, length, color }));

function impulse(ctx: AudioContext, seconds = 2.8, decay = 2.4) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export class MusicEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private verb!: ConvolverNode;
  private trackBus: GainNode | null = null;
  private trackWet: GainNode | null = null;
  private timer: number | null = null;
  private voice: Voice | null = null;
  private rand = rng(1);
  private step = 0;
  private nextTime = 0;
  private startTime = 0;
  index = 0;
  playing = false;
  volume = 0.7;
  onEnded: (() => void) | null = null;

  private ensure() {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.verb = ctx.createConvolver();
    this.verb.buffer = impulse(ctx);
    const verbGain = ctx.createGain(); verbGain.gain.value = 0.5;
    this.verb.connect(verbGain).connect(comp);
    this.master.connect(comp).connect(ctx.destination);
    this.ctx = ctx;
    return ctx;
  }

  get info() { return TRACK_LIST[this.index]; }

  /** Seconds elapsed in the current track. */
  elapsed() {
    if (!this.ctx || !this.voice) return 0;
    return Math.max(0, Math.min(this.info.length, this.ctx.currentTime - this.startTime));
  }

  private load(index: number) {
    const ctx = this.ensure();
    this.index = (index + TRACKS.length) % TRACKS.length;
    const def = TRACKS[this.index];
    // fade the old bus out, keep tails
    for (const old of [this.trackBus, this.trackWet]) {
      if (!old) continue;
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      setTimeout(() => old.disconnect(), 2500);
    }
    this.trackBus = ctx.createGain();
    this.trackBus.connect(this.master);
    // the reverb send is per-track too, so skipping fades the tails cleanly
    this.trackWet = ctx.createGain();
    this.trackWet.connect(this.verb);
    const kit = new Kit(ctx, this.trackBus, this.trackWet);
    this.voice = def.make(kit);
    this.rand = rng(this.index * 7919 + 13);
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.08;
    this.startTime = this.nextTime;
  }

  private tick = () => {
    const ctx = this.ctx!;
    const def = TRACKS[this.index];
    const sd = 60 / def.bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.15) {
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16);
      const swing = s % 2 === 1 ? def.swing * sd : 0;
      if (this.nextTime - this.startTime < def.length - 2) this.voice?.(this.nextTime + swing, s, bar, this.rand);
      this.nextTime += sd;
      this.step++;
    }
    if (ctx.currentTime - this.startTime >= def.length) {
      this.onEnded?.();
    }
  };

  async play() {
    const ctx = this.ensure();
    if (!this.voice) this.load(this.index);
    await ctx.resume();
    if (this.timer === null) this.timer = window.setInterval(this.tick, 25);
    this.playing = true;
  }

  async pause() {
    if (!this.ctx) return;
    await this.ctx.suspend();
    this.playing = false;
  }

  async select(index: number) {
    this.load(index);
    if (!this.playing) await this.play();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
}
