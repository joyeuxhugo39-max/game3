/**
 * BruteArt — Brute d'ossuaire : géant d'os liés au fer, vu de face (ART_DIRECTION §4, défaut A10).
 *
 * Repère local de `drawEnemy` : origine aux pieds, y vers le haut négatif, hauteur ≈ 102 unités avant
 * l'échelle `size` du bestiaire (1,35 à 1,5). Même anatomie et mêmes matières que le squelette guerrier
 * (primitives de `SkeletonArt`), silhouette opposée : voûtée et massive, crâne enfoncé entre des épaules
 * plus hautes que lui, bras pendant jusqu'aux genoux, jambes arquées, massue faite d'un fémur de géant clouté.
 * Os en faisceaux (un second os lié par un cerclage de fer), cage en tonneau bourrée d'ossements où couve
 * une braise (couleur de l'ennemi), crâne cloué, collier de fer et chaîne, épaulière rouillée à gauche,
 * grappe de crânes à droite, ceinture basse et pagne, fer à la cheville. Teinte des os : `p.tint`.
 */
import type { ActorPose } from './ActorArt';
import {
  add,
  ballGrad,
  type BoneMat,
  boneMat,
  clamp01,
  CLOTH,
  crossGrad,
  css,
  drawPelvis,
  drawSkull,
  drawSpine,
  drawStrap,
  fallLimb,
  fallOf,
  fallSkull,
  glowAt,
  hex,
  INK,
  inkFill,
  lerpC,
  longBone,
  mix,
  mul,
  norm,
  perp,
  rot,
  RUST,
  STRAP,
  strokeBone,
  sub,
  type V,
  v,
} from './SkeletonArt';

/** Base du cou → centre du bassin. */
const TORSO = 42;
/** Demi-largeur des épaules et des hanches. */
const SH_W = 30;
const HIP_W = 15.5;
/** Poignée → centre des condyles de la massue. */
const CLUB_LEN = 33;
/** Échelle du bassin de `SkeletonArt` (largeur, hauteur) et du crâne. */
const PELVIS_K: [number, number] = [1.5, 1.25];
const SKULL_K = 1.15;
/** Côtes : hauteur de départ au sternum et demi-largeur (repère du buste) : cage en triangle inversé. */
const RIB_Y = [3.2, 7, 10.8, 14.6, 18.4];
const RIB_W = [21, 25.5, 26.5, 25.5, 23];
/** Descente latérale des côtes (du sternum au flanc) : base et accroissement par côte. */
const RIB_DROP = 7.6;
const RIB_DROP_I = 0.8;
/** Haussement des épaules au-dessus de la base du cou : carrure voûtée, crâne enfoncé. */
const SHRUG = 6.5;
/** Fer (cerclages, collier, épaulière) : plus gris et plus sombre que la rouille du squelette. */
const IRON: [string, string, string] = ['#1b1816', '#47403a', '#82776b'];
/** Ossements entassés dans la cage : [x0, y0, x1, y1, épaisseur]. */
const STUFF: [number, number, number, number, number][] = [
  [-17, 9, -5, 14, 2.2],
  [4, 6, 16, 10.5, 2],
  [-14, 19, 1, 24.5, 2.2],
  [6, 15, 19, 21, 2.1],
  [-3, 9, 3, 21, 1.9],
];
/** Clous de la massue (repère de la massue : poignée à l'origine, tête vers −y) : x, y, orientation. */
const SPIKES: [number, number, number][] = [
  [-6.6, -31.5, -1.7],
  [-4.8, -35.6, -0.75],
  [0, -35.4, 0],
  [4.8, -35.6, 0.75],
  [6.6, -31.5, 1.7],
  [-6, -26, -1.55],
  [6, -26, 1.55],
];
/** Clous plantés dans la voûte du crâne (repère de `drawSkull`, avant son échelle 0,72). */
const NAILS: [number, number, number][] = [
  [-6.4, -17.2, -0.55],
  [1.2, -19.8, 0.08],
  [7, -16, 0.62],
];

interface BRig {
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
  /** Poignée de la massue et angle (0 = tête en haut, sens horaire). */
  grip: V;
  clubA: number;
  /** Mort : la massue est lâchée (0..1). */
  drop: number;
}

