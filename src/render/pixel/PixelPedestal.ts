/**
 * Socle de pierre sculpté (lot 1.3) : un tambour de pierre vu de face et d'en haut, en blocs appareillés, avec un
 * bandeau de runes gravées qui s'allument à la couleur du coffre, un anneau gravé sur le dessus et une marche.
 * Le décor de pierre est préparé une fois ; seules les runes changent à chaque image.
 */
import { mix, shade, type Px } from '../mm/client/render/pixel.js';
import { STONE } from '../mm/client/render/sprites-env.js';
import { hash2 } from '../mm/shared/rng.js';

const GLYPHS = [
  [0b010, 0b111, 0b010, 0b010, 0b010],
  [0b101, 0b110, 0b100, 0b110, 0b101],
  [0b111, 0b001, 0b011, 0b001, 0b111],
  [0b100, 0b110, 0b101, 0b110, 0b100],
  [0b010, 0b101, 0b010, 0b101, 0b010],
  [0b110, 0b101, 0b110, 0b100, 0b100],
];

export class PixelPedestal {
  readonly cv = document.createElement('canvas');
  /** Origine dans le canevas : centre de l'arête avant basse du coffre posé dessus. */
  readonly ax: number;
  readonly ay: number;
  private runes: { x: number; y: number; k: number }[] = [];
  private darkCv: HTMLCanvasElement | null = null;
  /** Du point de pose du coffre jusqu'au bas de la marche, en pixels d'art. */
  readonly footY: number;
  private ring: { x: number; y: number }[] = [];

