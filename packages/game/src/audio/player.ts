// The Web Audio side of the SFX: turns src/audio/sfx.ts recipes into oscillators and filtered noise,
// upgraded with multi-variation AudioLDM foley, synchronized MusicGen hot-streak crossfading,
// and Bark-Small character voice barks (with graceful procedural fallback if offline/headless).
import { onHotStreak, onSfx, onVoice, VOICE_IDS, type VoiceId } from './bus';
import { playsFor, RECIPES, type Noise, type Play, type SfxEvent, type Tone } from './sfx';

type Ctx = AudioContext;

const ATTACK = 0.004;
const FLOOR = 0.0001;

const SAMPLE_VARIANTS: Partial<Record<Play['id'], readonly string[]>> = {
  deal: [
    'assets/audio/foley/sfx_card_slide_1.ogg',
    'assets/audio/foley/sfx_card_slide_2.ogg',
    'assets/audio/foley/sfx_card_slide_3.ogg',
  ],
  flip: [
    'assets/audio/foley/sfx_card_snap_1.ogg',
    'assets/audio/foley/sfx_card_snap_2.ogg',
    'assets/audio/foley/sfx_card_snap_3.ogg',
  ],
  chip: [
    'assets/audio/foley/sfx_chip_clack_1.ogg',
    'assets/audio/foley/sfx_chip_clack_2.ogg',
    'assets/audio/foley/sfx_chip_clack_3.ogg',
  ],
  win: ['assets/audio/sfx_win_chord.ogg'],
  bigHit: ['assets/audio/sfx_big_hit.ogg'],
};

const LOUNGE_MUSIC_PATH = 'assets/audio/music_lounge.ogg';
const LOUNGE_HOT_MUSIC_PATH = 'assets/audio/music_lounge_hot.ogg';
const MUSIC_MIX = 0.22;
const HOT_MUSIC_MIX = 0.20;
const VOICE_MIX = 0.65;
const VOICE_COOLDOWN_MS = 1200;

export class SfxPlayer {
  private ctx: Ctx | null = null;
  private noise: AudioBuffer | null = null;
  private readonly samples = new Map<Play['id'], AudioBuffer[]>();
  private readonly lastVariant = new Map<Play['id'], number>();
  private readonly voices = new Map<VoiceId, AudioBuffer>();
  private loadingSamples = false;
  private musicGain: GainNode | null = null;
  private hotMusicGain: GainNode | null = null;
  private musicStarted = false;
  private hotActive = false;
  private lastVoiceMs = 0;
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

  private async fetchBuffer(ctx: Ctx, url: string): Promise<AudioBuffer | null> {
    try {
      const r = await fetch(url);
      if (!r.ok) return null;
      const buf = await r.arrayBuffer();
      return await ctx.decodeAudioData(buf);
    } catch {
      return null;
    }
  }

  private preloadAudio(ctx: Ctx): void {
    if (this.loadingSamples || typeof fetch !== 'function') return;
    this.loadingSamples = true;

    // Multi-variation foley samples
    for (const [id, urls] of Object.entries(SAMPLE_VARIANTS) as [Play['id'], readonly string[]][]) {
      for (const url of urls) {
        void this.fetchBuffer(ctx, url).then((decoded) => {
          if (!decoded) return;
          const list = this.samples.get(id) ?? [];
          list.push(decoded);
          this.samples.set(id, list);
        });
      }
    }

    // Character voice barks
    for (const id of VOICE_IDS) {
      void this.fetchBuffer(ctx, `assets/audio/voices/voice_${id}.ogg`).then((decoded) => {
        if (decoded) this.voices.set(id, decoded);
      });
    }

    // Synchronized base + hot-streak lounge music loops
    void Promise.all([this.fetchBuffer(ctx, LOUNGE_MUSIC_PATH), this.fetchBuffer(ctx, LOUNGE_HOT_MUSIC_PATH)]).then(
      ([baseBuf, hotBuf]) => {
        if (!baseBuf || this.musicStarted) return;
        this.musicStarted = true;
        const t0 = ctx.currentTime + 0.05;

        const baseSrc = ctx.createBufferSource();
        baseSrc.buffer = baseBuf;
        baseSrc.loop = true;
        const baseGain = ctx.createGain();
        baseGain.gain.value = this.gain() * MUSIC_MIX;
        baseSrc.connect(baseGain);
        baseGain.connect(ctx.destination);
        baseSrc.start(t0);
        this.musicGain = baseGain;

        if (hotBuf) {
          const hotSrc = ctx.createBufferSource();
          hotSrc.buffer = hotBuf;
          hotSrc.loop = true;
          const hotGain = ctx.createGain();
          hotGain.gain.value = this.hotActive ? this.gain() * HOT_MUSIC_MIX : 0;
          hotSrc.connect(hotGain);
          hotGain.connect(ctx.destination);
          hotSrc.start(t0);
          this.hotMusicGain = hotGain;
        }
      },
    );
  }

  setHotStreak(active: boolean): void {
    this.hotActive = active;
    this.syncMusicGain();
  }

  private syncMusicGain(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const master = this.gain();
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(master * MUSIC_MIX, t, 0.12);
    }
    if (this.hotMusicGain) {
      this.hotMusicGain.gain.setTargetAtTime(this.hotActive ? master * HOT_MUSIC_MIX : 0, t, 0.35);
    }
  }

  playVoice(id: VoiceId): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const master = this.gain();
    if (master <= 0) return;
    const now = Date.now();
    if (now - this.lastVoiceMs < VOICE_COOLDOWN_MS) return;
    const buf = this.voices.get(id);
    if (!buf) return;
    this.lastVoiceMs = now;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = Math.min(1, VOICE_MIX * master);
    src.connect(g);
    g.connect(ctx.destination);
    src.start(ctx.currentTime);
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

  private pickSample(id: Play['id']): AudioBuffer | undefined {
    const list = this.samples.get(id);
    if (!list || list.length === 0) return undefined;
    if (list.length === 1) return list[0];
    const prev = this.lastVariant.get(id) ?? -1;
    let idx = Math.floor(this.rng() * list.length);
    if (idx === prev) idx = (idx + 1) % list.length;
    this.lastVariant.set(id, idx);
    return list[idx];
  }

  private play(ctx: Ctx, p: Play, master: number): void {
    const sample = this.pickSample(p.id);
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
  onVoice((id) => player.playVoice(id));
  onHotStreak((active) => player.setHotStreak(active));
  return player;
}
