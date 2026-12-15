/**
 * SkeletonArcher — archer squelette (look « archer »), deuxième ennemi de la scène de référence (P2.3, défaut A3).
 *
 * Même anatomie que le guerrier (primitives de SkeletonArt), silhouette opposée :
 * arc recourbé presque aussi haut que lui, capuche pointue à pèlerine dentelée, carquois dorsal dont les
 * empennages dépassent de l'épaule, posture de tir de trois quarts (bras d'arc tendu vers la cible, coude de
 * traction levé, pied avant ouvert).
 *
 * Cycle de tir (lisible en une seconde) : main au carquois → flèche encochée → traction jusqu'à la mâchoire
 * (télégraphe : la pointe s'illumine à la couleur de l'ennemi) → lâcher synchronisé avec le projectile de
 * l'arène (`p.loose`) → corde qui vibre, main de traction rejetée en arrière → retour au repos.
 * Salve (`p.shots` > 1) : plusieurs flèches encochées en éventail, différence visible avec le tir simple.
 * `p.face` (−1 : cible à gauche, +1 : à droite) oriente la posture ; l'éclairage reste en haut à gauche.
 */
import type { ActorPose } from './ActorArt';
import {
  type BoneMat,
  type Fall,
  fallLimb,
  fallOf,
  fallSkull,
  fallTrunk,
  type V,
  INK,
  STRAP,
  RUST,
  add,
  ballGrad,
  boneMat,
  clamp01,
  crossGrad,
  drawArm,
  drawLeg,
  drawPelvis,
  drawRibCage,
  drawSkull,
  drawSpine,
  drawStrap,
  glowAt,
  inkFill,
  mix,
  mul,
  norm,
  perp,
  rot,
  sub,
  v,
} from './SkeletonArt';

const HOOD: [string, string, string] = ['#0a0a0e', '#1c1e25', '#3b3f49'];
const WOOD: BoneMat = { hi: '#6e4d34', mid: '#3a281b', lo: '#170f0a', deep: '#0b0705', stain: 'rgba(10,6,4,0.5)' };
const LEATHER: BoneMat = { hi: '#5e4532', mid: '#33241a', lo: '#120c08', deep: '#080504', stain: 'rgba(0,0,0,0.45)' };
const FLETCH: [string, string] = ['#3a120f', '#7d2c22'];

/** Demi-longueur de l'arc, hauteur de bandage, longueur de flèche (unités locales, corps ≈ 104). */
const BOW_HALF = 33;
const BRACE = 6;
const ARROW = 46;

const ss = (a: number, b: number, x: number) => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

interface ARig {
  f: number;
  pelvis: V;
  pelvisA: number;
  neck: V;
  torsoA: number;
  atlas: V;
  headA: number;
  jaw: number;
  /** Côté arc (vers la cible) : B ; côté traction : D. */
  shB: V;
  elB: V;
  haB: V;
  shD: V;
  elD: V;
  haD: V;
  hipB: V;
  knB: V;
  anB: V;
  hipD: V;
  knD: V;
  anD: V;
  /** Poignée, axe de la branche haute, direction de tir de l'arc (du ventre vers la cible). */
  grip: V;
  U: V;
  B: V;
  tipT: V;
  tipB: V;
  /** Point de corde (encoche). */
  S: V;
  flex: number;
  pull: number;
  /** Flèche tenue ou encochée : encoche et direction ; null si aucune. */
  arrow: { n: V; d: V } | null;
  nocked: number;
  quiverTop: V;
  quiverBot: V;
}

