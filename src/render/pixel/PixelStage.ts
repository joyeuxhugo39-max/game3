/**
 * Scène pixel : un petit canevas « d'art » (≈ 320 × 180 pixels d'art) agrandi à l'écran d'un facteur entier,
 * sans lissage. 1280×720 → ×4, 1600×900 → ×5, 1920×1080 → ×6. Le canevas d'art couvre tout l'écran (une
 * fenêtre plus large montre un peu plus de décor) ; son centre est le centre de l'écran.
 */
export const ART_H = 180;
export const ART_W = 320;

export class PixelStage {
  readonly art: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** Pixels de l'appareil par pixel d'art (entier ≥ 1). */
  scale = 1;
  /** Taille de l'écran couvert, en pixels de l'appareil. */
  devW = 0;
  devH = 0;

  constructor() {
    this.art = document.createElement('canvas');
    const ctx = this.art.getContext('2d');
    if (!ctx) throw new Error('canvas 2D');
    this.ctx = ctx;
  }

  /** Recalcule l'échelle entière et la taille du canevas d'art pour un écran de `devW` × `devH` pixels. */
  resize(devW: number, devH: number): boolean {
    const s = Math.max(1, Math.floor(Math.min(devW / ART_W, devH / ART_H)));
    const w = Math.ceil(devW / s);
    const h = Math.ceil(devH / s);
    const changed = s !== this.scale || w !== this.art.width || h !== this.art.height || devW !== this.devW || devH !== this.devH;
    this.scale = s;
    this.devW = devW;
    this.devH = devH;
    if (this.art.width !== w || this.art.height !== h) {
      this.art.width = w;
      this.art.height = h;
    }
    this.ctx.imageSmoothingEnabled = false;
    return changed;
  }

  get w(): number {
    return this.art.width;
  }

  get h(): number {
    return this.art.height;
  }

  /** Centre du canevas d'art (pixels d'art). */
  get cx(): number {
    return Math.floor(this.art.width / 2);
  }

  get cy(): number {
    return Math.floor(this.art.height / 2);
  }

  /** Origine du canevas d'art à l'écran (pixels de l'appareil) : centré, à un pixel entier près. */
  get originX(): number {
    return Math.round((this.devW - this.art.width * this.scale) / 2);
  }

  get originY(): number {
    return Math.round((this.devH - this.art.height * this.scale) / 2);
  }

  /** Pose le canevas d'art agrandi sur `target` (transformation remise à zéro), décalé de (`dx`, `dy`) pixels d'art. */
  present(target: CanvasRenderingContext2D, dx = 0, dy = 0): void {
    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.imageSmoothingEnabled = false;
    const s = this.scale;
    target.drawImage(this.art, this.originX + Math.round(dx) * s, this.originY + Math.round(dy) * s, this.art.width * s, this.art.height * s);
    target.restore();
  }
}