function rigFor(p: ActorPose): BRig {
  const t = p.t;
  const w = clamp01(p.windup);
  const a = clamp01(p.attack);
  const h = clamp01(p.hurt);
  const st = p.stun ? 1 : 0;
  const breath = Math.sin(t * 1.5);
  const sway = Math.sin(t * 1.1);
  const twitch = Math.max(0, Math.sin(t * 7.1) * Math.sin(t * 1.3)) * 0.7;
  // armé : il se ramasse ; frappe : il s'écrase dans le coup
  const crouch = w * 4 + a * 7 + st * 2;
  const pelvis = v(sway * 0.8 - a * 3 + h * 2, -41 + crouch);
  const torsoA = sway * 0.012 - w * 0.1 + a * 0.08 - h * 0.08 + st * Math.sin(t * 2) * 0.05;
  const neck = add(pelvis, rot(v(0, -TORSO - breath * 0.9), torsoA));
  const shTilt = torsoA - w * 0.1 + a * 0.06;
  const shY = -SHRUG - breath * 0.6;
  const shL = add(neck, rot(v(-SH_W, shY), shTilt));
  const shR = add(neck, rot(v(SH_W, shY), shTilt));
  // crâne enfoncé entre les épaules ; rugissement à l'armé, projeté en avant (plus bas) à la frappe
  const atlas = add(neck, rot(v(0, -1.5 - w * 2 + a * 4 + st * 1.5), torsoA * 0.5));
  const headA = torsoA * 0.4 + Math.sin(t * 0.9) * 0.04 + twitch * 0.07 - w * 0.08 + h * 0.25 + (p.stun ? 0.18 + Math.sin(t * 3) * 0.2 : 0);
  const jaw = clamp01(w * 0.85 + a * 0.5 + h * 0.4 + st * 0.5 + twitch * 0.2 + Math.max(0, breath) * 0.12);

  // bras de la massue (+x) : pendant → levé au-dessus du crâne → abattu devant lui, au centre
  const restE = add(shR, v(6.5, 23.5));
  const restH = add(restE, v(1.5 + Math.sin(t * 1.1 + 0.6) * 0.6, 21));
  const windE = add(shR, v(11, -15));
  const windH = add(shR, v(-1, -33));
  const hitE = add(shR, v(-3, 20));
  const hitH = add(shR, v(-20, 35));
  let elR = mix(mix(restE, windE, w), hitE, a);
  let haR = mix(mix(restH, windH, w), hitH, a);
  const restA = Math.PI - 0.35 + Math.sin(t * 1.1 + 0.6) * 0.03 + st * Math.sin(t * 2.4) * 0.08;
  let clubA = restA + (-0.55 - restA) * w;
  clubA += (Math.PI + 0.55 - clubA) * a;
  // bras libre (−x) : balancé, tendu poing serré à l'armé, rejeté en arrière à la frappe
  const swing = Math.sin(t * 1.1 + 1.4) * 0.8;
  let elL = mix(mix(add(shL, v(-6, 24)), add(shL, v(-13, 10)), w), add(shL, v(-11, 16)), a);
  let haL = mix(mix(add(shL, v(-4.5 + swing, 47)), add(shL, v(-25, 14)), w), add(shL, v(-20, 33)), a);
  if (h > 0) {
    elR = add(elR, v(2 * h, -3 * h));
    haR = add(haR, v(3 * h, -5 * h));
    elL = add(elL, v(-2 * h, -3 * h));
    haL = add(haL, v(-4 * h, -6 * h));
  }
  const hipL = add(pelvis, rot(v(-HIP_W, 1.1), torsoA * 0.3));
  const hipR = add(pelvis, rot(v(HIP_W, 1.1), torsoA * 0.3));
  const anL = v(-18 - a * 2, -6);
  const anR = v(18 + w * 1.5, -6);
  // jambes arquées : genoux en dehors
  const knL = add(mix(hipL, anL, 0.5), v(-2 - crouch * 0.45, 0.5));
  const knR = add(mix(hipR, anR, 0.5), v(2 + crouch * 0.45, 0.5));
  const grip = add(haR, mul(norm(sub(haR, elR)), 3.5));
  const F = fallOf(p.dead, -1);
  if (!F) {
    return { pelvis, pelvisA: torsoA * 0.3, neck, torsoA, atlas, headA, jaw, shL, shR, elL, elR, haL, haR, hipL, hipR, knL, knR, anL, anR, grip, clubA, drop: 0 };
  }
  // mort : les genoux cèdent, il s'assied, le buste bascule à gauche, le crâne roule, la massue tombe à plat
  const sd = F.side;
  const pN = v(pelvis.x - sd * 10 * F.k1, pelvis.y + (-16 - pelvis.y) * F.k1 + F.rattle * 1.2);
  const pA = sd * 0.3 * F.k1;
  const tA = torsoA + (sd * 1.25 - torsoA) * F.k2;
  const neckN = add(pN, rot(v(0, -TORSO), tA));
  const shLN = add(neckN, rot(v(-SH_W, -SHRUG), tA));
  const shRN = add(neckN, rot(v(SH_W, -SHRUG), tA));
  const hipLN = add(pN, rot(v(-HIP_W, 1.1), pA));
  const hipRN = add(pN, rot(v(HIP_W, 1.1), pA));
  const knLN = fallLimb(hipL, knL, hipLN, v(-17, 13), F.k1);
  const knRN = fallLimb(hipR, knR, hipRN, v(17, 13), F.k1);
  const elLN = fallLimb(shL, elL, shLN, v(sd * 10 - 6, 20), F.k1);
  const elRN = fallLimb(shR, elR, shRN, v(sd * 10 + 6, 20), F.k1);
  const haLN = fallLimb(elL, haL, elLN, v(sd * 12 - 3, 14), F.k1);
  const haRN = fallLimb(elR, haR, elRN, v(sd * 12 + 3, 14), F.k1);
  const sk = fallSkull(add(neckN, rot(v(0, -1.5), tA)), headA, jaw, neckN, F, true);
  const held = add(haRN, mul(norm(sub(haRN, elRN)), 3.5));
  return {
    pelvis: pN,
    pelvisA: pA,
    neck: neckN,
    torsoA: tA,
    atlas: sk.atlas,
    headA: sk.headA,
    jaw: sk.jaw,
    shL: shLN,
    shR: shRN,
    elL: elLN,
    elR: elRN,
    haL: haLN,
    haR: haRN,
    hipL: hipLN,
    hipR: hipRN,
    knL: knLN,
    knR: knRN,
    anL: fallLimb(knL, anL, knLN, v(-8, 9), F.k1),
    anR: fallLimb(knR, anR, knRN, v(8, 9), F.k1),
    grip: mix(held, v(22, -8 + F.rattle), F.k2),
    clubA: clubA + (Math.PI / 2 + 0.05 - clubA) * F.k2,
    drop: F.k2,
  };
}

