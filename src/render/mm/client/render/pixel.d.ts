// Couche typée (D13) du moteur pixel de Marée Morte, copié tel quel dans pixel.js.
/** Couleur 0xRRGGBB ; -1 = transparent. */
export type Px = number;
export interface BlobOpts { light?: [number, number, number]; noise?: number; bias?: number; seed?: number; grain?: number; ragged?: number }
export interface CylOpts { noise?: number; vgrad?: number }
export declare const hex: (s: string) => Px;
export declare function rgb(c: Px): [number, number, number];
export declare function toHex(c: Px): string;
export declare function mix(a: Px, b: Px, t: number): Px;
export declare function shade(c: Px, f: number): Px;
export declare function rampOf(c: Px, n?: number): Px[];
export declare function rnd(x: number, y: number, s: number): number;
export declare class PB {
  constructor(w: number, h: number);
  w: number;
  h: number;
  p: Int32Array;
  seed: number;
  in(x: number, y: number): boolean;
  set(x: number, y: number, c: Px | undefined): void;
  clear(x: number, y: number): void;
  get(x: number, y: number): Px;
  has(x: number, y: number): boolean;
  rect(x: number, y: number, w: number, h: number, c: Px): this;
  hl(x: number, y: number, w: number, c: Px): void;
  vl(x: number, y: number, h: number, c: Px): void;
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Px): this;
  disc(cx: number, cy: number, r: number, c: Px): this;
  line(x0: number, y0: number, x1: number, y1: number, c: Px, w?: number): void;
  blob(cx: number, cy: number, rx: number, ry: number, ramp: readonly Px[], o?: BlobOpts): this;
  cyl(x: number, y: number, w: number, h: number, ramp: readonly Px[], o?: CylOpts): this;
  outline(c?: Px | 'auto', o?: { diag?: boolean; noBottom?: boolean }): this;
  innerShade(f?: number, side?: 'br'): this;
  map(fn: (c: Px, x: number, y: number) => Px): this;
  paste(src: PB, ox: number, oy: number): this;
  rotated(a: number, cx: number, cy: number): PB;
  mirror(): PB;
  toCanvas(scale?: number): HTMLCanvasElement;
}
export declare function whiteOf(cv: HTMLCanvasElement): HTMLCanvasElement;
