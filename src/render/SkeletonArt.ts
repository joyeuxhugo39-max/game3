/**
 * SkeletonArt — squelette guerrier anatomique, vu de face (ART_DIRECTION §4, défaut A1).
 *
 * Repère local de `drawEnemy` : origine aux pieds, y vers le haut négatif, hauteur ≈ 104 unités.
 * Anatomie dessinée : crâne (voûte, orbites, arcades, pommettes, cavité nasale, maxillaire et dents,
 * mandibule articulée), vertèbres cervicales et lombaires, clavicules, omoplates, sternum, côtes vraies,
 * fausses et flottantes avec l'arc costal, bassin (ailes iliaques, sacrum, trous obturés, symphyse),
 * os longs avec épiphyses (humérus, radius + ulna, fémur, tibia + fibula), rotules, mains et pieds.
 * Restes : épaulière de fer rouillé, baudrier, ceinture et pagne en lambeaux, épée rouillée ébréchée.
 * Os ivoire patiné : la teinte vient de `p.tint` (crypte, goule, noyé…), ombres brun-gris.
 */
import type { ActorPose } from './ActorArt';
import { glowSprite } from './sprites';

export type V = { x: number; y: number };
export const v = (x: number, y: number): V => ({ x, y });
export const add = (a: V, b: V): V => v(a.x + b.x, a.y + b.y);
export const sub = (a: V, b: V): V => v(a.x - b.x, a.y - b.y);
export const mul = (a: V, k: number): V => v(a.x * k, a.y * k);
export const mix = (a: V, b: V, t: number): V => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
export const len = (a: V) => Math.hypot(a.x, a.y) || 1;
export const norm = (a: V) => mul(a, 1 / len(a));
export const perp = (a: V): V => v(-a.y, a.x);
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export function rot(p: V, a: number): V {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return v(p.x * c - p.y * s, p.x * s + p.y * c);
}

// ---------------------------------------------------------------------------
// Mort : effondrement des os (défaut A6)
// ---------------------------------------------------------------------------

/** Durée de la mort d'un squelette (s) : chute ≈ 0,7 s, os au sol, puis fondu sur le dernier quart. */
export const DEATH_DUR = 1.6;

/** Avancement de l'effondrement, en temps de jeu, à partir de `p.dead` (0..1 sur `DEATH_DUR`). */
export interface Fall {
  /** Les jambes cèdent (accélération de la chute). */
  k1: number;
  /** Le buste bascule et se couche. */
  k2: number;
  /** Le crâne se détache et tombe. */
  k3: number;
  /** Le crâne roule après l'impact. */
  roll: number;
  /** Cliquetis des os qui rebondissent au sol (oscillation amortie). */
  rattle: number;
  /** Côté de la chute à l'écran (−1 / +1). */
  side: number;
}

export function fallOf(dead: number, side: number): Fall | null {
  if (dead <= 0) return null;
  const s = dead * DEATH_DUR;
  const grav = (x: number) => x * x;
  const land = 0.66;
  return {
    k1: grav(clamp01((s - 0.06) / 0.4)),
    k2: grav(clamp01((s - 0.2) / 0.46)),
    k3: grav(clamp01((s - 0.3) / 0.36)),
    roll: 1 - (1 - clamp01((s - land) / 0.55)) ** 3,
    rattle: s > land ? Math.exp(-(s - land) * 8) * Math.sin((s - land) * 38) : 0,
    side,
  };
}

/** Sol du repère local : aucun os ne passe dessous. */
const GROUND = -1.5;

/** Bassin et buste couchés : le bassin tombe sur les talons, le buste bascule sur le côté. */
export function fallTrunk(pelvis: V, torsoA: number, F: Fall): { pelvis: V; pelvisA: number; torsoA: number; neck: V } {
  // le bassin recule à l'opposé de la chute : le tas d'os reste centré sur l'ombre de contact
  const pN = v(pelvis.x - F.side * 13 * F.k1, pelvis.y + (-12 - pelvis.y) * F.k1 + F.rattle * 0.8);
  const tA = torsoA + (F.side * 1.42 - torsoA) * F.k2;
  return { pelvis: pN, pelvisA: F.side * 0.35 * F.k1, torsoA: tA, neck: add(pN, rot(v(0, -35.5), tA)) };
}

/**
 * Segment d'un membre pendant la chute : l'enfant garde son décalage au parent (os de longueur constante),
 * amené vers sa pose couchée `lying`, et jamais sous le sol.
 */
export function fallLimb(parent0: V, child0: V, parentN: V, lying: V, k: number): V {
  const p = add(parentN, mix(sub(child0, parent0), lying, k));
  return v(p.x, Math.min(GROUND, p.y));
}

/** Crâne : suit le cou, se détache (k3), tombe au sol à côté du buste et roule. */
export function fallSkull(attached: V, headA: number, jaw: number, neckN: V, F: Fall, detach: boolean): { atlas: V; headA: number; jaw: number } {
  if (!detach) return { atlas: attached, headA: headA + (F.side * 0.9 - headA) * F.k2, jaw: jaw + (0.7 - jaw) * F.k2 };
  const hA = headA + (F.side * (0.5 + F.roll * 1.1) - headA) * F.k3;
  const ground = v(neckN.x + F.side * (5 + F.roll * 9), -5 - 3 * Math.abs(Math.sin(hA)) + F.rattle * 1.5);
  return { atlas: mix(attached, ground, F.k3), headA: hA, jaw: jaw + (0.95 - jaw) * F.k3 - F.roll * 0.35 };
}

// ---------------------------------------------------------------------------
// Matière
// ---------------------------------------------------------------------------

