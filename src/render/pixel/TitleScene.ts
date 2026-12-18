/**
 * Écran titre vivant (lot 1.0, idée 7) : un galion de Marée Morte dans la tempête, vu de dessus — houle,
 * écume, sillage, pluie, éclairs — et le logo pixel « Les Coffres de la Marée Morte ».
 *
 * Canevas à part, dans l'écran de démarrage (DOM), avec sa propre boucle ; il s'arrête quand l'écran se ferme.
 * Éclairs : un orage toutes les 5 à 10 s, au plus 2 éclats espacés d'au moins 0,15 s (jamais plus de 3 éclats
 * par seconde), sans plein blanc (le ciel s'éclaircit, l'écran ne devient jamais blanc).
 * Hasard : générateur propre (jamais `Math.random`, leçon T3).
 */
import { mulberry32 } from '../mm/shared/rng.js';
import { boatSprites, type BoatFrame } from '../mm/client/render/sprites-boats.js';
import { PB, mix } from '../mm/client/render/pixel.js';
import { textCanvas } from '../mm/client/render/font.js';
import { PixelStage } from './PixelStage';

const SEA = [0x07131d, 0x0a1a27, 0x0e2232, 0x12293b, 0x173246, 0x1e3d52];
const FOAM = [0x5f8597, 0x8fb4c2, 0xcfe6ee];
const GOLD = [0x7a4a12, 0xa86e1c, 0xd49a2a, 0xf2c14a, 0xffe58a, 0xfff6cf];
const TILE = 128;