function archerRig(p: ActorPose): ARig {
  const f = (p.face ?? -1) < 0 ? -1 : 1;
  const X = (x: number, y: number) => v(x * f, y);
  const t = p.t;
  const h = clamp01(p.hurt);
  const a = clamp01(p.attack);
  const loose = clamp01(p.loose ?? 0);
  const stun = p.stun ? 1 : 0;
  const fired = loose > 0 || a > 0;
  const d = fired ? 1 : clamp01(p.draw ?? p.windup);
  // phases de l'armé : carquois → encoche → traction
  // traction rapide puis tenue à pleine traction (≈ 15 % de l'armé) : la menace culmine avant le lâcher
  const reach = fired ? 1 : ss(0, 0.17, d);
  const nock = fired ? 1 : ss(0.13, 0.3, d);
  const pull = fired ? 0 : 1 - (1 - clamp01((d - 0.28) / 0.57)) ** 2.4;
  const follow = fired ? Math.max(loose > 0 ? 1 : 0, a) : 0;
  // après l'impact (attack 1 → 0), l'arc redescend progressivement
  let aim = fired ? (loose > 0 ? 1 : ss(0, 0.9, a)) : ss(0.03, 0.3, d);
  aim *= 1 - stun * 0.85;

  const sway = Math.sin(t * 1.9);
  const breath = Math.sin(t * 1.3);
  const twitch = Math.max(0, Math.sin(t * 8.1) * Math.sin(t * 1.7)) * 0.5;
  // poids sur la jambe arrière en visée ; buste légèrement penché à l'opposé de la cible
  const pelvis = v(sway * 0.6 - f * aim * 1.6 + h * 1.5, -47 + aim * 1.4 + breath * 0.25 + twitch * 0.3);
  const torsoA = sway * 0.012 - f * aim * 0.05 - h * 0.1;
  const neck = add(pelvis, rot(v(0, -35.5), torsoA));
  // épaule de traction levée
  const shTilt = torsoA + f * aim * 0.08;
  const shB = add(neck, rot(X(13.5, 3.2), shTilt));
  const shD = add(neck, rot(X(-13.5, 3.2), shTilt));
  const atlas = add(neck, rot(v(0, -6.5), torsoA));
  const headA = torsoA * 0.5 + Math.sin(t * 1.2) * 0.04 + f * aim * 0.14 + twitch * 0.06 + h * 0.22 + stun * Math.sin(t * 3) * 0.18;
  const jaw = clamp01(pull * 0.3 + h * 0.4 + stun * 0.55 + follow * 0.45 + twitch * 0.2);

  // ----- arc -----
  const gripIdle = add(shB, X(8, 26.5 + breath * 0.4));
  const gripAim = add(shB, X(22.5, 3.5));
  const anchor = add(atlas, X(-3.4, 2.4)); // coin de la mâchoire, côté traction
  const D = norm(sub(gripAim, anchor));
  const grip = add(mix(gripIdle, gripAim, aim), mul(D, follow * aim * 1.4));
  const uIdle = norm(X(0.2, -1));
  const uAim = mul(perp(D), -f);
  const U = norm(mix(uIdle, uAim, aim));
  const B = mul(perp(U), f);
  const flex = pull;
  const back = BRACE + 5 * flex;
  const L = BOW_HALF * (1 - 0.04 * flex);
  const tipT = add(add(grip, mul(U, L)), mul(B, -back));
  const tipB = add(add(grip, mul(U, -L)), mul(B, -back));
  const sRest = add(grip, mul(B, -BRACE));
  // corde qui vibre après le lâcher
  const vib = fired ? Math.sin(t * 55) * 1.8 * follow : 0;

  // ----- bras de traction -----
  const handIdle = add(shD, X(-2.5, 29 + breath * 0.3));
  const elIdle = add(shD, X(-3.5, 14.5));
  const quiverTop = add(neck, rot(X(-15.5, -9), torsoA));
  const quiverBot = add(pelvis, rot(X(7, -6), torsoA));
  let haD: V;
  let elD: V;
  if (fired) {
    haD = mix(handIdle, add(anchor, X(-5.5, -2.5)), aim);
    elD = mix(elIdle, add(shD, X(-8.5, -7)), aim);
  } else {
    haD = mix(handIdle, add(quiverTop, X(1.5, 1)), reach);
    haD = mix(haD, sRest, nock);
    haD = mix(haD, anchor, pull);
    elD = mix(elIdle, add(shD, X(-9.5, -4)), reach);
    elD = mix(elD, add(mix(shD, sRest, 0.45), v(0, 5)), nock);
    elD = mix(elD, add(shD, X(-6, -6)), pull);
  }
  let elB = add(mix(add(shB, X(5, 14)), mix(shB, grip, 0.5), aim), v(0, 1.6 * aim));
  if (h > 0) {
    haD = add(haD, X(-3 * h, -5 * h));
    elD = add(elD, X(-2 * h, -3 * h));
    elB = add(elB, X(2 * h, -3 * h));
  }
  const haB = sub(grip, mul(norm(sub(grip, elB)), 2.4));
  const S = pull > 0 ? haD : add(sRest, mul(B, vib));

  // ----- flèche(s) -----
  let arrow: ARig['arrow'] = null;
  if (!fired && d > 0.14) {
    if (nock >= 1 || pull > 0) arrow = { n: S, d: norm(sub(grip, S)) };
    else arrow = { n: haD, d: norm(mix(norm(X(0.3, -1)), B, nock)) };
  }

  // ----- jambes : pied avant ouvert vers la cible -----
  const hipB = add(pelvis, rot(X(9.3, 0.6), torsoA * 0.3));
  const hipD = add(pelvis, rot(X(-9.3, 0.6), torsoA * 0.3));
  const anB = X(13.5 + aim * 2.5, -3.2);
  const anD = X(-11.5 - aim, -3.2);
  const knB = add(mix(hipB, anB, 0.5), X(1.2 + aim * 0.9, 0.6));
  const knD = add(mix(hipD, anD, 0.5), X(-0.4, 0.6));

  const r: ARig = {
    f,
    pelvis,
    pelvisA: torsoA * 0.3,
    neck,
    torsoA,
    atlas,
    headA,
    jaw,
    shB,
    elB,
    haB,
    shD,
    elD,
    haD,
    hipB,
    knB,
    anB,
    hipD,
    knD,
    anD,
    grip,
    U,
    B,
    tipT,
    tipB,
    S,
    flex,
    pull,
    arrow,
    nocked: nock,
    quiverTop,
    quiverBot,
  };
  const F = fallOf(p.dead, -f);
  return F ? fallArcher(r, F) : r;
}