export type C3 = [number, number, number];
const hexCache = new Map<string, C3>();
export function hex(h: string): C3 {
  let c = hexCache.get(h);
  if (!c) {
    const n = parseInt(h.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    hexCache.set(h, c);
  }
  return c;
}
export const lerpC = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scaleC = (a: C3, k: number): C3 => [a[0] * k, a[1] * k, a[2] * k];
export const css = (c: C3, a = 1) => `rgba(${Math.min(255, c[0]) | 0},${Math.min(255, c[1]) | 0},${Math.min(255, c[2]) | 0},${a})`;

export interface BoneMat {
  hi: string;
  mid: string;
  lo: string;
  deep: string;
  stain: string;
}
const matCache = new Map<string, BoneMat>();
/** `k` : éclairement (1 = buste ; < 1 vers les pieds, loin des torches). */
export function boneMat(tint: string, k = 1): BoneMat {
  const key = `${tint}|${k}`;
  let m = matCache.get(key);
  if (!m) {
    const b = scaleC(hex(tint), k);
    m = {
      hi: css(lerpC(b, [255, 246, 226], 0.32)),
      mid: css(scaleC(b, 0.84)),
      lo: css(lerpC(scaleC(b, 0.4), [58, 46, 38], 0.5)),
      deep: css(lerpC(scaleC(b, 0.12), [14, 10, 10], 0.6)),
      stain: css(lerpC(scaleC(b, 0.55), [92, 64, 40], 0.55), 0.45),
    };
    matCache.set(key, m);
  }
  return m;
}

export const INK = 'rgba(8,6,8,0.8)';
/** Lumière principale : torche en haut à gauche. */
export const LIGHT = norm(v(-0.6, -0.8));

export const RUST: [string, string, string] = ['#24170f', '#5e4130', '#9c7b62'];
export const CLOTH: [string, string, string] = ['#140b0a', '#3b1d17', '#5e3226'];
export const STRAP: [string, string, string] = ['#100a07', '#2e1f16', '#58402e'];

export function glowAt(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number): void {
  if (a <= 0.01) return;
  const c = hex(color);
  const spr = glowSprite({ r: c[0], g: c[1], b: c[2] });
  const op = ctx.globalCompositeOperation;
  const ga = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = ga * Math.min(1, a);
  ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = ga;
  ctx.globalCompositeOperation = op;
}

/** Dégradé d'éclairage à travers une forme centrée en `c`, de rayon `r`, perpendiculaire à `d`. */
export function crossGrad(ctx: CanvasRenderingContext2D, c: V, d: V, r: number, m: BoneMat): CanvasGradient {
  let n = perp(norm(d));
  if (n.x * LIGHT.x + n.y * LIGHT.y < 0) n = mul(n, -1);
  // n pointe vers la lumière : côté éclairé en +n
  const g = ctx.createLinearGradient(c.x + n.x * r, c.y + n.y * r, c.x - n.x * r, c.y - n.y * r);
  g.addColorStop(0, m.hi);
  g.addColorStop(0.42, m.mid);
  g.addColorStop(1, m.lo);
  return g;
}

/** Dégradé radial « éclairé en haut à gauche » pour une forme ronde. */
export function ballGrad(ctx: CanvasRenderingContext2D, c: V, r: number, m: BoneMat): CanvasGradient {
  const g = ctx.createRadialGradient(c.x + LIGHT.x * r * 0.45, c.y + LIGHT.y * r * 0.45, r * 0.1, c.x, c.y, r * 1.15);
  g.addColorStop(0, m.hi);
  g.addColorStop(0.55, m.mid);
  g.addColorStop(1, m.lo);
  return g;
}

/** Remplit le tracé courant : liseré d'encre (extérieur) puis matière. */
export function inkFill(ctx: CanvasRenderingContext2D, fill: string | CanvasGradient, ink = 1.2): void {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = ink * 2;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
}

/**
 * Os long : diaphyse étranglée au milieu, épiphyses renflées aux deux bouts (une ou deux
 * condyles), ombrage cylindrique et ligne d'ombre le long du fût.
 */
export function longBone(ctx: CanvasRenderingContext2D, a: V, b: V, ra: number, rb: number, w: number, m: BoneMat, twinA = false, twinB = false): void {
  const d = norm(sub(b, a));
  const n = perp(d);
  const mid = mix(a, b, 0.5);
  ctx.beginPath();
  const knob = (c: V, r: number, twin: boolean) => {
    if (twin) {
      for (const s of [-1, 1]) {
        const q = add(c, mul(n, s * r * 0.48));
        ctx.moveTo(q.x + r * 0.62, q.y);
        ctx.arc(q.x, q.y, r * 0.62, 0, Math.PI * 2);
      }
    } else {
      ctx.moveTo(c.x + r, c.y);
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    }
  };
  knob(a, ra, twinA);
  knob(b, rb, twinB);
  const a1 = add(a, mul(n, w / 2));
  const a2 = add(a, mul(n, -w / 2));
  const b1 = add(b, mul(n, w / 2));
  const b2 = add(b, mul(n, -w / 2));
  const m1 = add(mid, mul(n, w * 0.34));
  const m2 = add(mid, mul(n, -w * 0.34));
  ctx.moveTo(a1.x, a1.y);
  ctx.quadraticCurveTo(m1.x, m1.y, b1.x, b1.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.quadraticCurveTo(m2.x, m2.y, a2.x, a2.y);
  ctx.closePath();
  inkFill(ctx, crossGrad(ctx, mid, d, Math.max(ra, rb, w), m));
  // ligne d'ombre du fût (côté opposé à la lumière)
  let s = n;
  if (s.x * LIGHT.x + s.y * LIGHT.y > 0) s = mul(s, -1);
  const p0 = add(add(a, mul(d, ra * 1.1)), mul(s, w * 0.16));
  const p1 = add(add(b, mul(d, -rb * 1.1)), mul(s, w * 0.16));
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.quadraticCurveTo(mid.x + s.x * w * 0.1, mid.y + s.y * w * 0.1, p1.x, p1.y);
  ctx.strokeStyle = m.stain;
  ctx.lineWidth = w * 0.22;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** Os en tracé (côte, clavicule) : encre, matière, reflet. */
export function strokeBone(ctx: CanvasRenderingContext2D, path: () => void, w: number, color: string, hi: string | null): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path();
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + 2.2;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
  if (hi) {
    ctx.save();
    ctx.translate(-0.25, -0.35);
    path();
    ctx.strokeStyle = hi;
    ctx.lineWidth = w * 0.32;
    ctx.stroke();
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Squelette articulé
// ---------------------------------------------------------------------------

export interface SRig {
  pelvis: V;
  pelvisA: number;
  neck: V;
  torsoA: number;
  atlas: V;
  headA: number;
  jaw: number;
  shL: V;
  shR: V;
  elL: V;
  elR: V;
  haL: V;
  haR: V;
  hipL: V;
  hipR: V;
  knL: V;
  knR: V;
  anL: V;
  anR: V;
  /** Angle de l'épée (0 = pointe en haut, sens horaire). */
  swordA: number;
}

function rigFor(p: ActorPose): SRig {
  const t = p.t;
  const w = clamp01(p.windup);
  const a = clamp01(p.attack);
  const h = clamp01(p.hurt);
  const sway = Math.sin(t * 2.2);
  // tic de mort-vivant : petits à-coups irréguliers
  const twitch = Math.max(0, Math.sin(t * 9.3) * Math.sin(t * 1.9)) * 0.6;
  const crouch = w * 3 + a * 2.2;
  const pelvis = v(sway * 0.7 - a * 2.5 + h * 1.5, -46.5 + crouch + twitch * 0.3);
  // armé : le buste s'enroule en arrière, côté épée levé ; frappe : il plonge dans le coup
  const torsoA = sway * 0.015 - w * 0.09 + a * 0.15 - h * 0.1;
  const neck = add(pelvis, rot(v(0, -35.5), torsoA));
  const shTilt = torsoA - w * 0.12 + a * 0.1;
  const shL = add(neck, rot(v(-14.5, 3.2), shTilt));
  const shR = add(neck, rot(v(14.5, 3.2), shTilt));
  const atlas = add(neck, rot(v(0, -6.5), torsoA));
  const headA = torsoA * 0.6 + Math.sin(t * 1.4) * 0.05 + twitch * 0.08 - w * 0.08 + a * 0.06 + h * 0.22 + (p.stun ? Math.sin(t * 3) * 0.18 : 0);
  const jaw = clamp01(w * 0.75 + a * 0.5 + h * 0.4 + (p.stun ? 0.55 : 0) + twitch * 0.25);

  // bras de l'épée (côté +x) : repos → armé au-dessus de la tête → taille en diagonale
  const restE = add(shR, v(5, 15));
  const restH = add(restE, v(-1.5, 13));
  const windE = add(shR, v(7.5, -12));
  const windH = add(shR, v(-1, -27));
  const hitE = add(shR, v(-5, 13));
  const hitH = add(neck, v(-13, 31));
  let elR = mix(mix(restE, windE, w), hitE, a);
  let haR = mix(mix(restH, windH, w), hitH, a);
  let swordA = 0.42 + (-0.95 - 0.42) * w;
  swordA = swordA + (-2.25 - swordA) * a;
  // bras libre (côté −x) : pendant, écarté pour l'équilibre à l'armé, rejeté en arrière à la frappe
  let elL = mix(mix(add(shL, v(-3.5, 17)), add(shL, v(-9, 11)), w), add(shL, v(-7, 13)), a);
  let haL = mix(mix(add(shL, v(-2.5, 33)), add(shL, v(-17, 20)), w), add(shL, v(-12, 25)), a);
  if (h > 0) {
    // coup reçu : les bras se soulèvent, secoués
    elR = add(elR, v(2 * h, -3 * h));
    haR = add(haR, v(3 * h, -5 * h));
    elL = add(elL, v(-2 * h, -3 * h));
    haL = add(haL, v(-4 * h, -6 * h));
  }
  const hipL = add(pelvis, rot(v(-9.3, 0.6), torsoA * 0.3));
  const hipR = add(pelvis, rot(v(9.3, 0.6), torsoA * 0.3));
  const anL = v(-11 - a * 2, -3.2);
  const anR = v(11 + w * 1.2, -3.2);
  const knL = add(mix(hipL, anL, 0.5), v(-0.6 - crouch * 0.5, 0.6));
  const knR = add(mix(hipR, anR, 0.5), v(0.6 + crouch * 0.5, 0.6));
  const F = fallOf(p.dead, 1);
  if (!F) return { pelvis, pelvisA: torsoA * 0.3, neck, torsoA, atlas, headA, jaw, shL, shR, elL, elR, haL, haR, hipL, hipR, knL, knR, anL, anR, swordA };
  // mort : les jambes cèdent, le buste se couche côté épée, le crâne roule, l'épée tombe à plat
  const T = fallTrunk(pelvis, torsoA, F);
  const sd = F.side;
  const shLN = add(T.neck, rot(v(-14.5, 3.2), T.torsoA));
  const shRN = add(T.neck, rot(v(14.5, 3.2), T.torsoA));
  const hipLN = add(T.pelvis, rot(v(-9.3, 0.6), T.pelvisA));
  const hipRN = add(T.pelvis, rot(v(9.3, 0.6), T.pelvisA));
  const knLN = fallLimb(hipL, knL, hipLN, v(-13 + sd * 3, 6), F.k1);
  const knRN = fallLimb(hipR, knR, hipRN, v(13 + sd * 3, 6), F.k1);
  const elLN = fallLimb(shL, elL, shLN, v(sd * 8 - 3, 13), F.k1);
  const elRN = fallLimb(shR, elR, shRN, v(sd * 8 + 3, 13), F.k1);
  const sk = fallSkull(add(T.neck, rot(v(0, -6.5), T.torsoA)), headA, jaw, T.neck, F, true);
  return {
    pelvis: T.pelvis,
    pelvisA: T.pelvisA,
    neck: T.neck,
    torsoA: T.torsoA,
    atlas: sk.atlas,
    headA: sk.headA,
    jaw: sk.jaw,
    shL: shLN,
    shR: shRN,
    elL: elLN,
    elR: elRN,
    haL: fallLimb(elL, haL, elLN, v(sd * 9 - 2, 11), F.k1),
    haR: fallLimb(elR, haR, elRN, v(sd * 9 + 2, 11), F.k1),
    hipL: hipLN,
    hipR: hipRN,
    knL: knLN,
    knR: knRN,
    anL: fallLimb(knL, anL, knLN, v(-5 + sd * 4, 10), F.k1),
    anR: fallLimb(knR, anR, knRN, v(5 + sd * 4, 10), F.k1),
    swordA: swordA + (sd * 1.55 - swordA) * F.k2,
  };
}

// ----- Membres -----

export function drawLeg(ctx: CanvasRenderingContext2D, hip: V, kn: V, an: V, side: number, m: BoneMat): void {
  // fémur : tête sphérique, col, deux condyles au genou
  const neckP = add(hip, v(side * 1.6, 1.4));
  longBone(ctx, neckP, kn, 2.2, 2.7, 2.7, m, false, true);
  ctx.beginPath();
  ctx.arc(hip.x, hip.y, 2.5, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, hip, 2.5, m));
  // grand trochanter
  const tro = add(neckP, v(side * 2.2, 0.8));
  ctx.beginPath();
  ctx.arc(tro.x, tro.y, 1.6, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, tro, 1.6, m), 0.9);
  // fibula (latérale, fine) puis tibia (médial, fort)
  const d = norm(sub(an, kn));
  const nl = mul(perp(d), side > 0 ? -1 : 1); // vers l'extérieur
  const fibA = add(add(kn, mul(nl, 2.1)), mul(d, 2.2));
  const fibB = add(an, mul(nl, 1.7));
  longBone(ctx, fibA, fibB, 1.2, 1.3, 1.1, m);
  longBone(ctx, add(kn, mul(d, 1.2)), add(an, mul(nl, -0.4)), 2.6, 1.9, 2.3, m, true, false);
  // rotule
  const pa = add(kn, v(0, -0.6));
  ctx.beginPath();
  ctx.ellipse(pa.x, pa.y, 1.7, 2.1, 0, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, pa, 2, m), 0.9);
  drawFoot(ctx, an, side, m);
}

/** Pied vu de face, orienté vers le spectateur : tarse, métatarses en éventail, orteils. */
function drawFoot(ctx: CanvasRenderingContext2D, an: V, side: number, m: BoneMat): void {
  const tal = add(an, v(0, 1.2));
  ctx.beginPath();
  ctx.ellipse(tal.x, tal.y, 2.8, 1.9, 0, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, tal, 2.6, m), 0.9);
  for (let i = 0; i < 5; i++) {
    const u = i / 4 - 0.5; // -0.5 … 0.5
    const base = add(tal, v(u * 3.2 + side * 0.4, 1.2));
    const tip = add(tal, v(u * 7.4 + side * 1.2, 4.6 - Math.abs(u) * 1.4));
    strokeBone(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(tip.x, tip.y);
    }, i === (side > 0 ? 0 : 4) ? 1.3 : 0.95, m.mid, null);
  }
}