  constructor(k = 1) {
    const rx = Math.round(52 * k), ry = Math.max(5, Math.round(10 * k));
    const H = Math.round(16 * k), rx2 = rx + Math.round(6 * k), ry2 = ry + 1, PHt = Math.max(3, Math.round(5 * k));
    const W = rx2 * 2 + 6, Hh = ry * 2 + H + PHt + ry2 + 8;
    this.cv.width = W;
    this.cv.height = Hh;
    const cx = W / 2, yc = ry + 2; // centre du dessus
    this.ax = cx;
    this.ay = yc + Math.round(ry * 0.45); // le coffre se pose un peu en avant du centre
    this.footY = yc + H + PHt + ry2 - this.ay;
    const g = this.cv.getContext('2d')!;
    const img = g.createImageData(W, Hh);
    const d = new Uint32Array(img.data.buffer);
    const put = (x: number, y: number, c: Px, a = 255) => {
      if (x < 0 || y < 0 || x >= W || y >= Hh) return;
      d[y * W + x] = ((a << 24) | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255)) >>> 0;
    };
    const S = STONE;
    // ombre portée au sol
    for (let y = 0; y < Hh; y++)
      for (let x = 0; x < W; x++) {
        const ex = (x + 0.5 - cx) / (rx2 + 4), ey = (y + 0.5 - (yc + H + PHt + 2)) / (ry2 + 3);
        if (ex * ex + ey * ey <= 1) put(x, y, 0x050408, 150);
      }
    // marche (plinthe) puis tambour, puis dessus
    const drum = (r: number, rr: number, top: number, h: number, plinth: boolean) => {
      for (let x = -r; x < r; x++) {
        const fx = (x + 0.5) / r;
        const yFront = top + rr * Math.sqrt(Math.max(0, 1 - fx * fx));
        const a = Math.asin(Math.max(-1, Math.min(1, fx)));
        const light = 0.72 + 0.38 * Math.cos(a + 0.7);
        const block = Math.floor((a + Math.PI / 2) / (Math.PI / (plinth ? 9 : 7)));
        const aJ = ((a + Math.PI / 2) / (Math.PI / (plinth ? 9 : 7))) % 1;
        for (let y = Math.floor(yFront); y < Math.floor(yFront) + h; y++) {
          const ry0 = y - Math.floor(yFront);
          const course = plinth ? 0 : ry0 < h / 2 ? 0 : 1;
          let c = S[2 + (hash2(block + course * 13, course, 3) > 0.6 ? 1 : 0)];
          c = mix(c, 0x5a4c40, 0.25);
          const n = hash2(x, y, 7);
          if (n < 0.08) c = shade(c, 0.85);
          else if (n > 0.95) c = mix(c, 0x3a4a32, 0.5); // mousse
          const joint = aJ < 0.06 / Math.max(0.3, Math.cos(a)) || (!plinth && ry0 === Math.floor(h / 2)) || ry0 === h - 1;
          if (joint) c = S[0];
          if (ry0 === 0) c = S[4];
          put(Math.floor(cx + x), y, shade(mix(c, 0x3a2e28, 0.25), 0.78 * light * (plinth ? 0.8 : 1)));
        }
      }
      // dessus
      for (let y = top - rr - 1; y <= top + rr + 1; y++)
        for (let x = -r; x < r; x++) {
          const ex = (x + 0.5) / r, ey = (y + 0.5 - top) / rr;
          const e = ex * ex + ey * ey;
          if (e > 1) continue;
          let c = mix(S[3], 0x6a5a4a, 0.2);
          if (e > 0.82) c = S[4];
          else if (hash2(x, y, 11) < 0.06) c = S[2];
          if (!plinth && Math.abs(e - 0.42) < 0.06) {
            c = S[1];
            this.ring.push({ x: Math.floor(cx + x), y });
          }
          put(Math.floor(cx + x), y, shade(mix(c, 0x4a3a30, 0.2), 0.8 + 0.12 * -ey - 0.08 * ex));
        }
    };
    drum(rx2, ry2, yc + H, PHt, true);
    drum(rx, ry, yc, H, false);
    // runes gravées sur le bandeau du tambour (blocs qui font face)
    const NB = 7;
    for (let b = 0; b < NB; b++) {
      const a = -Math.PI / 2 + ((b + 0.5) * Math.PI) / NB;
      const fx = Math.sin(a);
      if (Math.abs(fx) > 0.9) continue;
      const x0 = Math.floor(cx + fx * rx) - 1;
      const yF = Math.floor(yc + ry * Math.sqrt(1 - fx * fx));
      const glyph = GLYPHS[b % GLYPHS.length];
      for (let r = 0; r < 5; r++)
        for (let i = 0; i < 3; i++)
          if (glyph[r] & (4 >> i)) {
            const x = x0 + i, y = yF + Math.floor((H - 5) / 2) + r;
            put(x, y, S[0]);
            this.runes.push({ x, y, k: Math.cos(a) });
          }
    }
    g.putImageData(img, 0, 0);
  }

  /**
   * Pose le socle : (`vx`, `vy`) = position virtuelle de l'arête avant basse du coffre ; `vpp` unités virtuelles
   * par pixel d'art. Les runes brillent à la couleur `c` (0..255) selon `glow` (0..2).
   */
  draw(ctx: CanvasRenderingContext2D, vx: number, vy: number, vpp: number, c: { r: number; g: number; b: number }, glow: number, dark = 0): void {
    const x0 = Math.round(vx / vpp - this.ax) * vpp, y0 = Math.round(vy / vpp - this.ay) * vpp;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const a0 = ctx.globalAlpha;
    ctx.drawImage(this.cv, x0, y0, this.cv.width * vpp, this.cv.height * vpp);
    if (dark > 0.01) {
      if (!this.darkCv) {
        const d = (this.darkCv = document.createElement('canvas'));
        d.width = this.cv.width;
        d.height = this.cv.height;
        const g = d.getContext('2d')!;
        g.drawImage(this.cv, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = '#05060c';
        g.fillRect(0, 0, d.width, d.height);
      }
      const a = ctx.globalAlpha;
      ctx.globalAlpha = a * Math.min(0.85, dark);
      ctx.drawImage(this.darkCv, x0, y0, this.cv.width * vpp, this.cv.height * vpp);
      ctx.globalAlpha = a;
    }
    const k = Math.min(1, 0.18 + glow * 0.55);
    const base = 0x2a2630;
    const lit = (c.r << 16) | (c.g << 8) | c.b;
    const col = (f: number) => {
      const v = mix(base, lit, Math.min(1, k * f));
      return `rgb(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255})`;
    };
    for (const p of this.runes) {
      ctx.fillStyle = col(0.5 + 0.5 * p.k);
      ctx.fillRect(x0 + p.x * vpp, y0 + p.y * vpp, vpp, vpp);
    }
    if (glow > 0.05) {
      ctx.fillStyle = col(0.8);
      ctx.globalAlpha = a0 * Math.min(1, glow * 0.8);
      for (let i = 0; i < this.ring.length; i += 1) {
        const p = this.ring[i];
        ctx.fillRect(x0 + p.x * vpp, y0 + p.y * vpp, vpp, vpp);
      }
      ctx.globalAlpha = a0;
    }
    ctx.restore();
  }
}
