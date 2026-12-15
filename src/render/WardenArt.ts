/**
 * WardenArt — le Gardien des Ossuaires, boss de l'acte 1, vu de face (ART_DIRECTION §4, défaut A9).
 *
 * Repère local de `drawEnemy` : origine aux pieds, y vers le haut négatif, ≈ 112 unités du sol à la pointe de la
 * couronne avant l'échelle `size` du bestiaire (1,56 : ≈ 1,75 m — la tête reste sous la barre du boss, A9).
 * Un chevalier mort-vivant : même anatomie et mêmes matières que le squelette guerrier (primitives de
 * `SkeletonArt`), sous une armure funéraire de **bronze patiné** (vert-de-gris dans les creux) incomplète — cuirasse
 * brisée sur la cage où brûle une âme froide (couleur de l'ennemi), cuisses nues, grèves et genouillères, épaulières
 * à trois lames (pointes d'os à droite, petit crâne à gauche), heaume ouvert à nasal couronné d'os, cape anthracite
 * en lambeaux, tabard rouge sombre aux os croisés, anneau de clés à la ceinture. Espadon à deux mains.
 * Repos : épée plantée devant lui, mains sur la poignée. Trois attaques lisibles sur la pose (`ActorPose.move`) :
 * taille (lame basse ramenée à l'horizontale côté droit, puis balayage), couperet (lame en travers des épaules derrière
 * la nuque, puis abattue devant lui), fracas (épée soulevée pointe en bas, puis plantée dans le sol : fissures d'âme).
 * Rien ne monte au-dessus de la couronne : la barre du boss est juste au-dessus (D11).
 */
import type { ActorPose } from './ActorArt';
import {
  add,
  type BoneMat,
  boneMat,
  clamp01,
  CLOTH,
  css,
  drawArm,
  drawLeg,
  drawPelvis,
  drawRibCage,
  drawSkull,
  drawSpine,
  fallLimb,
  fallOf,
  fallSkull,
  fallTrunk,
  glowAt,
  hex,
  INK,
  inkFill,
  lerpC,
  len,
  longBone,
  miniSkull,
  mix,
  mul,
  norm,
  perp,
  rot,
  sub,
  type V,
  v,
} from './SkeletonArt';

/** Longueur de la lame (garde → pointe) et de la poignée (garde → pommeau). */
const BLADE = 50;
const GRIP = 13;
/** Demi-largeur des épaules, des hanches ; écart des pieds. */
const SH_W = 18.5;
const HIP_W = 10;
const FEET_X = 13;
/** Os des membres (IK) : bras, avant-bras + poing ; cuisse, jambe. */
const ARM = [17, 18.4] as const;
const LEG = [23, 22] as const;
/** Échelle du crâne (la tête d'un boss se lit de loin). */
const SKULL_K = 1.1;

const BRONZE = { deep: '#140e07', lo: '#3b2914', mid: '#76572e', hi: '#b8925a', spec: '#e3cb95' };
/** Vert-de-gris : dans les creux seulement (bout sombre du dégradé), jamais en aplat. */
const PATINA = '#26332a';
const STEEL = { deep: '#1b1c20', lo: '#3c3e44', mid: '#6d7078', hi: '#b9bec6' };
const CAPE = ['#0d0a0a', '#231c1b', '#3a302d'] as const;
/** Bas de la cape : couples (position 0..1 le long de l'ourlet, remontée de l'entaille). */
const TATTERS = [0.06, -4, 0.11, 1, 0.19, -11, 0.24, -2, 0.3, 0.5, 0.37, -6.5, 0.41, 0, 0.5, -13, 0.55, -1, 0.63, 1, 0.69, -8, 0.74, -1.5, 0.81, -4.5, 0.86, 0.5, 0.92, -9.5, 0.96, -2];

/** Pose clé : poings (main droite, main gauche), épée (garde, pointe), bassin, inclinaisons. */
interface Key {
  fR: V;
  fL: V;
  guard: V;
  tip: V;
  pelvis: V;
  torsoA: number;
  headA: number;
}

interface WRig {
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
  waL: V;
  waR: V;
  hipL: V;
  hipR: V;
  knL: V;
  knR: V;
  anL: V;
  anR: V;
  guard: V;
  tip: V;
  /** Lame dans le dos (couperet armé) : dessinée avant le corps. */
  behind: boolean;
  /** Traînée de la lame : départ, contrôle, arrivée (pointes) et intensité. */
  smear: { a: V; c: V; b: V; k: number } | null;
  /** Lame plantée dans le sol (fracas) : 0..1 ; fissures d'âme au point d'impact. */
  plunge: number;
  /** Mort : 0 vivant → 1 au sol ; âme éteinte. */
  fallen: number;
}

/** Coude ou genou par cinématique inverse à deux segments ; `bend` choisit le côté (signe de la normale). */
function ik(a: V, c: V, l1: number, l2: number, bend: number): V {
  const d = sub(c, a);
  const dl = Math.min(Math.max(len(d), 1e-3), l1 + l2 - 0.05);
  const x = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl);
  const y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const u = norm(d);
  return add(a, add(mul(u, x), mul(perp(u), y * bend)));
}

function mixKey(a: Key, b: Key, k: number): Key {
  if (k <= 0) return a;
  return {
    fR: mix(a.fR, b.fR, k),
    fL: mix(a.fL, b.fL, k),
    guard: mix(a.guard, b.guard, k),
    tip: mix(a.tip, b.tip, k),
    pelvis: mix(a.pelvis, b.pelvis, k),
    torsoA: a.torsoA + (b.torsoA - a.torsoA) * k,
    headA: a.headA + (b.headA - a.headA) * k,
  };
}

/** Épée tenue par deux poings : garde à 6 unités des poings côté lame, lame de direction `d` (longueur apparente). */
function held(fR: V, fL: V, d: V): { guard: V; tip: V } {
  const u = norm(d);
  const guard = add(mix(fR, fL, 0.5), mul(u, 6));
  return { guard, tip: add(guard, d) };
}