export function drawArm(ctx: CanvasRenderingContext2D, sh: V, el: V, ha: V, side: number, m: BoneMat, grip: boolean): void {
  // humérus : tête ronde à l'épaule, deux condyles au coude
  longBone(ctx, sh, el, 2.4, 2.1, 2.1, m, false, true);
  // radius + ulna, légèrement écartés (deux os, jamais un seul trait)
  const d = norm(sub(ha, el));
  const n = perp(d);
  longBone(ctx, add(el, mul(n, 1.0)), add(ha, mul(n, 0.7)), 1.25, 1.2, 1.15, m);
  longBone(ctx, add(el, mul(n, -1.0)), add(ha, mul(n, -0.6)), 1.5, 1.05, 1.25, m);
  drawHand(ctx, ha, d, side, m, grip);
}

/** Main : carpe, métacarpes et phalanges ; poing serré sur la poignée si `grip`. */
export function drawHand(ctx: CanvasRenderingContext2D, wr: V, d: V, side: number, m: BoneMat, grip: boolean): void {
  const n = perp(d);
  const carp = add(wr, mul(d, 1.4));
  ctx.beginPath();
  ctx.ellipse(carp.x, carp.y, 2.1, 1.7, Math.atan2(d.y, d.x), 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, carp, 2, m), 0.8);
  for (let i = 0; i < 4; i++) {
    const u = (i - 1.5) * 0.85;
    const b0 = add(carp, mul(n, u));
    if (grip) {
      // doigts recourbés autour de la poignée
      const k1 = add(b0, mul(d, 3));
      const k2 = add(k1, add(mul(n, -side * 1.6), mul(d, 0.6)));
      strokeBone(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(b0.x, b0.y);
        ctx.quadraticCurveTo(k1.x, k1.y, k2.x, k2.y);
      }, 0.85, m.mid, null);
    } else {
      const tip = add(b0, add(mul(d, 5.6 - Math.abs(u) * 0.9), mul(n, u * 0.5)));
      const kn = mix(b0, tip, 0.5);
      strokeBone(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(b0.x, b0.y);
        ctx.quadraticCurveTo(kn.x + n.x * 0.4, kn.y + n.y * 0.4, tip.x, tip.y);
      }, 0.8, m.mid, null);
    }
  }
  // pouce
  const th0 = add(carp, mul(n, side * 1.8));
  const th1 = add(th0, add(mul(d, 2.4), mul(n, side * 1.6)));
  strokeBone(ctx, () => {
    ctx.beginPath();
    ctx.moveTo(th0.x, th0.y);
    ctx.lineTo(th1.x, th1.y);
  }, 0.9, m.mid, null);
}