/**
 * Mort de l'archer : il s'effondre en arrière (à l'opposé de sa cible), capuche sur le crâne qui retombe ;
 * l'arc lui échappe et se couche à plat, la flèche tombe.
 */
function fallArcher(r: ARig, F: Fall): ARig {
  const T = fallTrunk(r.pelvis, r.torsoA, F);
  const sd = F.side;
  const dA = T.torsoA - r.torsoA;
  // points portés par le buste : tournent avec lui autour du cou
  const onTorso = (q: V) => add(T.neck, rot(sub(q, r.neck), dA));
  const shBN = onTorso(r.shB);
  const shDN = onTorso(r.shD);
  const hipBN = add(T.pelvis, rot(sub(r.hipB, r.pelvis), T.pelvisA - r.pelvisA));
  const hipDN = add(T.pelvis, rot(sub(r.hipD, r.pelvis), T.pelvisA - r.pelvisA));
  const knBN = fallLimb(r.hipB, r.knB, hipBN, v(-sd * 13 + sd * 3, 6), F.k1);
  const knDN = fallLimb(r.hipD, r.knD, hipDN, v(sd * 13 + sd * 3, 6), F.k1);
  const elBN = fallLimb(r.shB, r.elB, shBN, v(-sd * 6, 13), F.k1);
  const elDN = fallLimb(r.shD, r.elD, shDN, v(sd * 8, 13), F.k1);
  const haBN = fallLimb(r.elB, r.haB, elBN, v(-sd * 9, 10), F.k1);
  const haDN = fallLimb(r.elD, r.haD, elDN, v(sd * 9, 11), F.k1);
  // arc : solide indéformable, suit la main puis se couche (branche à l'horizontale)
  const a0 = Math.atan2(r.U.y, r.U.x);
  const aFlat = -sd > 0 ? 0 : Math.PI;
  let da = aFlat - a0;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  const bowA = da * F.k2;
  const onBow = (q: V) => add(haBN, rot(sub(q, r.haB), bowA));
  let grip = onBow(r.grip);
  // la poignée ne passe pas sous le sol (branches de part et d'autre, à plat)
  const lift = Math.min(0, -4.5 - grip.y);
  grip = add(grip, v(0, lift));
  const lifted = (q: V) => add(onBow(q), v(0, lift));
  const sk = fallSkull(add(T.neck, rot(v(0, -6.5), T.torsoA)), r.headA, r.jaw, T.neck, F, false);
  return {
    ...r,
    pelvis: T.pelvis,
    pelvisA: T.pelvisA,
    neck: T.neck,
    torsoA: T.torsoA,
    atlas: sk.atlas,
    headA: sk.headA,
    jaw: sk.jaw,
    shB: shBN,
    elB: elBN,
    haB: haBN,
    shD: shDN,
    elD: elDN,
    haD: haDN,
    hipB: hipBN,
    knB: knBN,
    anB: fallLimb(r.knB, r.anB, knBN, v(-sd * 5, 10), F.k1),
    hipD: hipDN,
    knD: knDN,
    anD: fallLimb(r.knD, r.anD, knDN, v(sd * 5, 10), F.k1),
    grip,
    U: rot(r.U, bowA),
    B: rot(r.B, bowA),
    tipT: lifted(r.tipT),
    tipB: lifted(r.tipB),
    S: lifted(r.S),
    pull: 0,
    arrow: null,
    nocked: 0,
    quiverTop: onTorso(r.quiverTop),
    quiverBot: add(T.pelvis, rot(sub(r.quiverBot, r.pelvis), dA)),
  };
}