// ----- Pièces -----

function ironGrad(ctx: CanvasRenderingContext2D, x0: number, x1: number): CanvasGradient {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, IRON[2]);
  g.addColorStop(0.45, IRON[1]);
  g.addColorStop(1, IRON[0]);
  return g;
}

/** Cerclage de fer rivé en travers d'un os, à la fraction `at` de a → b. */
function ironBand(ctx: CanvasRenderingContext2D, a: V, b: V, at: number, half: number): void {
  const d = norm(sub(b, a));
  const q = mix(a, b, at);
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.rotate(Math.atan2(d.y, d.x) - Math.PI / 2);
  ctx.beginPath();
  ctx.roundRect(-half, -1.8, half * 2, 3.6, 0.9);
  inkFill(ctx, ironGrad(ctx, -half, half), 0.8);
  ctx.fillStyle = 'rgba(140,70,30,0.5)';
  ctx.beginPath();
  ctx.ellipse(half * 0.35, 0.4, 1.6, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = IRON[2];
  ctx.beginPath();
  ctx.arc(-half * 0.4, 0, 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,226,190,0.22)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(-half + 0.9, -1.05);
  ctx.lineTo(half - 0.9, -1.05);
  ctx.stroke();
  ctx.restore();
}

/** Petit crâne enchâssé (épaule, cage) : voûte, orbites, cavité nasale, dents. Rayon ≈ `r`. */
function miniSkull(ctx: CanvasRenderingContext2D, c: V, r: number, ang: number, m: BoneMat): void {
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

function bruteFoot(ctx: CanvasRenderingContext2D, an: V, side: number, m: BoneMat): void {
  const tal = add(an, v(0, 1.8));
  // orteils d'abord : le tarse les recouvre
  for (let i = 0; i < 5; i++) {
    const u = i / 4 - 0.5;
    const base = add(tal, v(u * 6.4 + side * 0.6, 1.8));
    const tip = add(tal, v(u * 14 + side * 2.2, 7 - Math.abs(u) * 2.4));
    strokeBone(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(tip.x, tip.y);
      },
      i === (side > 0 ? 0 : 4) ? 2.9 : 2.2,
      m.mid,
      m.hi,
    );
  }
  ctx.beginPath();
  ctx.ellipse(tal.x, tal.y, 6, 4, 0, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, tal, 5.4, m), 0.9);
}

/** Jambe : fémur doublé d'un os lié, tibia + fibula, rotule, pied large. */
function bruteLeg(ctx: CanvasRenderingContext2D, hip: V, kn: V, an: V, side: number, m: BoneMat): void {
  const d = norm(sub(kn, hip));
  let no = perp(d);
  if (no.x * side < 0) no = mul(no, -1);
  longBone(ctx, add(hip, mul(no, 4.6)), add(kn, mul(no, 4.2)), 2.8, 3, 3, m);
  longBone(ctx, add(hip, v(side * 1.8, 2.4)), kn, 5.2, 6, 7.4, m, false, true);
  ctx.beginPath();
  ctx.arc(hip.x, hip.y, 5.6, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, hip, 5.6, m));
  ironBand(ctx, hip, kn, 0.52, 8.6);
  const d2 = norm(sub(an, kn));
  let n2 = perp(d2);
  if (n2.x * side < 0) n2 = mul(n2, -1);
  longBone(ctx, add(add(kn, mul(n2, 4.6)), mul(d2, 3.4)), add(an, mul(n2, 3.4)), 2.4, 2.4, 2.3, m);
  longBone(ctx, add(kn, mul(d2, 2)), add(an, mul(n2, -0.6)), 5.6, 4.2, 5.8, m, true, false);
  const pa = add(kn, v(0, -1.2));
  ctx.beginPath();
  ctx.ellipse(pa.x, pa.y, 3.8, 4.4, 0, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, pa, 4.2, m), 0.9);
  bruteFoot(ctx, an, side, m);
}

