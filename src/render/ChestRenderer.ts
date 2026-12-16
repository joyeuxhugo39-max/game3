/**
 * ChestRenderer — coffre procédural en 3D projetée (orthographique, lacet +
 * tangage). Le couvercle bombé est un profil (y, z) extrudé sur x qui pivote
 * réellement autour de sa charnière arrière ; il est rendu par lamelles triées
 * en profondeur avec ombrage lambertien. La face avant est dessinée dans son
 * propre repère via une transformation affine (le plan z = 0 se projette
 * linéairement), ce qui permet un rendu détaillé (planches, bandes, rivets,
 * serrure) tout en restant cohérent avec la perspective.
 */
import type { ChestId } from '../config/gameConfig';
import { hexToRgb, RGB } from '../core/math';
import { createCanvas, glowSprite } from './sprites';

export interface ChestStyle {
  wood: [string, string, string];
  metal: [string, string, string];
  trim: [string, string, string];
  gem: string;
  runes?: string;
  spikes?: boolean;
  chains?: boolean;
  skull?: boolean;
  heavy?: boolean;
  ornate?: boolean;
}

export const CHEST_STYLES: Record<ChestId, ChestStyle> = {
  ordinary: { wood: ['#160e08', '#3a2617', '#6a4a2c'], metal: ['#0e0e10', '#3a3b40', '#9a9ca4'], trim: ['#0e0e10', '#3a3b40', '#9a9ca4'], gem: '#4f9dff' },
  reinforced: { wood: ['#120c08', '#33241a', '#5a4430'], metal: ['#0c0e11', '#4a525c', '#c4ccd6'], trim: ['#0c0e11', '#4a525c', '#c4ccd6'], gem: '#8fd0ff', heavy: true },
  rare: { wood: ['#0d1018', '#232a40', '#3e4a6c'], metal: ['#0a1020', '#2a5096', '#9fd0ff'], trim: ['#0a1020', '#2f5ea8', '#b8dcff'], gem: '#3d8cff', ornate: true },
  cursed: { wood: ['#0a080c', '#1e1620', '#3a2a3e'], metal: ['#0a0c08', '#2e3a22', '#9dff5c'], trim: ['#0a0c08', '#34422a', '#b0ff7a'], gem: '#9dff5c', runes: '#9dff5c', chains: true, skull: true },
  boss: { wood: ['#120606', '#341210', '#5e261c'], metal: ['#0e0a0a', '#463a36', '#d0c0b0'], trim: ['#0e0a0a', '#62544a', '#f0e0c8'], gem: '#ff2d2d', spikes: true, heavy: true },
  legendary: { wood: ['#140b05', '#36200e', '#5e3a1c'], metal: ['#2a1a04', '#a8741a', '#ffe6a0'], trim: ['#2a1a04', '#c08a1e', '#fff0b8'], gem: '#ffb21e', ornate: true, runes: '#ffcf5a' },
};

export interface ChestPose {
  lid: number;
  lidJitter: number;
  glow: number;
  glowColor: RGB;
  seam: number;
  flash: number;
  lockBroken: boolean;
  gem: number;
  runeGlow: number;
  heat: number;
  /** Assombrissement ambiant (extinction des torches, Néant). */
  dark: number;
}

export function defaultPose(): ChestPose {
  return { lid: 0, lidJitter: 0, glow: 0, glowColor: { r: 255, g: 220, b: 160 }, seam: 0, flash: 0, lockBroken: false, gem: 0.4, runeGlow: 0, heat: 0, dark: 0 };
}

// Géométrie (unités locales ; origine = centre de l'arête avant basse)
export const CHEST_W = 300;
const HB = 116;
const DP = 160;
const HF = 20;
const HL = 50;
const PITCH = 0.5;
const YAW = 0.2;
const COSP = Math.cos(PITCH);
const SINP = Math.sin(PITCH);
const COSY = Math.cos(YAW);
const SINY = Math.sin(YAW);
const MAX_OPEN = 2.2;
const BANDS = [-0.31, 0.31];
const BAND_W = 30;
/** Décalage horizontal pour centrer visuellement le coffre malgré le lacet. */
const CX = -(DP / 2) * SINY;

interface P2 {
  y: number;
  z: number;
}

const LID_PROFILE: P2[] = (() => {
  const pts: P2[] = [{ y: HB, z: 0 }, { y: HB + HF * 0.5, z: 0 }, { y: HB + HF, z: 0 }];
  const N = 20;
  for (let i = 1; i < N; i++) {
    const phi = (i / N) * Math.PI;
    pts.push({ y: HB + HF + HL * Math.sin(phi), z: DP / 2 - (DP / 2) * Math.cos(phi) });
  }
  pts.push({ y: HB + HF, z: DP }, { y: HB, z: DP });
  return pts;
})();