// ----- Tronc (repère du buste : origine à la base du cou, y vers le bas) -----

export function drawSpine(ctx: CanvasRenderingContext2D, y0: number, y1: number, n: number, w: number, m: BoneMat, dark: boolean): void {
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / n;
    const h = ((y1 - y0) / n) * 0.78;
    const ww = w * (dark ? 1 : 1 + i * 0.04);
    ctx.beginPath();
    ctx.roundRect(-ww / 2, y - h / 2, ww, h, h * 0.35);
    if (!dark) {
      // apophyses transverses
      ctx.moveTo(-ww / 2, y - h * 0.15);
      ctx.lineTo(-ww / 2 - 2.4, y - h * 0.3);
      ctx.lineTo(-ww / 2 - 2.4, y + h * 0.05);
      ctx.lineTo(-ww / 2, y + h * 0.2);
      ctx.moveTo(ww / 2, y - h * 0.15);
      ctx.lineTo(ww / 2 + 2.4, y - h * 0.3);
      ctx.lineTo(ww / 2 + 2.4, y + h * 0.05);
      ctx.lineTo(ww / 2, y + h * 0.2);
    }
    inkFill(ctx, dark ? m.lo : ballGrad(ctx, v(0, y), w, m), 0.8);
  }
}

const RIB_W = [7, 9.6, 11.6, 12.7, 13.2, 13.2, 12.8];