/** Fer à la cheville et bout de chaîne rompue qui traîne au sol. */
function shackle(ctx: CanvasRenderingContext2D, an: V): void {
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(an.x, an.y - 1.4, 7, 2.7, 0, 0, Math.PI);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.8;
  ctx.stroke();
  ctx.strokeStyle = IRON[1];
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(an.x, an.y - 1.4, 7, 2.7, 0, Math.PI * 0.62, Math.PI * 0.95);
  ctx.strokeStyle = IRON[2];
  ctx.lineWidth = 0.8;
  ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const c = add(an, v(-9 - i * 4.4, 1.6 + i * 0.5));
    ctx.beginPath();
    if (i % 2 === 0) ctx.ellipse(c.x, c.y, 2.5, 1.4, 0.08, i === 2 ? 0.7 : 0, i === 2 ? Math.PI * 2 - 0.7 : Math.PI * 2);
    else ctx.ellipse(c.x, c.y, 2.4, 0.5, 0.08, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = i % 2 ? IRON[1] : IRON[2];
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
}

type HandMode = 'open' | 'fist' | 'grip';

/** Main de géant : carpe, quatre doigts et pouce (griffes, poing ou serrée sur la massue). */
function bigHand(ctx: CanvasRenderingContext2D, wr: V, d: V, side: number, m: BoneMat, mode: HandMode): void {
  const n = perp(d);
  const carp = add(wr, mul(d, 2.8));
  for (let i = 0; i < 4; i++) {
    const u = (i - 1.5) * 2.1;
    const b0 = add(carp, add(mul(n, u), mul(d, 3)));
    if (mode === 'grip') {
      const k1 = add(b0, mul(d, 4.8));
      const k2 = add(k1, add(mul(n, -side * 3.8), mul(d, 0.8)));
      strokeBone(
        ctx,
        () => {
          ctx.beginPath();
          ctx.moveTo(b0.x, b0.y);
          ctx.quadraticCurveTo(k1.x, k1.y, k2.x, k2.y);
        },
        2,
        m.mid,
        m.hi,
      );
    } else if (mode === 'fist') {
      const k1 = add(b0, mul(d, 3.9));
      const k2 = add(k1, add(mul(d, -1.8), mul(n, -side * 1.6)));
      strokeBone(
        ctx,
        () => {
          ctx.beginPath();
          ctx.moveTo(b0.x, b0.y);
          ctx.lineTo(k1.x, k1.y);
          ctx.lineTo(k2.x, k2.y);
        },
        2.2,
        m.mid,
        m.hi,
      );
    } else {
      // griffes : doigts longs, légèrement recourbés
      const tip = add(b0, add(mul(d, 10.5 - Math.abs(u) * 0.7), mul(n, u * 0.35)));
      const mid = add(mix(b0, tip, 0.55), mul(n, side * 1.1));
      strokeBone(
        ctx,
        () => {
          ctx.beginPath();
          ctx.moveTo(b0.x, b0.y);
          ctx.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y);
        },
        2,
        m.mid,
        m.hi,
      );
    }
  }
  ctx.beginPath();
  ctx.ellipse(carp.x, carp.y, 5.4, 4.2, Math.atan2(d.y, d.x), 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, carp, 5, m), 0.9);
  const th0 = add(carp, mul(n, side * 4.2));
  const th1 = add(th0, add(mul(d, 5), mul(n, side * 2.8)));
  strokeBone(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(th0.x, th0.y);
      ctx.lineTo(th1.x, th1.y);
    },
    2.1,
    m.mid,
    null,
  );
}

/** Bras : humérus doublé et cerclé, radius + ulna épais, main de géant. */
function bruteArm(ctx: CanvasRenderingContext2D, sh: V, el: V, ha: V, side: number, m: BoneMat, mode: HandMode): void {
  const d = norm(sub(el, sh));
  let no = perp(d);
  if (no.x * side < 0) no = mul(no, -1);
  longBone(ctx, add(sh, mul(no, 4)), add(el, mul(no, 3.6)), 2.7, 2.8, 2.9, m);
  longBone(ctx, sh, el, 6.4, 5.4, 6.8, m, false, true);
  ironBand(ctx, sh, el, 0.58, 8);
  const d2 = norm(sub(ha, el));
  const n2 = perp(d2);
  longBone(ctx, add(el, mul(n2, 2.6)), add(ha, mul(n2, 1.8)), 3.1, 3, 3, m);
  longBone(ctx, add(el, mul(n2, -2.6)), add(ha, mul(n2, -1.6)), 3.7, 2.8, 3.5, m);
  bigHand(ctx, ha, d2, side, m, mode);
}