/** Point de départ des flèches (pointe à pleine traction), en unités locales, pour l'arène. */
const muzzleCache = new Map<number, V>();
export function archerMuzzle(face: number): V {
  const f = face < 0 ? -1 : 1;
  let m = muzzleCache.get(f);
  if (!m) {
    const r = archerRig({ t: 0, windup: 1, attack: 0, hurt: 0, stun: false, dead: 0, spawn: 1, channel: false, accent: '#ffffff', tint: '#ffffff', phase: 0, draw: 1, loose: 0, face: f });
    m = r.arrow ? add(r.arrow.n, mul(r.arrow.d, ARROW)) : r.grip;
    muzzleCache.set(f, m);
  }
  return m;
}

// ---------------------------------------------------------------------------
// Pièces
// ---------------------------------------------------------------------------

/** Polygone effilé le long d'une ligne brisée (largeurs interpolées). */
function taper(ctx: CanvasRenderingContext2D, pts: V[], w0: number, w1: number): void {
  const left: V[] = [];
  const right: V[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const n = perp(norm(sub(b, a)));
    const w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2;
    left.push(add(pts[i], mul(n, w)));
    right.push(add(pts[i], mul(n, -w)));
  }
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
}

function quad(a: V, c: V, b: V, u: number): V {
  const k = 1 - u;
  return v(k * k * a.x + 2 * k * u * c.x + u * u * b.x, k * k * a.y + 2 * k * u * c.y + u * u * b.y);
}

