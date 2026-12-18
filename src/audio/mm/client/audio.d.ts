// Couche typée (D13) des bruitages de Marée Morte (audio.js copié tel quel).
import type { Composer } from './music.js';
export declare const SFX_NAMES: Set<string>;
export declare class Sfx {
  constructor();
  ctx: AudioContext | null;
  master: GainNode | null;
  sfxBus: GainNode | null;
  musicBus: GainNode | null;
  noise: AudioBuffer | null;
  muted: boolean;
  composer?: Composer;
  /** Bruitage nommé (voir SFX_NAMES), volume relatif. */
  play(name: string, vol?: number): void;
  tone(f: number, dur: number, o?: { type?: OscillatorType; vol?: number; slide?: number; delay?: number; attack?: number }): void;
  hiss(dur: number, o?: { f?: number; q?: number; vol?: number; slide?: number; type?: BiquadFilterType; delay?: number }): void;
  rain(level: number): void;
  thunder(near?: number): void;
  voice(base: number): void;
}