function keyIdle(t: number): Key {
  const br = Math.sin(t * 1.4);
  const fR = v(4.5, -60.5 + br * 0.3);
  const fL = v(-0.5, -56.5 + br * 0.3);
  return { fR, fL, guard: v(2, -52), tip: v(2.3, -1), pelvis: v(0, -48 + br * 0.45), torsoA: Math.sin(t * 0.9) * 0.012, headA: Math.sin(t * 0.7) * 0.03 };
}

/**
 * Armé, selon l'attaque — trois silhouettes distinctes, toutes sous la couronne (la barre du boss est au-dessus) :
 * 0 taille : lame basse et horizontale, ramenée à droite au niveau des hanches ;
 * 1 couperet : lame en travers des épaules, derrière la nuque, poings à gauche du crâne, pointe au-delà de l'épaulière droite ;
 * 2 fracas : épée soulevée à deux mains devant la poitrine, pointe en bas, au-dessus du sol.
 */
function keyWind(move: number): Key {
  if (move === 1) {
    const fR = v(-13.5, -91);
    const fL = v(-19, -88.5);
    return { fR, fL, ...held(fR, fL, v(50, -7)), pelvis: v(0.5, -46), torsoA: 0.05, headA: 0.07 };
  }
  if (move === 2) {
    const fR = v(3.5, -79);
    const fL = v(-0.5, -82.5);
    return { fR, fL, ...held(fR, fL, v(0.5, 50)), pelvis: v(0, -49), torsoA: 0, headA: -0.08 };
  }
  const fR = v(20, -64);
  const fL = v(14, -61);
  return { fR, fL, ...held(fR, fL, v(47, -7)), pelvis: v(-1.5, -46), torsoA: 0.08, headA: 0.05 };
}

/** Fin du coup (élan à 1), selon l'attaque. */
function keyHit(move: number): Key {
  if (move === 1) {
    const fR = v(2.5, -50);
    const fL = v(-1.5, -46.5);
    return { fR, fL, ...held(fR, fL, v(1.2, 48)), pelvis: v(0, -44), torsoA: 0.02, headA: 0.12 };
  }
  if (move === 2) {
    const fR = v(3.5, -47);
    const fL = v(0.5, -50.5);
    return { fR, fL, ...held(fR, fL, v(0.5, 50)), pelvis: v(0, -42.5), torsoA: 0.03, headA: 0.14 };
  }
  const fR = v(-10, -60);
  const fL = v(-15.5, -57.5);
  return { fR, fL, ...held(fR, fL, v(-47, 9)), pelvis: v(1.5, -45.5), torsoA: -0.1, headA: -0.06 };
}

function rigFor(p: ActorPose): WRig {
  const t = p.t;
  const w = clamp01(p.windup);
  const a = clamp01(p.attack);
  const h = clamp01(p.hurt);
  const move = p.move ?? 0;
  let k = mixKey(mixKey(keyIdle(t), keyWind(move), w), keyHit(move), a);
  if (p.stun) {
    // étourdi : l'épée glisse, appuyée au sol de travers ; tête basse qui oscille
    k = { ...k, tip: add(k.tip, v(-7, 0)), headA: k.headA + 0.22 + Math.sin(t * 2.4) * 0.1, torsoA: k.torsoA + Math.sin(t * 2.4) * 0.03 };
  }
  if (h > 0) k = { ...k, pelvis: add(k.pelvis, v(1.2 * h, 0.8 * h)), torsoA: k.torsoA + 0.07 * h, headA: k.headA + 0.18 * h };
  const pelvis = k.pelvis;
  const torsoA = k.torsoA;
  const neck = add(pelvis, rot(v(0, -36), torsoA));
  const shL = add(neck, rot(v(-SH_W, 3), torsoA));
  const shR = add(neck, rot(v(SH_W, 3), torsoA));
  const atlas0 = add(neck, rot(v(0, -6.5), torsoA));
  const headA0 = torsoA * 0.5 + k.headA;
  const jaw0 = clamp01(w * 0.55 + a * 0.6 + h * 0.4 + (p.stun ? 0.5 : 0) + (p.phase >= 2 ? 0.15 + Math.sin(t * 6) * 0.1 : 0));
  const hipL = add(pelvis, rot(v(-HIP_W, 0.6), torsoA * 0.3));
  const hipR = add(pelvis, rot(v(HIP_W, 0.6), torsoA * 0.3));
  // appuis : la taille déplace le pied d'appui ; couperet et fracas élargissent l'assise à l'impact (genoux moins ouverts)
  const anL = v(-FEET_X - (move === 0 ? a * 2 : a * 3.5), -4);
  const anR = v(FEET_X + (move === 0 ? w * 1.5 : a * 3.5), -4);
  const knL = ik(hipL, anL, LEG[0], LEG[1], 1);
  const knR = ik(hipR, anR, LEG[0], LEG[1], -1);
  // bras : coudes vers l'extérieur ; le poing est au bout de l'avant-bras (poignet 2,4 unités avant le poing)
  const elR = ik(shR, k.fR, ARM[0], ARM[1], -1);
  const elL = ik(shL, k.fL, ARM[0], ARM[1], 1);
  const waR = add(k.fR, mul(norm(sub(k.fR, elR)), -2.4));
  const waL = add(k.fL, mul(norm(sub(k.fL, elL)), -2.4));
  const behind = move === 1 && w > 0.3 && a < 0.15;
  const smear = a > 0.5 ? smearOf(move, a) : null;
  const plunge = move === 2 ? clamp01((a - 0.25) / 0.75) : 0;
  const F = fallOf(p.dead, -1);
  if (!F) {
    return { pelvis, pelvisA: torsoA * 0.3, neck, torsoA, atlas: atlas0, headA: headA0, jaw: jaw0, shL, shR, elL, elR, waL, waR, hipL, hipR, knL, knR, anL, anR, guard: k.guard, tip: k.tip, behind, smear, plunge, fallen: 0 };
  }
  // mort : les genoux cèdent, le buste bascule, le crâne casqué roule, l'épée tombe à plat
  const T = fallTrunk(pelvis, torsoA, F);
  const sd = F.side;
  const shLN = add(T.neck, rot(v(-SH_W, 3), T.torsoA));
  const shRN = add(T.neck, rot(v(SH_W, 3), T.torsoA));
  const hipLN = add(T.pelvis, rot(v(-HIP_W, 0.6), T.pelvisA));
  const hipRN = add(T.pelvis, rot(v(HIP_W, 0.6), T.pelvisA));
  const knLN = fallLimb(hipL, knL, hipLN, v(-14 + sd * 3, 7), F.k1);
  const knRN = fallLimb(hipR, knR, hipRN, v(14 + sd * 3, 7), F.k1);
  const elLN = fallLimb(shL, elL, shLN, v(sd * 9 - 4, 14), F.k1);
  const elRN = fallLimb(shR, elR, shRN, v(sd * 9 + 4, 14), F.k1);
  const sk = fallSkull(add(T.neck, rot(v(0, -6.5), T.torsoA)), headA0, jaw0, T.neck, F, true);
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
    waL: fallLimb(elL, waL, elLN, v(sd * 10 - 3, 12), F.k1),
    waR: fallLimb(elR, waR, elRN, v(sd * 10 + 3, 12), F.k1),
    hipL: hipLN,
    hipR: hipRN,
    knL: knLN,
    knR: knRN,
    anL: fallLimb(knL, anL, knLN, v(-6 + sd * 4, 11), F.k1),
    anR: fallLimb(knR, anR, knRN, v(6 + sd * 4, 11), F.k1),
    guard: mix(k.guard, v(16, -3), F.k2),
    tip: mix(k.tip, v(-36, -2), F.k2),
    behind: false,
    smear: null,
    plunge: 0,
    fallen: F.k2,
  };
}