export function drawRibCage(ctx: CanvasRenderingContext2D, m: BoneMat, t: number): void {
  // omoplates, derrière la cage
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 11.5, 2.2);
    ctx.quadraticCurveTo(s * 15.8, 2.6, s * 16, 5);
    ctx.lineTo(s * 13.2, 14);
    ctx.quadraticCurveTo(s * 11.5, 9, s * 11.5, 2.2);
    inkFill(ctx, m.lo, 0.8);
  }
  // fond de cage : obscurité intérieure (volume), colonne thoracique visible entre les côtes
  ctx.beginPath();
  ctx.moveTo(-6, 1.5);
  ctx.bezierCurveTo(-14.5, 4, -14.5, 15, -11.5, 21);
  ctx.lineTo(11.5, 21);
  ctx.bezierCurveTo(14.5, 15, 14.5, 4, 6, 1.5);
  ctx.closePath();
  ctx.fillStyle = 'rgba(6,4,6,0.72)';
  ctx.fill();
  drawSpine(ctx, 0.5, 22, 9, 3, m, true);
  // côtes : moitié postérieure (sombre, derrière) puis antérieure (devant)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < RIB_W.length; i++) {
      const ys = 2.6 + i * 1.62;
      const W = RIB_W[i];
      const yl = ys + 4.2 + i * 0.5;
      for (const s of [-1, 1]) {
        // côte cassée (5e à gauche) : asymétrie de vieil os
        const broken = s < 0 && i === 4;
        if (pass === 0) {
          strokeBone(ctx, () => {
            ctx.beginPath();
            ctx.moveTo(s * 1.6, ys - 2.2);
            ctx.quadraticCurveTo(s * W * 0.72, ys - 2.4, s * W * 0.97, yl - 0.4);
          }, 1.1, m.lo, null);
        } else {
          const end = broken ? 0.62 : 1;
          strokeBone(ctx, () => {
            ctx.beginPath();
            ctx.moveTo(s * 1.9, ys);
            const c1 = v(s * W * 0.66, ys + 0.2);
            const e = v(s * W, yl);
            if (end < 1) {
              const q = v(s * W * 0.68, ys + 0.6);
              ctx.quadraticCurveTo(s * W * 0.4, ys - 0.5, q.x, q.y);
              ctx.lineTo(q.x + s * 0.6, q.y + 1.1);
            } else {
              ctx.quadraticCurveTo(c1.x, c1.y, e.x, e.y);
              ctx.quadraticCurveTo(s * (W + 0.6), yl + 2.2, s * (W - 0.6), yl + 3.6);
            }
          }, 1.55, m.mid, m.hi);
        }
      }
    }
  }
  // fausses côtes rattachées à l'arc costal, côtes flottantes
  for (const s of [-1, 1]) {
    strokeBone(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(s * 1.4, 14.2);
      ctx.quadraticCurveTo(s * 6, 17.5, s * 10.8, 20.6);
    }, 1.35, m.mid, m.hi);
    for (let i = 0; i < 2; i++) {
      const y = 16 + i * 2.6;
      strokeBone(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(s * (5 + i * 2.2), y + 1.2);
        ctx.quadraticCurveTo(s * 11.5, y - 0.6, s * 12.8, y + 2.8);
      }, 1.3, m.mid, m.hi);
    }
    for (let i = 0; i < 2; i++) {
      const y = 21.3 + i * 1.8;
      strokeBone(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(s * (9.2 - i), y);
        ctx.quadraticCurveTo(s * (12 - i), y - 0.4, s * (12.4 - i * 1.2), y + 1.8);
      }, 1.15, m.mid, null);
    }
  }
  // sternum : manubrium, corps, appendice xiphoïde
  ctx.beginPath();
  ctx.moveTo(-2.6, 1.6);
  ctx.lineTo(2.6, 1.6);
  ctx.lineTo(1.6, 5.6);
  ctx.lineTo(1.5, 12.6);
  ctx.lineTo(0.5, 15);
  ctx.lineTo(-0.5, 15);
  ctx.lineTo(-1.5, 12.6);
  ctx.lineTo(-1.6, 5.6);
  ctx.closePath();
  inkFill(ctx, crossGrad(ctx, v(0, 8), v(0, 1), 2.6, m), 0.9);
  ctx.beginPath();
  ctx.moveTo(-1.5, 5.6);
  ctx.lineTo(1.5, 5.6);
  ctx.strokeStyle = m.stain;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // clavicules en S, du manubrium à l'acromion
  for (const s of [-1, 1]) {
    strokeBone(ctx, () => {
      ctx.beginPath();
      ctx.moveTo(s * 2.2, 1.9);
      ctx.bezierCurveTo(s * 6.5, 0.4, s * 9.5, 3.4, s * 14, 2.6);
    }, 1.7, m.mid, m.hi);
  }
  // cou : vertèbres cervicales
  for (let i = 0; i < 3; i++) {
    const y = -1.2 - i * 1.9;
    ctx.beginPath();
    ctx.roundRect(-1.9, y - 0.75, 3.8, 1.5, 0.6);
    inkFill(ctx, ballGrad(ctx, v(0, y), 2, m), 0.7);
  }
  void t;
}