/** Épaulière de fer à trois lames qui suivent la pente de l'épaule, bord relevé, rivets et rouille. */
function ironPauldron(ctx: CanvasRenderingContext2D, sh: V, neck: V): void {
  const slope = Math.atan2(sh.y - neck.y, sh.x - neck.x) + Math.PI;
  for (let i = 2; i >= 0; i--) {
    ctx.save();
    ctx.translate(sh.x - 1.2 - i * 1.6, sh.y - 2.4 + i * 4.2);
    ctx.rotate(slope + 0.12 * i);
    const rw = 11.8 - i * 1.1;
    const rh = 5.2 - i * 0.6;
    ctx.beginPath();
    ctx.moveTo(-rw, 1.6);
    ctx.quadraticCurveTo(-rw * 0.9, -rh * 1.05, 0, -rh);
    ctx.quadraticCurveTo(rw * 0.95, -rh * 0.9, rw, 1.2);
    ctx.quadraticCurveTo(0, 3.4, -rw, 1.6);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -rh, 0, 3);
    g.addColorStop(0, IRON[2]);
    g.addColorStop(0.45, IRON[1]);
    g.addColorStop(1, IRON[0]);
    inkFill(ctx, g, 1);
    // bord roulé éclairé
    ctx.beginPath();
    ctx.moveTo(-rw * 0.8, -rh * 0.62);
    ctx.quadraticCurveTo(-rw * 0.3, -rh * 1.02, rw * 0.2, -rh * 0.98);
    ctx.strokeStyle = 'rgba(255,232,200,0.32)';
    ctx.lineWidth = 0.7;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.fillStyle = 'rgba(140,70,30,0.45)';
    ctx.beginPath();
    ctx.ellipse(rw * 0.35, -rh * 0.3, 2.4, 1.1, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = IRON[2];
    for (const x of [-rw + 2.4, rw - 2.6]) {
      ctx.beginPath();
      ctx.arc(x, 0.6, 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Grappe de crânes soudée à l'épaule droite, sanglée. */
function skullCluster(ctx: CanvasRenderingContext2D, sh: V, m: BoneMat, mDim: BoneMat): void {
  const c = add(sh, v(2.5, -3.5));
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 10, 7, 0.3, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, c, 10, mDim), 1);
  miniSkull(ctx, add(sh, v(8.4, -3.4)), 4.4, 0.5, mDim);
  miniSkull(ctx, add(sh, v(-0.6, -7.6)), 5.2, -0.12, m);
  drawStrap(ctx, add(sh, v(-7.5, 1.5)), add(sh, v(10.5, 4.5)));
}

/** Chaîne pendante de `a` à `b` (flèche `sag`), maillons alternés de face et de profil. */
function chain(ctx: CanvasRenderingContext2D, a: V, b: V, sag: number): void {
  const c = add(mix(a, b, 0.5), v(0, sag));
  const n = Math.max(3, Math.round((Math.hypot(b.x - a.x, b.y - a.y) + sag) / 3.6));
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const q = add(add(mul(a, (1 - u) * (1 - u)), mul(c, 2 * u * (1 - u))), mul(b, u * u));
    const tg = add(mul(sub(c, a), 2 * (1 - u)), mul(sub(b, c), 2 * u));
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(Math.atan2(tg.y, tg.x));
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.1, i % 2 ? 0.45 : 1.3, 0, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ctx.strokeStyle = i % 2 ? IRON[1] : IRON[2];
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }
}

/** Lombaires : du bas de la cage au bassin (repère du buste), derrière le bassin. */
function bruteLumbar(ctx: CanvasRenderingContext2D, r: BRig, m: BoneMat): void {
  ctx.save();
  ctx.translate(r.neck.x, r.neck.y);
  ctx.rotate(r.torsoA);
  drawSpine(ctx, 27, 39, 4, 6.6, m, false);
  ctx.restore();
}

/** Bassin du squelette agrandi, ceinture basse cloutée, pagne en lambeaux. */
function brutePelvis(ctx: CanvasRenderingContext2D, r: BRig, m: BoneMat, t: number): void {
  ctx.save();
  ctx.translate(r.pelvis.x, r.pelvis.y);
  ctx.rotate(r.pelvisA);
  ctx.save();
  ctx.scale(PELVIS_K[0], PELVIS_K[1]);
  drawPelvis(ctx, m);
  ctx.restore();
  // pagne : pan de toile sous la ceinture, bas déchiqueté, balancé
  const sw = Math.sin(t * 1.7) * 0.8;
  ctx.beginPath();
  ctx.moveTo(-11, 3);
  ctx.lineTo(11, 3);
  const N = 7;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    ctx.lineTo(11.5 - u * 23 + sw * (0.4 + u * 0.6), 18.5 + (i % 2 ? 3.4 : 0) + Math.sin(u * 6 + 0.5) * 1.3);
  }
  ctx.closePath();
  const cg = ctx.createLinearGradient(0, 3, 0, 22);
  cg.addColorStop(0, CLOTH[2]);
  cg.addColorStop(0.55, CLOTH[1]);
  cg.addColorStop(1, CLOTH[0]);
  inkFill(ctx, cg, 0.8);
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.42)';
  ctx.lineWidth = 1;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 5.5, 4);
    ctx.lineTo(i * 6.5 + sw, 22);
    ctx.stroke();
  }
  ctx.restore();
  // ceinture de cuir cloutée et plaque de fer
  ctx.beginPath();
  ctx.moveTo(-20.5, -0.5);
  ctx.quadraticCurveTo(0, 4.6, 20.5, -0.5);
  ctx.lineTo(20, 3.6);
  ctx.quadraticCurveTo(0, 8.8, -20, 3.6);
  ctx.closePath();
  const bg = ctx.createLinearGradient(0, -0.5, 0, 6.5);
  bg.addColorStop(0, STRAP[2]);
  bg.addColorStop(0.5, STRAP[1]);
  bg.addColorStop(1, STRAP[0]);
  inkFill(ctx, bg, 0.8);
  ctx.fillStyle = RUST[2];
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    const x = i * 7.6;
    ctx.beginPath();
    ctx.arc(x, 1.6 + 2.6 * (1 - (x / 20.5) ** 2), 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.roundRect(-4.8, 0.4, 9.6, 7.2, 1.2);
  inkFill(ctx, ironGrad(ctx, -4.8, 4.8), 0.8);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-2.4, 4);
  ctx.lineTo(2.4, 4);
  ctx.moveTo(0, 1.8);
  ctx.lineTo(0, 6.2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Cage thoracique en tonneau (repère du buste : origine à la base du cou, y vers le bassin) : cavité bourrée
 * d'ossements où couve la braise, côtes épaisses (une brisée), sternum, cerclage de fer, chaîne, clavicules,
 * cervicales et collier de fer.
 */
function bruteTorso(ctx: CanvasRenderingContext2D, p: ActorPose, m: BoneMat, mDim: BoneMat, glowK: number): void {
  const nR = RIB_Y.length;
  // omoplates derrière la cage : leur bord supérieur et l'acromion donnent la masse du haussement d'épaules
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 5, -2.4);
    ctx.quadraticCurveTo(s * 15, -SHRUG - 4.6, s * 25.5, -SHRUG - 2.6);
    ctx.quadraticCurveTo(s * 30, -SHRUG - 1.2, s * 29, -SHRUG + 3);
    ctx.lineTo(s * 25.5, 11);
    ctx.quadraticCurveTo(s * 16, 13.5, s * 8, 9);
    ctx.closePath();
    inkFill(ctx, crossGrad(ctx, v(s * 17, -2), v(1, -0.25 * s), 9, mDim), 1);
    // épine de l'omoplate
    strokeBone(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(s * 9, -1.2);
        ctx.quadraticCurveTo(s * 18, -SHRUG - 1.6, s * 27.5, -SHRUG - 0.4);
      },
      1.6,
      mDim.mid,
      mDim.hi,
    );
  }
  ctx.beginPath();
  ctx.moveTo(0, 0.5);
  for (let i = 0; i < nR; i++) ctx.lineTo(RIB_W[i] * 0.94, RIB_Y[i] + RIB_DROP + i * RIB_DROP_I);
  ctx.quadraticCurveTo(16, 31, 0, 25);
  ctx.quadraticCurveTo(-16, 31, -RIB_W[nR - 1] * 0.94, RIB_Y[nR - 1] + RIB_DROP + (nR - 1) * RIB_DROP_I);
  for (let i = nR - 1; i >= 0; i--) ctx.lineTo(-RIB_W[i] * 0.94, RIB_Y[i] + RIB_DROP + i * RIB_DROP_I);
  ctx.closePath();
  const core = hex(p.accent);
  const cg = ctx.createRadialGradient(0, 14, 1, 0, 14, 27);
  cg.addColorStop(0, css(lerpC(core, [24, 12, 10], 0.55 - glowK * 0.12)));
  cg.addColorStop(0.35, css(lerpC(core, [14, 9, 10], 0.84)));
  cg.addColorStop(1, 'rgb(7,5,7)');
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  drawSpine(ctx, 1, 27, 7, 5.6, mDim, true);
  for (const [x0, y0, x1, y1, ww] of STUFF) longBone(ctx, v(x0, y0), v(x1, y1), ww * 0.9, ww * 0.9, ww, mDim);
  miniSkull(ctx, v(-10, 14), 4.4, -0.35, mDim);
  miniSkull(ctx, v(11, 22), 3.9, 0.4, mDim);
  glowAt(ctx, 0, 15, 20 + glowK * 12, p.accent, 0.22 + glowK * 0.45);
  ctx.restore();
  // côtes : moitié postérieure dans l'ombre, puis antérieure
  for (let i = 0; i < nR; i++) {
    const ys = RIB_Y[i];
    const W = RIB_W[i];
    const yl = ys + RIB_DROP + i * RIB_DROP_I;
    for (const s of [-1, 1]) {
      strokeBone(
        ctx,
        () => {
          ctx.beginPath();
          ctx.moveTo(s * 2.8, ys - 2.6);
          ctx.quadraticCurveTo(s * W * 0.66, ys - 2.8, s * W * 0.96, yl - 0.8);
        },
        1.8,
        m.lo,
        null,
      );
    }
  }
  for (let i = 0; i < nR; i++) {
    const ys = RIB_Y[i];
    const W = RIB_W[i];
    const yl = ys + RIB_DROP + i * RIB_DROP_I;
    for (const s of [-1, 1]) {
      const broken = s < 0 && i === 2;
      // côtes du bas et flanc droit dans l'ombre (torche en haut à gauche)
      const mr = boneMat(p.tint, (1 - i * 0.06) * (s > 0 ? 0.88 : 1));
      strokeBone(
        ctx,
        () => {
          ctx.beginPath();
          ctx.moveTo(s * 3.4, ys);
          if (broken) {
            const q = v(s * W * 0.7, ys + 1);
            ctx.quadraticCurveTo(s * W * 0.42, ys - 0.6, q.x, q.y);
            ctx.lineTo(q.x + s * 0.9, q.y + 1.5);
          } else {
            ctx.quadraticCurveTo(s * W * 0.6, ys + 0.2, s * W, yl);
            ctx.quadraticCurveTo(s * (W + 0.8), yl + 2.4, s * (W - 1), yl + 3.8);
          }
        },
        1.9,
        mr.mid,
        mr.hi,
      );
    }
  }
  // arc costal et côte flottante
  for (const s of [-1, 1]) {
    strokeBone(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(s * 2, 21);
        ctx.quadraticCurveTo(s * 9, 26, s * 18.5, 29.5);
      },
      2,
      m.mid,
      m.hi,
    );
    strokeBone(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(s * 15, 30.6);
        ctx.quadraticCurveTo(s * 20, 30, s * 21.4, 33);
      },
      1.8,
      m.mid,
      null,
    );
  }
  // sternum
  ctx.beginPath();
  ctx.moveTo(-3.8, 1.8);
  ctx.lineTo(3.8, 1.8);
  ctx.lineTo(2.5, 7.4);
  ctx.lineTo(2.3, 18.2);
  ctx.lineTo(0.8, 21.6);
  ctx.lineTo(-0.8, 21.6);
  ctx.lineTo(-2.3, 18.2);
  ctx.lineTo(-2.5, 7.4);
  ctx.closePath();
  inkFill(ctx, crossGrad(ctx, v(0, 11), v(0, 1), 3.8, m), 0.9);
  ctx.beginPath();
  ctx.moveTo(-2.3, 7.4);
  ctx.lineTo(2.3, 7.4);
  ctx.strokeStyle = m.stain;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // clavicules en S jusqu'aux épaules
  for (const s of [-1, 1]) {
    strokeBone(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(s * 3.6, 2.6);
        ctx.bezierCurveTo(s * 10, 0.2, s * 17, 0.8, s * 26.5, -SHRUG + 1.4);
      },
      3.2,
      m.mid,
      m.hi,
    );
  }
  // collier de fer : arrière sombre, cervicales, puis l'avant rivé
  ctx.beginPath();
  ctx.ellipse(0, -0.6, 10.5, 4.4, 0, 0, Math.PI * 2);
  inkFill(ctx, IRON[0], 0.8);
  for (let i = 0; i < 2; i++) {
    const y = -1.4 - i * 2.6;
    ctx.beginPath();
    ctx.roundRect(-3.2, y - 1.1, 6.4, 2.2, 0.8);
    inkFill(ctx, ballGrad(ctx, v(0, y), 3.2, m), 0.8);
  }
  ctx.beginPath();
  ctx.ellipse(0, -0.6, 10.5, 4.4, 0, 0, Math.PI);
  ctx.ellipse(0, -0.6, 6.4, 1.8, 0, Math.PI, 0, true);
  ctx.closePath();
  inkFill(ctx, ironGrad(ctx, -10.5, 10.5), 0.9);
  ctx.fillStyle = IRON[2];
  for (const x of [-7.5, -2.6, 2.6, 7.5]) {
    ctx.beginPath();
    ctx.arc(x, -0.6 + 3.3 * Math.sqrt(1 - (x / 10.5) ** 2), 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  // chaîne pendue au collier, accrochée à une côte (sur le flanc : le sternum reste visible)
  chain(ctx, v(8.6, 2.4), v(20, 13.6), 4);
}

/** Crâne du squelette, agrandi, clous plantés dans la voûte. */
function bruteSkull(ctx: CanvasRenderingContext2D, r: BRig, p: ActorPose, m: BoneMat): void {
  ctx.save();
  ctx.translate(r.atlas.x, r.atlas.y);
  ctx.scale(SKULL_K, SKULL_K);
  // clous d'abord : la voûte recouvre leur tige
  ctx.save();
  ctx.rotate(r.headA);
  ctx.scale(0.72, 0.72);
  for (const [x, y, a] of NAILS) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-1.2, 4);
    ctx.lineTo(-0.9, -3.8);
    ctx.lineTo(0.9, -3.8);
    ctx.lineTo(1.2, 4);
    ctx.closePath();
    inkFill(ctx, ironGrad(ctx, -1.2, 1.2), 0.7);
    ctx.beginPath();
    ctx.roundRect(-2.8, -5.6, 5.6, 2.2, 0.7);
    inkFill(ctx, ironGrad(ctx, -2.8, 2.8), 0.7);
    ctx.restore();
  }
  ctx.restore();
  drawSkull(ctx, { atlas: v(0, 0), headA: r.headA, jaw: r.jaw }, p, m);
  // fêlures autour des clous
  ctx.rotate(r.headA);
  ctx.scale(0.72, 0.72);
  ctx.strokeStyle = m.deep;
  ctx.lineWidth = 0.55;
  ctx.lineCap = 'round';
  for (const [x, y, a] of NAILS) {
    const s = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(x - s * 0.4, y + 0.6);
    ctx.lineTo(x - s * 1.6 - 0.8, y + 2.6);
    ctx.lineTo(x - s * 1.2 + 0.3, y + 4.2);
    ctx.stroke();
  }
  ctx.restore();
}