/** Carquois dorsal : on n'en voit que l'embouchure et les empennages au-dessus de l'épaule. */
function drawQuiver(ctx: CanvasRenderingContext2D, r: ARig, bone: BoneMat): void {
  const Q = norm(sub(r.quiverTop, r.quiverBot));
  const n = perp(Q);
  // empennages (derrière l'embouchure)
  const spread = [-0.2, -0.06, 0.1, 0.22];
  for (let i = 0; i < spread.length; i++) {
    const dir = norm(add(Q, mul(n, spread[i])));
    const base = add(r.quiverTop, mul(n, (i - 1.5) * 1.3));
    const end = add(base, mul(dir, 9.5 + (i % 2) * 1.6));
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ctx.strokeStyle = '#5a4632';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    drawFletching(ctx, add(end, mul(dir, -0.4)), mul(dir, -1), i % 2 ? 5.6 : 6.2);
    // encoche en os
    ctx.beginPath();
    ctx.arc(end.x, end.y, 0.55, 0, Math.PI * 2);
    ctx.fillStyle = bone.hi;
    ctx.fill();
  }
  // tube de cuir, cerclage de bronze
  const w = 3.6;
  const top = r.quiverTop;
  const bot = r.quiverBot;
  ctx.beginPath();
  ctx.moveTo(top.x + n.x * w, top.y + n.y * w);
  ctx.lineTo(bot.x + n.x * (w - 0.6), bot.y + n.y * (w - 0.6));
  ctx.lineTo(bot.x - n.x * (w - 0.6), bot.y - n.y * (w - 0.6));
  ctx.lineTo(top.x - n.x * w, top.y - n.y * w);
  ctx.closePath();
  inkFill(ctx, crossGrad(ctx, mix(top, bot, 0.5), Q, w, LEATHER), 1);
  ctx.beginPath();
  ctx.ellipse(top.x, top.y, w + 0.5, 1.5, Math.atan2(n.y, n.x), 0, Math.PI * 2);
  inkFill(ctx, crossGrad(ctx, top, Q, w, { hi: RUST[2], mid: '#7a5a2e', lo: RUST[0], deep: RUST[0], stain: RUST[0] }), 0.8);
  ctx.beginPath();
  ctx.ellipse(top.x, top.y, w - 0.4, 0.8, Math.atan2(n.y, n.x), 0, Math.PI * 2);
  ctx.fillStyle = '#050304';
  ctx.fill();
}

/** Deux plumes d'empennage, balayées vers l'arrière (`back` pointe vers l'encoche). */
function drawFletching(ctx: CanvasRenderingContext2D, nockEnd: V, toward: V, len: number): void {
  const n = perp(toward);
  for (const s of [-1, 1]) {
    const a = add(nockEnd, mul(toward, 0.8));
    const b = add(add(nockEnd, mul(toward, 1.6)), mul(n, s * 1.9));
    const c = add(add(nockEnd, mul(toward, len)), mul(n, s * 0.7));
    const e = add(nockEnd, mul(toward, len + 0.6));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(e.x, e.y);
    ctx.closePath();
    inkFill(ctx, s < 0 ? FLETCH[1] : FLETCH[0], 0.6);
  }
}

/** Pèlerine dentelée de la capuche, sur les épaules (repère du buste). Ouverte en V : sternum visible. */
function drawMantle(ctx: CanvasRenderingContext2D, t: number): void {
  const sw = Math.sin(t * 1.7) * 0.35;
  const g = ctx.createLinearGradient(0, -6, 0, 11);
  g.addColorStop(0, HOOD[2]);
  g.addColorStop(0.5, HOOD[1]);
  g.addColorStop(1, HOOD[0]);
  const dags: Record<number, number[][]> = {
    [-1]: [
      [-16.4, 7.8],
      [-14.6, 6.4],
      [-13.4, 9.9],
      [-11.6, 7.4],
      [-9.8, 10.6],
      [-8, 7.9],
      [-6.3, 9.6],
      [-4.9, 6.8],
    ],
    [1]: [
      [16.2, 7.4],
      [14.8, 6.8],
      [13.2, 10.4],
      [11.5, 7.1],
      [9.9, 9.8],
      [8.3, 7.6],
      [6.6, 10.1],
      [5, 6.6],
    ],
  };
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 1.6, -6.2);
    ctx.bezierCurveTo(s * 8, -5, s * 13.4, -1.8, s * 16.4, 3.2);
    for (const [x, y] of dags[s]) ctx.lineTo(x + sw, y);
    ctx.quadraticCurveTo(s * 3.8, 1.8, s * 2.4, -2.4);
    ctx.closePath();
    inkFill(ctx, g, 1);
    // plis et liseré éclairé sur l'épaule gauche (lumière en haut à gauche)
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(s * (6 + i * 3.2), -3 + i * 0.8);
      ctx.quadraticCurveTo(s * (7 + i * 3.4), 3, s * (6.6 + i * 3.1) + sw, 9.5);
      ctx.stroke();
    }
    ctx.restore();
    if (s < 0) {
      ctx.beginPath();
      ctx.moveTo(-2.6, -5.8);
      ctx.bezierCurveTo(-8.4, -4.6, -13.2, -1.6, -15.9, 3);
      ctx.strokeStyle = 'rgba(150,160,185,0.38)';
      ctx.lineWidth = 0.8;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }
}

