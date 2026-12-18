// Couche typée (D13) de la musique générative de Marée Morte (music.js copié tel quel).
export interface ComposerHost { ctx: AudioContext | null; musicBus: GainNode | null }
export declare const STYLES: Record<string, Record<string, unknown>>;
export declare class Composer {
  constructor(sfx: ComposerHost);
  /** Thème voulu (`sea`, `naval`, `epic`, `boss`, `day`, `fete`, `night`, `swamp`…) ; '' = silence. */
  want: string;
  cur: string | null;
  fadeOut: number | null | undefined;
  tick(): void;
  drop(fade?: number): void;
}
