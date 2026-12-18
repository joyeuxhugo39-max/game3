/**
 * La cave de La Sirène Borgne (lot 1.1) : la salle des coffres en pixel art, avec les accessoires de Marée Morte
 * (tonneaux, caisses, étagères) — mur de briques, voûte en arc derrière le coffre, poutres, dalles en perspective,
 * lanternes suspendues, bougies, soupirail d'où tombe un rai de lumière plein de poussière.
 *
 * Rendu : deux versions du décor sont préparées une fois (sombre et éclairée) ; à chaque image, la version
 * éclairée est révélée à travers un masque de lumières qui vacillent (lanternes, bougies, coffre). Le décor est
 * peint dans l'espace virtuel (il suit la caméra), à un facteur entier de pixels de l'appareil au repos.
 * Hasard : générateur propre et `hash2` (jamais `Math.random`, leçon T3).
 */
import { PB, mix, shade, type Px } from '../mm/client/render/pixel.js';
import { buildEnvSprites, IRON, STONE, WOOD, type EnvSprite } from '../mm/client/render/sprites-env.js';
import { hash2, mulberry32 } from '../mm/shared/rng.js';
import type { Renderer } from '../Renderer';
import { ART_H, ART_W } from './PixelStage';
import { CellarFolk, type HallProgress, type HallSpot } from './CellarFolk';

/** Pixels d'art de marge autour de l'écran (secousses de caméra). */
const MARGIN = 10;
/** Jonction mur / sol, en pixels d'art sous le centre de l'écran (négatif = au-dessus). */
export const CELLAR_FLOOR_Y = -20;
const BEAM_Y = -84;
const POST_X = 122;
const LANTERN_X = 64;
const LANTERN_Y = -40;
const ARCH_R = 44;
const ARCH_SPRING = -46;

interface Flame {
  x: number;
  y: number;
  /** Rayon de lumière en pixels d'art. */
  r: number;
  big: boolean;
  phase: number;
}

const BRICK = [0x4a3830, 0x553f34, 0x5e463a, 0x664c3e, 0x4f3c36];

let envCache: Record<string, EnvSprite[]> | null = null;
const env = () => (envCache ??= buildEnvSprites());

function wallColor(x: number, y: number): Px {
  const row = Math.floor(y / 6);
  const off = row & 1 ? 6 : 0;
  const bx = Math.floor((x + off) / 12);
  if (y % 6 === 5 || (x + off) % 12 === 11) return mix(STONE[0], 0x1a1620, 0.5);
  const h = hash2(bx, row, 41);
  // briques de cave : brun-rouge sali, quelques moellons de pierre
  let c = h > 0.86 ? mix(STONE[2], 0x5a4a3c, 0.3) : BRICK[Math.floor(hash2(bx, row, 43) * BRICK.length)];
  const n = hash2(x, y, 47);
  if (n < 0.08) c = shade(c, 0.85);
  else if (n > 0.95) c = shade(c, 1.1);
  if ((y % 6 === 0 || (x + off) % 12 === 0) && n > 0.3) c = shade(c, 1.08); // arête haute éclairée
  return c;
}

function floorColor(x: number, y: number, cx: number, fy: number, bottom: number): Px {
  // dalles en perspective : rangées de plus en plus hautes et larges vers le spectateur
  const d = y - fy;
  let k = 0, y0 = 0, hgt = 3;
  while (y0 + hgt <= d) {
    y0 += hgt;
    k++;
    hgt = 3 + Math.floor(k * 1.6);
  }
  const w = 14 + k * 4.5;
  const off = k & 1 ? w / 2 : 0;
  const u = (x - cx) * (1 + k * 0.05) + off + 1000 * w;
  const col = Math.floor(u / w);
  const joint = d - y0 === hgt - 1 || u - col * w < 1;
  if (joint) return 0x1a1418;
  const h = hash2(col, k, 53);
  let c = mix(STONE[1 + Math.floor(h * 2.5)], 0x5a4434, 0.45);
  const n = hash2(x, y, 59);
  if (n < 0.06) c = shade(c, 0.82);
  else if (n > 0.96) c = mix(c, 0xa08a60, 0.4); // paille
  if (d - y0 === 0) c = shade(c, 1.12);
  const depth = Math.min(1, d / Math.max(1, bottom - fy));
  return shade(c, 0.78 + depth * 0.3);
}