/** Contour de la capuche en unités du crâne (×0,72), pointe tombant vers l'arrière. */
function hoodOuter(ctx: CanvasRenderingContext2D): void {
  ctx.moveTo(-12.6, 7);
  ctx.bezierCurveTo(-14.6, -2, -14.4, -15, -9.6, -22.6);
  ctx.bezierCurveTo(-6.4, -27.6, -1.6, -30.2, 3.4, -31.4);
  ctx.quadraticCurveTo(5.2, -28.6, 8.6, -25.4);
  ctx.bezierCurveTo(13.6, -19.6, 14.8, -6, 12.8, 7);
  ctx.closePath();
}
/** Ouverture du visage (sens inverse pour le remplissage pair-impair). */
function hoodOpening(ctx: CanvasRenderingContext2D): void {
  ctx.moveTo(-9.8, 6);
  ctx.bezierCurveTo(-10.6, -6, -10.4, -19.4, 0, -22.2);
  ctx.bezierCurveTo(10.4, -19.4, 10.6, -6, 9.8, 6);
  ctx.closePath();
}

function hoodSpace(ctx: CanvasRenderingContext2D, r: ARig): void {
  ctx.translate(r.atlas.x, r.atlas.y);
  ctx.rotate(r.headA);
  ctx.scale(0.72, 0.72);
}

/** Fond de capuche : l'obscurité derrière le crâne. */
function drawHoodBack(ctx: CanvasRenderingContext2D, r: ARig): void {
  ctx.save();
  hoodSpace(ctx, r);
  ctx.beginPath();
  hoodOuter(ctx);
  ctx.fillStyle = '#060508';
  ctx.fill();
  ctx.restore();
}

/** Capuche par-dessus le crâne : ombre portée sur la voûte, étoffe, liseré éclairé. */
function drawHoodFront(ctx: CanvasRenderingContext2D, r: ARig): void {
  ctx.save();
  hoodSpace(ctx, r);
  // ombre de la capuche sur le haut du crâne : les yeux ressortent
  ctx.save();
  ctx.beginPath();
  hoodOpening(ctx);
  ctx.clip();
  const sh = ctx.createLinearGradient(0, -22, 0, -9);
  sh.addColorStop(0, 'rgba(4,3,6,0.82)');
  sh.addColorStop(0.55, 'rgba(4,3,6,0.4)');
  sh.addColorStop(1, 'rgba(4,3,6,0)');
  ctx.fillStyle = sh;
  ctx.fillRect(-12, -24, 24, 16);
  ctx.restore();
  // étoffe (pair-impair : le visage reste ouvert)
  ctx.beginPath();
  hoodOuter(ctx);
  hoodOpening(ctx);
  const g = ctx.createRadialGradient(-6, -22, 2, 0, -10, 22);
  g.addColorStop(0, HOOD[2]);
  g.addColorStop(0.45, HOOD[1]);
  g.addColorStop(1, HOOD[0]);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.fillStyle = g;
  ctx.fill('evenodd');
  // bord de l'ouverture : épaisseur de l'étoffe
  ctx.beginPath();
  hoodOpening(ctx);
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-9.9, -4);
  ctx.bezierCurveTo(-10.3, -13, -8, -19.8, 0, -21.6);
  ctx.strokeStyle = 'rgba(160,170,195,0.32)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // plis
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-12.4, -6);
  ctx.quadraticCurveTo(-11.6, 0, -11.8, 6);
  ctx.moveTo(4, -28.6);
  ctx.quadraticCurveTo(8.6, -22, 11.6, -12);
  ctx.stroke();
  // liseré éclairé du sommet (torche en haut à gauche)
  ctx.beginPath();
  ctx.moveTo(-13.8, -8);
  ctx.bezierCurveTo(-13.6, -16, -11, -21.8, -6.6, -26);
  ctx.strokeStyle = 'rgba(170,180,205,0.42)';
  ctx.lineWidth = 0.9;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