function hashI(x: number, y: number, s: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Bruit de valeur périodique (période `p`) : une tuile qui se répète sans couture. */
function pnoise(x: number, y: number, p: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = x - xi, v = y - yi;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const m = (a: number) => ((a % p) + p) % p;
  const a = hashI(m(xi), m(yi), seed), b = hashI(m(xi + 1), m(yi), seed);
  const c = hashI(m(xi), m(yi + 1), seed), d = hashI(m(xi + 1), m(yi + 1), seed);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

/** Tuile de mer profonde : houle en longues bandes horizontales, rampe sombre, tramage léger. */
function seaTile(): HTMLCanvasElement {
  const pb = new PB(TILE, TILE);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const n = pnoise(x / 32, y / 8, TILE / 32, 3) * 0.7 + pnoise(x / 16, y / 4, TILE / 16, 7) * 0.3;
      const dither = ((x + y) & 1) * 0.06;
      const k = Math.max(0, Math.min(SEA.length - 1, Math.floor((n * 0.9 + dither) * SEA.length - 0.6)));
      pb.set(x, y, SEA[k]);
    }
  return pb.toCanvas();
}

/** Tuile de moutons d'écume : courts traits horizontaux épars (transparente ailleurs), raccord sans couture. */
function crestTile(seed: number, count: number, bright: boolean): HTMLCanvasElement {
  const pb = new PB(TILE, TILE);
  for (let i = 0; i < count; i++) {
    const x = Math.floor(hashI(i, 1, seed) * TILE), y = Math.floor(hashI(i, 2, seed) * TILE);
    const len = 3 + Math.floor(hashI(i, 3, seed) * (bright ? 7 : 5));
    for (let k = 0; k < len; k++) {
      const mid = k > 0 && k < len - 1;
      const c = bright && mid ? FOAM[2] : mid ? FOAM[1] : FOAM[0];
      pb.set((x + k) % TILE, y, c);
      if (bright && mid && k % 3 === 1) pb.set((x + k) % TILE, (y + 1) % TILE, FOAM[0]);
    }
  }
  return pb.toCanvas();
}

/** Logo pixel : police de Marée Morte, dégradé d'or par rangée, contour sombre, accent de « MARÉE » ajouté. */
function logoCanvas(): HTMLCanvasElement {
  const line = (s: string, k: number) => {
    const c = textCanvas(s, '#ffffff', '', k);
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    return { c, d, w: c.width, h: c.height };
  };
  const a = line('LES COFFRES DE LA', 2);
  const b = line('MAREE MORTE', 4);
  const GAP = 9;
  const W = Math.max(a.w, b.w) + 8, H = a.h + b.h + GAP + 4;
  const pb = new PB(W, H);
  const paint = (L: { d: Uint8ClampedArray; w: number; h: number }, ox: number, oy: number, ramp: number[]) => {
    for (let y = 0; y < L.h; y++)
      for (let x = 0; x < L.w; x++) {
        if (L.d[(y * L.w + x) * 4 + 3] < 128) continue;
        const t = y / Math.max(1, L.h - 1);
        pb.set(ox + x, oy + y, ramp[Math.min(ramp.length - 1, Math.floor((1 - t) * ramp.length))]);
      }
  };
  const ax = Math.round((W - a.w) / 2), bx = Math.round((W - b.w) / 2), by = a.h + 2 + GAP;
  paint(a, ax, 2, [GOLD[2], GOLD[3], GOLD[4], GOLD[5]]);
  paint(b, bx, by, [GOLD[1], GOLD[2], GOLD[3], GOLD[4], GOLD[5]]);
  // accent aigu sur le premier E de « MAREE » (la police n'a pas d'accents) : trait montant vers la droite
  const runs: [number, number][] = [];
  for (let x = 0, inRun = false; x <= b.w; x++) {
    let ink = false;
    for (let y = 0; x < b.w && y < b.h && !ink; y++) ink = b.d[(y * b.w + x) * 4 + 3] >= 128;
    if (ink && !inRun) runs.push([x, x]);
    if (ink) runs[runs.length - 1][1] = x;
    inRun = ink;
  }
  const e = runs[3] ?? [0, 0]; // 4ᵉ glyphe : M A R [E] E
  const acx = bx + Math.round((e[0] + e[1]) / 2);
  for (let i = 0; i < 3; i++) pb.rect(acx - 3 + i * 2, by - 3 - i * 2, 3, 2, i > 0 ? GOLD[5] : GOLD[4]);
  pb.outline(0x1a0e08);
  pb.outline(mix(0x1a0e08, 0x07131d, 0.6));
  return pb.toCanvas();
}

interface Drop {
  x: number;
  y: number;
  v: number;
  len: number;
}

export class TitleScene {
  private stage = new PixelStage();
  private canvas: HTMLCanvasElement;
  private out: CanvasRenderingContext2D;
  private sea = seaTile();
  private crestA = crestTile(11, 70, false);
  private crestB = crestTile(23, 26, true);
  private logo = logoCanvas();
  private ship: BoatFrame;
  private rng = mulberry32(0x7171e);
  private drops: Drop[] = [];
  private wake: { x: number; y: number; t: number }[] = [];
  private t = 0;
  private last = 0;
  private raf = 0;
  private nextStorm = 2.5;
  private pulses: number[] = [];
  private flash = 0;
  private running = false;
  /** Appelé à chaque éclat (pour le tonnerre), avec sa proximité 0..1. */
  onThunder: ((near: number) => void) | null = null;

  constructor(host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'boot-bg';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.prepend(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2D');
    this.out = ctx;
    this.ship = boatSprites().galion[2][0];
    for (let i = 0; i < 140; i++) this.drops.push(this.newDrop(true));
  }

  private newDrop(anywhere: boolean): Drop {
    const r = this.rng;
    const w = this.stage.w || 340, h = this.stage.h || 190;
    return { x: r() * (w + 60) - 30, y: anywhere ? r() * h : -6 - r() * 20, v: 150 + r() * 90, len: 3 + Math.floor(r() * 4) };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.frame(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.stage.resize(w, h);
  }

  private frame(dt: number): void {
    this.resize();
    this.t += dt;
    this.updateStorm(dt);
    const S = this.stage, g = S.ctx, W = S.w, H = S.h, t = this.t;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    // houle : mer profonde qui dérive, puis deux couches de crêtes à des vitesses différentes
    this.tile(g, this.sea, t * 4, t * 2.5);
    g.globalAlpha = 0.5;
    this.tile(g, this.crestA, t * 11, t * 6);
    g.globalAlpha = 0.7;
    this.tile(g, this.crestB, -t * 7 + 40, t * 9 + 17);
    g.globalAlpha = 1;
    // galion : avance sur place, tangue d'un pixel, laisse un sillage d'écume
    const sx = Math.round(W * 0.2), sy = Math.round(H * 0.8 + Math.round(Math.sin(t * 1.7) * 1));
    this.drawWake(g, sx - this.ship.ax + 6, sy, dt);
    this.drawShip(g, sx, sy);
    // éclair : le ciel s'éclaircit (bleu pâle, jamais blanc)
    if (this.flash > 0.01) {
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = `rgba(120,150,190,${0.42 * this.flash})`;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    this.drawRain(g, dt);
    // voile sombre sur les bords et derrière le logo, pour la lisibilité du menu
    const vg = g.createRadialGradient(W / 2, H * 0.55, H * 0.25, W / 2, H * 0.55, H * 0.95);
    vg.addColorStop(0, 'rgba(3,8,14,0)');
    vg.addColorStop(1, 'rgba(3,8,14,0.75)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
    const top = g.createLinearGradient(0, 0, 0, H * 0.45);
    top.addColorStop(0, 'rgba(3,8,14,0.7)');
    top.addColorStop(1, 'rgba(3,8,14,0)');
    g.fillStyle = top;
    g.fillRect(0, 0, W, H * 0.45);
    // logo
    const lx = Math.round((W - this.logo.width) / 2), ly = Math.round(H * 0.1);
    g.drawImage(this.logo, lx, ly);
    S.present(this.out);
  }

  /** Recouvre le canevas d'art d'une tuile décalée de (ox, oy) pixels d'art (arrondis : pas de flou). */
  private tile(g: CanvasRenderingContext2D, c: HTMLCanvasElement, ox: number, oy: number): void {
    const x0 = -(((Math.round(ox) % TILE) + TILE) % TILE), y0 = -(((Math.round(oy) % TILE) + TILE) % TILE);
    for (let y = y0; y < this.stage.h; y += TILE) for (let x = x0; x < this.stage.w; x += TILE) g.drawImage(c, x, y);
  }

  private drawShip(g: CanvasRenderingContext2D, x: number, y: number): void {
    const s = this.ship;
    const x0 = x - s.ax, y0 = y - s.ay;
    // ombre portée sur l'eau
    g.globalAlpha = 0.35;
    g.fillStyle = '#02060a';
    g.fillRect(x0 + 3, y0 + s.cv.height - 4, s.cv.width - 4, 3);
    g.globalAlpha = 1;
    g.drawImage(s.cv, x0, y0);
    for (const sl of s.sails) g.drawImage(sl.cv, x0 + sl.x, y0 + sl.y);
  }

  private drawWake(g: CanvasRenderingContext2D, x: number, y: number, dt: number): void {
    const r = this.rng;
    if (r() < dt * 30) this.wake.push({ x: x + Math.round((r() - 0.5) * 3), y: y + Math.round((r() - 0.5) * 5), t: 0 });
    for (const w of this.wake) {
      w.t += dt;
      w.x -= dt * 22;
    }
    this.wake = this.wake.filter((w) => w.t < 2.4);
    for (const w of this.wake) {
      const k = 1 - w.t / 2.4;
      g.globalAlpha = 0.7 * k;
      g.fillStyle = k > 0.6 ? '#cfe6ee' : '#8fb4c2';
      const spread = Math.round(w.t * 3);
      g.fillRect(Math.round(w.x), Math.round(w.y - spread), 1, 1);
      g.fillRect(Math.round(w.x), Math.round(w.y + spread), 1, 1);
    }
    g.globalAlpha = 1;
  }

  private drawRain(g: CanvasRenderingContext2D, dt: number): void {
    g.fillStyle = '#9db8cc';
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.y += d.v * dt;
      d.x += d.v * 0.35 * dt;
      if (d.y > this.stage.h + 4) this.drops[i] = this.newDrop(false);
      g.globalAlpha = 0.35 + (d.len - 3) * 0.08;
      const x = Math.round(d.x), y = Math.round(d.y);
      for (let k = 0; k < d.len; k++) g.fillRect(x - Math.round(k * 0.35), y - k, 1, 1);
    }
    g.globalAlpha = 1;
  }

  private updateStorm(dt: number): void {
    this.nextStorm -= dt;
    if (this.nextStorm <= 0) {
      const r = this.rng;
      this.nextStorm = 5 + r() * 5;
      const n = r() < 0.5 ? 1 : 2;
      this.pulses = [0];
      if (n === 2) this.pulses.push(0.15 + r() * 0.12);
      this.onThunder?.(0.4 + r() * 0.6);
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      this.pulses[i] -= dt;
      if (this.pulses[i] <= 0) {
        this.flash = Math.max(this.flash, 1);
        this.pulses.splice(i, 1);
      }
    }
    this.flash *= Math.exp(-dt * 9);
  }
}