const PLANK_SEAMS = new Set([5, 9, 13, 17]);

/** Projection d'un point local 3D vers l'écran (unités locales). */
function P(x: number, y: number, z: number): [number, number] {
  const xr = x * COSY + z * SINY;
  const zr = -x * SINY + z * COSY;
  return [xr + CX, -(y * COSP + zr * SINP)];
}

function depthOf(x: number, y: number, z: number): number {
  const zr = -x * SINY + z * COSY;
  return zr * COSP - y * SINP;
}

const shadeCache = new Map<string, string>();
/** Plafond du voile lumineux additif posé sur la silhouette du coffre (clic, paliers, éclatement). */
const SILHOUETTE_FLASH_MAX = 0.3;

function shade(hex3: [string, string, string], t: number, tint?: RGB, tintAmt = 0): string {
  const k = `${hex3[0]}${hex3[1]}${hex3[2]}|${t.toFixed(2)}|${tint && tintAmt > 0.005 ? `${tint.r | 0},${tint.g | 0},${tint.b | 0}|${tintAmt.toFixed(2)}` : ''}`;
  const hit = shadeCache.get(k);
  if (hit) return hit;
  const [a, b, c] = hex3.map(hexToRgb);
  let col: RGB;
  if (t < 0.5) {
    const u = Math.max(0, t) / 0.5;
    col = { r: a.r + (b.r - a.r) * u, g: a.g + (b.g - a.g) * u, b: a.b + (b.b - a.b) * u };
  } else {
    const u = Math.min(1.5, (t - 0.5) / 0.5);
    col = { r: b.r + (c.r - b.r) * u, g: b.g + (c.g - b.g) * u, b: b.b + (c.b - b.b) * u };
  }
  if (tint && tintAmt > 0.005) col = { r: col.r + tint.r * tintAmt, g: col.g + tint.g * tintAmt, b: col.b + tint.b * tintAmt };
  const s = `rgb(${Math.max(0, Math.min(255, col.r)) | 0},${Math.max(0, Math.min(255, col.g)) | 0},${Math.max(0, Math.min(255, col.b)) | 0})`;
  if (shadeCache.size > 8000) shadeCache.clear();
  shadeCache.set(k, s);
  return s;
}

const woodCache = new Map<string, HTMLCanvasElement>();