/** Arc recourbé : bois sombre renforcé d'os, poignée gainée, pointes en os. */
function drawBow(ctx: CanvasRenderingContext2D, r: ARig, bone: BoneMat): void {
  const bulge = 2.6 + r.flex * 1.6;
  for (const s of [1, -1]) {
    const tip = s > 0 ? r.tipT : r.tipB;
    const g0 = add(r.grip, mul(r.U, s * 3.4));
    const c = add(mix(g0, tip, 0.5), mul(r.B, bulge));
    const pts: V[] = [];
    for (let i = 0; i <= 8; i++) pts.push(quad(g0, c, tip, i / 8));
    // recourbure : la pointe repart vers la cible
    pts.push(add(add(tip, mul(r.B, 2.1)), mul(r.U, s * 1.5)));
    pts.push(add(add(tip, mul(r.B, 3.6)), mul(r.U, s * 1.9)));
    taper(ctx, pts, 2.9, 0.9);
    inkFill(ctx, crossGrad(ctx, mix(g0, tip, 0.5), sub(tip, g0), 3, WOOD), 0.9);
    // lames d'os sur le ventre de la branche
    ctx.beginPath();
    for (let i = 1; i <= 6; i++) {
      const q = add(quad(g0, c, tip, i / 8), mul(r.B, 0.55));
      if (i === 1) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    }
    ctx.strokeStyle = bone.mid;
    ctx.lineWidth = 0.75;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.fillStyle = WOOD.lo;
    for (let i = 2; i <= 6; i += 2) {
      const q = add(quad(g0, c, tip, i / 8), mul(r.B, 0.55));
      ctx.beginPath();
      ctx.arc(q.x, q.y, 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    // pointe en os (encoche de la corde)
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 1.05, 0, Math.PI * 2);
    inkFill(ctx, ballGrad(ctx, tip, 1.05, bone), 0.6);
  }
  // poignée gainée de cuir
  const a = add(r.grip, mul(r.U, 3.8));
  const b = add(r.grip, mul(r.U, -3.8));
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = STRAP[1];
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.strokeStyle = STRAP[2];
  ctx.lineWidth = 0.6;
  for (let i = -2; i <= 2; i++) {
    const q = add(r.grip, mul(r.U, i * 1.5));
    const n = mul(r.B, 1.5);
    ctx.beginPath();
    ctx.moveTo(q.x - n.x, q.y - n.y);
    ctx.lineTo(q.x + n.x + r.U.x * 0.6, q.y + n.y + r.U.y * 0.6);
    ctx.stroke();
  }
}

function drawString(ctx: CanvasRenderingContext2D, r: ARig): void {
  ctx.beginPath();
  ctx.moveTo(r.tipT.x, r.tipT.y);
  ctx.lineTo(r.S.x, r.S.y);
  ctx.lineTo(r.tipB.x, r.tipB.y);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(8,6,8,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(214,206,190,0.85)';
  ctx.lineWidth = 0.55;
  ctx.stroke();
}

/** Flèche : fût, empennage, pointe de fer barbelée. */
function drawArrow(ctx: CanvasRenderingContext2D, n: V, d: V, bone: BoneMat): V {
  const head = add(n, mul(d, ARROW));
  const shaftEnd = add(n, mul(d, ARROW - 3.4));
  ctx.beginPath();
  ctx.moveTo(n.x, n.y);
  ctx.lineTo(shaftEnd.x, shaftEnd.y);
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = '#6a5038';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  drawFletching(ctx, n, d, 6.4);
  ctx.beginPath();
  ctx.arc(n.x, n.y, 0.6, 0, Math.PI * 2);
  ctx.fillStyle = bone.hi;
  ctx.fill();
  // pointe : losange barbelé
  const w = perp(d);
  const base = add(n, mul(d, ARROW - 4.6));
  ctx.beginPath();
  ctx.moveTo(head.x, head.y);
  ctx.lineTo(base.x + w.x * 1.8 + d.x * 0.6, base.y + w.y * 1.8 + d.y * 0.6);
  ctx.lineTo(base.x + w.x * 0.5 + d.x * 1.4, base.y + w.y * 0.5 + d.y * 1.4);
  ctx.lineTo(base.x - w.x * 0.5 + d.x * 1.4, base.y - w.y * 0.5 + d.y * 1.4);
  ctx.lineTo(base.x - w.x * 1.8 + d.x * 0.6, base.y - w.y * 1.8 + d.y * 0.6);
  ctx.closePath();
  const g = ctx.createLinearGradient(head.x + w.x * 2, head.y + w.y * 2, head.x - w.x * 2, head.y - w.y * 2);
  g.addColorStop(0, '#b4b2b0');
  g.addColorStop(0.5, '#5c5b60');
  g.addColorStop(1, '#25252a');
  inkFill(ctx, g, 0.6);
  return head;
}

// ---------------------------------------------------------------------------
// Archer complet
// ---------------------------------------------------------------------------

export function drawSkeletonArcher(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const m = boneMat(p.tint);
  const mLegs = boneMat(p.tint, 0.8);
  const mHips = boneMat(p.tint, 0.9);
  const r = archerRig(p);
  const t = p.t;
  ctx.save();
  // demi-tour : écrasement horizontal pendant le changement d'orientation
  const turn = Math.abs(p.face ?? -1);
  if (turn < 0.999) ctx.scale(Math.max(0.08, turn), 1);
  drawQuiver(ctx, r, m);
  drawHoodBack(ctx, r);
  drawLeg(ctx, r.hipD, r.knD, r.anD, -r.f, mLegs);
  drawLeg(ctx, r.hipB, r.knB, r.anB, r.f, mLegs);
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
  // sangle du carquois, de l'épaule de traction à la hanche opposée
  drawStrap(ctx, add(r.shD, v(r.f * 3, -2)), add(r.pelvis, v(r.f * 10.5, -7.5)));
  ctx.save();
  ctx.translate(r.neck.x, r.neck.y);
  ctx.rotate(r.torsoA);
  drawMantle(ctx, t);
  ctx.restore();
  drawSkull(ctx, r, p, boneMat(p.tint, 1.04));
  drawHoodFront(ctx, r);
  // arc tenu : bois, puis le poing par-dessus la poignée
  drawBow(ctx, r, m);
  drawArm(ctx, r.shB, r.elB, r.haB, r.f, m, true);
  drawString(ctx, r);
  if (r.arrow) {
    const n = Math.max(1, Math.min(3, Math.round(p.shots ?? 1)));
    let head: V | null = null;
    for (let i = 0; i < n; i++) {
      const da = n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.2;
      const h = drawArrow(ctx, r.arrow.n, norm(rot(r.arrow.d, da)), m);
      if (i === Math.floor(n / 2) || !head) head = h;
    }
    // télégraphe : la pointe s'allume pendant la traction
    if (head && r.nocked > 0.5) {
      const k = 0.25 + r.pull * 0.85;
      glowAt(ctx, head.x, head.y, 8 + r.pull * 16, p.accent, k);
      if (r.pull > 0.85) glowAt(ctx, head.x, head.y, 4, '#ffffff', (r.pull - 0.85) * 4);
    }
  }
  drawArm(ctx, r.shD, r.elD, r.haD, -r.f, m, true);
  ctx.restore();
}