/** Traînée du coup : de la pointe à l'armé à la pointe en fin de coup, par un arc qui passe devant le Gardien. */
function smearOf(move: number, a: number): { a: V; c: V; b: V; k: number } {
  const from = keyWind(move).tip;
  const to = keyHit(move).tip;
  const c = move === 0 ? v(4, -36) : move === 1 ? v(40, -40) : v(2.5, -60);
  return { a: from, c, b: to, k: (a - 0.5) * 2 };
}

// ----- Matières -----

function bronzeGrad(ctx: CanvasRenderingContext2D, lit: V, shade: V): CanvasGradient {
  const g = ctx.createLinearGradient(lit.x, lit.y, shade.x, shade.y);
  g.addColorStop(0, BRONZE.mid);
  g.addColorStop(0.2, BRONZE.hi);
  g.addColorStop(0.36, BRONZE.mid);
  g.addColorStop(0.72, BRONZE.lo);
  g.addColorStop(1, PATINA);
  return g;
}

/** Plaque de bronze : reflet en bande en haut à gauche, creux patinés en bas à droite, liseré sur l'arête haute. */
function plate(ctx: CanvasRenderingContext2D, pts: readonly V[], ink = 1): void {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  ctx.beginPath();
  pts.forEach((q, i) => {
    if (i) ctx.lineTo(q.x, q.y);
    else ctx.moveTo(q.x, q.y);
    x0 = Math.min(x0, q.x);
    y0 = Math.min(y0, q.y);
    x1 = Math.max(x1, q.x);
    y1 = Math.max(y1, q.y);
  });
  ctx.closePath();
  inkFill(ctx, bronzeGrad(ctx, v(x0, y0), v(x1, y1)), ink);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.strokeStyle = BRONZE.spec;
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 0.7;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.globalAlpha /= 0.55;
}

/** Boîte englobante [x0, y0, x1, y1] de points (oriente le dégradé d'une plaque). */
function boxOf(pts: readonly V[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const q of pts) {
    x0 = Math.min(x0, q.x);
    y0 = Math.min(y0, q.y);
    x1 = Math.max(x1, q.x);
    y1 = Math.max(y1, q.y);
  }
  return [x0, y0, x1, y1];
}

/**
 * Plaque de bronze à contour libre (coques, lames courbes) : `trace` construit le chemin, `box` oriente le dégradé,
 * `hi` (départ, contrôle, arrivée) trace le liseré de lumière sur l'arête haute.
 */
function plateAt(ctx: CanvasRenderingContext2D, trace: () => void, box: readonly number[], ink = 1, hi: readonly [V, V, V] | null = null): void {
  ctx.beginPath();
  trace();
  ctx.closePath();
  inkFill(ctx, bronzeGrad(ctx, v(box[0], box[1]), v(box[2], box[3])), ink);
  if (!hi) return;
  ctx.beginPath();
  ctx.moveTo(hi[0].x, hi[0].y);
  ctx.quadraticCurveTo(hi[1].x, hi[1].y, hi[2].x, hi[2].y);
  ctx.strokeStyle = BRONZE.spec;
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 0.7;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.globalAlpha /= 0.55;
}