export class CellarScene {
  private base: HTMLCanvasElement | null = null;
  private dark: HTMLCanvasElement | null = null;
  private lit: HTMLCanvasElement | null = null;
  private mask = document.createElement('canvas');
  private litMasked = document.createElement('canvas');
  private frame = document.createElement('canvas');
  private aw = 0;
  private ah = 0;
  private scale = 1;
  private flames: Flame[] = [];
  private motes: { x: number; y: number; v: number; p: number }[] = [];
  private rng = mulberry32(0x5e1e);
  private lastT = -1;
  /** Bartholomé, trophées, pavillons, vitrine (lots 5.1, 5.3). */
  readonly folk = new CellarFolk();
  /** Progression affichée dans la cave (fournie par le jeu à chaque image). */
  progress: (() => HallProgress) | null = null;

  constructor(private readonly r: Renderer) {}

  /** Coordonnées virtuelles → pixels d'art de la cave. */
  toArt(vx: number, vy: number): { x: number; y: number } {
    const vpp = this.vpp;
    return { x: vx / vpp + Math.floor(this.aw / 2), y: vy / vpp + Math.floor(this.ah / 2) };
  }

  /** Pixels d'art de la cave → coordonnées virtuelles. */
  fromArt(ax: number, ay: number): { x: number; y: number } {
    const vpp = this.vpp;
    return { x: (ax - Math.floor(this.aw / 2)) * vpp, y: (ay - Math.floor(this.ah / 2)) * vpp };
  }

  /** Élément de la cave sous un point virtuel (PNJ, trophée, pavillons, vitrine). */
  spotAt(vx: number, vy: number): HallSpot | null {
    if (!this.base) return null;
    const a = this.toArt(vx, vy);
    return this.folk.hit(a.x, a.y);
  }

  /** Pixels d'art → pixels de l'appareil au repos (entier ≥ 1). */
  get pixelScale(): number {
    return this.scale;
  }

  /** Unités virtuelles par pixel d'art. */
  get vpp(): number {
    return this.scale / (this.r.vScale * this.r.dpr);
  }

  private ensure(): void {
    const dw = this.r.sceneCanvas.width, dh = this.r.sceneCanvas.height;
    const s = Math.max(1, Math.floor(Math.min(dw / ART_W, dh / ART_H)));
    const aw = Math.ceil(dw / s) + MARGIN * 2, ah = Math.ceil(dh / s) + MARGIN * 2;
    if (this.base && s === this.scale && aw === this.aw && ah === this.ah) return;
    this.scale = s;
    this.aw = aw;
    this.ah = ah;
    for (const c of [this.mask, this.litMasked, this.frame]) {
      c.width = aw;
      c.height = ah;
    }
    this.build();
  }

