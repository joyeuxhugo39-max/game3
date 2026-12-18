/**
 * AudioManager — son du jeu (WebAudio).
 *
 * Musique : générative, celle de Marée Morte (`mmBridge`, D17). Bruitages : synthétisés (ici et dans Marée Morte)
 * ou enregistrés (`SampleBank`, D19 : chargés à la demande, repli sur la synthèse).
 *
 * Bus : master → compresseur → sortie ; sfx, musique/ambiance, réverbération
 * (réponse impulsionnelle générée). Chaque rareté possède sa signature
 * sonore ; Légendaire et Mythique ont des séquences exclusives.
 */
import { Rarity } from '../config/gameConfig';
import { Rng } from '../core/rng';
import { MmAudio, type MmTheme } from './mmBridge';
import { SampleBank, type SampleOpts } from './SampleBank';

export interface AudioSettings {
  master: number;
  sfx: number;
  music: number;
  muted: boolean;
}

type Wave = OscillatorType;

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/**
 * Hasard propre à l'audio (bruit, désaccord, panoramique). Il ne puise jamais dans `Math.random` :
 * le limiteur de répétition (`ok`) suit l'horloge réelle de l'AudioContext, donc le nombre de sons joués
 * dépend de la charge de la machine ; s'ils consommaient `Math.random`, ils décaleraient la suite des
 * particules (image différente d'une exécution à l'autre, voir T3).
 */
const sndRng = new Rng(0x5a17d00d);
const rnd = (): number => sndRng.next();

/** Thème musical de chaque zone (Marée Morte) : nuit lente à l'accordéon, gigue au violon, nappe du marais, épopée. */
const ZONE_THEME: Record<number, MmTheme> = { 1: 'fete_nuit', 2: 'sea', 3: 'swamp', 4: 'epic', 5: 'trahison' };

export class AudioManager {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private noise!: AudioBuffer;
  private ambienceNodes: AudioNode[] = [];
  private ambienceTimer: number | null = null;
  private duck!: GainNode;
  settings: AudioSettings = { master: 0.8, sfx: 0.9, music: 0.5, muted: false };
  /** Atténue les sons secondaires (avance rapide d'animation). */
  quiet = false;
  private lastPlay = new Map<string, number>();
  /** Son de Marée Morte (musique générative, bruitages) ; null avant le premier geste du joueur. */
  mm: MmAudio | null = null;
  /** Sons enregistrés (`public/audio/`), chargés à la demande. */
  samples: SampleBank | null = null;
  private wantTheme: MmTheme = '';

  /** À appeler lors d'un geste utilisateur (politique d'autoplay). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'interactive' });
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.duck = ctx.createGain();
    this.duck.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.duck);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(3.2, 2.6);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.9;
    this.reverbSend.connect(this.reverb).connect(this.master);
    this.noise = this.makeNoise(2);
    this.mm = new MmAudio(ctx, this.sfxBus, this.musicBus, rnd);
    this.mm.setTheme(this.wantTheme);
    this.samples = new SampleBank(ctx, this.sfxBus, import.meta.env.BASE_URL + 'audio/');
    this.applySettings();
  }

  /** Thème musical de Marée Morte ('' = silence). Retenu s'il est demandé avant le premier geste du joueur. */
  music(theme: MmTheme, fade: number | null = null): void {
    this.wantTheme = theme;
    this.mm?.setTheme(theme, fade);
  }

  /** Bruitage synthétisé de Marée Morte (`SFX_NAMES`). */
  mmPlay(name: string, vol = 1, minGap = 0.03): void {
    if (!this.ok('mm:' + name, minGap)) return;
    this.mm?.play(name, vol);
  }

  /** Joue un son enregistré s'il est prêt ; sinon `fallback` (synthèse). Renvoie vrai si l'enregistrement a joué. */
  sample(file: string, o: SampleOpts = {}, fallback?: () => void): boolean {
    if (!this.ok()) return false;
    const node = this.samples?.play(file, o) ?? null;
    if (!node) fallback?.();
    return !!node;
  }

  applySettings(s?: Partial<AudioSettings>): void {
    if (s) this.settings = { ...this.settings, ...s };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const m = this.settings.muted ? 0 : this.settings.master;
    this.master.gain.setTargetAtTime(m, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.settings.music * 0.55, t, 0.2);
  }

  private makeNoise(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    return buf;
  }