/** Plaque galbée le long d'un segment (grève, canon) : demi-largeurs au départ et à l'arrivée, renflement `bulge` à 35 %. */
function shellAlong(ctx: CanvasRenderingContext2D, a: V, b: V, wa: number, wb: number, bulge: number, ink: number): void {
  const n = perp(norm(sub(b, a)));
  const mid = mix(a, b, 0.35);
  const a0 = add(a, mul(n, -wa));
  const a1 = add(a, mul(n, wa));
  const b0 = add(b, mul(n, -wb));
  const b1 = add(b, mul(n, wb));
  const c0 = add(mid, mul(n, -bulge));
  const c1 = add(mid, mul(n, bulge));
  plateAt(
    ctx,
    () => {
      ctx.moveTo(a0.x, a0.y);
      ctx.quadraticCurveTo(c0.x, c0.y, b0.x, b0.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.quadraticCurveTo(c1.x, c1.y, a1.x, a1.y);
    },
    boxOf([a0, a1, b0, b1, c0, c1]),
    ink,
  );
}

function rivet(ctx: CanvasRenderingContext2D, c: V, r = 0.75): void {
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.fillStyle = BRONZE.deep;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c.x - r * 0.3, c.y - r * 0.3, r * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = BRONZE.spec;
  ctx.fill();
}

// ----- Pièces -----

/** Cape anthracite en lambeaux, accrochée aux épaules, derrière tout le reste. */
function drawCape(ctx: CanvasRenderingContext2D, r: WRig, t: number): void {
  const sw = Math.sin(t * 1.1) * 1.4;
  const spread = 1 + r.fallen * 0.35;
  const hem = -5 + r.fallen * 3;
  const top = r.neck.y + 2;
  ctx.beginPath();
  ctx.moveTo(r.shL.x - 3, top + 1);
  ctx.quadraticCurveTo(r.shL.x - 10, top + 22, -31 * spread + sw, hem);
  // lambeaux irréguliers : profondeur et position de chaque entaille fixées (pas de dents de scie régulières)
  for (let i = 0; i < TATTERS.length; i += 2) {
    const u = TATTERS[i];
    const x = (-31 + 62 * u) * spread + sw * (1 - u);
    const y = hem + TATTERS[i + 1] + Math.sin(t * 1.7 + i * 0.65) * 0.9;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(31 * spread + sw * 0.3, hem);
  ctx.quadraticCurveTo(r.shR.x + 10, top + 22, r.shR.x + 3, top + 1);
  ctx.closePath();
  const g = ctx.createLinearGradient(-30, top, 24, hem);
  g.addColorStop(0, CAPE[2]);
  g.addColorStop(0.5, CAPE[1]);
  g.addColorStop(1, CAPE[0]);
  inkFill(ctx, g, 1);
  // doublure rouge sombre visible sur les bords, plis
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1.6;
  for (const x of [-20, -9, 8, 19]) {
    ctx.beginPath();
    ctx.moveTo(x * 0.5, top + 10);
    ctx.quadraticCurveTo(x * 0.8, (top + hem) / 2, x * spread, hem - 4);
    ctx.stroke();
  }
  ctx.strokeStyle = css(hex(CLOTH[1]), 0.8);
  ctx.lineWidth = 2.2;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo((s < 0 ? r.shL.x - 3 : r.shR.x + 3) + s * 0.5, top + 3);
    ctx.quadraticCurveTo(s * 29, top + 24, s * 30.5 * spread, hem - 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Jambe : fémur nu, genouillère, grève sur le tibia, soleret sur le pied. */
function drawArmoredLeg(ctx: CanvasRenderingContext2D, hip: V, kn: V, an: V, side: number, m: BoneMat): void {
  drawLeg(ctx, hip, kn, an, side, m);
  const d = norm(sub(an, kn));
  // grève : du dessous du genou à la cheville, effilée
  const g0 = add(kn, mul(d, 4));
  const g1 = add(an, mul(d, -1.5));
  shellAlong(ctx, g0, g1, 3.5, 2.5, 4.9, 0.9);
  ctx.beginPath();
  ctx.moveTo(g0.x, g0.y);
  ctx.lineTo(g1.x, g1.y);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  // soleret : une coque sur le cou-de-pied, pointe vers l'extérieur, une lame marquée
  const c = add(an, v(side * 2.2, 1.7));
  plate(ctx, [add(c, v(-3.8, -2.1)), add(c, v(3.8, -2.1)), add(c, v(4.2 + side * 1.6, 1.5)), add(c, v(-4.2 + side * 1.6, 1.5))], 0.7);
  ctx.beginPath();
  ctx.moveTo(c.x - 3.9, c.y - 0.3);
  ctx.lineTo(c.x + 3.9, c.y - 0.3);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // genouillère : coque ronde et aile vers l'extérieur
  const kd = norm(sub(kn, hip));
  ctx.save();
  ctx.translate(kn.x, kn.y);
  ctx.rotate(Math.atan2(kd.y, kd.x) - Math.PI / 2);
  plate(ctx, [v(-4.2, -2.5), v(4.2, -2.5), v(4.6, 1.5), v(0, 4.2), v(-4.6, 1.5)], 1);
  plate(ctx, [v(side * 4, -1.6), v(side * 8, 0.2), v(side * 4.4, 2.6)], 0.8);
  rivet(ctx, v(0, 0.2), 0.8);
  ctx.restore();
}

/** Bassin, braconnière de bronze, tabard rouge sombre aux os croisés, anneau de clés. */
function drawHips(ctx: CanvasRenderingContext2D, r: WRig, m: BoneMat, t: number): void {
  ctx.save();
  ctx.translate(r.pelvis.x, r.pelvis.y);
  ctx.rotate(r.pelvisA);
  ctx.save();
  ctx.scale(1.18, 1.1);
  drawPelvis(ctx, m);
  ctx.restore();
  // tabard : de la ceinture aux genoux, bas déchiré, balancement
  const sw = Math.sin(t * 1.3) * 0.8;
  ctx.beginPath();
  ctx.moveTo(-7.5, -3);
  ctx.lineTo(7.5, -3);
  ctx.lineTo(8.5 + sw, 22);
  ctx.lineTo(5 + sw, 25.5);
  ctx.lineTo(2 + sw, 22.5);
  ctx.lineTo(-1 + sw, 26.5);
  ctx.lineTo(-4.5 + sw, 23);
  ctx.lineTo(-8.5 + sw, 24.5);
  ctx.closePath();
  const tg = ctx.createLinearGradient(-8, 0, 8, 0);
  tg.addColorStop(0, CLOTH[2]);
  tg.addColorStop(0.5, CLOTH[1]);
  tg.addColorStop(1, CLOTH[0]);
  inkFill(ctx, tg, 0.9);
  // os croisés délavés
  ctx.globalAlpha *= 0.7;
  const mb = boneMat('#a89f8a', 0.75);
  longBone(ctx, v(-4.2 + sw * 0.5, 6.5), v(4.2 + sw * 0.5, 15.5), 1, 1, 0.9, mb, true, true);
  longBone(ctx, v(4.2 + sw * 0.5, 6.5), v(-4.2 + sw * 0.5, 15.5), 1, 1, 0.9, mb, true, true);
  ctx.globalAlpha /= 0.7;
  // braconnière : ceinture et deux lames sur les hanches (de part et d'autre du tabard)
  for (const s of [-1, 1]) {
    // lame basse d'abord : la haute la recouvre
    plateAt(
      ctx,
      () => {
        ctx.moveTo(s * 7.6, 3.4);
        ctx.quadraticCurveTo(s * 12, 2.8, s * 16.4, 3);
        ctx.quadraticCurveTo(s * 17.6, 6.4, s * 16.8, 9.8);
        ctx.quadraticCurveTo(s * 12.2, 10.6, s * 8.2, 9.6);
      },
      [Math.min(s * 7.6, s * 17.6), 2.8, Math.max(s * 7.6, s * 17.6), 10.6],
      0.9,
    );
    plateAt(
      ctx,
      () => {
        ctx.moveTo(s * 7, -2.6);
        ctx.quadraticCurveTo(s * 11.5, -3.6, s * 15.6, -3.4);
        ctx.quadraticCurveTo(s * 17.4, 0, s * 16.6, 4);
        ctx.quadraticCurveTo(s * 12, 4.9, s * 7.5, 4.3);
      },
      [Math.min(s * 7, s * 17.4), -3.6, Math.max(s * 7, s * 17.4), 4.9],
      0.9,
      [v(s * 7.4, -2.6), v(s * 11.5, -3.5), v(s * 15.4, -3.2)],
    );
  }
  ctx.beginPath();
  ctx.roundRect(-16, -5.5, 32, 3.6, 1.2);
  inkFill(ctx, '#2a1d14', 0.8);
  plate(ctx, [v(-2.6, -6.2), v(2.6, -6.2), v(2.6, -1.4), v(-2.6, -1.4)], 0.7);
  rivet(ctx, v(0, -3.8), 0.9);
  // anneau de clés à la hanche gauche
  const ring = v(-12.5, 0.5);
  ctx.beginPath();
  ctx.arc(ring.x, ring.y, 2.4, 0, Math.PI * 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.strokeStyle = '#5c5650';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  const swing = Math.sin(t * 1.8) * 0.12;
  [-0.35, 0.05, 0.4].forEach((ang, i) => {
    ctx.save();
    ctx.translate(ring.x, ring.y + 2);
    ctx.rotate(ang + swing);
    const L = 7.5 + i * 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, L);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.strokeStyle = '#77706a';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.rect(0, L - 2.2, 1.8, 1);
    ctx.rect(0, L - 0.8, 1.4, 0.9);
    ctx.fillStyle = '#77706a';
    ctx.fill();
    ctx.restore();
  });
  ctx.restore();
}

/** Cage thoracique, âme froide à l'intérieur, cuirasse brisée, gorgerin. Repère : base du cou. */
function drawChest(ctx: CanvasRenderingContext2D, r: WRig, p: ActorPose, m: BoneMat, soul: number): void {
  ctx.save();
  ctx.translate(r.neck.x, r.neck.y);
  ctx.rotate(r.torsoA);
  drawSpine(ctx, 23, 33, 4, 4.4, m, false);
  ctx.save();
  ctx.scale(1.24, 1.12);
  drawRibCage(ctx, m, p.t);
  ctx.restore();
  // âme : lueur froide au fond de la cage (plus vive en phase 2 et à l'armé)
  if (soul > 0.01) glowAt(ctx, 3.5, 13, 13 + soul * 6, p.accent, soul);
  // cuirasse brisée : couvre l'épaule et le flanc gauches, cassure en dents de scie jusqu'au sternum
  const pts = [v(-15.5, 0.5), v(8, -0.4), v(10.5, 2.2), v(5.5, 5.2), v(7.4, 8.6), v(2.2, 11.5), v(3.6, 15.2), v(-1.5, 18.6), v(-0.5, 22.5)];
  plateAt(
    ctx,
    () => {
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      // flanc bombé : la cuirasse épouse la cage
      ctx.quadraticCurveTo(-3.6, 26.6, -8.2, 25.8);
      ctx.quadraticCurveTo(-17.8, 23.4, -18.6, 12);
      ctx.quadraticCurveTo(-18.6, 3.8, -15.5, 0.5);
    },
    [-18.6, -0.4, 10.5, 26.6],
    1.1,
    [v(-15, 0.6), v(-3, -0.8), v(7.6, -0.2)],
  );
  // arête centrale et nervure, rivets du bord
  ctx.beginPath();
  ctx.moveTo(-4.5, 1);
  ctx.quadraticCurveTo(-5.6, 12, -6.8, 24.5);
  ctx.strokeStyle = BRONZE.spec;
  ctx.globalAlpha *= 0.45;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.globalAlpha /= 0.45;
  for (const q of [v(-14.8, 3.5), v(-16.2, 11), v(-15, 18.5), v(-8.5, 23.2)]) rivet(ctx, q, 0.7);
  // éclat de la cassure : bord clair
  ctx.beginPath();
  for (let i = 2; i <= 8; i++) {
    if (i === 2) ctx.moveTo(pts[i].x, pts[i].y);
    else ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.strokeStyle = BRONZE.spec;
  ctx.globalAlpha *= 0.6;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.globalAlpha /= 0.6;
  // gorgerin : deux lames autour de la base du cou
  plate(ctx, [v(-9, -2.6), v(9, -2.6), v(10.5, 1.8), v(-10.5, 1.8)], 0.9);
  plate(ctx, [v(-7.2, -5.6), v(7.2, -5.6), v(8.6, -2.2), v(-8.6, -2.2)], 0.9);
  ctx.restore();
}

/** Crâne et heaume ouvert à nasal, couronné de phalanges. Repère du crâne (unités ×0,72). */
function drawHead(ctx: CanvasRenderingContext2D, r: WRig, p: ActorPose, m: BoneMat, flame: number): void {
  ctx.save();
  ctx.translate(r.atlas.x, r.atlas.y);
  ctx.rotate(r.headA);
  ctx.scale(SKULL_K, SKULL_K);
  drawSkull(ctx, { atlas: v(0, 0), headA: 0, jaw: r.jaw }, p, m);
  ctx.scale(0.72, 0.72);
  // couronne : phalanges plantées dans le bandeau, la plus haute au centre
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.33;
    const base = v(Math.sin(a) * 10.4, -17.2 - Math.cos(a) * 4.2);
    const L = (i % 2 ? 5.2 : 8) - Math.abs(i) * 0.5;
    const tipP = add(base, rot(v(0, -L), a * 1.1));
    longBone(ctx, base, tipP, 1.3, 0.9, 1.1, m, false, false);
  }
  // timbre (dôme) jusqu'aux tempes, bandeau frontal, couvre-joues
  const dome = [v(-10.6, -10.4), v(-11.2, -16.5), v(-7.5, -22.6), v(0, -24.3), v(7.5, -22.6), v(11.2, -16.5), v(10.6, -10.4), v(6.8, -12.6), v(0, -13.4), v(-6.8, -12.6)];
  ctx.beginPath();
  ctx.moveTo(dome[0].x, dome[0].y);
  ctx.bezierCurveTo(-11.8, -19, -7, -24.4, 0, -24.4);
  ctx.bezierCurveTo(7, -24.4, 11.8, -19, 10.6, -10.4);
  ctx.quadraticCurveTo(6.2, -13.2, 0, -13.5);
  ctx.quadraticCurveTo(-6.2, -13.2, -10.6, -10.4);
  ctx.closePath();
  const dg = ctx.createRadialGradient(-4, -21, 1, 0, -17, 13);
  dg.addColorStop(0, BRONZE.spec);
  dg.addColorStop(0.3, BRONZE.mid);
  dg.addColorStop(0.75, BRONZE.lo);
  dg.addColorStop(1, PATINA);
  inkFill(ctx, dg, 1.3);
  // bandeau riveté
  ctx.beginPath();
  ctx.moveTo(-10.9, -11.6);
  ctx.quadraticCurveTo(0, -16.6, 10.9, -11.6);
  ctx.strokeStyle = BRONZE.deep;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  for (let i = -2; i <= 2; i++) rivet(ctx, v(i * 4.3, -13.9 + Math.abs(i) * 0.75), 0.65);
  // couvre-joues : des tempes jusqu'à la mâchoire, laissent les orbites dégagées
  for (const s of [-1, 1]) {
    plate(ctx, [v(s * 10.6, -10.6), v(s * 7.4, -9.6), v(s * 6.6, -4.4), v(s * 7.6, -1.2), v(s * 10.2, -3.2)].map((q) => (s < 0 ? q : q)), 1);
  }
  // nasal
  plate(ctx, [v(-0.95, -13.6), v(0.95, -13.6), v(0.75, -5.4), v(0, -4.6), v(-0.75, -5.4)], 0.8);
  ctx.restore();
  // phase 2 : flammes d'âme sur la couronne
  if (flame > 0.01) {
    for (let i = -1; i <= 1; i++) {
      const f = 0.65 + Math.sin(p.t * 9 + i * 2.1) * 0.35;
      const c = add(r.atlas, rot(v(i * 4.5 * SKULL_K, -24.5 * SKULL_K - f * 3), r.headA));
      glowAt(ctx, c.x, c.y, 6 + f * 4, p.accent, flame * f);
    }
  }
}

/**
 * Épaulière : coque en dôme sur l'épaule et deux lames courbes en dessous (les plus hautes recouvrent les plus basses).
 * Côté droit (bras de l'épée) : haute-pièce dressée contre le cou ; côté gauche : petit crâne riveté.
 */
function drawPauldron(ctx: CanvasRenderingContext2D, sh: V, side: number, torsoA: number, m: BoneMat): void {
  ctx.save();
  ctx.translate(sh.x, sh.y);
  ctx.rotate(torsoA + side * 0.12);
  ctx.scale(side, 1);
  if (side > 0) {
    plateAt(
      ctx,
      () => {
        ctx.moveTo(-3.8, -3.6);
        ctx.lineTo(-3.6, -10.6);
        ctx.quadraticCurveTo(-0.6, -13.4, 3.4, -11.8);
        ctx.lineTo(3.2, -6);
      },
      [-3.8, -13.4, 3.4, -3.6],
      0.9,
      [v(-3.4, -10.6), v(-0.6, -13.1), v(3.2, -11.7)],
    );
  }
  plateAt(
    ctx,
    () => {
      ctx.moveTo(2.4, 6);
      ctx.quadraticCurveTo(9.2, 4.6, 14.6, 9);
      ctx.lineTo(13.8, 13.4);
      ctx.quadraticCurveTo(8.4, 9.6, 3.2, 10.4);
    },
    [2.4, 4.6, 14.6, 13.4],
    0.9,
  );
  plateAt(
    ctx,
    () => {
      ctx.moveTo(0.4, 2);
      ctx.quadraticCurveTo(8.4, 0.6, 15.4, 5);
      ctx.lineTo(15, 9.4);
      ctx.quadraticCurveTo(8, 5.6, 1.2, 6.6);
    },
    [0.4, 0.6, 15.4, 9.4],
    1,
  );
  plateAt(
    ctx,
    () => {
      ctx.moveTo(-4.2, -4.4);
      ctx.bezierCurveTo(-1.5, -9.8, 9, -10.4, 13.6, -4.4);
      ctx.quadraticCurveTo(16.4, -0.2, 15.4, 4.8);
      ctx.quadraticCurveTo(7, 1.4, -2.4, 2.6);
    },
    [-4.2, -9.6, 16, 4.8],
    1.1,
    [v(-3, -6.2), v(4, -10.2), v(12.4, -5.6)],
  );
  // arête de la coque, rivets
  ctx.beginPath();
  ctx.moveTo(1, -7.6);
  ctx.quadraticCurveTo(9, -5.5, 14.6, 1.5);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  rivet(ctx, v(3.5, -5.6), 0.8);
  rivet(ctx, v(10.4, -3.6), 0.8);
  rivet(ctx, v(13.8, 1.6), 0.7);
  ctx.restore();
  if (side < 0) miniSkull(ctx, add(sh, rot(v(-6, -1.5), torsoA)), 3.6, -0.25, m);
}

/** Bras : os nus, canon d'avant-bras et cubitière de bronze. */
function drawArmoredArm(ctx: CanvasRenderingContext2D, sh: V, el: V, wa: V, side: number, m: BoneMat): void {
  drawArm(ctx, sh, el, wa, side, m, true);
  const d = norm(sub(wa, el));
  const c0 = add(el, mul(d, 3.5));
  const c1 = add(wa, mul(d, -1.2));
  shellAlong(ctx, c0, c1, 2.9, 2.5, 3.9, 0.9);
  const du = norm(sub(el, sh));
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate(Math.atan2(du.y, du.x) - Math.PI / 2);
  plate(ctx, [v(-3.4, -2.6), v(3.4, -2.6), v(3.8, 1.8), v(0, 3.8), v(-3.8, 1.8)], 0.9);
  rivet(ctx, v(0, 0.3), 0.7);
  ctx.restore();
}

/** Espadon : lame d'acier ancien (gouttière, runes d'âme), garde de bronze à quillons, poignée de cuir, pommeau. */
function drawSword(ctx: CanvasRenderingContext2D, r: WRig, p: ActorPose, glow: number): void {
  const d = sub(r.tip, r.guard);
  const L = len(d);
  const u = norm(d);
  const n = perp(u);
  const f = Math.min(1, L / BLADE);
  ctx.save();
  // lame plantée : rien sous le sol
  if (r.plunge > 0 || r.tip.y > 0) {
    ctx.beginPath();
    ctx.rect(-200, -400, 400, 400);
    ctx.clip();
  }
  const half = 2.3;
  const b0l = add(r.guard, mul(n, half));
  const b0r = add(r.guard, mul(n, -half));
  const b1 = add(r.guard, mul(d, 0.84));
  const b1l = add(b1, mul(n, half * 0.62));
  const b1r = add(b1, mul(n, -half * 0.62));
  ctx.beginPath();
  ctx.moveTo(b0l.x, b0l.y);
  ctx.lineTo(b1l.x, b1l.y);
  ctx.lineTo(r.tip.x, r.tip.y);
  ctx.lineTo(b1r.x, b1r.y);
  ctx.lineTo(b0r.x, b0r.y);
  ctx.closePath();
  const sg = ctx.createLinearGradient(b0l.x, b0l.y, b0r.x, b0r.y);
  sg.addColorStop(0, STEEL.hi);
  sg.addColorStop(0.45, STEEL.mid);
  sg.addColorStop(0.55, STEEL.lo);
  sg.addColorStop(1, STEEL.deep);
  inkFill(ctx, sg, 0.9);
  // gouttière et ébréchures
  const fEnd = add(r.guard, mul(d, 0.7));
  ctx.beginPath();
  ctx.moveTo(r.guard.x, r.guard.y);
  ctx.lineTo(fEnd.x, fEnd.y);
  ctx.strokeStyle = STEEL.deep;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = '#0b0b0d';
  for (const k of [0.32, 0.55]) {
    const q = add(add(r.guard, mul(d, k)), mul(n, half * (1 - k * 0.38)));
    ctx.beginPath();
    ctx.moveTo(q.x, q.y);
    ctx.lineTo(q.x - n.x * 1.1 + u.x * 0.8, q.y - n.y * 1.1 + u.y * 0.8);
    ctx.lineTo(q.x + u.x * 1.8, q.y + u.y * 1.8);
    ctx.fill();
  }
  // runes d'âme le long de la gouttière : à peine visibles au repos, embrasées à l'armé
  const acc = hex(p.accent);
  ctx.strokeStyle = css(lerpC(acc, [255, 255, 255], 0.35), 0.18 + glow * 0.75);
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 4; i++) {
    const q = add(r.guard, mul(d, 0.14 + i * 0.13));
    ctx.beginPath();
    ctx.moveTo(q.x + n.x * 0.9, q.y + n.y * 0.9);
    ctx.lineTo(q.x + u.x * 1.6, q.y + u.y * 1.6);
    ctx.lineTo(q.x - n.x * 0.9, q.y - n.y * 0.9);
    ctx.stroke();
  }
  ctx.restore();
  // poignée de cuir et pommeau (côté opposé à la lame)
  const pom = add(r.guard, mul(u, -GRIP * f));
  longBone(ctx, r.guard, pom, 1.3, 1.3, 1.25, { hi: '#6a4a30', mid: '#3e2a1a', lo: '#22160d', deep: '#0e0905', stain: '#000' }, false, false);
  ctx.strokeStyle = '#140d08';
  ctx.lineWidth = 0.5;
  for (let i = 1; i < 5; i++) {
    const q = add(r.guard, mul(u, (-GRIP * f * i) / 5));
    ctx.beginPath();
    ctx.moveTo(q.x + n.x * 1.3, q.y + n.y * 1.3);
    ctx.lineTo(q.x - n.x * 1.3 - u.x * 0.8, q.y - n.y * 1.3 - u.y * 0.8);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(pom.x, pom.y, 2.9, 0, Math.PI * 2);
  inkFill(ctx, bronzeGrad(ctx, add(pom, v(-2, -2)), add(pom, v(2, 2))), 0.8);
  ctx.beginPath();
  ctx.arc(pom.x, pom.y, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = css(lerpC(acc, [255, 255, 255], 0.3), 0.85);
  ctx.fill();
  // garde : quillons droits, à peine inclinés vers la lame, terminés par des boutons (croix lisible de loin)
  const q0 = add(add(r.guard, mul(n, 8.4)), mul(u, 1.1));
  const q1 = add(add(r.guard, mul(n, -8.4)), mul(u, 1.1));
  ctx.beginPath();
  ctx.moveTo(q0.x, q0.y);
  ctx.lineTo(r.guard.x, r.guard.y);
  ctx.lineTo(q1.x, q1.y);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = BRONZE.mid;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = BRONZE.spec;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  for (const q of [q0, q1]) {
    ctx.beginPath();
    ctx.arc(q.x, q.y, 1.5, 0, Math.PI * 2);
    inkFill(ctx, BRONZE.mid, 0.6);
  }
}

/** Traînée du coup : croissant effilé, acier froid, sur les premières images de l'élan. */
function drawSmear(ctx: CanvasRenderingContext2D, s: NonNullable<WRig['smear']>, accent: string): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const N = 14;
  const pts: V[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    pts.push(add(add(mul(s.a, (1 - u) * (1 - u)), mul(s.c, 2 * u * (1 - u))), mul(s.b, u * u)));
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= N; i++) {
    const d = norm(sub(pts[Math.min(N, i + 1)], pts[i - 1]));
    const wdt = 7 * Math.sin((i / N) * Math.PI) * (i / N);
    ctx.lineTo(pts[i].x + d.y * wdt, pts[i].y - d.x * wdt);
  }
  for (let i = N; i >= 0; i--) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  const g = ctx.createLinearGradient(s.a.x, s.a.y, s.b.x, s.b.y);
  g.addColorStop(0, 'rgba(200,225,255,0)');
  g.addColorStop(1, css(lerpC(hex(accent), [255, 255, 255], 0.55), 0.55 * s.k));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

/** Fracas : fissures d'âme qui rayonnent autour de la lame plantée. */
function drawCracks(ctx: CanvasRenderingContext2D, at: V, k: number, accent: string): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = css(lerpC(hex(accent), [255, 255, 255], 0.3), 0.8 * k);
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const L = (14 + (i % 3) * 7) * (0.4 + 0.6 * k);
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    const mid = add(at, v(Math.cos(a) * L * 0.5 + 1.5, Math.sin(a) * L * 0.12));
    ctx.lineTo(mid.x, mid.y);
    ctx.lineTo(at.x + Math.cos(a + 0.2) * L, at.y + Math.sin(a + 0.2) * L * 0.25);
    ctx.stroke();
  }
  ctx.restore();
  glowAt(ctx, at.x, at.y - 2, 18 * k + 6, accent, 0.8 * k);
}

/** Gardien des Ossuaires complet (appelé par `drawEnemy`, look « warden »). */
export function drawWarden(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const r = rigFor(p);
  const m = boneMat(p.tint);
  const mLegs = boneMat(p.tint, 0.82);
  const mHips = boneMat(p.tint, 0.9);
  const mSkull = boneMat(p.tint, 1.04);
  const t = p.t;
  const w = clamp01(p.windup);
  const alive = 1 - r.fallen;
  const soul = (0.32 + p.phase * 0.16 + w * 0.3 + Math.sin(t * 2.3) * 0.05) * alive;
  ctx.save();
  drawCape(ctx, r, t);
  if (r.behind) {
    // couperet armé : lame et télégraphe derrière la nuque ; le halo déborde autour du corps comme un contre-jour
    drawSword(ctx, r, p, w);
    swordGlow(ctx, r, p, w);
  }
  drawArmoredLeg(ctx, r.hipL, r.knL, r.anL, -1, mLegs);
  drawArmoredLeg(ctx, r.hipR, r.knR, r.anR, 1, mLegs);
  drawHips(ctx, r, mHips, t);
  drawChest(ctx, r, p, m, soul);
  drawHead(ctx, r, p, mSkull, p.phase >= 2 ? alive : 0);
  if (r.smear) drawSmear(ctx, r.smear, p.accent);
  if (!r.behind) drawSword(ctx, r, p, w);
  drawArmoredArm(ctx, r.shL, r.elL, r.waL, -1, m);
  drawArmoredArm(ctx, r.shR, r.elR, r.waR, 1, m);
  // au sol, les épaulières ne suivent qu'à moitié le buste (sinon la droite se dresse comme une stèle sur le tas)
  const paA = r.torsoA * (1 - r.fallen * 0.55);
  drawPauldron(ctx, r.shL, -1, paA, m);
  drawPauldron(ctx, r.shR, 1, paA, m);
  if (r.plunge > 0 && p.dead <= 0) drawCracks(ctx, v(r.tip.x, -0.5), r.plunge * clamp01(p.attack * 1.6), p.accent);
  if (!r.behind) swordGlow(ctx, r, p, w);
  ctx.restore();
}

/** Télégraphe : la lame s'embrase à la couleur de l'ennemi pendant l'armé. */
function swordGlow(ctx: CanvasRenderingContext2D, r: WRig, p: ActorPose, w: number): void {
  if (w <= 0 || p.dead > 0) return;
  for (const k of [0.35, 0.7, 1]) {
    const q = mix(r.guard, r.tip, k);
    glowAt(ctx, q.x, q.y, 9 + w * 12, p.accent, w * (0.35 + k * 0.4));
  }
}