function clubDir(r: BRig): V {
  return v(Math.sin(r.clubA), -Math.cos(r.clubA));
}

/** Massue : fémur de géant, pommeau en tête fémorale, poignée de cuir, condyles cerclés et cloutés. */
function bruteClub(ctx: CanvasRenderingContext2D, r: BRig, m: BoneMat): void {
  const dir = clubDir(r);
  const g = r.grip;
  const head = add(g, mul(dir, CLUB_LEN));
  const n = perp(dir);
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.rotate(r.clubA);
  for (const [x, y, a] of SPIKES) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-1.5, 2.2);
    ctx.lineTo(0, -4.6);
    ctx.lineTo(1.5, 2.2);
    ctx.closePath();
    inkFill(ctx, ironGrad(ctx, -1.5, 1.5), 0.6);
    ctx.restore();
  }
  ctx.restore();
  // fût en coordonnées de la scène : la lumière reste en haut à gauche quel que soit l'angle
  longBone(ctx, add(g, mul(dir, -5)), head, 3.6, 6.4, 6.2, m, false, true);
  const fh = add(add(g, mul(dir, -7.4)), mul(n, 1.6));
  ctx.beginPath();
  ctx.arc(fh.x, fh.y, 3.8, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, fh, 3.8, m), 0.9);
  const tro = add(add(g, mul(dir, -3.6)), mul(n, -3));
  ctx.beginPath();
  ctx.arc(tro.x, tro.y, 2.3, 0, Math.PI * 2);
  inkFill(ctx, ballGrad(ctx, tro, 2.3, m), 0.8);
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.rotate(r.clubA);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.roundRect(-3.5, -3.2 + i * 2.3, 7, 1.7, 0.6);
    const sg = ctx.createLinearGradient(-3.5, 0, 3.5, 0);
    sg.addColorStop(0, STRAP[2]);
    sg.addColorStop(0.5, STRAP[1]);
    sg.addColorStop(1, STRAP[0]);
    inkFill(ctx, sg, 0.5);
  }
  ctx.beginPath();
  ctx.roundRect(-5.6, -27.6, 11.2, 3.6, 0.9);
  inkFill(ctx, ironGrad(ctx, -5.6, 5.6), 0.8);
  ctx.fillStyle = IRON[2];
  for (const x of [-3.2, 0.4, 3.8]) {
    ctx.beginPath();
    ctx.arc(x, -25.8, 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // fêlure du fût
  ctx.beginPath();
  ctx.moveTo(1.4, -9);
  ctx.lineTo(0.4, -12.6);
  ctx.lineTo(1.6, -15);
  ctx.lineTo(0.8, -18.4);
  ctx.strokeStyle = m.deep;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();
}

/**
 * Traînée de la frappe : arc de poussière d'os du point haut de l'armé à la massue, autour de l'épaule,
 * sur les toutes premières images du coup (`attack` > 0,5).
 */
function smear(ctx: CanvasRenderingContext2D, r: BRig, a: number): void {
  const k = clamp01((a - 0.5) / 0.5);
  if (k <= 0.01) return;
  const c = r.shR;
  const head = add(r.grip, mul(clubDir(r), CLUB_LEN));
  const from = add(c, v(-20, -64));
  const a0 = Math.atan2(from.y - c.y, from.x - c.x);
  const a1 = Math.atan2(head.y - c.y, head.x - c.x);
  let da = a1 - a0;
  if (da > 0) da -= Math.PI * 2;
  const r0 = Math.hypot(from.x - c.x, from.y - c.y);
  const r1 = Math.hypot(head.x - c.x, head.y - c.y);
  // croissant effilé : nul au départ, le plus large juste derrière la massue
  ctx.save();
  for (const [wd, al] of [
    [13, 0.12],
    [5, 0.2],
  ] as const) {
    ctx.beginPath();
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i <= 16; i++) {
        const u = side ? 1 - i / 16 : i / 16;
        const ang = a0 + da * u;
        const half = (wd * u * u) / 2;
        const rad = r0 + (r1 - r0) * u + (side ? -half : half);
        const x = c.x + Math.cos(ang) * rad;
        const y = c.y + Math.sin(ang) * rad;
        if (side === 0 && i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(232,210,178,${al * k})`;
    ctx.fill();
  }
  ctx.restore();
}

/** Brute d'ossuaire complète (appelée par `drawEnemy`, look « brute »). */
export function drawBrute(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const m = boneMat(p.tint);
  const mLegs = boneMat(p.tint, 0.78);
  const mHips = boneMat(p.tint, 0.88);
  const mDim = boneMat(p.tint, 0.5);
  const mClub = boneMat(p.tint, 0.94);
  const r = rigFor(p);
  const t = p.t;
  const w = clamp01(p.windup);
  const a = clamp01(p.attack);
  const alive = p.dead <= 0;
  // massue levée derrière le crâne pendant l'armé ; devant le corps au repos et à la frappe
  const behind = alive && w > a;
  const glowK = (0.5 + Math.sin(t * 2.3) * 0.25 + w) * (1 - r.drop);
  ctx.save();
  if (behind) bruteClub(ctx, r, mClub);
  bruteLeg(ctx, r.hipL, r.knL, r.anL, -1, mLegs);
  bruteLeg(ctx, r.hipR, r.knR, r.anR, 1, mLegs);
  shackle(ctx, r.anL);
  bruteLumbar(ctx, r, mHips);
  brutePelvis(ctx, r, mHips, t);
  ctx.save();
  ctx.translate(r.neck.x, r.neck.y);
  ctx.rotate(r.torsoA);
  bruteTorso(ctx, p, m, mDim, glowK);
  ctx.restore();
  bruteSkull(ctx, r, p, boneMat(p.tint, 1.04));
  bruteArm(ctx, r.shL, r.elL, r.haL, -1, m, w > 0.3 ? 'fist' : 'open');
  ironPauldron(ctx, r.shL, r.neck);
  if (!behind) {
    if (alive) smear(ctx, r, a);
    bruteClub(ctx, r, mClub);
  }
  bruteArm(ctx, r.shR, r.elR, r.haR, 1, m, r.drop > 0.35 ? 'open' : 'grip');
  skullCluster(ctx, r.shR, m, mDim);
  // télégraphe : la tête de la massue s'embrase pendant l'armé
  if (w > 0 && alive) {
    const head = add(r.grip, mul(clubDir(r), CLUB_LEN));
    glowAt(ctx, head.x, head.y, 16 + w * 20, p.accent, w * 0.9);
  }
  ctx.restore();
}