  private makeImpulse(seconds: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (rnd() * 2 - 1) * Math.pow(1 - t, decay) * (i < 200 ? i / 200 : 1);
      }
    }
    return buf;
  }

  private get now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private ok(name?: string, minGap = 0.025): boolean {
    if (!this.ctx || this.settings.muted) return false;
    if (name) {
      const last = this.lastPlay.get(name) ?? -1;
      if (this.now - last < minGap) return false;
      this.lastPlay.set(name, this.now);
    }
    return true;
  }

  /** Oscillateur avec enveloppe ADSR simple. */
  private tone(opts: {
    type?: Wave;
    freq: number;
    freqEnd?: number;
    t?: number;
    attack?: number;
    dur: number;
    gain: number;
    detune?: number;
    reverb?: number;
    pan?: number;
    filter?: { type: BiquadFilterType; freq: number; q?: number; freqEnd?: number };
    curve?: 'exp' | 'lin';
  }): void {
    const ctx = this.ctx!;
    const t0 = this.now + (opts.t ?? 0);
    const o = ctx.createOscillator();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(opts.freq, t0);
    if (opts.freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(1, opts.freqEnd), t0 + opts.dur);
    if (opts.detune) o.detune.value = opts.detune;
    const g = ctx.createGain();
    const a = opts.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), t0 + a);
    if (opts.curve === 'lin') g.gain.linearRampToValueAtTime(0.0001, t0 + opts.dur);
    else g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
    let node: AudioNode = o;
    if (opts.filter) {
      const f = ctx.createBiquadFilter();
      f.type = opts.filter.type;
      f.frequency.setValueAtTime(opts.filter.freq, t0);
      if (opts.filter.freqEnd) f.frequency.exponentialRampToValueAtTime(opts.filter.freqEnd, t0 + opts.dur);
      f.Q.value = opts.filter.q ?? 0.7;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    let out: AudioNode = g;
    if (opts.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = opts.pan;
      g.connect(p);
      out = p;
    }
    out.connect(this.sfxBus);
    if (opts.reverb) {
      const s = ctx.createGain();
      s.gain.value = opts.reverb;
      out.connect(s).connect(this.reverbSend);
    }
    o.start(t0);
    o.stop(t0 + opts.dur + 0.05);
  }

  /** Bruit filtré avec enveloppe. */
  private noiseHit(opts: {
    t?: number;
    dur: number;
    gain: number;
    type?: BiquadFilterType;
    freq: number;
    freqEnd?: number;
    q?: number;
    attack?: number;
    reverb?: number;
    pan?: number;
  }): void {
    const ctx = this.ctx!;
    const t0 = this.now + (opts.t ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.frequency.setValueAtTime(opts.freq, t0);
    if (opts.freqEnd) f.frequency.exponentialRampToValueAtTime(opts.freqEnd, t0 + opts.dur);
    f.Q.value = opts.q ?? 1;
    const g = ctx.createGain();
    const a = opts.attack ?? 0.002;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
    src.connect(f).connect(g);
    let out: AudioNode = g;
    if (opts.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = opts.pan;
      g.connect(p);
      out = p;
    }
    out.connect(this.sfxBus);
    if (opts.reverb) {
      const s = ctx.createGain();
      s.gain.value = opts.reverb;
      out.connect(s).connect(this.reverbSend);
    }
    src.start(t0, rnd() * 1.5);
    src.stop(t0 + opts.dur + 0.05);
  }

  /** Cloche inharmonique (partiels de cloche). */
  private bell(freq: number, t = 0, gain = 0.2, dur = 2.2, reverb = 0.5, pan = 0): void {
    const partials = [
      [1, 1],
      [2.0, 0.45],
      [2.76, 0.32],
      [5.4, 0.16],
      [8.93, 0.08],
    ];
    for (const [m, a] of partials) {
      this.tone({ freq: freq * m, t, dur: dur / Math.sqrt(m), gain: gain * a, attack: 0.002, reverb, pan });
    }
  }

  /** Nappe de type chœur (scies désaccordées + filtre formant). */
  private pad(freqs: number[], t: number, dur: number, gain: number, attack = 0.4, bright = 1800): void {
    const ctx = this.ctx!;
    const t0 = this.now + t;
    for (const f of freqs) {
      for (const det of [-9, 0, 9]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det + (rnd() - 0.5) * 4;
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(bright * 0.4, t0);
        filt.frequency.linearRampToValueAtTime(bright, t0 + attack);
        filt.Q.value = 2;
        const formant = ctx.createBiquadFilter();
        formant.type = 'peaking';
        formant.frequency.value = 800;
        formant.gain.value = 6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(gain / freqs.length / 3, t0 + attack);
        g.gain.setValueAtTime(gain / freqs.length / 3, t0 + dur * 0.55);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(filt).connect(formant).connect(g);
        g.connect(this.sfxBus);
        const s = ctx.createGain();
        s.gain.value = 0.6;
        g.connect(s).connect(this.reverbSend);
        o.start(t0);
        o.stop(t0 + dur + 0.1);
      }
    }
  }

  private sub(t: number, gain: number, f0 = 70, f1 = 32, dur = 0.9): void {
    this.tone({ type: 'sine', freq: f0, freqEnd: f1, t, dur, gain, attack: 0.004 });
  }

  /** Coupe brièvement la musique (silence dramatique). */
  duckMusic(amount: number, duration: number): void {
    if (!this.ctx) return;
    const t = this.now;
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setTargetAtTime(1 - amount, t, 0.08);
    this.duck.gain.setTargetAtTime(1, t + duration, 0.8);
  }

  // =========================================================================
  // UI
  // =========================================================================

  /** Clic d'interface : petit coup sur du bois sec (corps creux + attaque fine), au thème de la taverne. */
  uiClick(): void {
    if (!this.ok('ui', 0.03)) return;
    const v = rnd();
    // attaque : bois frappé, bruit bref et serré
    this.noiseHit({ dur: 0.025, gain: 0.11, freq: 1900 + v * 400, q: 3.5 });
    // corps : planche creuse qui résonne une fraction de seconde
    this.tone({ freq: 240 + v * 30, freqEnd: 190, dur: 0.07, gain: 0.07, type: 'sine' });
    this.tone({ freq: 610 + v * 60, freqEnd: 520, dur: 0.04, gain: 0.025, type: 'triangle', filter: { type: 'lowpass', freq: 1400 } });
  }

  uiHover(): void {
    if (!this.ok('hover', 0.05)) return;
    this.tone({ freq: 1400, dur: 0.03, gain: 0.015, type: 'sine' });
  }

  /** Ouverture d'un panneau : parchemin qu'on déroule (froissements irréguliers) et cadre de bois posé. */
  uiOpenPanel(): void {
    if (!this.ok('panel', 0.1)) return;
    // froissements : 5 éclats de bruit aigu, espacés irrégulièrement, de plus en plus doux
    let t = 0;
    for (let i = 0; i < 5; i++) {
      this.noiseHit({ t, dur: 0.04 + rnd() * 0.04, gain: 0.05 * (1 - i * 0.15), type: 'highpass', freq: 2600 + rnd() * 2400, q: 0.6, pan: (rnd() - 0.5) * 0.4 });
      t += 0.025 + rnd() * 0.035;
    }
    // souffle du papier qui glisse
    this.noiseHit({ dur: 0.22, gain: 0.03, type: 'bandpass', freq: 1800, freqEnd: 4200, q: 0.7, attack: 0.04 });
    // le bois du cadre qui se pose
    this.tone({ freq: 150, freqEnd: 110, t: 0.02, dur: 0.12, gain: 0.05, type: 'sine' });
  }

  uiError(): void {
    if (!this.ok('err', 0.1)) return;
    this.tone({ freq: 180, dur: 0.16, gain: 0.08, type: 'square', filter: { type: 'lowpass', freq: 700 } });
    this.tone({ freq: 140, t: 0.09, dur: 0.18, gain: 0.08, type: 'square', filter: { type: 'lowpass', freq: 700 } });
  }

  notify(): void {
    if (!this.ok('notify', 0.2)) return;
    this.bell(NOTE(81), 0, 0.06, 1.2, 0.4);
    this.bell(NOTE(88), 0.09, 0.05, 1.4, 0.4);
  }

  // =========================================================================
  // COFFRE
  // =========================================================================

  /** Réaction immédiate au clic : coup sourd dans le bois + cliquetis métallique. */
  chestTap(): void {
    if (!this.ok('tap', 0.05)) return;
    this.tone({ freq: 140, freqEnd: 60, dur: 0.18, gain: 0.5, type: 'sine' });
    this.noiseHit({ dur: 0.09, gain: 0.35, freq: 420, q: 1.4 });
    this.noiseHit({ dur: 0.05, gain: 0.12, freq: 3800, q: 3, t: 0.01 });
  }

  /** Atterrissage (rebond, nouveau coffre). */
  thud(strength = 1): void {
    if (!this.ok('thud', 0.05)) return;
    this.sub(0, 0.55 * strength, 95, 38, 0.35);
    this.noiseHit({ dur: 0.22, gain: 0.3 * strength, type: 'lowpass', freq: 500, freqEnd: 120 });
    this.noiseHit({ dur: 0.06, gain: 0.12 * strength, freq: 2400, q: 2, t: 0.005 });
  }

  /** Cliquetis du coffre qui tremble (bois + ferrures). */
  rattle(intensity: number): void {
    if (this.quiet || !this.ok('rattle', 0.045)) return;
    const pan = (rnd() - 0.5) * 0.4;
    if (rnd() < 0.55) {
      this.noiseHit({ dur: 0.05, gain: 0.08 + intensity * 0.14, freq: 300 + rnd() * 300, q: 2.5, pan });
    } else {
      const f = 1800 + rnd() * 2600;
      this.tone({ freq: f, dur: 0.06, gain: 0.02 + intensity * 0.04, type: 'triangle', pan });
      this.tone({ freq: f * 1.47, dur: 0.04, gain: 0.015 + intensity * 0.02, type: 'sine', pan });
    }
  }

  /** Montée de tension (bruit + oscillateur qui monte). */
  riser(duration: number, intensity = 1): void {
    if (!this.ok('riser', 0.2)) return;
    const ctx = this.ctx!;
    const t0 = this.now;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(300, t0);
    f.frequency.exponentialRampToValueAtTime(5000, t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.16 * intensity, t0 + duration * 0.95);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration + 0.06);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t0);
    src.stop(t0 + duration + 0.1);
    this.tone({ type: 'sawtooth', freq: 110, freqEnd: 440, dur: duration, gain: 0.035 * intensity, attack: duration * 0.8, filter: { type: 'lowpass', freq: 400, freqEnd: 3000 } });
  }

  /** Palier d'escalade de rareté : note qui monte. */
  escalate(step: number): void {
    if (!this.ok('esc', 0.1)) return;
    const notes = [64, 68, 71, 76, 80, 83];
    const n = NOTE(notes[Math.min(step, notes.length - 1)]);
    this.bell(n, 0, 0.14, 1.6, 0.7);
    this.tone({ freq: n / 2, dur: 0.6, gain: 0.06, type: 'triangle', reverb: 0.5 });
    this.noiseHit({ dur: 0.35, gain: 0.08, freq: 2000, freqEnd: 8000, q: 1, attack: 0.08, reverb: 0.4 });
    this.sub(0, 0.18 + step * 0.04, 80, 45, 0.4);
  }

  /** Bris du cadenas : clank métallique inharmonique. */
  lockBreak(): void {
    if (!this.ok('lock', 0.1)) return;
    this.noiseHit({ dur: 0.05, gain: 0.4, freq: 5000, q: 1.5 });
    for (const [f, a, d] of [
      [523, 0.12, 0.5],
      [1397, 0.08, 0.35],
      [2637, 0.05, 0.25],
      [3911, 0.04, 0.2],
    ]) {
      this.tone({ freq: f, dur: d, gain: a, type: 'triangle', reverb: 0.3 });
    }
    this.tone({ freq: 160, freqEnd: 70, dur: 0.2, gain: 0.3 });
  }

  /** Grincement du couvercle (frottement bois). */
  creak(duration = 0.55): void {
    if (this.quiet || !this.ok('creak', 0.2)) return;
    const ctx = this.ctx!;
    const t0 = this.now;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(38, t0);
    o.frequency.linearRampToValueAtTime(62, t0 + duration * 0.5);
    o.frequency.linearRampToValueAtTime(44, t0 + duration);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 23;
    const lg = ctx.createGain();
    lg.gain.value = 9;
    lfo.connect(lg).connect(o.frequency);
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.value = 900;
    f1.Q.value = 6;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = 2100;
    f2.Q.value = 8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.05);
    g.gain.setValueAtTime(0.45, t0 + duration * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    o.connect(f1).connect(g);
    o.connect(f2).connect(g);
    g.connect(this.sfxBus);
    o.start(t0);
    lfo.start(t0);
    o.stop(t0 + duration + 0.05);
    lfo.stop(t0 + duration + 0.05);
  }

  whoosh(duration = 0.5, gain = 0.2, up = true): void {
    if (!this.ok('whoosh', 0.05)) return;
    this.noiseHit({ dur: duration, gain, freq: up ? 400 : 3000, freqEnd: up ? 3200 : 300, q: 1.2, attack: duration * 0.4, reverb: 0.3 });
  }

  /** Explosion lumineuse à l'ouverture. */
  burst(rarity: Rarity): void {
    if (!this.ok('burst', 0.1)) return;
    const k = 0.6 + rarity * 0.18;
    this.sub(0, 0.5 * k, 110, 30, 0.8 + rarity * 0.2);
    this.noiseHit({ dur: 0.9 + rarity * 0.2, gain: 0.22 * k, type: 'lowpass', freq: 3000, freqEnd: 200, reverb: 0.5 });
    this.noiseHit({ dur: 0.4, gain: 0.12 * k, freq: 6000, freqEnd: 9000, q: 0.8, reverb: 0.8 });
  }

  /** Signature sonore de la rareté à la révélation de l'objet. */
  reveal(rarity: Rarity): void {
    if (!this.ok('reveal', 0.1)) return;
    switch (rarity) {
      case Rarity.Common:
        this.bell(NOTE(76), 0, 0.08, 1.0, 0.35);
        break;
      case Rarity.Uncommon:
        this.bell(NOTE(76), 0, 0.09, 1.4, 0.5);
        this.bell(NOTE(80), 0.08, 0.08, 1.6, 0.5);
        this.noiseHit({ dur: 0.8, gain: 0.04, freq: 7000, q: 2, attack: 0.1, reverb: 0.6 });
        break;
      case Rarity.Rare:
        [71, 76, 80, 83].forEach((n, i) => this.bell(NOTE(n), i * 0.07, 0.09, 2.0, 0.7, (i - 1.5) * 0.3));
        this.pad([NOTE(52), NOTE(59), NOTE(64)], 0, 2.2, 0.08, 0.15, 1600);
        break;
      case Rarity.Epic:
        this.pad([NOTE(49), NOTE(56), NOTE(61), NOTE(64), NOTE(68)], 0, 3.4, 0.16, 0.08, 2600);
        [73, 76, 80, 85, 88].forEach((n, i) => this.bell(NOTE(n), 0.05 + i * 0.06, 0.08, 2.6, 0.9, (i - 2) * 0.3));
        this.sub(0, 0.4, 70, 35, 1.4);
        break;
      case Rarity.Legendary:
        this.legendaryFanfare();
        break;
      case Rarity.Mythic:
        this.mythicChord();
        break;
    }
  }

  /** Fanfare exclusive du Légendaire : cuivres, timbales, chœur, cloches. */
  private legendaryFanfare(): void {
    const brass = (n: number[], t: number, dur: number, gain: number) => {
      for (const note of n) {
        for (const det of [-6, 6]) {
          this.tone({ type: 'sawtooth', freq: NOTE(note), t, dur, gain, attack: 0.05, detune: det, filter: { type: 'lowpass', freq: 900, freqEnd: 3200, q: 1.5 }, reverb: 0.6, curve: 'lin' });
        }
      }
    };
    // timbales
    for (let i = 0; i < 6; i++) this.sub(i * 0.045, 0.2, 90, 60, 0.25);
    this.sub(0.28, 0.6, 100, 40, 1.2);
    brass([50, 57, 62], 0.0, 0.5, 0.05);
    brass([50, 57, 62, 66], 0.28, 2.8, 0.05);
    this.pad([NOTE(62), NOTE(66), NOTE(69), NOTE(74)], 0.28, 4.0, 0.2, 0.2, 3000);
    [74, 78, 81, 86, 90].forEach((n, i) => this.bell(NOTE(n), 0.3 + i * 0.08, 0.1, 3.0, 1, (i - 2) * 0.35));
    this.noiseHit({ t: 0.28, dur: 2.5, gain: 0.08, freq: 8000, q: 0.7, attack: 0.02, reverb: 1 });
  }

  /** Accord mythique : lydien augmenté, scintillement désaccordé, infra-basse. */
  private mythicChord(): void {
    this.sub(0, 0.8, 80, 24, 3);
    this.noiseHit({ dur: 3.5, gain: 0.25, type: 'lowpass', freq: 5000, freqEnd: 150, reverb: 1 });
    this.pad([NOTE(38), NOTE(45), NOTE(50), NOTE(54), NOTE(58), NOTE(61)], 0, 6, 0.28, 0.05, 4200);
    [86, 90, 93, 97, 98, 102].forEach((n, i) => this.bell(NOTE(n), 0.1 + i * 0.11, 0.07, 4.5, 1.2, Math.sin(i) * 0.6));
    for (let i = 0; i < 3; i++) this.tone({ type: 'sine', freq: NOTE(74 + i * 7), t: 0.2, dur: 5, gain: 0.03, detune: (i - 1) * 12, attack: 1.5, reverb: 1 });
  }

  /** Battement de cœur (séquence mythique). */
  heartbeat(): void {
    if (!this.ok()) return;
    this.sub(0, 0.75, 70, 35, 0.22);
    this.sub(0.2, 0.55, 65, 32, 0.28);
  }

  /** Implosion inversée (aspiration). */
  reverseSwell(duration: number): void {
    if (!this.ok()) return;
    const ctx = this.ctx!;
    const t0 = this.now;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(200, t0);
    f.frequency.exponentialRampToValueAtTime(9000, t0 + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.35, t0 + duration);
    g.gain.linearRampToValueAtTime(0.0001, t0 + duration + 0.03);
    src.connect(f).connect(g).connect(this.sfxBus);
    const s = ctx.createGain();
    s.gain.value = 0.5;
    g.connect(s).connect(this.reverbSend);
    src.start(t0);
    src.stop(t0 + duration + 0.1);
    this.tone({ type: 'sawtooth', freq: 55, freqEnd: 220, dur: duration, gain: 0.08, attack: duration * 0.9, filter: { type: 'lowpass', freq: 200, freqEnd: 2000 } });
  }

  /** Torches qui s'éteignent (souffle). */
  extinguish(): void {
    if (!this.ok('ext', 0.3)) return;
    this.noiseHit({ dur: 0.7, gain: 0.25, freq: 1200, freqEnd: 300, q: 0.6, attack: 0.03, reverb: 0.6 });
  }

  /** Pièces d'or : doublons qui tintent (partiels inharmoniques du métal) puis bourse de cuir qui se pose. */
  coins(n = 4): void {
    if (this.quiet || !this.ok('coins', 0.08)) return;
    let t = 0;
    for (let i = 0; i < n; i++) {
      t += 0.035 + rnd() * 0.035;
      const f = 2400 + rnd() * 1600;
      const pan = (rnd() - 0.5) * 0.6;
      this.tone({ freq: f, t, dur: 0.14, gain: 0.035, type: 'triangle', pan });
      this.tone({ freq: f * 2.76, t, dur: 0.07, gain: 0.014, type: 'sine', pan });
      this.tone({ freq: f * 5.4, t, dur: 0.035, gain: 0.007, type: 'sine', pan });
    }
    // la bourse : bruit sourd, à la fin de la cascade
    this.noiseHit({ t: t + 0.02, dur: 0.09, gain: 0.06, type: 'lowpass', freq: 500, q: 0.8 });
  }

  /** Absorption d'un objet dans l'inventaire. */
  absorb(): void {
    if (!this.ok('absorb', 0.1)) return;
    this.tone({ freq: 500, freqEnd: 1500, dur: 0.25, gain: 0.06, type: 'sine', reverb: 0.3 });
    this.noiseHit({ dur: 0.25, gain: 0.05, freq: 1000, freqEnd: 5000, q: 1.5, attack: 0.1 });
  }

  /** Recyclage : désintégration. */
  salvage(): void {
    if (!this.ok('salvage', 0.1)) return;
    this.noiseHit({ dur: 0.5, gain: 0.18, freq: 3000, freqEnd: 600, q: 1, reverb: 0.3 });
    this.tone({ freq: 300, freqEnd: 90, dur: 0.4, gain: 0.12, type: 'triangle' });
  }

  // =========================================================================
  // FORGE
  // =========================================================================

  anvil(power = 1): void {
    if (!this.ok('anvil', 0.05)) return;
    this.noiseHit({ dur: 0.04, gain: 0.5 * power, freq: 4500, q: 1 });
    for (const [f, a, d] of [
      [880, 0.14, 0.9],
      [2210, 0.09, 0.6],
      [3450, 0.06, 0.4],
      [5100, 0.04, 0.25],
    ]) {
      this.tone({ freq: f * (0.98 + rnd() * 0.04), dur: d, gain: a * power, type: 'sine', reverb: 0.5 });
    }
    this.sub(0, 0.3 * power, 120, 50, 0.25);
  }

  upgradeSuccess(level: number): void {
    if (!this.ok()) return;
    const base = 64 + Math.min(level, 10);
    [0, 4, 7, 12].forEach((n, i) => this.bell(NOTE(base + n), i * 0.07, 0.11, 2.2, 0.8));
    this.pad([NOTE(base - 12), NOTE(base - 5), NOTE(base)], 0, 2, 0.1, 0.1, 2200);
  }

  /** Sceau brisé : craquement de cire puis carillon montant (identification, lot 2.4). */
  identify(rarity: Rarity): void {
    if (!this.ok('identify', 0.1)) return;
    this.noiseHit({ dur: 0.08, gain: 0.35, freq: 2600, q: 1.2 });
    this.noiseHit({ dur: 0.25, gain: 0.12, freq: 1200, freqEnd: 400, q: 0.7, reverb: 0.3 });
    const base = 67 + rarity;
    [0, 7, 12, 16].forEach((n, i) => this.bell(NOTE(base + n), 0.12 + i * 0.06, 0.09, 1.8, 0.7));
  }

  /** Gemme sertie : clic métallique et tintement cristallin. */
  gemSocket(): void {
    if (!this.ok('gem', 0.08)) return;
    this.noiseHit({ dur: 0.03, gain: 0.3, freq: 5200, q: 2 });
    this.bell(NOTE(88), 0.03, 0.08, 1.4, 0.6);
    this.bell(NOTE(95), 0.09, 0.05, 1.2, 0.6);
  }

  /** Transmutation : trois coups d'enclume rapprochés puis accord. */
  transmute(): void {
    if (!this.ok('transmute', 0.2)) return;
    for (let i = 0; i < 3; i++) setTimeout(() => this.anvil(0.55 + i * 0.2), i * 140);
    this.pad([NOTE(55), NOTE(62), NOTE(67)], 0.45, 1.6, 0.09, 0.1, 1800);
  }

  upgradeFail(downgrade: boolean): void {
    if (!this.ok()) return;
    this.tone({ type: 'sawtooth', freq: 220, freqEnd: 70, dur: 0.9, gain: 0.12, filter: { type: 'lowpass', freq: 900, freqEnd: 200 } });
    this.noiseHit({ dur: 0.7, gain: 0.2, freq: 800, freqEnd: 120, q: 0.8, reverb: 0.4 });
    if (downgrade) this.lockBreak();
  }

  levelUp(): void {
    if (!this.ok('lvl', 0.5)) return;
    [62, 66, 69, 74, 78].forEach((n, i) => this.bell(NOTE(n), i * 0.09, 0.1, 2.4, 0.9));
    this.pad([NOTE(50), NOTE(57), NOTE(62), NOTE(66)], 0.1, 2.8, 0.14, 0.15, 2400);
    this.sub(0, 0.35, 90, 40, 0.8);
  }

  unlock2(): void {
    if (!this.ok('unl', 0.4)) return;
    [69, 76, 81].forEach((n, i) => this.bell(NOTE(n), i * 0.12, 0.09, 2.5, 1));
    this.noiseHit({ dur: 1.4, gain: 0.05, freq: 6000, q: 1, attack: 0.3, reverb: 1 });
  }

  // =========================================================================
  // COMBAT
  // =========================================================================

  swing(): void {
    if (this.quiet || !this.ok('swing', 0.05)) return;
    this.noiseHit({ dur: 0.14, gain: 0.07, freq: 900, freqEnd: 2600, q: 1.4, attack: 0.04 });
  }

  hit(crit: boolean, element = 'physical'): void {
    if (!this.ok('hit', 0.03)) return;
    const g = crit ? 1.4 : 1;
    this.noiseHit({ dur: 0.08, gain: 0.22 * g, freq: crit ? 2400 : 1600, q: 1.2 });
    this.tone({ freq: crit ? 180 : 140, freqEnd: 60, dur: 0.12, gain: 0.25 * g });
    if (element === 'fire') this.noiseHit({ dur: 0.3, gain: 0.08, type: 'lowpass', freq: 2500, freqEnd: 500 });
    if (element === 'frost') this.tone({ freq: 2600, freqEnd: 1800, dur: 0.18, gain: 0.04, type: 'triangle' });
    if (element === 'poison') this.noiseHit({ dur: 0.2, gain: 0.06, freq: 500, q: 4 });
    if (element === 'void') this.tone({ freq: 90, freqEnd: 180, dur: 0.25, gain: 0.1, type: 'sawtooth', filter: { type: 'lowpass', freq: 800 } });
    if (crit) this.tone({ freq: 3200, dur: 0.15, gain: 0.04, type: 'triangle', reverb: 0.3 });
  }

  playerHurt(): void {
    if (!this.ok('hurt', 0.08)) return;
    this.tone({ type: 'square', freq: 120, freqEnd: 70, dur: 0.18, gain: 0.12, filter: { type: 'lowpass', freq: 900 } });
    this.noiseHit({ dur: 0.12, gain: 0.18, type: 'lowpass', freq: 1400 });
  }

  parry(perfect: boolean): void {
    if (!this.ok('parry', 0.05)) return;
    this.anvil(perfect ? 1.1 : 0.6);
    if (perfect) [83, 88].forEach((n, i) => this.bell(NOTE(n), i * 0.05, 0.08, 1.2, 0.6));
  }

  telegraph(): void {
    if (!this.ok('tele', 0.2)) return;
    this.tone({ type: 'sawtooth', freq: 70, freqEnd: 140, dur: 0.6, gain: 0.07, attack: 0.3, filter: { type: 'lowpass', freq: 500 } });
  }

  enemyDie(big = false): void {
    if (!this.ok('die', 0.05)) return;
    this.noiseHit({ dur: big ? 1.2 : 0.5, gain: big ? 0.3 : 0.16, type: 'lowpass', freq: 1800, freqEnd: 150, reverb: 0.5 });
    this.tone({ freq: big ? 90 : 160, freqEnd: 40, dur: big ? 1 : 0.4, gain: 0.3 });
  }

  skill(): void {
    if (!this.ok('skill', 0.05)) return;
    this.whoosh(0.3, 0.14);
    this.tone({ freq: 300, freqEnd: 900, dur: 0.2, gain: 0.05, type: 'triangle' });
  }

  heal(): void {
    if (!this.ok('heal', 0.2)) return;
    [72, 76, 79].forEach((n, i) => this.bell(NOTE(n), i * 0.06, 0.06, 1.2, 0.6));
  }

  victory(): void {
    if (!this.ok('victory', 1)) return;
    this.legendaryFanfare();
  }

  defeat(): void {
    if (!this.ok('defeat', 1)) return;
    this.pad([NOTE(38), NOTE(41), NOTE(45)], 0, 3.5, 0.18, 0.3, 900);
    this.sub(0, 0.5, 60, 28, 2.5);
  }

  // =========================================================================
  // AMBIANCE
  // =========================================================================

  /** Musique d'un lieu : thème de Marée Morte (le détail par zone arrive aux lots 1, 4 et 6). */
  startAmbience(mood: 'hall' | 'dungeon' | 'abyss' = 'hall'): void {
    this.stopAmbience();
    this.mm?.rain(0);
    this.music(mood === 'hall' ? 'day' : mood === 'abyss' ? 'epic' : 'naval');
    if (mood === 'hall') this.cellarTick(2);
  }

  /** Bruits de la cave de La Sirène Borgne : gouttes, poutres qui craquent, la taverne au-dessus (pas, rires). */
  private cellarTick(delay: number): void {
    this.ambienceTimer = window.setTimeout(() => {
      if (this.ctx && !this.quiet) {
        const k = rnd();
        const pan = (rnd() - 0.5) * 1.4;
        if (k < 0.45) {
          // goutte d'eau qui tombe dans une flaque
          const f = 1400 + rnd() * 900;
          this.tone({ freq: f, freqEnd: f * 0.45, dur: 0.07, gain: 0.035, reverb: 0.5, pan });
          if (rnd() < 0.5) this.tone({ t: 0.09, freq: f * 1.2, freqEnd: f * 0.6, dur: 0.05, gain: 0.015, reverb: 0.5, pan });
        } else if (k < 0.7) this.mmPlay('creak', 0.18, 1);
        else if (k < 0.88) this.mmPlay('step', 0.12, 1);
        else this.mmPlay('laugh', 0.08, 1);
      }
      this.cellarTick(3 + rnd() * 6);
    }, delay * 1000);
  }

  /**
   * Tempête de l'écran titre : pluie (Marée Morte), houle et vent synthétisés (bruit filtré, respiration lente).
   * Ajoutée aux nœuds d'ambiance : `stopAmbience()` / `startAmbience()` l'arrêtent.
   */
  storm(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.mm?.rain(0.9);
    this.noiseLayer('lowpass', 380, 0.7, 0.16, 0.11, 0.12); // houle : vagues qui roulent
    this.noiseLayer('bandpass', 900, 0.6, 0.035, 0.07, 0.03); // vent dans le gréement
  }

  /** Nappe de bruit filtré qui respire (vent, houle, eau, grondement) ; arrêtée par `stopAmbience()`. */
  private noiseLayer(type: BiquadFilterType, f: number, q: number, gain: number, lfoHz: number, depth: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bq = ctx.createBiquadFilter();
    bq.type = type;
    bq.frequency.value = f;
    bq.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = lfoHz;
    const lg = ctx.createGain();
    lg.gain.value = depth;
    lfo.connect(lg).connect(g.gain);
    src.connect(bq).connect(g).connect(this.sfxBus);
    src.start();
    lfo.start();
    this.ambienceNodes.push(src, lfo, bq, g, lg);
  }

  /**
   * Ambiance d'une zone de donjon (lot 4.1) : thème de Marée Morte et bruits synthétisés (aucun fichier : la
   * source CC0 prévue n'est pas joignable depuis l'atelier, la synthèse sert de son définitif en attendant).
   * 1 cimetière : vent, cloche lointaine ; 2 mangrove : eau, insectes, grenouilles ; 3 marais : pluie, corbeaux ;
   * 4 volcan : grondements, lave qui bouillonne, craquements ; 5 Ys : grondement sous-marin, bulles, cloches noyées.
   */
  zoneAmbience(act: number): void {
    this.stopAmbience();
    this.mm?.rain(act === 3 ? 0.45 : 0);
    this.music(ZONE_THEME[act] ?? 'naval');
    if (!this.ctx) return;
    if (act === 1) this.noiseLayer('bandpass', 520, 0.9, 0.05, 0.05, 0.04);
    else if (act === 2) this.noiseLayer('lowpass', 300, 0.8, 0.07, 0.17, 0.05);
    else if (act === 3) this.noiseLayer('bandpass', 700, 0.7, 0.025, 0.06, 0.02);
    else if (act === 4) {
      this.noiseLayer('lowpass', 110, 0.5, 0.14, 0.08, 0.08);
      this.noiseLayer('bandpass', 260, 1.4, 0.03, 0.31, 0.025); // la lave qui roule
    } else {
      this.noiseLayer('lowpass', 180, 0.6, 0.09, 0.05, 0.05); // la masse d'eau
      this.noiseLayer('bandpass', 900, 2.2, 0.012, 0.11, 0.01); // remous lointains
    }
    this.zoneTick(act, 2 + rnd() * 3);
  }

  /** Gardien : thème de combat ; sinon retour à celui de la zone. */
  bossMusic(on: boolean, act: number): void {
    this.music(on ? (act === 4 ? 'epic' : act === 5 ? 'silas_boss' : 'boss') : (ZONE_THEME[act] ?? 'naval'));
  }

  private zoneTick(act: number, delay: number): void {
    this.ambienceTimer = window.setTimeout(() => {
      if (this.ctx && !this.quiet) {
        const pan = (rnd() - 0.5) * 1.6;
        const k = rnd();
        if (act === 1) {
          if (k < 0.35) this.bell(196, 0, 0.03, 4.5, 1, pan); // cloche lointaine de l'église
          else if (k < 0.7) this.mmPlay('creak', 0.12, 1);
          else this.tone({ type: 'sine', freq: 300 + rnd() * 80, freqEnd: 220, dur: 1.4, attack: 0.5, gain: 0.012, reverb: 0.8, pan }); // gémissement du vent
        } else if (act === 2) {
          if (k < 0.5) this.insects(pan);
          else if (k < 0.8) this.frog(pan);
          else this.mmPlay('splash', 0.12, 1);
        } else if (act === 3) {
          if (k < 0.55) this.crow(pan);
          else if (k < 0.8) this.mmPlay('creak', 0.14, 1); // la corde d'un gibet
          else this.mm?.thunder(0.1);
        } else if (act === 4) {
          if (k < 0.4) this.mmPlay('rumble', 0.25, 1);
          else if (k < 0.8) this.lavaBloop(pan);
          else this.mmPlay('crack', 0.12, 1);
        } else if (k < 0.5) this.bubbles(pan);
        else if (k < 0.8) this.bell(98 + Math.floor(rnd() * 3) * 12, 0, 0.035, 6, 1, pan); // cloche noyée
        else this.tone({ type: 'sine', freq: 70, freqEnd: 52, dur: 3, attack: 1, gain: 0.03, reverb: 1, pan }); // la ville craque
      }
      this.zoneTick(act, act === 2 || act >= 4 ? 2 + rnd() * 4 : 5 + rnd() * 9);
    }, delay * 1000);
  }

  /** Lave : grosses bulles graves qui crèvent (sinus qui monte, puis souffle bref). */
  private lavaBloop(pan: number): void {
    const n = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const t = i * (0.18 + rnd() * 0.2);
      const f = 70 + rnd() * 50;
      this.tone({ type: 'sine', t, freq: f, freqEnd: f * 2.1, dur: 0.16, attack: 0.02, gain: 0.05, filter: { type: 'lowpass', freq: 500 }, reverb: 0.3, pan });
      this.tone({ type: 'triangle', t: t + 0.14, freq: 180, freqEnd: 90, dur: 0.08, gain: 0.015, reverb: 0.3, pan });
    }
  }

  /** Bulles qui remontent : petits sinus montants, de plus en plus aigus. */
  private bubbles(pan: number): void {
    const n = 4 + Math.floor(rnd() * 6);
    for (let i = 0; i < n; i++) {
      const f = 420 + rnd() * 500 + i * 40;
      this.tone({ type: 'sine', t: i * (0.07 + rnd() * 0.08), freq: f, freqEnd: f * 1.8, dur: 0.06, gain: 0.012, filter: { type: 'lowpass', freq: 2200 }, reverb: 0.7, pan });
    }
  }

  /** Stridulations : rafale de clics aigus. */
  private insects(pan: number): void {
    const f = 4200 + rnd() * 1400;
    const n = 6 + Math.floor(rnd() * 8);
    for (let i = 0; i < n; i++) this.tone({ type: 'square', t: i * 0.055, freq: f, dur: 0.025, gain: 0.004, filter: { type: 'bandpass', freq: f, q: 4 }, pan });
  }

  /** Grenouille : deux coassements graves qui glissent. */
  private frog(pan: number): void {
    for (const t of [0, 0.22]) this.tone({ type: 'sawtooth', t, freq: 150 + rnd() * 30, freqEnd: 110, dur: 0.14, gain: 0.02, filter: { type: 'lowpass', freq: 700 }, reverb: 0.4, pan });
  }

  /** Corbeau : croassements rauques (scie filtrée qui retombe). */
  private crow(pan: number): void {
    const n = 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const f = 620 + rnd() * 120;
      this.tone({ type: 'sawtooth', t: i * 0.32, freq: f, freqEnd: f * 0.7, dur: 0.22, gain: 0.018, filter: { type: 'bandpass', freq: 1100, q: 2.5 }, reverb: 0.6, pan });
    }
  }

  /** Coup de tonnerre (Marée Morte), `near` 0..1. */
  thunder(near: number): void {
    if (this.quiet) return;
    this.mm?.thunder(near);
  }

  stopAmbience(): void {
    if (this.ambienceTimer !== null) clearTimeout(this.ambienceTimer);
    this.ambienceTimer = null;
    for (const n of this.ambienceNodes) {
      try {
        if (n instanceof AudioScheduledSourceNode) n.stop();
        n.disconnect();
      } catch {
        /* déjà arrêté */
      }
    }
    this.ambienceNodes = [];
  }
}

export const audio = new AudioManager();