export function drawPelvis(ctx: CanvasRenderingContext2D, m: BoneMat): void {
  // détroit supérieur : on voit à travers le bassin
  ctx.beginPath();
  ctx.ellipse(0, -0.6, 4.8, 3.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6,4,6,0.8)';
  ctx.fill();
  // sacrum (triangle) et ses trous
  ctx.beginPath();
  ctx.moveTo(-3.7, -7.8);
  ctx.lineTo(3.7, -7.8);
  ctx.quadraticCurveTo(2.5, -2.6, 0, 0.6);
  ctx.quadraticCurveTo(-2.5, -2.6, -3.7, -7.8);
  ctx.closePath();
  inkFill(ctx, crossGrad(ctx, v(0, -4), v(0, 1), 3.7, m), 0.8);
  ctx.fillStyle = m.deep;
  for (let i = 0; i < 3; i++) {
    const y = -6.2 + i * 1.9;
    const x = 1.7 - i * 0.4;
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sd * x, y, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const s of [-1, 1]) {
    // os coxal : aile iliaque, cotyle, ischion, branches pubiennes
    ctx.beginPath();
    ctx.moveTo(s * 3.6, -7.6);
    ctx.bezierCurveTo(s * 6.5, -11.8, s * 10.6, -12.1, s * 12.8, -10.4);
    ctx.quadraticCurveTo(s * 14, -9, s * 13.3, -7);
    ctx.quadraticCurveTo(s * 12, -5.6, s * 11.9, -4);
    ctx.quadraticCurveTo(s * 12.6, -2.6, s * 11.8, -0.8);
    ctx.quadraticCurveTo(s * 11.6, 2.6, s * 9.8, 4.8);
    ctx.quadraticCurveTo(s * 7.6, 6.2, s * 5, 5.4);
    ctx.lineTo(s * 1.4, 3.8);
    ctx.lineTo(s * 1.3, 1.3);
    ctx.quadraticCurveTo(s * 4, 0.9, s * 5.9, 0.1);
    ctx.quadraticCurveTo(s * 4.4, -2.6, s * 4.4, -4.2);
    ctx.quadraticCurveTo(s * 4.1, -6.2, s * 3.6, -7.6);
    ctx.closePath();
    inkFill(ctx, crossGrad(ctx, v(s * 8, -3), v(0, 1), 8, m), 1);
    // fosse iliaque : creux ombré de l'aile
    ctx.beginPath();
    ctx.moveTo(s * 5, -8.4);
    ctx.bezierCurveTo(s * 7.5, -10.6, s * 10.8, -10.6, s * 12, -8.8);
    ctx.quadraticCurveTo(s * 11, -6.4, s * 10.4, -3.6);
    ctx.quadraticCurveTo(s * 7.4, -3.4, s * 5.4, -3);
    ctx.quadraticCurveTo(s * 5.2, -6, s * 5, -8.4);
    ctx.closePath();
    const fg = ctx.createRadialGradient(s * 8.4, -5.6, 0.5, s * 8.4, -6.4, 6.2);
    fg.addColorStop(0, m.lo);
    fg.addColorStop(0.6, m.lo);
    fg.addColorStop(1, m.mid);
    ctx.fillStyle = fg;
    ctx.fill();
    // ligne arquée (bord du détroit) : relief de la ceinture pelvienne
    ctx.beginPath();
    ctx.moveTo(s * 4.4, -4.4);
    ctx.quadraticCurveTo(s * 4.6, -1.4, s * 6.2, 0.2);
    ctx.strokeStyle = m.hi;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    // liseré éclairé de la crête iliaque
    ctx.beginPath();
    ctx.moveTo(s * 4.4, -8.6);
    ctx.bezierCurveTo(s * 7, -11.4, s * 10.6, -11.6, s * 12.6, -9.9);
    ctx.strokeStyle = m.hi;
    ctx.lineWidth = 0.8;
    ctx.lineCap = 'round';
    ctx.stroke();
    // cotyle (creux de la hanche) et trou obturé
    ctx.beginPath();
    ctx.arc(s * 10.3, 0.9, 1.6, 0, Math.PI * 2);
    ctx.fillStyle = m.stain;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(s * 6.3, 2.9, 2.2, 1.6, s * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = m.deep;
    ctx.fill();
  }
}

/** Petit crâne enchâssé (épaule, cage) : voûte, orbites, cavité nasale, dents. Rayon ≈ `r`. */
export function miniSkull(ctx: CanvasRenderingContext2D, c: V, r: number, ang: number, m: BoneMat): void {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(ang);
  const k = r / 10;
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.moveTo(-6.2, 5.5);
  ctx.quadraticCurveTo(-9.6, 1, -9.2, -3);
  ctx.bezierCurveTo(-9.4, -9.5, -5, -11.5, 0, -11.5);
  ctx.bezierCurveTo(5, -11.5, 9.4, -9.5, 9.2, -3);
  ctx.quadraticCurveTo(9.6, 1, 6.2, 5.5);
  ctx.lineTo(4.2, 9);
  ctx.lineTo(-4.2, 9);
  ctx.closePath();
  inkFill(ctx, ballGrad(ctx, v(0, -2), 10, m), 0.9 / k);
  ctx.fillStyle = m.deep;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 3.8, -1.5, 2.9, 2.6, s * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(0, 1.8);
  ctx.lineTo(-1.4, 4.7);
  ctx.lineTo(1.4, 4.7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = m.hi;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.roundRect(i * 1.6 - 0.6, 6.1, 1.2, 2.3, 0.4);
    ctx.fill();
  }
  ctx.strokeStyle = m.hi;
  ctx.lineWidth = 0.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6.4, -4.6);
  ctx.quadraticCurveTo(-3.8, -6.2, -1.2, -4.4);
  ctx.stroke();
  ctx.restore();
}