  private build(): void {
    const W = this.aw, H = this.ah;
    const cx = Math.floor(W / 2), cy = Math.floor(H / 2);
    const fy = cy + CELLAR_FLOOR_Y;
    const pb = new PB(W, H);
    // mur de briques, sol dallé
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) pb.set(x, y, y < fy ? wallColor(x - cx + 600, y) : floorColor(x, y, cx, fy, H));
    // plinthe : ombre au pied du mur
    for (let x = 0; x < W; x++) {
      pb.set(x, fy, 0x1c1820);
      pb.set(x, fy - 1, shade(pb.get(x, fy - 1), 0.7));
    }
    // salpêtre et humidité, ombre du plafond et des bords (lumière d'ambiance cuite dans le décor)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let c = pb.get(x, y);
        if (y < fy) {
          const damp = hash2(Math.floor((x - cx + 600) / 9), Math.floor(y / 7), 79);
          if (damp > 0.82 && y > fy - 30) c = mix(c, 0x2a3328, 0.3);
          c = shade(c, 0.7 + 0.3 * Math.min(1, (y - (cy + BEAM_Y)) / 50));
        }
        const ex = (x - cx) / (W / 2), ey = (y - cy - 10) / (H / 2);
        c = shade(c, 1 - 0.45 * Math.min(1, ex * ex * 0.9 + ey * ey * 0.5));
        pb.set(x, y, c);
      }
    // voûte en arc derrière le coffre : fond renfoncé, claveaux, clé
    const ay = cy + ARCH_SPRING;
    for (let y = ay - ARCH_R; y < fy; y++)
      for (let x = cx - ARCH_R; x <= cx + ARCH_R; x++) {
        const dx = x - cx, dy = Math.min(0, y - ay);
        const d = Math.hypot(dx, dy);
        if (d < ARCH_R - 6) pb.set(x, y, mix(shade(pb.get(x, y), 0.42), 0x0c0a12, 0.35));
        else if (d < ARCH_R) {
          const ang = Math.atan2(dy, dx);
          const block = Math.floor((ang + Math.PI) / 0.2);
          const edge = d > ARCH_R - 1 || d < ARCH_R - 5;
          const c = mix(STONE[1 + (hash2(block, 1, 61) > 0.5 ? 1 : 0)], 0x5e4a3c, 0.4);
          pb.set(x, y, edge ? mix(STONE[0], 0x2a2020, 0.4) : Math.abs((ang + Math.PI) / 0.2 - block) < 0.08 ? STONE[1] : c);
        }
      }
    pb.rect(cx - 3, ay - ARCH_R, 7, 7, mix(STONE[3], 0x6a5444, 0.3));
    pb.rect(cx - 2, ay - ARCH_R + 1, 5, 5, mix(STONE[4], 0x6a5444, 0.3));
    // soupirail grillagé (source du rai de lumière)
    const gx = cx - 78, gy = cy - 72;
    pb.rect(gx - 1, gy - 1, 18, 10, STONE[0]);
    pb.rect(gx, gy, 16, 8, 0x22324a);
    for (let x = gx + 2; x < gx + 16; x += 3) pb.vl(x, gy, 8, IRON[2]);
    pb.hl(gx, gy + 4, 16, IRON[1]);
    // poutres du plafond et poteaux
    const by = cy + BEAM_Y;
    pb.rect(0, 0, W, by + 1, WOOD[0]);
    for (let x = 0; x < W; x++) {
      for (let y = by - 8; y <= by; y++) pb.set(x, y, y === by - 8 ? WOOD[3] : y === by ? WOOD[0] : WOOD[(Math.floor(hash2(Math.floor(x / 40), y, 67) * 2) + 1) as 1 | 2]);
      if (hash2(x, 3, 71) < 0.04) pb.set(x, by - 4, WOOD[0]);
    }
    for (let x = -2; x < W; x += 34) pb.rect(x, by - 8, 2, 9, WOOD[0]); // joints des solives
    for (const side of [-1, 1]) {
      const px = cx + side * POST_X - 4;
      for (let y = by; y < fy + 2; y++)
        for (let k = 0; k < 9; k++) pb.set(px + k, y, k === 0 || k === 8 ? WOOD[0] : k === 2 ? WOOD[4] : hash2(k, Math.floor(y / 7), 73) > 0.8 ? WOOD[1] : WOOD[k < 5 ? 3 : 2]);
      // jambe de force
      pb.line(px + (side < 0 ? 8 : 0), by + 14, px + (side < 0 ? 22 : -14), by, WOOD[2], 3);
      pb.rect(px - 2, fy - 4, 13, 6, STONE[2]);
      pb.hl(px - 2, fy - 4, 13, STONE[4]);
    }
    // chaînes et lanternes suspendues
    for (const side of [-1, 1]) {
      const lx = cx + side * LANTERN_X, ly = cy + LANTERN_Y;
      for (let y = by + 1; y < ly - 6; y++) pb.set(lx, y, (y & 1) === 0 ? IRON[3] : IRON[1]);
      pb.hl(lx - 3, ly - 6, 7, IRON[2]);
      pb.hl(lx - 2, ly - 7, 5, IRON[3]);
      pb.rect(lx - 3, ly - 5, 7, 9, IRON[1]);
      pb.rect(lx - 2, ly - 4, 5, 7, 0xffcf6a);
      pb.vl(lx, ly - 4, 7, IRON[2]);
      pb.set(lx - 2, ly - 4, 0xfff2c0);
      pb.hl(lx - 3, ly + 4, 7, IRON[2]);
      pb.hl(lx - 1, ly + 5, 3, IRON[3]);
    }
    const g = (this.base = pb.toCanvas()).getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const E = env();
    const put = (key: string, v: number, x: number, y: number, flip = false) => {
      const s = E[key]?.[v % (E[key]?.length || 1)];
      if (!s) return;
      if (flip) {
        g.save();
        g.translate(Math.round(x), 0);
        g.scale(-1, 1);
        g.drawImage(s.cv, -(s.w - s.ax), Math.round(y - s.ay));
        g.restore();
      } else g.drawImage(s.cv, Math.round(x - s.ax), Math.round(y - s.ay));
    };
    // tonneaux en pyramide de part et d'autre de la voûte, sur leurs cales
    for (const side of [-1, 1]) {
      const x0 = cx + side * 88;
      const rows = [4, 3, 2];
      for (let rI = 0; rI < rows.length; rI++)
        for (let i = 0; i < rows[rI]; i++) {
          const x = x0 + (i - (rows[rI] - 1) / 2) * 13;
          put(rI === 0 && i % 2 ? 'tonneau_d' : 'barrel', i + rI + (side > 0 ? 1 : 0), x, fy + 2 - rI * 13);
        }
    }
    // étagères à bouteilles contre le mur, au-delà des poteaux
    put('etagere', 0, cx - POST_X - 22, fy + 1);
    put('etagere', 1, cx + POST_X + 22, fy + 1, true);
    // caisses au premier plan, près des poteaux
    put('crate', 0, cx - POST_X + 16, fy + 14);
    put('crate', 1, cx - POST_X + 16, fy + 2);
    put('crate', 2, cx + POST_X - 14, fy + 14);
    put('tonnelet', 0, cx + POST_X - 2, fy + 16);
    // bougies : sur la pyramide de gauche, sur les caisses
    const candle = (x: number, y: number) => {
      g.fillStyle = '#e8dcc0';
      g.fillRect(x, y - 3, 1, 3);
      g.fillStyle = '#b8a888';
      g.fillRect(x + 1, y - 2, 1, 2);
      this.flames.push({ x, y: y - 4, r: 22, big: false, phase: this.flames.length * 1.7 });
    };
    this.flames = [];
    for (const side of [-1, 1]) this.flames.push({ x: cx + side * LANTERN_X, y: cy + LANTERN_Y - 1, r: 66, big: true, phase: side });
    candle(cx - 88, fy + 2 - 2 * 13 - 14);
    candle(cx - POST_X + 14, fy + 2 - 15);
    candle(cx + POST_X - 12, fy + 14 - 15);
    candle(cx + 92, fy + 2 - 2 * 13 - 14);
    // versions sombre et éclairée
    const src = g.getImageData(0, 0, W, H);
    const make = (f: (c: Px) => Px) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const out = new ImageData(W, H);
      const a = src.data, o = out.data;
      for (let i = 0; i < a.length; i += 4) {
        const px = f((a[i] << 16) | (a[i + 1] << 8) | a[i + 2]);
        o[i] = (px >> 16) & 255;
        o[i + 1] = (px >> 8) & 255;
        o[i + 2] = px & 255;
        o[i + 3] = 255;
      }
      c.getContext('2d')!.putImageData(out, 0, 0);
      return c;
    };
    this.dark = make((c) => mix(shade(c, 0.3), 0x06070e, 0.38));
    this.lit = make((c) => mix(shade(c, 1.15), 0xffa250, 0.16));
    // poussière dans le rai de lumière
    this.motes = [];
    for (let i = 0; i < 26; i++) this.motes.push({ x: this.rng(), y: this.rng(), v: 0.02 + this.rng() * 0.03, p: this.rng() * 6.28 });
  }

  /**
   * Peint la cave sur le contexte de la scène (matrice de base en place).
   * `lit` 0..1 : lanternes allumées (le coffre peut les éteindre) ; `chest` : lumière du coffre.
   */
  draw(ctx: CanvasRenderingContext2D, time: number, lit: number, flameColor: { r: number; g: number; b: number }, chest: { x: number; y: number; i: number; c: { r: number; g: number; b: number } }): void {
    this.ensure();
    if (!this.dark || !this.lit) return;
    const dt = this.lastT < 0 ? 0 : Math.max(0, Math.min(0.1, time - this.lastT));
    this.lastT = time;
    const W = this.aw, H = this.ah, cx = Math.floor(W / 2), cy = Math.floor(H / 2);
    const vpp = this.vpp;
    // masque de lumière
    const m = this.mask.getContext('2d')!;
    m.globalCompositeOperation = 'source-over';
    m.fillStyle = '#000';
    m.clearRect(0, 0, W, H);
    m.globalCompositeOperation = 'lighter';
    const flick: number[] = [];
    for (const f of this.flames) {
      const k = 0.86 + Math.sin(time * 8.3 + f.phase) * 0.06 + Math.sin(time * 21.7 + f.phase * 3) * 0.05 + Math.sin(time * 2.1 + f.phase) * 0.03;
      flick.push(k);
      const rr = f.r * (0.94 + k * 0.08);
      const a = (f.big ? 0.95 : 0.55) * lit * k;
      if (a <= 0.01) continue;
      const gr = m.createRadialGradient(f.x, f.y, 0, f.x, f.y, rr);
      gr.addColorStop(0, `rgba(255,255,255,${a})`);
      gr.addColorStop(0.45, `rgba(255,255,255,${a * 0.45})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      m.fillStyle = gr;
      m.fillRect(f.x - rr, f.y - rr, rr * 2, rr * 2);
    }
    // lumière d'ambiance douce sur la scène du coffre (le décor reste lisible)
    {
      const kx = cx, ky = cy + 20, rr = 120;
      const gr = m.createRadialGradient(kx, ky, 0, kx, ky, rr);
      gr.addColorStop(0, `rgba(255,255,255,${0.42 * (0.4 + 0.6 * lit)})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      m.fillStyle = gr;
      m.fillRect(kx - rr, ky - rr, rr * 2, rr * 2);
    }
    // le coffre éclaire la cave autour de lui
    const chx = cx + chest.x / vpp, chy = cy + chest.y / vpp;
    const ci = Math.min(1, chest.i);
    if (ci > 0.01) {
      const rr = 50 + ci * 60;
      const gr = m.createRadialGradient(chx, chy, 0, chx, chy, rr);
      gr.addColorStop(0, `rgba(255,255,255,${0.7 * ci})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      m.fillStyle = gr;
      m.fillRect(chx - rr, chy - rr, rr * 2, rr * 2);
    }
    m.globalCompositeOperation = 'source-over';
    const lm = this.litMasked.getContext('2d')!;
    lm.globalCompositeOperation = 'source-over';
    lm.clearRect(0, 0, W, H);
    lm.drawImage(this.lit, 0, 0);
    lm.globalCompositeOperation = 'destination-in';
    lm.drawImage(this.mask, 0, 0);
    lm.globalCompositeOperation = 'source-over';
    // composition de l'image
    const g = this.frame.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.drawImage(this.dark, 0, 0);
    g.drawImage(this.litMasked, 0, 0);
    // halo coloré du coffre
    if (ci > 0.01) {
      g.globalCompositeOperation = 'lighter';
      const rr = 40 + ci * 50;
      const gr = g.createRadialGradient(chx, chy, 0, chx, chy, rr);
      gr.addColorStop(0, `rgba(${chest.c.r},${chest.c.g},${chest.c.b},${0.22 * ci})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(chx - rr, chy - rr, rr * 2, rr * 2);
      g.globalCompositeOperation = 'source-over';
    }
    // rai de lumière du soupirail, et sa poussière
    const gx = cx - 78, gy = cy - 72;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(110,140,190,${0.1 * (0.6 + 0.4 * lit)})`;
    g.beginPath();
    g.moveTo(gx, gy + 8);
    g.lineTo(gx + 16, gy + 8);
    g.lineTo(cx + 34, cy + 40);
    g.lineTo(cx - 8, cy + 40);
    g.closePath();
    g.fill();
    for (const d of this.motes) {
      d.y = (d.y + d.v * dt * 0.5) % 1;
      const t = d.y; // le long du rai
      const x0 = gx + 8 + (cx + 13 - (gx + 8)) * t, w = 16 + 26 * t;
      const x = Math.round(x0 + (d.x - 0.5) * w + Math.sin(time * 0.7 + d.p) * 2);
      const y = Math.round(gy + 8 + (cy + 40 - (gy + 8)) * t);
      const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(time * 1.3 + d.p * 2));
      g.fillStyle = `rgba(220,210,190,${a})`;
      g.fillRect(x, y, 1, 1);
    }
    g.globalCompositeOperation = 'source-over';
    this.folk.draw(g, cx, cy, cy + CELLAR_FLOOR_Y, time, lit, this.progress ? this.progress() : null);
    g.globalCompositeOperation = 'lighter';
    // flammes (pixels), avec un petit halo additif
    const fc = flameColor;
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i], k = flick[i];
      if (lit < 0.05) continue;
      const hr = (f.big ? 14 : 6) * k;
      const gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, hr);
      gr.addColorStop(0, `rgba(${fc.r},${fc.g},${fc.b},${0.45 * lit})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(f.x - hr, f.y - hr, hr * 2, hr * 2);
      if (!f.big) {
        const tall = k > 0.9 ? 2 : 1;
        g.fillStyle = `rgba(255,200,90,${lit})`;
        g.fillRect(f.x, f.y - tall + 1, 1, tall);
        g.fillStyle = `rgba(255,250,220,${lit})`;
        g.fillRect(f.x, f.y + 1, 1, 1);
      }
    }
    g.globalCompositeOperation = 'source-over';
    // à l'écran : centre de la cave = origine virtuelle
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.frame, -cx * vpp, -cy * vpp, W * vpp, H * vpp);
    ctx.restore();
  }
}
