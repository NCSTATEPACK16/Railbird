// The Web Audio side of the SFX: turns src/audio/sfx.ts recipes into oscillators and filtered noise.
// The AudioContext is created and resumed on the first tap or key (iOS Safari only allows sound after a
// user gesture), with one silent buffer to finish the unlock. Until then, plays are dropped.
import { onSfx } from './bus';
import { playsFor, RECIPES, type Noise, type Play, type SfxEvent, type Tone } from './sfx';

type Ctx = AudioContext;

const ATTACK = 0.004;
const FLOOR = 0.0001;

const SAMPLE_PATHS: Partial<Record<Play['id'], string>> = {
  deal: 'assets/audio/sfx_card_slide.ogg',
  flip: 'assets/audio/sfx_card_snap.ogg',
  chip: 'assets/audio/sfx_chip_clack.ogg',
  win: 'assets/audio/sfx_win_chord.ogg',
  bigHit: 'assets/audio/sfx_big_hit.ogg',
};

const LOUNGE_MUSIC_PATH = 'assets/audio/music_lounge.ogg';
const MUSIC_MIX = 0.22;

export class SfxPlayer {
  private ctx: Ctx | null = null;
  private noise: AudioBuffer | null = null;
  private readonly samples = new Map<Play['id'], AudioBuffer>();
  private loadingSamples = false;
  private musicGain: GainNode | null = null;
  private musicStarted = false;
  /** Events heard, for the e2e suite (capped). */
  readonly heard: string[] = [];

  constructor(
    private readonly gain: () => number,
    private readonly rng: () => number = Math.random,
  ) {}

  get state(): string {
    return this.ctx?.state ?? 'locked';
  }

  /** Call from a user gesture. Safe to call again (iOS can suspend the context after an interruption). */
  unlock(): void {
    if (!this.ctx) {
      const AC: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = silent;
      src.connect(this.ctx.destination);
      src.start(0);
      this.preloadAudio(this.ctx);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
    this.syncMusicGain();
  }

  private preloadAudio(ctx: Ctx): void {
    if (this.loadingSamples || typeof fetch !== 'function') return;
    this.loadingSamples = true;
    for (const [id, url] of Object.entries(SAMPLE_PATHS) as [Play['id'], string][]) {
      void fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
        .then((decoded) => {
          if (decoded) this.samples.set(id, decoded);
        })
        .catch(() => undefined);
    }
    void fetch(LOUNGE_MUSIC_PATH)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
      .then((decoded) => {
        if (!decoded || this.musicStarted) return;
        this.musicStarted = true;
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = this.gain() * MUSIC_MIX;
        src.connect(g);
        g.connect(ctx.destination);
        src.start(0);
        this.musicGain = g;
      })
      .catch(() => undefined);
  }

  private syncMusicGain(): void {
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.gain() * MUSIC_MIX, this.ctx.currentTime, 0.08);
    }
  }

  handle(e: SfxEvent): void {
    if (this.heard.length < 200) this.heard.push(e.type);
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.syncMusicGain();
    const master = this.gain();
    if (master <= 0) return;
    for (const p of playsFor(e, this.rng)) this.play(ctx, p, master);
  }

  private play(ctx: Ctx, p: Play, master: number): void {
    const sample = this.samples.get(p.id);
    if (sample) {
      const src = ctx.createBufferSource();
      src.buffer = sample;
      src.playbackRate.value = p.rate;
      const g = ctx.createGain();
      g.gain.value = Math.min(1, p.gain * master);
      src.connect(g);
      g.connect(ctx.destination);
      src.start(ctx.currentTime + p.delay);
      return;
    }
    const r = RECIPES[p.id];
    const t0 = ctx.currentTime + p.delay;
    for (const t of r.tones ?? []) this.tone(ctx, t, t0, p.rate, p.gain * master);
    for (const n of r.noise ?? []) this.burst(ctx, n, t0, p.rate, p.gain * master);
  }

  private envelope(ctx: Ctx, start: number, dur: number, peak: number): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(Math.max(FLOOR, peak), start + ATTACK);
    g.gain.exponentialRampToValueAtTime(FLOOR, start + dur);
    g.connect(ctx.destination);
    return g;
  }

  private tone(ctx: Ctx, t: Tone, t0: number, rate: number, gain: number): void {
    const start = t0 + (t.start ?? 0);
    const osc = ctx.createOscillator();
    osc.type = t.wave;
    osc.frequency.setValueAtTime(t.freq * rate, start);
    if (t.to !== undefined) osc.frequency.exponentialRampToValueAtTime(t.to * rate, start + t.dur);
    osc.connect(this.envelope(ctx, start, t.dur, t.gain * gain));
    osc.start(start);
    osc.stop(start + t.dur + 0.02);
  }

  private burst(ctx: Ctx, n: Noise, t0: number, rate: number, gain: number): void {
    const start = t0 + (n.start ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const f = ctx.createBiquadFilter();
    f.type = n.filter;
    f.Q.value = n.q ?? 0.7;
    f.frequency.setValueAtTime(n.freq * rate, start);
    if (n.to !== undefined) f.frequency.exponentialRampToValueAtTime(n.to * rate, start + n.dur);
    src.connect(f);
    f.connect(this.envelope(ctx, start, n.dur, n.gain * gain));
    src.start(start);
    src.stop(start + n.dur + 0.02);
  }

  private noiseBuffer(ctx: Ctx): AudioBuffer {
    if (!this.noise) {
      const len = ctx.sampleRate; // one second, looped never: bursts are shorter
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }
}

/** Wires the bus to a player and unlocks it on the first gesture. Returns the player. */
export function installAudio(gain: () => number): SfxPlayer {
  const player = new SfxPlayer(gain);
  const unlock = () => player.unlock();
  for (const type of ['pointerdown', 'touchend', 'keydown'] as const) window.addEventListener(type, unlock, { capture: true, passive: true });
  onSfx((e) => player.handle(e));
  return player;
}