/** Crâne vu de face. Repère : origine à l'atlas (base du crâne), unités ×0,72. */
export function drawSkull(ctx: CanvasRenderingContext2D, r: Pick<SRig, 'atlas' | 'headA' | 'jaw'>, p: ActorPose, m: BoneMat): void {
  ctx.save();
  ctx.translate(r.atlas.x, r.atlas.y);
  ctx.rotate(r.headA);
  ctx.scale(0.72, 0.72);
  const jaw = r.jaw;
  // mandibule (derrière le maxillaire), abaissée selon `jaw`
  const jy = jaw * 3.6;
  ctx.beginPath();
  ctx.moveTo(-6.6, -5.2);
  ctx.quadraticCurveTo(-7.2, -0.5 + jy * 0.6, -4.6, 2.4 + jy);
  ctx.quadraticCurveTo(0, 4.4 + jy, 4.6, 2.4 + jy);
  ctx.quadraticCurveTo(7.2, -0.5 + jy * 0.6, 6.6, -5.2);
  ctx.lineTo(5.4, -4.6);
  ctx.quadraticCurveTo(5.2, -1 + jy * 0.5, 3.6, -0.6 + jy);
  ctx.lineTo(-3.6, -0.6 + jy);
  ctx.quadraticCurveTo(-5.2, -1 + jy * 0.5, -5.4, -4.6);
  ctx.closePath();
  inkFill(ctx, crossGrad(ctx, v(0, jy), v(0, 1), 7, m), 1.4);
  // dents inférieures
  ctx.fillStyle = m.hi;
  for (let i = -3; i <= 3; i++) {
    if (i === 2) continue; // dent perdue
    ctx.beginPath();
    ctx.roundRect(i * 1.05 - 0.45, -1.1 + jy, 0.9, 1.5, 0.3);
    ctx.fill();
  }
  // bouche ouverte : obscurité entre les dents
  if (jaw > 0.05) {
    ctx.fillStyle = m.deep;
    ctx.fillRect(-3.4, -1.3, 6.8, jy * 0.85);
  }
  // voûte crânienne, arcades zygomatiques, maxillaire
  ctx.beginPath();
  ctx.moveTo(-4.6, -2.2);
  ctx.quadraticCurveTo(-6.2, -3.6, -7.8, -6.2);
  ctx.quadraticCurveTo(-8.9, -7.6, -8.4, -10);
  ctx.bezierCurveTo(-9.6, -15, -6.4, -20.6, 0, -20.8);
  ctx.bezierCurveTo(6.4, -20.6, 9.6, -15, 8.4, -10);
  ctx.quadraticCurveTo(8.9, -7.6, 7.8, -6.2);
  ctx.quadraticCurveTo(6.2, -3.6, 4.6, -2.2);
  ctx.quadraticCurveTo(0, -1.2, -4.6, -2.2);
  ctx.closePath();
  const cg = ctx.createRadialGradient(-2.6, -15.5, 1, 0, -11, 13);
  cg.addColorStop(0, m.hi);
  cg.addColorStop(0.5, m.mid);
  cg.addColorStop(1, m.lo);
  inkFill(ctx, cg, 1.4);
  // tempes en creux
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 7.4, -12, 1.3, 3, s * 0.15, 0, Math.PI * 2);
    ctx.fillStyle = m.stain;
    ctx.fill();
  }
  // arcades sourcilières (reflet) puis orbites profondes
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 0.9, -11.6);
    ctx.quadraticCurveTo(s * 3.6, -13.4, s * 6.6, -11.4);
    ctx.lineTo(s * 6.2, -7.6);
    ctx.quadraticCurveTo(s * 5.6, -5.9, s * 3.6, -6.1);
    ctx.quadraticCurveTo(s * 1.2, -6.2, s * 1, -8.4);
    ctx.closePath();
    ctx.fillStyle = m.deep;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s * 0.9, -12);
    ctx.quadraticCurveTo(s * 3.6, -13.9, s * 6.8, -11.8);
    ctx.strokeStyle = m.hi;
    ctx.lineWidth = 0.8;
    ctx.lineCap = 'round';
    ctx.stroke();
    // pommettes
    ctx.beginPath();
    ctx.ellipse(s * 5.6, -5, 1.6, 0.9, s * -0.4, 0, Math.PI * 2);
    ctx.fillStyle = m.hi;
    ctx.globalAlpha *= 0.6;
    ctx.fill();
    ctx.globalAlpha /= 0.6;
  }
  // cavité nasale (cœur renversé)
  ctx.beginPath();
  ctx.moveTo(0, -7.9);
  ctx.quadraticCurveTo(-1.6, -5.6, -1.2, -4.1);
  ctx.quadraticCurveTo(-0.5, -3.7, 0, -4.4);
  ctx.quadraticCurveTo(0.5, -3.7, 1.2, -4.1);
  ctx.quadraticCurveTo(1.6, -5.6, 0, -7.9);
  ctx.fillStyle = m.deep;
  ctx.fill();
  // dents supérieures
  ctx.fillStyle = m.hi;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.roundRect(i * 1.05 - 0.45, -2.9, 0.9, 1.7, 0.3);
    ctx.fill();
  }
  ctx.strokeStyle = m.lo;
  ctx.lineWidth = 0.35;
  for (let i = -3; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 1.05 - 0.52, -2.9);
    ctx.lineTo(i * 1.05 - 0.52, -1.3);
    ctx.stroke();
  }
  // fissure de la voûte
  ctx.beginPath();
  ctx.moveTo(2.2, -20.4);
  ctx.lineTo(3.1, -17.6);
  ctx.lineTo(2.4, -16.2);
  ctx.lineTo(3.6, -14.1);
  ctx.strokeStyle = m.deep;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  // lueur des yeux : points froids au fond des orbites
  const k = 0.5 + clamp01(p.windup) * 0.7 + (p.stun ? -0.25 : 0);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * 3.6, -8.8, 0.75, 0, Math.PI * 2);
    ctx.fillStyle = '#f4fbff';
    ctx.fill();
    glowAt(ctx, s * 3.6, -8.8, 6, p.accent, k);
  }
  ctx.restore();
}

// ----- Restes : épaulière, baudrier, ceinture, pagne, épée -----

export function rustGrad(ctx: CanvasRenderingContext2D, x0: number, x1: number): CanvasGradient {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, RUST[2]);
  g.addColorStop(0.45, RUST[1]);
  g.addColorStop(1, RUST[0]);
  return g;
}

