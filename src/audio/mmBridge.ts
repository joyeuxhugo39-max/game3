/**
 * Relie le son de Marée Morte (copié tel quel dans `mm/`, D13) au bus audio du jeu.
 *
 * - La musique générative (`Composer`) et les bruitages (`Sfx`) jouent dans l'AudioContext du jeu,
 *   sur ses bus musique et effets : volumes et sourdine du jeu s'appliquent.
 * - Hasard : les copies appellent `Math.random`. En test, `Math.random` est un générateur à graine partagé
 *   avec les particules ; un son joué au rythme de l'horloge réelle décalerait leur suite (leçon T3).
 *   Chaque appel au code de Marée Morte passe donc par `withRng`, qui lui prête le générateur de l'audio.
 */
import { Sfx } from './mm/client/audio.js';
import { Composer } from './mm/client/music.js';

/** Exécute `fn` avec `Math.random` remplacé par `rng`, puis rend la fonction d'origine (même si `fn` lève). */
export function withRng<T>(rng: () => number, fn: () => T): T {
  const saved = Math.random;
  Math.random = rng;
  try {
    return fn();
  } finally {
    Math.random = saved;
  }
}

/** Thèmes de la musique de Marée Morte utilisés par le jeu ('' = silence). */
export type MmTheme = '' | 'sea' | 'naval' | 'epic' | 'boss' | 'day' | 'fete' | 'cite' | 'night' | 'swamp' | 'fete_nuit' | 'trahison' | 'silas_boss';

export class MmAudio {
  private sfx: Sfx;
  private composer: Composer;
  private timer: number | null = null;
  readonly sfxIn: GainNode;
  readonly musicIn: GainNode;

  constructor(
    ctx: AudioContext,
    sfxDest: AudioNode,
    musicDest: AudioNode,
    private rng: () => number,
  ) {
    this.sfx = withRng(rng, () => new Sfx());
    this.sfxIn = ctx.createGain();
    this.sfxIn.connect(sfxDest);
    this.musicIn = ctx.createGain();
    this.musicIn.connect(musicDest);
    // On n'appelle pas `Sfx.init()` (qui créerait son propre AudioContext) : on lui prête le nôtre.
    const s = this.sfx;
    s.ctx = ctx;
    s.muted = false; // la sourdine est celle du jeu (son bus maître), pas celle enregistrée par Marée Morte
    s.sfxBus = this.sfxIn;
    s.master = this.sfxIn;
    s.musicBus = this.musicIn;
    const n = ctx.sampleRate * 2;
    s.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = s.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = rng() * 2 - 1;
    this.composer = withRng(rng, () => new Composer(s));
    this.composer.want = '';
    this.timer = window.setInterval(() => withRng(this.rng, () => this.composer.tick()), 90);
  }

  /** Change de thème (fondu en secondes ; null = fondu par défaut du thème). */
  setTheme(theme: MmTheme, fade: number | null = null): void {
    if (this.composer.want === theme && fade == null) return;
    this.composer.want = theme;
    if (fade != null) this.composer.fadeOut = fade;
  }

  get theme(): string {
    return this.composer.want;
  }

  play(name: string, vol = 1): void {
    withRng(this.rng, () => this.sfx.play(name, vol));
  }

  rain(level: number): void {
    withRng(this.rng, () => this.sfx.rain(level));
  }

  thunder(near = 0.5): void {
    withRng(this.rng, () => this.sfx.thunder(near));
  }

  dispose(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.composer.want = '';
    this.sfxIn.disconnect();
    this.musicIn.disconnect();
  }
}