function woodTexture(style: ChestStyle): HTMLCanvasElement {
  const k = style.wood.join();
  let c = woodCache.get(k);
  if (c) return c;
  c = createCanvas(512, 256);
  const g = c.getContext('2d')!;
  const [dark, mid, light] = style.wood.map(hexToRgb);
  g.fillStyle = `rgb(${mid.r},${mid.g},${mid.b})`;
  g.fillRect(0, 0, 512, 256);
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // variations larges
  for (let i = 0; i < 30; i++) {
    const y = rnd() * 256;
    const h = 6 + rnd() * 30;
    g.fillStyle = rnd() < 0.5 ? `rgba(${dark.r},${dark.g},${dark.b},${0.15 + rnd() * 0.2})` : `rgba(${light.r},${light.g},${light.b},${0.06 + rnd() * 0.1})`;
    g.fillRect(0, y, 512, h);
  }
  for (let i = 0; i < 320; i++) {
    const y0 = rnd() * 256;
    const amp = 0.6 + rnd() * 2.6;
    const freq = 0.004 + rnd() * 0.014;
    const ph = rnd() * 10;
    const col = rnd() < 0.65 ? dark : light;
    g.strokeStyle = `rgba(${col.r},${col.g},${col.b},${0.08 + rnd() * 0.28})`;
    g.lineWidth = 0.5 + rnd() * 1.4;
    g.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const y = y0 + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 3.1 + ph * 2) * amp * 0.3;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const x = rnd() * 512;
    const y = rnd() * 256;
    for (let r = 12; r > 2; r -= 2.5) {
      g.strokeStyle = `rgba(${dark.r},${dark.g},${dark.b},0.3)`;
      g.lineWidth = 1.1;
      g.beginPath();
      g.ellipse(x, y, r * 2.4, r * 0.6, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  // éraflures et salissures
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(${light.r},${light.g},${light.b},${0.04 + rnd() * 0.1})`;
    g.lineWidth = 0.6;
    const x = rnd() * 512;
    const y = rnd() * 256;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 6 + rnd() * 26, y + (rnd() - 0.5) * 5);
    g.stroke();
  }
  for (let i = 0; i < 1200; i++) {
    g.fillStyle = `rgba(0,0,0,${rnd() * 0.12})`;
    g.fillRect(rnd() * 512, rnd() * 256, 1 + rnd() * 2, 1);
  }
  woodCache.set(k, c);
  return c;
}

function poly(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

export class ChestRenderer {
  private patternCache = new WeakMap<HTMLCanvasElement, CanvasPattern>();

  private woodPattern(ctx: CanvasRenderingContext2D, style: ChestStyle): CanvasPattern | string {
    const tex = woodTexture(style);
    let p = this.patternCache.get(tex);
    if (!p) {
      p = ctx.createPattern(tex, 'repeat') ?? undefined;
      if (p) this.patternCache.set(tex, p);
    }
    return p ?? style.wood[1];
  }

  static get seamY(): number {
    return P(0, HB, 0)[1];
  }

  static get topY(): number {
    return P(0, HB + HF + HL, DP / 2)[1];
  }

  static get mouthY(): number {
    return P(0, HB, DP / 2)[1];
  }

  /** Position écran (locale) d'un point de l'arête supérieure avant. */
  static seamPoint(x: number): [number, number] {
    return P(x, HB, 0);
  }

  static mouthPoint(): [number, number] {
    return P(0, HB, DP / 2);
  }

  static hingeTop(): [number, number] {
    return P(0, HB + HF + HL, DP / 2);
  }

  draw(ctx: CanvasRenderingContext2D, style: ChestStyle, pose: ChestPose, time: number): void {
    const theta = Math.max(-0.05, pose.lid * MAX_OPEN + pose.lidJitter);
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const hw = CHEST_W / 2;
    const glowRgb = pose.glowColor;
    const woodPat = this.woodPattern(ctx, style);

    // ---------- pieds ----------
    ctx.fillStyle = shade(style.metal, 0.1);
    for (const sx of [-1, 1]) {
      for (const zz of [0, DP]) {
        if (zz === DP && sx < 0) continue;
        const a = P(sx * (hw - 4), 0, zz);
        ctx.beginPath();
        ctx.ellipse(a[0] - sx * 10, a[1] + 5, 14, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ---------- face latérale droite du corps ----------
    {
      const q: [number, number][] = [P(hw, 0, 0), P(hw, 0, DP), P(hw, HB, DP), P(hw, HB, 0)];
      poly(ctx, q);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = woodPat;
      ctx.fillRect(q[0][0] - 5, q[2][1] - 5, 120, 200);
      ctx.fillStyle = 'rgba(0,0,0,0.58)';
      ctx.fillRect(q[0][0] - 5, q[2][1] - 5, 120, 200);
      // planches
      for (let i = 1; i < 3; i++) {
        const y = (HB * i) / 3;
        const a = P(hw, y, 0), b = P(hw, y, DP);
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      ctx.restore();
      // cornières
      ctx.fillStyle = shade(style.trim, 0.3);
      for (const zz of [0, DP - 14]) {
        poly(ctx, [P(hw, 0, zz), P(hw, 0, zz + 14), P(hw, HB, zz + 14), P(hw, HB, zz)]);
        ctx.fill();
      }
      poly(ctx, [P(hw, 0, 0), P(hw, 0, DP), P(hw, 12, DP), P(hw, 12, 0)]);
      ctx.fill();
      poly(ctx, [P(hw, HB - 9, 0), P(hw, HB - 9, DP), P(hw, HB, DP), P(hw, HB, 0)]);
      ctx.fillStyle = shade(style.trim, 0.42);
      ctx.fill();
      // poignée
      const hc = P(hw, HB * 0.62, DP / 2);
      ctx.strokeStyle = shade(style.metal, 0.6);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(hc[0] + 3, hc[1] + 8, 6, 13, -0.35, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.fillStyle = shade(style.trim, 0.35);
      ctx.beginPath();
      ctx.ellipse(hc[0], hc[1], 5, 9, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---------- ouverture / intérieur ----------
    if (theta > 0.02) {
      const rim = 10;
      poly(ctx, [P(-hw, HB, 0), P(hw, HB, 0), P(hw, HB, DP), P(-hw, HB, DP)]);
      ctx.fillStyle = shade(style.wood, 0.75);
      ctx.fill();
      const inner: [number, number][] = [P(-hw + rim, HB, rim), P(hw - rim, HB, rim), P(hw - rim, HB, DP - rim), P(-hw + rim, HB, DP - rim)];
      poly(ctx, inner);
      ctx.fillStyle = shade(style.wood, 0.04);
      ctx.fill();
      // paroi intérieure arrière
      poly(ctx, [P(-hw + rim, HB, DP - rim), P(hw - rim, HB, DP - rim), P(hw - rim, HB - 40, DP - rim), P(-hw + rim, HB - 40, DP - rim)]);
      ctx.fillStyle = shade(style.wood, 0.14, glowRgb, Math.min(0.5, pose.glow * 0.25));
      ctx.fill();
      if (pose.glow > 0.01) {
        const [cx, cy] = P(0, HB, DP / 2);
        ctx.save();
        poly(ctx, inner);
        ctx.clip();
        ctx.globalCompositeOperation = 'lighter';
        const gi = Math.min(1, pose.glow);
        const rg = ctx.createRadialGradient(cx, cy, 2, cx, cy, CHEST_W * 0.6);
        rg.addColorStop(0, `rgba(255,255,255,${gi})`);
        rg.addColorStop(0.16, `rgba(${glowRgb.r},${glowRgb.g},${glowRgb.b},${gi})`);
        rg.addColorStop(0.6, `rgba(${glowRgb.r},${glowRgb.g},${glowRgb.b},${gi * 0.35})`);
        rg.addColorStop(1, `rgba(${glowRgb.r},${glowRgb.g},${glowRgb.b},0)`);
        ctx.fillStyle = rg;
        ctx.fillRect(cx - CHEST_W, cy - CHEST_W, CHEST_W * 2, CHEST_W * 2);
        ctx.restore();
      }
    }

    // ---------- face avant (repère affine du plan z = 0) ----------
    ctx.save();
    // (x, ys) → (x·cosY + CX, ys + x·sinY·sinP)  avec ys = −y·cosP
    ctx.transform(COSY, SINY * SINP, 0, 1, CX, 0);
    this.drawBodyFront(ctx, style, pose, -HB * COSP, time, woodPat);
    ctx.restore();

    // ---------- couvercle ----------
    const pts = LID_PROFILE.map((p) => {
      const dy = p.y - HB;
      const dz = p.z - DP;
      return { y: HB + dy * ct - dz * st, z: DP + dy * st + dz * ct };
    });
    interface Strip {
      i: number;
      a: P2;
      b: P2;
      depth: number;
      front: boolean;
      light: number;
      spec: number;
    }
    // direction de vue (vers la caméra) dans le repère local
    const ex = -SINY * 0, ey = SINP, ez = -COSP * COSY;
    const strips: Strip[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dz = b.z - a.z, dy = b.y - a.y;
      const len = Math.hypot(dz, dy) || 1;
      const nz = -dy / len, ny = dz / len;
      const facing = ny * ey + nz * ez + 0 * ex;
      const lam = Math.max(0, ny * 0.8 - nz * 0.5);
      const spec = Math.pow(Math.max(0, ny * 0.7 - nz * 0.7), 10);
      strips.push({ i, a, b, depth: depthOf(0, (a.y + b.y) / 2, (a.z + b.z) / 2), front: facing > 0, light: lam, spec });
    }
    strips.sort((s1, s2) => s2.depth - s1.depth);
    const quad = (x0: number, x1: number, a: P2, b: P2, grow = 0.5): [number, number][] => {
      const q: [number, number][] = [P(x0, a.y, a.z), P(x1, a.y, a.z), P(x1, b.y, b.z), P(x0, b.y, b.z)];
      if (grow) {
        // léger chevauchement pour éviter les jointures
        const dy = Math.sign(q[3][1] - q[0][1]) * grow;
        q[0][1] -= dy;
        q[1][1] -= dy;
        q[2][1] += dy;
        q[3][1] += dy;
      }
      return q;
    };
    for (const s of strips) {
      if (s.front) {
        poly(ctx, quad(-hw, hw, s.a, s.b));
        ctx.fillStyle = shade(style.wood, 0.18 + s.light * 0.55);
        ctx.fill();
        if (PLANK_SEAMS.has(s.i)) {
          poly(ctx, quad(-hw, hw, s.a, { y: (s.a.y + s.b.y) / 2, z: (s.a.z + s.b.z) / 2 }, 0));
          ctx.fillStyle = 'rgba(0,0,0,0.6)';
          ctx.fill();
        }
        ctx.fillStyle = shade(style.metal, 0.22 + s.light * 0.45 + s.spec * 0.35, glowRgb, pose.heat * 0.45);
        for (const bx of BANDS) {
          poly(ctx, quad(bx * CHEST_W - BAND_W / 2, bx * CHEST_W + BAND_W / 2, s.a, s.b));
          ctx.fill();
        }
        if (style.heavy) {
          ctx.fillStyle = shade(style.trim, 0.2 + s.light * 0.45 + s.spec * 0.3);
          poly(ctx, quad(-hw, -hw + 16, s.a, s.b));
          ctx.fill();
          poly(ctx, quad(hw - 16, hw, s.a, s.b));
          ctx.fill();
        }
      } else {
        // intérieur du couvercle : bois sombre, éclairé par le trésor depuis le bas
        const lit = Math.min(1, pose.glow * 0.9);
        const near = Math.exp(-Math.max(0, (s.a.y + s.b.y) / 2 - HB) / 70);
        poly(ctx, quad(-hw + 3, hw - 3, s.a, s.b));
        ctx.fillStyle = shade(style.wood, 0.06 + 0.12 * near, glowRgb, lit * (0.05 + 0.3 * near));
        ctx.fill();
        if (PLANK_SEAMS.has(s.i)) {
          poly(ctx, quad(-hw + 3, hw - 3, s.a, { y: (s.a.y + s.b.y) / 2, z: (s.a.z + s.b.z) / 2 }, 0));
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.fill();
        }
        // bandes de fer vues de l'intérieur (rivets traversants)
        ctx.fillStyle = shade(style.metal, 0.12 + 0.2 * near, glowRgb, lit * 0.15 * near);
        for (const bx of BANDS) {
          poly(ctx, quad(bx * CHEST_W - 5, bx * CHEST_W + 5, s.a, s.b));
          ctx.fill();
        }
      }
    }
    // texture bois sur l'extérieur du couvercle
    const lidFront = strips.filter((s) => s.front);
    if (lidFront.length) {
      ctx.save();
      ctx.beginPath();
      for (const s of lidFront) {
        const q = quad(-hw, hw, s.a, s.b, 0.8);
        ctx.moveTo(q[0][0], q[0][1]);
        for (let k = 1; k < 4; k++) ctx.lineTo(q[k][0], q[k][1]);
        ctx.closePath();
      }
      ctx.clip();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = woodPat;
      ctx.fillRect(-hw - 40, -400, CHEST_W + 80, 400);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      const lg = ctx.createLinearGradient(-hw + CX, 0, hw + CX, 0);
      lg.addColorStop(0, 'rgba(0,0,0,0.42)');
      lg.addColorStop(0.2, 'rgba(0,0,0,0)');
      lg.addColorStop(0.8, 'rgba(0,0,0,0.05)');
      lg.addColorStop(1, 'rgba(0,0,0,0.4)');
      ctx.fillStyle = lg;
      ctx.fillRect(-hw - 40, -400, CHEST_W + 80, 400);
      ctx.restore();
      // rivets sur les bandes
      for (const s of lidFront) {
        if (s.i % 4 !== 3) continue;
        const y = (s.a.y + s.b.y) / 2, z = (s.a.z + s.b.z) / 2;
        for (const bx of BANDS) {
          for (const off of [-0.28, 0.28]) {
            const p = P(bx * CHEST_W + off * BAND_W, y, z);
            this.rivet(ctx, p[0], p[1], 3.3, style);
          }
        }
      }
      // liseré + moraillon sur le panneau frontal
      const frontStrip = strips.find((s) => s.i === 0);
      if (frontStrip?.front) {
        const a = pts[0], b = pts[2];
        ctx.fillStyle = shade(style.trim, 0.32);
        poly(ctx, quad(-hw, hw, a, { y: a.y + (b.y - a.y) * 0.3, z: a.z + (b.z - a.z) * 0.3 }, 0));
        ctx.fill();
        const e0 = P(-hw, a.y, a.z), e1 = P(hw, a.y, a.z);
        ctx.strokeStyle = shade(style.trim, 0.95);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(e0[0], e0[1]);
        ctx.lineTo(e1[0], e1[1]);
        ctx.stroke();
        if (style.ornate) this.drawLidOrnament(ctx, style, a, b);
        this.drawHasp(ctx, style, pose, a, b);
      }
      if (style.runes) this.drawLidRunes(ctx, style, pts, pose, time);
    }
    // flanc droit du couvercle (profil bombé)
    {
      const side = pts.map((p) => P(hw, p.y, p.z));
      poly(ctx, side);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = woodPat;
      ctx.fillRect(side[0][0] - 10, -420, 140, 420);
      ctx.fillStyle = `rgba(0,0,0,${0.5 - Math.min(0.3, pose.glow * 0.1)})`;
      ctx.fillRect(side[0][0] - 10, -420, 140, 420);
      ctx.restore();
      ctx.strokeStyle = shade(style.trim, 0.3);
      ctx.lineWidth = 7;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      side.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.stroke();
      ctx.strokeStyle = shade(style.trim, 0.55);
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // ---------- assombrissement ambiant ----------
    if (pose.dark > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(2,1,4,${Math.min(0.9, pose.dark)})`;
      poly(ctx, [P(-hw, 0, 0), P(hw, 0, 0), P(hw, 0, DP), P(hw, HB, DP), P(hw, HB, 0), P(-hw, HB, 0)]);
      ctx.fill();
      for (const s of strips) {
        if (!s.front) continue;
        poly(ctx, quad(-hw, hw, s.a, s.b));
        ctx.fill();
      }
      poly(ctx, pts.map((p) => P(hw, p.y, p.z)));
      ctx.fill();
      ctx.restore();
    }

    // ---------- fuite de lumière ----------
    if (pose.seam > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const s = Math.min(1.5, pose.seam);
      const p0 = P(-hw, HB, 0), p1 = P(hw, HB, 0), p2 = P(hw, HB, DP);
      ctx.lineCap = 'round';
      for (const [w, a] of [
        [16, 0.18],
        [7, 0.45],
        [2.5, 1],
      ]) {
        ctx.strokeStyle = a === 1 ? `rgba(255,255,255,${Math.min(1, s)})` : `rgba(${glowRgb.r},${glowRgb.g},${glowRgb.b},${Math.min(1, s * a)})`;
        ctx.lineWidth = w * (0.6 + s * 0.4);
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
      }
      const spr = glowSprite(glowRgb);
      ctx.globalAlpha = Math.min(1, s * 0.85);
      for (let i = -3; i <= 3; i++) {
        const fl = 0.7 + 0.3 * Math.sin(time * 13 + i * 2.1);
        const sz = 80 * fl * (0.6 + s * 0.5);
        const p = P(i * CHEST_W * 0.15, HB, 0);
        ctx.drawImage(spr, p[0] - sz / 2, p[1] - sz * 0.25, sz, sz * 0.5);
      }
      ctx.restore();
    }

    // ---------- voile lumineux sur la silhouette ----------
    // Teinté par la lumière de la rareté et plafonné : le bois et le fer restent lisibles (ART_DIRECTION §7).
    if (pose.flash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fc = glowRgb;
      ctx.fillStyle = `rgba(${(fc.r + 255) >> 1},${(fc.g + 244) >> 1},${(fc.b + 225) >> 1},${Math.min(SILHOUETTE_FLASH_MAX, pose.flash * SILHOUETTE_FLASH_MAX)})`;
      poly(ctx, [P(-hw, 0, 0), P(hw, 0, 0), P(hw, 0, DP), P(hw, HB, DP), P(hw, HB, 0), P(-hw, HB, 0)]);
      ctx.fill();
      for (const s of strips) {
        poly(ctx, quad(-hw, hw, s.a, s.b));
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private rivet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, style: ChestStyle): void {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.arc(x + 0.7, y + 1, r, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r);
    g.addColorStop(0, shade(style.trim, 1.05));
    g.addColorStop(0.5, shade(style.trim, 0.5));
    g.addColorStop(1, shade(style.trim, 0.15));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBodyFront(ctx: CanvasRenderingContext2D, style: ChestStyle, pose: ChestPose, yTop: number, time: number, woodPat: CanvasPattern | string): void {
    const W = CHEST_W;
    const hw = W / 2;
    const H = -yTop;
    ctx.fillStyle = woodPat;
    ctx.fillRect(-hw, yTop, W, H);
    const planks = 3;
    for (let i = 1; i < planks; i++) {
      const y = yTop + (H * i) / planks;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(-hw, y - 1.4, W, 2.8);
      ctx.fillStyle = 'rgba(255,220,180,0.07)';
      ctx.fillRect(-hw, y + 1.4, W, 1.2);
    }
    // occlusion + éclairage des torches
    const vg = ctx.createLinearGradient(0, yTop, 0, 0);
    vg.addColorStop(0, 'rgba(255,200,150,0.06)');
    vg.addColorStop(0.5, 'rgba(0,0,0,0.12)');
    vg.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(-hw, yTop, W, H);
    const lg = ctx.createLinearGradient(-hw, 0, hw, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0.38)');
    lg.addColorStop(0.25, 'rgba(255,180,110,0.05)');
    lg.addColorStop(0.7, 'rgba(0,0,0,0.05)');
    lg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = lg;
    ctx.fillRect(-hw, yTop, W, H);

    for (const bx of BANDS) {
      const x0 = bx * W - BAND_W / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x0 + 3, yTop, BAND_W, H);
      const g = ctx.createLinearGradient(x0, 0, x0 + BAND_W, 0);
      g.addColorStop(0, shade(style.metal, 0.14, pose.glowColor, pose.heat * 0.4));
      g.addColorStop(0.28, shade(style.metal, 0.7, pose.glowColor, pose.heat * 0.4));
      g.addColorStop(0.55, shade(style.metal, 0.45, pose.glowColor, pose.heat * 0.4));
      g.addColorStop(1, shade(style.metal, 0.1, pose.glowColor, pose.heat * 0.4));
      ctx.fillStyle = g;
      ctx.fillRect(x0, yTop, BAND_W, H);
      for (let i = 0; i < 4; i++) {
        const y = yTop + 13 + (i * (H - 26)) / 3;
        this.rivet(ctx, x0 + BAND_W * 0.24, y, 3.2, style);
        this.rivet(ctx, x0 + BAND_W * 0.76, y, 3.2, style);
      }
    }
    const rim = (y: number, h: number) => {
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, shade(style.trim, 0.9));
      g.addColorStop(0.35, shade(style.trim, 0.45));
      g.addColorStop(1, shade(style.trim, 0.08));
      ctx.fillStyle = g;
      ctx.fillRect(-hw - 1, y, W + 2, h);
    };
    rim(yTop, 9);
    rim(-12, 12);
    for (const sx of [-1, 1]) {
      ctx.fillStyle = shade(style.trim, 0.38);
      ctx.beginPath();
      ctx.moveTo(sx * hw, yTop);
      ctx.lineTo(sx * (hw - 34), yTop);
      ctx.lineTo(sx * (hw - 34), yTop + 10);
      ctx.lineTo(sx * (hw - 10), yTop + 10);
      ctx.lineTo(sx * (hw - 10), yTop + 36);
      ctx.lineTo(sx * hw, yTop + 36);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sx * hw, 0);
      ctx.lineTo(sx * (hw - 34), 0);
      ctx.lineTo(sx * (hw - 34), -12);
      ctx.lineTo(sx * (hw - 10), -12);
      ctx.lineTo(sx * (hw - 10), -36);
      ctx.lineTo(sx * hw, -36);
      ctx.closePath();
      ctx.fill();
      this.rivet(ctx, sx * (hw - 6), yTop + 26, 3, style);
      this.rivet(ctx, sx * (hw - 6), -26, 3, style);
      if (style.spikes) {
        ctx.fillStyle = shade(style.trim, 0.85);
        for (const yy of [yTop + 18, -22]) {
          ctx.beginPath();
          ctx.moveTo(sx * hw, yy - 6);
          ctx.lineTo(sx * (hw + 18), yy);
          ctx.lineTo(sx * hw, yy + 6);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    if (style.chains) this.drawChains(ctx, style, yTop, H);
    this.drawLockPlate(ctx, style, pose, yTop, time);
    const spill = Math.min(1, pose.seam * 0.8 + pose.glow * 0.5);
    if (spill > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const c = pose.glowColor;
      const g = ctx.createLinearGradient(0, yTop, 0, yTop + H * 0.85);
      g.addColorStop(0, `rgba(${c.r},${c.g},${c.b},${0.5 * spill})`);
      g.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(-hw, yTop, W, H);
      ctx.restore();
    }
  }

  private drawLockPlate(ctx: CanvasRenderingContext2D, style: ChestStyle, pose: ChestPose, yTop: number, time: number): void {
    const w = 58, h = 62;
    ctx.save();
    ctx.translate(0, yTop + 4);
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(w / 2, 0);
    ctx.lineTo(w / 2, h * 0.55);
    ctx.quadraticCurveTo(w / 2, h * 0.85, 0, h);
    ctx.quadraticCurveTo(-w / 2, h * 0.85, -w / 2, h * 0.55);
    ctx.closePath();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    const g = ctx.createLinearGradient(-w / 2, 0, w / 2, h);
    g.addColorStop(0, shade(style.trim, 0.95));
    g.addColorStop(0.45, shade(style.trim, 0.5));
    g.addColorStop(1, shade(style.trim, 0.14));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = shade(style.trim, 0.04);
    ctx.lineWidth = 2;
    ctx.stroke();
    if (style.skull) {
      ctx.fillStyle = shade(style.trim, 0.08);
      ctx.beginPath();
      ctx.arc(-8, h * 0.42, 5, 0, Math.PI * 2);
      ctx.arc(8, h * 0.42, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!pose.lockBroken) {
      ctx.fillStyle = '#050403';
      ctx.beginPath();
      ctx.arc(0, h * 0.62, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-3, h * 0.64);
      ctx.lineTo(3, h * 0.64);
      ctx.lineTo(4.5, h * 0.84);
      ctx.lineTo(-4.5, h * 0.84);
      ctx.closePath();
      ctx.fill();
    } else {
      const c = pose.glowColor;
      ctx.fillStyle = '#0a0705';
      ctx.beginPath();
      ctx.ellipse(0, h * 0.66, 11, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createRadialGradient(0, h * 0.66, 0, 0, h * 0.66, 20);
      lg.addColorStop(0, `rgba(255,255,255,${Math.min(1, pose.glow)})`);
      lg.addColorStop(0.5, `rgba(${c.r},${c.g},${c.b},${Math.min(1, pose.glow) * 0.6})`);
      lg.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
      ctx.fillStyle = lg;
      ctx.fillRect(-22, h * 0.66 - 22, 44, 44);
      ctx.globalCompositeOperation = 'source-over';
    }
    const gem = hexToRgb(style.gem);
    const pulse = pose.gem * (0.75 + 0.25 * Math.sin(time * 3));
    ctx.fillStyle = `rgb(${gem.r * 0.3},${gem.g * 0.3},${gem.b * 0.3})`;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.12);
    ctx.lineTo(9, h * 0.27);
    ctx.lineTo(0, h * 0.42);
    ctx.lineTo(-9, h * 0.27);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgb(${gem.r},${gem.g},${gem.b})`;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.15);
    ctx.lineTo(6, h * 0.27);
    ctx.lineTo(0, h * 0.27);
    ctx.lineTo(-6, h * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, pulse);
    const spr = glowSprite(gem);
    const sz = 40 + pulse * 40;
    ctx.drawImage(spr, -sz / 2, h * 0.27 - sz / 2, sz, sz);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  private drawHasp(ctx: CanvasRenderingContext2D, style: ChestStyle, pose: ChestPose, a: P2, b: P2): void {
    // a = bas du panneau frontal, b = haut ; le moraillon descend sous le bord
    const dy = a.y - b.y, dz = a.z - b.z;
    const len = Math.hypot(dy, dz) || 1;
    const ext = pose.lockBroken ? 6 : 22;
    const bottom = { y: a.y + (dy / len) * ext, z: a.z + (dz / len) * ext };
    const top = { y: b.y - (dy / len) * 2, z: b.z - (dz / len) * 2 };
    const w = 13;
    const q: [number, number][] = [P(-w, top.y, top.z), P(w, top.y, top.z), P(w, bottom.y, bottom.z), P(0, bottom.y - (dy / len) * -5, bottom.z - (dz / len) * -5), P(-w, bottom.y, bottom.z)];
    ctx.fillStyle = shade(style.trim, 0.62);
    poly(ctx, q);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const r = P(0, top.y + (dy / len) * 8, top.z + (dz / len) * 8);
    this.rivet(ctx, r[0], r[1], 3.2, style);
    if (!pose.lockBroken) {
      const tip = P(0, bottom.y, bottom.z);
      const px = tip[0], py = tip[1] + 2;
      ctx.strokeStyle = shade(style.metal, 0.75);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(px, py + 5, 8, Math.PI, 0);
      ctx.stroke();
      const pg = ctx.createLinearGradient(px - 13, 0, px + 13, 0);
      pg.addColorStop(0, shade(style.metal, 0.12));
      pg.addColorStop(0.35, shade(style.metal, 0.85));
      pg.addColorStop(1, shade(style.metal, 0.15));
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.roundRect(px - 13, py + 5, 26, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#080605';
      ctx.fillRect(px - 1.5, py + 12, 3, 8);
    }
  }

  private drawChains(ctx: CanvasRenderingContext2D, style: ChestStyle, yTop: number, H: number): void {
    ctx.save();
    ctx.lineWidth = 3;
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const x = dir * (-CHEST_W / 2 + 10 + t * (CHEST_W - 20)) * 0.98;
        const y = yTop + 14 + t * (H - 30) * 0.9 + Math.sin(t * Math.PI) * 6;
        ctx.strokeStyle = shade(style.metal, i % 2 ? 0.75 : 0.35);
        ctx.beginPath();
        ctx.ellipse(x, y, i % 2 ? 9 : 5, i % 2 ? 5 : 8, dir * 0.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawLidOrnament(ctx: CanvasRenderingContext2D, style: ChestStyle, a: P2, b: P2): void {
    ctx.strokeStyle = shade(style.trim, 0.95);
    ctx.lineWidth = 1.3;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const x = s * (24 + t * (CHEST_W * 0.27 - 42));
        const k = 0.5 + Math.sin(t * Math.PI * 3) * 0.22;
        const p = P(x, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
        if (i === 0) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      }
      ctx.stroke();
    }
  }

  private drawLidRunes(ctx: CanvasRenderingContext2D, style: ChestStyle, pts: P2[], pose: ChestPose, time: number): void {
    const c = hexToRgb(style.runes!);
    const mid = pts[Math.floor(pts.length / 2) - 3];
    const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈ';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.font = '600 15px Cinzel, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 6; i++) {
      const x = -66 + i * 26.4;
      const p = P(x, mid.y, mid.z);
      const fl = 0.45 + 0.35 * Math.sin(time * 2.2 + i * 1.3) + pose.runeGlow;
      ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${Math.min(1, fl)})`;
      ctx.fillText(glyphs[i % glyphs.length], p[0], p[1]);
    }
    ctx.restore();
  }
}