function drawPauldron(ctx: CanvasRenderingContext2D, sh: V): void {
  for (let i = 2; i >= 0; i--) {
    const cx = sh.x - 1.4 - i * 0.8;
    const cy = sh.y - 1.6 + i * 2.5;
    const rw = 6.6 - i * 0.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, 3.9 - i * 0.3, -0.3, Math.PI, Math.PI * 2);
    ctx.ellipse(cx, cy, rw, 1.4, -0.3, 0, Math.PI);
    inkFill(ctx, rustGrad(ctx, cx - rw, cx + rw), 1);
    // rouille et rivet
    ctx.fillStyle = 'rgba(140,70,30,0.45)';
    ctx.beginPath();
    ctx.ellipse(cx + 1.5, cy - 1.2, 1.4, 0.8, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = RUST[2];
    ctx.beginPath();
    ctx.arc(cx - rw + 1.6, cy - 0.4, 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawStrap(ctx: CanvasRenderingContext2D, a: V, b: V): void {
  const d = norm(sub(b, a));
  const n = mul(perp(d), 1.3);
  ctx.beginPath();
  ctx.moveTo(a.x + n.x, a.y + n.y);
  ctx.lineTo(b.x + n.x, b.y + n.y);
  ctx.lineTo(b.x - n.x, b.y - n.y);
  ctx.lineTo(a.x - n.x, a.y - n.y);
  ctx.closePath();
  const g = ctx.createLinearGradient(a.x - n.x, a.y - n.y, a.x + n.x, a.y + n.y);
  g.addColorStop(0, STRAP[0]);
  g.addColorStop(0.5, STRAP[2]);
  g.addColorStop(1, STRAP[1]);
  inkFill(ctx, g, 0.7);
  // boucle de fer rouillé, orientée le long de la sangle (un carré droit se lisait comme une pièce cousue, A7) :
  // cadre plus large que la sangle, ardillon, sangle repliée sous le cadre, deux trous après la boucle
  const q = mix(a, b, 0.42);
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.rotate(Math.atan2(d.y, d.x));
  ctx.fillStyle = STRAP[0];
  ctx.fillRect(-2.6, -1.3, 1.5, 2.6);
  ctx.beginPath();
  ctx.roundRect(-1.4, -2.1, 2.8, 4.2, 0.9);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.9;
  ctx.stroke();
  // fer plus clair que le cuir : la boucle se détache de la sangle à l'échelle du jeu
  ctx.strokeStyle = RUST[2];
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-0.9, -2.1);
  ctx.lineTo(1, -2.1);
  ctx.strokeStyle = '#d2bca4';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1.4, 0);
  ctx.lineTo(2, 0);
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = RUST[2];
  ctx.lineWidth = 0.45;
  ctx.stroke();
  ctx.fillStyle = INK;
  for (const x of [3.8, 5.6]) {
    ctx.beginPath();
    ctx.arc(x, 0, 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRag(ctx: CanvasRenderingContext2D, r: SRig, t: number): void {
  ctx.save();
  ctx.translate(r.pelvis.x, r.pelvis.y);
  ctx.rotate(r.pelvisA);
  // cordelette sur la crête iliaque gauche
  ctx.beginPath();
  ctx.moveTo(-1.5, -6.6);
  ctx.quadraticCurveTo(-8, -10.4, -14, -8.6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = STRAP[2];
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // pan de tissu en lambeaux, balancé
  const sw = Math.sin(t * 2.1) * 0.9;
  ctx.beginPath();
  ctx.moveTo(-3.2, -7.6);
  ctx.lineTo(-13.6, -8.8);
  const N = 6;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const x = -14.6 + u * 10.4 + sw * (0.5 + (1 - u) * 0.5);
    const y = 10.5 - u * 6 + (i % 2 ? 2.4 : 0) + Math.sin(u * 5 + 1) * 1.2;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -9, 0, 12);
  g.addColorStop(0, CLOTH[2]);
  g.addColorStop(0.55, CLOTH[1]);
  g.addColorStop(1, CLOTH[0]);
  inkFill(ctx, g, 0.8);
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.42)';
  ctx.lineWidth = 0.9;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-3.5 - i * 2.6, -8);
    ctx.lineTo(-3.5 - i * 2.6 + sw, 12);
    ctx.stroke();
  }
  ctx.restore();
  // nœud
  ctx.beginPath();
  ctx.ellipse(-12.6, -8.4, 1.6, 1.2, 0.3, 0, Math.PI * 2);
  inkFill(ctx, STRAP[1], 0.6);
  ctx.restore();
}

/** Épée rouillée, ébréchée. Repère de la main : poignée à l'origine, pointe vers −y. */
function drawSword(ctx: CanvasRenderingContext2D): void {
  const L = 37;
  const W = 4.2;
  const y0 = -3;
  ctx.beginPath();
  ctx.moveTo(-W / 2, y0);
  ctx.lineTo(-W / 2 + 0.2, y0 - L * 0.42);
  ctx.lineTo(-W / 2 + 1, y0 - L * 0.46); // brèche
  ctx.lineTo(-W / 2 + 0.25, y0 - L * 0.5);
  ctx.lineTo(-W / 2 + 0.4, y0 - L + W * 1.4);
  ctx.lineTo(0.3, y0 - L);
  ctx.lineTo(W / 2 - 0.3, y0 - L + W * 1.1);
  ctx.lineTo(W / 2 - 0.1, y0 - L * 0.7);
  ctx.lineTo(W / 2 - 0.9, y0 - L * 0.66); // brèche
  ctx.lineTo(W / 2 - 0.1, y0 - L * 0.62);
  ctx.lineTo(W / 2, y0);
  ctx.closePath();
  const g = ctx.createLinearGradient(-W / 2, 0, W / 2, 0);
  g.addColorStop(0, '#a49a90');
  g.addColorStop(0.5, '#6a6058');
  g.addColorStop(0.52, '#3c342e');
  g.addColorStop(1, '#58493d');
  inkFill(ctx, g, 0.8);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(122,62,26,0.55)';
  for (const [x, y, rr] of [
    [0.6, -9, 1.6],
    [-0.8, -18, 1.2],
    [1, -24, 1.4],
    [-0.4, -31, 0.9],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, rr, rr * 1.6, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // garde, fusée, pommeau
  ctx.beginPath();
  ctx.roundRect(-6, y0 - 0.2, 12, 2, 0.8);
  inkFill(ctx, rustGrad(ctx, -6, 6), 0.7);
  ctx.beginPath();
  ctx.rect(-1.2, y0 + 1.8, 2.4, 8);
  inkFill(ctx, STRAP[1], 0.6);
  ctx.beginPath();
  ctx.arc(0, y0 + 11, 1.7, 0, Math.PI * 2);
  inkFill(ctx, rustGrad(ctx, -1.7, 1.7), 0.6);
}

/** Squelette guerrier complet (appelé par `drawEnemy`, look « skeleton »). */
export function drawSkeletonWarrior(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const m = boneMat(p.tint);
  const mLegs = boneMat(p.tint, 0.8);
  const mHips = boneMat(p.tint, 0.9);
  const r = rigFor(p);
  const t = p.t;
  ctx.save();
  // jambes, bassin, colonne lombaire
  drawLeg(ctx, r.hipL, r.knL, r.anL, -1, mLegs);
  drawLeg(ctx, r.hipR, r.knR, r.anR, 1, mLegs);
  // colonne lombaire (derrière le bassin), bassin, puis cage thoracique
  ctx.save();
  ctx.translate(r.neck.x, r.neck.y);
  ctx.rotate(r.torsoA);
  drawSpine(ctx, 22.2, 31.5, 5, 4, mHips, false);
  ctx.restore();
  ctx.save();
  ctx.translate(r.pelvis.x, r.pelvis.y);
  ctx.rotate(r.pelvisA);
  drawPelvis(ctx, mHips);
  ctx.restore();
  ctx.save();
  ctx.translate(r.neck.x, r.neck.y);
  ctx.rotate(r.torsoA);
  drawRibCage(ctx, m, t);
  ctx.restore();
  drawRag(ctx, r, t);
  drawSkull(ctx, r, p, boneMat(p.tint, 1.04));
  // bras libre + épaulière (retenue par une sangle sous l'aisselle)
  drawArm(ctx, r.shL, r.elL, r.haL, -1, m, false);
  drawStrap(ctx, add(r.shL, v(-4.5, 2)), add(r.shL, v(3.5, 7)));
  drawPauldron(ctx, r.shL);
  // épée puis bras qui la tient (le poing passe devant la poignée)
  const d = norm(sub(r.haR, r.elR));
  const gripAt = add(r.haR, mul(d, 2.4));
  ctx.save();
  ctx.translate(gripAt.x, gripAt.y);
  ctx.rotate(r.swordA);
  drawSword(ctx);
  ctx.restore();
  drawArm(ctx, r.shR, r.elR, r.haR, 1, m, true);
  // télégraphe : la pointe s'illumine pendant l'armé
  if (p.windup > 0 && p.dead <= 0) {
    const tip = add(gripAt, rot(v(0, -40), r.swordA));
    glowAt(ctx, tip.x, tip.y, 14 + p.windup * 16, p.accent, p.windup * 0.9);
  }
  ctx.restore();
}
