/**
 * NecroArt — Nécromancien : prêtre mort-vivant en robe, vu de face (ART_DIRECTION §4, défaut A10).
 *
 * Repère local de `drawEnemy` : origine au sol, y vers le haut négatif ; flotte à quelques unités du sol.
 * Silhouette opposée aux squelettes et à la brute : grande capuche tombante, robe évasée au bas déchiqueté qui
 * effleure le sol, bâton plus haut que lui à gauche, coiffé d'une lanterne de côtes où brûle la flamme de
 * l'ennemi (sa signature lumineuse, toujours visible). Anatomie de `SkeletonArt` : crâne au fond de la capuche,
 * cage et sternum dans l'échancrure en V de la robe, avant-bras (radius + ulna) et mains d'os hors des manches.
 * Étole rouge sombre, ceinture de corde et talismans (crâne, os), runes brodées à la couleur de l'ennemi.
 * Coup : la main droite se lève, l'énergie s'y rassemble (télégraphe), puis elle se projette vers la cible.
 * Canalisation (rappel des morts) : main levée, cercle runique au sol, lanterne avivée.
 * Mort : la robe s'affaisse, vide ; le crâne roule, le bâton tombe, la flamme s'éteint.
 */
import type { ActorPose } from './ActorArt';
import {
  add,
  type BoneMat,
  boneMat,
  clamp01,
  CLOTH,
  css,
  drawHand,
  drawRibCage,
  drawSkull,
  fallOf,
  fallSkull,
  glowAt,
  hex,
  INK,
  inkFill,
  lerpC,
  longBone,
  miniSkull,
  mix,
  mul,
  norm,
  perp,
  rot,
  scaleC,
  STRAP,
  strokeBone,
  sub,
  type V,
  v,
} from './SkeletonArt';

/** Base du cou au-dessus du bas de la robe. */
const NECK_Y = -82;
/** Hauteur du bâton (pied au sol → lanterne). */
const STAFF_H = 124;
const STAFF_X = -27;
/** Bas de la robe : demi-largeur. */
const HEM_W = 25;

interface NRig {
  lift: number;
  sway: number;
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
  /** Bâton : pied, angle (0 = vertical, sens horaire) et longueur apparente. */
  staffBase: V;
  staffA: number;
  staffL: number;
  /** Énergie rassemblée (armé, canalisation, lâcher). */
  power: number;
  /** Mort : affaissement de la robe (0..1) et extinction de la flamme (0..1). */
  slump: number;
  out: number;
}

/** Point du bâton à la hauteur `y`. */
function onStaff(base: V, a: number, y: number): V {
  const s = (base.y - y) / Math.cos(a);
  return v(base.x + s * Math.sin(a), y);
}

function rigFor(p: ActorPose): NRig {
  const t = p.t;
  const w = clamp01(p.windup);
  const a = clamp01(p.attack);
  const h = clamp01(p.hurt);
  const ch = p.channel ? 1 : 0;
  const st = p.stun ? 1 : 0;
  const F = fallOf(p.dead, 1);
  const slump = F ? F.k1 : 0;
  const lift = (3 + Math.sin(t * 1.8) * 1.6) * (1 - slump);
  const sway = Math.sin(t * 1.3);
  const torsoA = sway * 0.015 - h * 0.1 + a * 0.05 + st * Math.sin(t * 2.2) * 0.06;
  // affaissement : le haut de la robe descend vers le sol (la robe se vide)
  const sq = 1 - 0.8 * slump;
  const neck = add(v(0, -lift * sq), rot(v(0, NECK_Y * sq), torsoA));
  const shL = add(neck, rot(v(-14, 3), torsoA));
  const shR = add(neck, rot(v(14, 3), torsoA));
  const atlas0 = add(neck, rot(v(0.4, -3.5 + st * 1.5), torsoA));
  const headA0 =
    torsoA * 0.5 + Math.sin(t * 0.8) * 0.05 - w * 0.06 + h * 0.2 + (p.stun ? 0.25 + Math.sin(t * 2.6) * 0.12 : 0) + ch * Math.sin(t * 5) * 0.03;
  const jaw0 = clamp01(w * 0.4 + a * 0.6 + h * 0.4 + ch * (0.45 + Math.sin(t * 7) * 0.2) + st * 0.4);
  // bâton tenu à gauche, pied au sol
  const staffBase = v(STAFF_X, -0.5);
  let staffA = -0.03 + sway * 0.01 + st * Math.sin(t * 2.2) * 0.04 - h * 0.03;
  let staffL = STAFF_H;
  let haL = onStaff(staffBase, staffA, shL.y + 23);
  let elL = add(mix(shL, haL, 0.5), v(-4.5, 1));
  // main droite : pendante → levée, paume ouverte (armé) → projetée vers la cible (lâcher) ; levée haut (canalisation)
  const restE = add(shR, v(5, 18));
  const restH = add(shR, v(3.5 + Math.sin(t * 1.3 + 1) * 0.6, 33));
  const windE = add(shR, v(10, 11));
  const windH = add(shR, v(9, -4));
  const chanE = add(shR, v(8, -10));
  const chanH = add(shR, v(4, -27));
  const hitE = add(shR, v(6, 10));
  const hitH = add(shR, v(-5, 13));
  // jet : le bras se projette dès que le trait quitte la paume (`loose`, ENEMY_FLIGHT avant l'impact), puis
  // reste tendu pendant l'élan de l'attaque (`attack`)
  const lo = clamp01(p.loose ?? 0);
  const th = Math.max(a, lo * (2 - lo));
  let elR = mix(mix(mix(restE, windE, w), chanE, ch), hitE, th);
  let haR = mix(mix(mix(restH, windH, w), chanH, ch), hitH, th);
  if (h > 0) {
    elR = add(elR, v(2 * h, -3 * h));
    haR = add(haR, v(4 * h, -5 * h));
  }
  const power = Math.max(w * (1 - lo), ch * (0.65 + Math.sin(t * 6) * 0.15), th * 0.8);
  if (!F) {
    return { lift, sway, neck, torsoA, atlas: atlas0, headA: headA0, jaw: jaw0, shL, shR, elL, elR, haL, haR, staffBase, staffA, staffL, power, slump: 0, out: 0 };
  }
  // mort : les mains tombent au sol, le crâne roule hors de la capuche, le bâton bascule à gauche
  haL = mix(haL, v(-17, -2.5), F.k1);
  elL = mix(elL, mix(shL, haL, 0.5), F.k1);
  haR = mix(haR, v(16, -2.5), F.k1);
  elR = mix(elR, mix(shR, haR, 0.5), F.k1);
  staffA += (-1.45 - staffA) * F.k2;
  staffL *= 1 - 0.45 * F.k2;
  const sk = fallSkull(atlas0, headA0, jaw0, neck, F, true);
  return {
    lift,
    sway,
    neck,
    torsoA,
    atlas: sk.atlas,
    headA: sk.headA,
    jaw: sk.jaw,
    shL,
    shR,
    elL,
    elR,
    haL,
    haR,
    staffBase,
    staffA,
    staffL,
    power: power * (1 - F.k1),
    slump,
    out: F.k2,
  };
}

let palmCache: V | null = null;
/**
 * Paume levée au terme de l'armé (repère de la figure, avant l'échelle `size`) : départ du trait d'ombre.
 * Mesurée sur le rig au temps 0 ; le flottement (± 1,6 unité) est négligeable à l'échelle du jeu.
 */
export function necroPalm(): V {
  if (!palmCache) {
    const r = rigFor({ t: 0, windup: 1, attack: 0, hurt: 0, stun: false, dead: 0, spawn: 1, channel: false, accent: '#ffffff', tint: '#ffffff', phase: 0 });
    palmCache = add(r.haR, mul(norm(sub(r.haR, r.elR)), 4));
  }
  return palmCache;
}

// ----- Matières -----

interface Cloth {
  hi: string;
  mid: string;
  lo: string;
  deep: string;
}
const clothCache = new Map<string, Cloth>();
/** Étoffe de la robe à partir de la teinte de l'ennemi (très sombre : éclaircie vers la torche). */
function clothOf(tint: string): Cloth {
  let c = clothCache.get(tint);
  if (!c) {
    const b = hex(tint);
    c = {
      hi: css(lerpC(scaleC(b, 2.2), [120, 104, 120], 0.18)),
      mid: css(scaleC(b, 1.3)),
      lo: css(scaleC(b, 0.62)),
      deep: css(scaleC(b, 0.3)),
    };
    clothCache.set(tint, c);
  }
  return c;
}

function clothGrad(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, c: Cloth): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, c.hi);
  g.addColorStop(0.45, c.mid);
  g.addColorStop(1, c.lo);
  return g;
}

/** Glyphe runique brodé (trois formes en alternance), centré en (x, y), hauteur ≈ 2·h. */
function glyph(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, kind: number): void {
  ctx.beginPath();
  switch (kind % 3) {
    case 0: // tige et deux branches montantes
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y - h);
      ctx.moveTo(x - h * 0.7, y - h * 0.6);
      ctx.lineTo(x, y);
      ctx.lineTo(x + h * 0.7, y - h * 0.6);
      break;
    case 1: // losange pointé
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + h * 0.6, y);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x - h * 0.6, y);
      ctx.closePath();
      break;
    default: // tige et crochet
      ctx.moveTo(x - h * 0.3, y + h);
      ctx.lineTo(x - h * 0.3, y - h);
      ctx.moveTo(x - h * 0.3, y - h * 0.5);
      ctx.quadraticCurveTo(x + h * 0.8, y - h * 0.2, x - h * 0.3, y + h * 0.3);
  }
  ctx.stroke();
}

// ----- Pièces -----

/** Bâton de bois noueux, ligatures d'os, lanterne de trois côtes où brûle la flamme de l'ennemi. */
function drawStaff(ctx: CanvasRenderingContext2D, r: NRig, m: BoneMat, accent: string, t: number): V {
  ctx.save();
  ctx.translate(r.staffBase.x, r.staffBase.y);
  ctx.rotate(r.staffA);
  const L = r.staffL;
  // fût : effilé, légèrement tordu
  ctx.beginPath();
  ctx.moveTo(-1.7, 0);
  ctx.quadraticCurveTo(-2.4, -L * 0.45, -1.2, -L + 6);
  ctx.lineTo(1.2, -L + 6);
  ctx.quadraticCurveTo(0.6, -L * 0.45, 1.7, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(-2, 0, 2, 0);
  g.addColorStop(0, '#6b5240');
  g.addColorStop(0.45, STRAP[1]);
  g.addColorStop(1, STRAP[0]);
  inkFill(ctx, g, 0.8);
  // nœuds du bois
  ctx.fillStyle = STRAP[0];
  for (const [y, s] of [
    [-0.28, -1],
    [-0.52, 1],
    [-0.7, -1],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(s * 1.6, y * L, 1.1, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // ligatures : deux vertèbres enfilées sur le fût
  for (const y of [-L * 0.62, -L * 0.8]) {
    ctx.beginPath();
    ctx.roundRect(-3.4, y - 1.4, 6.8, 2.8, 1);
    ctx.moveTo(-3.4, y);
    ctx.lineTo(-5.2, y - 1.2);
    ctx.lineTo(-5.2, y + 0.8);
    ctx.lineTo(-3.4, y + 0.6);
    ctx.moveTo(3.4, y);
    ctx.lineTo(5.2, y - 1.2);
    ctx.lineTo(5.2, y + 0.8);
    ctx.lineTo(3.4, y + 0.6);
    inkFill(ctx, m.mid, 0.7);
  }
  // lanterne : trois côtes recourbées en cage autour de la flamme
  const top = -L + 6;
  const cy = top - 9;
  for (const s of [-1, 1]) {
    strokeBone(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(s * 1, top);
        ctx.bezierCurveTo(s * 9, top - 2, s * 8.5, cy - 7, s * 2.2, cy - 10.5);
      },
      1.5,
      m.mid,
      m.hi,
    );
  }
  strokeBone(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(0, top);
      ctx.quadraticCurveTo(1.4, cy, -0.6, cy - 11.5);
    },
    1.3,
    m.mid,
    m.hi,
  );
  ctx.restore();
  // centre de la flamme en coordonnées de la figure
  const c = add(r.staffBase, rot(v(0, top - 9 + 0.5 * Math.sin(t * 9)), r.staffA));
  if (r.out < 1) {
    const k = 1 - r.out;
    const core = hex(accent);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 2.6 * k, 3.6 * k, r.staffA, 0, Math.PI * 2);
    ctx.fillStyle = css(lerpC(core, [255, 255, 255], 0.55), 0.95);
    ctx.fill();
  }
  return c;
}

/** Cercle runique au sol (canalisation) : deux anneaux et des glyphes qui tournent. */
function runeCircle(ctx: CanvasRenderingContext2D, accent: string, t: number, k: number): void {
  if (k <= 0.01) return;
  const col = css(lerpC(hex(accent), [255, 255, 255], 0.2), 0.55 * k);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.1;
  for (const [rx, ry] of [
    [38, 8.5],
    [30, 6.6],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(0, -1, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    const a = t * 0.9 + (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 34;
    const y = -1 + Math.sin(a) * 7.6;
    ctx.beginPath();
    ctx.moveTo(x - 1.6, y - 2);
    ctx.lineTo(x + 1.6, y);
    ctx.lineTo(x - 1.2, y + 2);
    if (i % 2) {
      ctx.moveTo(x + 1.6, y - 2);
      ctx.lineTo(x + 1.6, y + 2);
    }
    ctx.stroke();
  }
  ctx.restore();
  // âmes qui montent du cercle
  for (let i = 0; i < 4; i++) {
    const u = (t * 0.45 + i / 4) % 1;
    const x = Math.cos(i * 2.3 + t * 0.7) * 26;
    glowAt(ctx, x, -2 - u * 46, 5 + u * 4, accent, k * 0.5 * (1 - u));
  }
}

/** Robe : corps évasé au bas déchiqueté, plis, broderie runique ; échancrure en V sur la cage. */
function drawRobe(ctx: CanvasRenderingContext2D, r: NRig, p: ActorPose, c: Cloth, m: BoneMat): void {
  const n = r.neck;
  const hemY = -r.lift * 0.4 - 1;
  const sw = r.sway * 2;
  const top = n.y + 2;
  const waist = n.y + 33 * (1 - 0.8 * r.slump);
  const spread = 1 + 0.45 * r.slump;
  const hw = HEM_W * spread;
  // la robe vidée s'étale : les épaules et la taille s'élargissent en un tas d'étoffe
  const ws = 1 + 0.9 * r.slump;
  ctx.beginPath();
  ctx.moveTo(n.x - 13 * ws, top);
  ctx.bezierCurveTo(n.x - 15 * ws, top + 13, n.x - 11.5 * ws, waist - 6, n.x - 12 * ws, waist);
  ctx.bezierCurveTo(-16 * spread, waist + 18, -22 * spread, hemY - 16, -hw + sw, hemY);
  const N = 9;
  for (let i = 1; i < N; i++) {
    const u = i / N;
    const x = -hw + 2 * hw * u + sw * (1 - u * 2) * 0.5;
    const y = hemY + (i % 2 ? -4.5 : 1.2) + Math.sin(u * 7 + p.t * 2.1) * 1.1;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(hw - sw, hemY);
  ctx.bezierCurveTo(22 * spread, hemY - 16, 16 * spread, waist + 18, n.x + 12 * ws, waist);
  ctx.bezierCurveTo(n.x + 11.5 * ws, waist - 6, n.x + 15 * ws, top + 13, n.x + 13 * ws, top);
  ctx.quadraticCurveTo(n.x, top - 3 * r.slump, n.x - 13 * ws, top);
  ctx.closePath();
  inkFill(ctx, clothGrad(ctx, -22, top, 18, hemY, c), 1);
  ctx.save();
  ctx.clip();
  // plis : creux sombres et arêtes éclairées, du bassin au bas de la robe
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const x0 = n.x - 8 + i * 4;
    const x1 = (-20 + i * 10) * spread + sw * 0.4;
    ctx.beginPath();
    ctx.moveTo(x0, waist + 4);
    ctx.quadraticCurveTo((x0 + x1) / 2 + 1.5, (waist + hemY) / 2, x1, hemY - 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x0 - 1.6, waist + 6);
    ctx.quadraticCurveTo((x0 + x1) / 2 - 0.4, (waist + hemY) / 2, x1 - 2.2, hemY - 3);
    ctx.strokeStyle = c.hi;
    ctx.globalAlpha *= 0.35;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.globalAlpha /= 0.35;
  }
  // ombre du bas de la robe (loin de la torche)
  const sg = ctx.createLinearGradient(0, hemY - 30, 0, hemY);
  sg.addColorStop(0, 'rgba(0,0,0,0)');
  sg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = sg;
  ctx.fillRect(-hw - 4, hemY - 30, hw * 2 + 8, 34);
  // broderie de l'ourlet : deux filets et des glyphes espacés, à la couleur de l'ennemi
  const acc = hex(p.accent);
  ctx.strokeStyle = css(acc, 0.22);
  ctx.lineWidth = 0.6;
  for (const dy of [-12, -4.5]) {
    ctx.beginPath();
    ctx.moveTo(-hw, hemY + dy - 1);
    ctx.quadraticCurveTo(0, hemY + dy + 1.5, hw, hemY + dy - 1);
    ctx.stroke();
  }
  ctx.strokeStyle = css(acc, 0.4);
  ctx.lineWidth = 0.75;
  for (let i = 0; i < 5; i++) {
    const x = (-14 + i * 7) * spread;
    glyph(ctx, x, hemY - 8.2 + Math.abs(x) * 0.012, 2.1, i);
  }
  ctx.restore();
  // échancrure en V : cage thoracique et sternum dans l'ombre de la robe
  if (r.slump < 0.5) {
    ctx.save();
    ctx.translate(n.x, n.y);
    ctx.rotate(r.torsoA);
    ctx.beginPath();
    ctx.moveTo(-7, 1.5);
    ctx.lineTo(7, 1.5);
    ctx.lineTo(0, 23);
    ctx.closePath();
    ctx.fillStyle = '#0a070c';
    ctx.fill();
    ctx.save();
    ctx.clip();
    drawRibCage(ctx, m, p.t);
    ctx.restore();
    // revers de la robe le long du V, étole rouge sombre par-dessus
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 7, 1);
      ctx.lineTo(s * 10.5, 1);
      ctx.lineTo(s * 4.6, 25);
      ctx.lineTo(s * 0.6, 24.5);
      ctx.closePath();
      inkFill(ctx, c.mid, 0.7);
    }
    ctx.restore();
  }
}

/** Étole rouge sombre de part et d'autre du V, runes brodées ; ceinture de corde et talismans. */
function drawStoleAndBelt(ctx: CanvasRenderingContext2D, r: NRig, p: ActorPose, m: BoneMat): void {
  const n = r.neck;
  const sq = 1 - 0.8 * r.slump;
  const waist = n.y + 33 * sq;
  const sw = r.sway * 0.8;
  for (const s of [-1, 1]) {
    const x0 = n.x + s * 8.5;
    ctx.beginPath();
    ctx.moveTo(x0 - 2.6, n.y + 1);
    ctx.lineTo(x0 + 2.6, n.y + 1);
    ctx.lineTo(x0 + s * 1.8 + 2.4 + sw, n.y + 62 * sq);
    ctx.lineTo(x0 + s * 1.8 - 1 + sw, n.y + 65 * sq);
    ctx.lineTo(x0 + s * 1.8 - 2.4 + sw, n.y + 62 * sq);
    ctx.closePath();
    const g = ctx.createLinearGradient(x0 - 3, 0, x0 + 3, 0);
    g.addColorStop(0, CLOTH[2]);
    g.addColorStop(0.5, CLOTH[1]);
    g.addColorStop(1, CLOTH[0]);
    inkFill(ctx, g, 0.7);
    ctx.strokeStyle = css(hex(p.accent), 0.42);
    ctx.lineWidth = 0.65;
    for (let i = 0; i < 3; i++) {
      const y = n.y + (42 + i * 7) * sq;
      const x = x0 + s * 1.8 * ((y - n.y) / (62 * sq)) + sw * ((y - n.y) / (62 * sq));
      glyph(ctx, x, y, 1.6 * sq, i + (s > 0 ? 1 : 0));
    }
  }
  // ceinture de corde, nœud et deux pendants : un petit crâne et un os
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(n.x - 12.5, waist - 1);
  ctx.quadraticCurveTo(n.x, waist + 2.6, n.x + 12.5, waist - 1);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.strokeStyle = '#6e5a44';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const knot = v(n.x - 6, waist + 1.2);
  ctx.beginPath();
  ctx.ellipse(knot.x, knot.y, 2.2, 1.7, 0.3, 0, Math.PI * 2);
  inkFill(ctx, '#5a4836', 0.6);
  const swing = Math.sin(p.t * 1.9) * 1.2;
  const end1 = add(knot, v(-2 + swing, 15 * sq));
  const end2 = add(knot, v(2.5 + swing * 0.7, 11 * sq));
  for (const e of [end1, end2]) {
    ctx.beginPath();
    ctx.moveTo(knot.x, knot.y);
    ctx.lineTo(e.x, e.y);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = '#6e5a44';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  miniSkull(ctx, add(end1, v(0, 3.4)), 3.4, swing * 0.1, m);
  longBone(ctx, add(end2, v(-0.6, 0.6)), add(end2, v(0.8, 7.6)), 1.3, 1.3, 1.1, m);
}

/**
 * Manche en cloche (épaule → coude → revers), avant-bras en deux os et main. L'étoffe pend : le bord inférieur
 * de la manche forme une pointe qui tombe sous le revers, d'autant plus que l'avant-bras se lève.
 */
function drawSleeveArm(ctx: CanvasRenderingContext2D, sh: V, el: V, ha: V, side: number, c: Cloth, m: BoneMat, grip: boolean): void {
  const d1 = norm(sub(el, sh));
  const n1 = perp(d1);
  const d2 = norm(sub(ha, el));
  const n2 = perp(d2);
  // poignet nu sur le dernier tiers de l'avant-bras
  const cuff = mix(el, ha, 0.56);
  longBone(ctx, add(cuff, mul(n2, 0.9)), add(ha, mul(n2, 0.7)), 1.15, 1.15, 1.05, m);
  longBone(ctx, add(cuff, mul(n2, -0.9)), add(ha, mul(n2, -0.6)), 1.3, 1, 1.15, m);
  drawHand(ctx, ha, d2, side, m, grip);
  // contour : étroit à l'épaule, large au revers
  const a1 = add(sh, mul(n1, 4.4));
  const a2 = add(sh, mul(n1, -4.4));
  const b1 = add(el, mul(n1, 5.2));
  const b2 = add(el, mul(n1, -5.2));
  const c1 = add(cuff, mul(n2, 8.2));
  const c2 = add(cuff, mul(n2, -8.2));
  // bord qui pend : le plus bas des deux ; avant-bras vertical → côté extérieur
  const low1 = Math.abs(c1.y - c2.y) > 2 ? c1.y > c2.y : n2.x * side > 0;
  const droop = 6 + 9 * ((1 - d2.y) / 2);
  const bL = low1 ? b1 : b2;
  const cL = low1 ? c1 : c2;
  const tip = add(mix(bL, cL, 0.8), v(side * 1.5, droop));
  ctx.beginPath();
  ctx.moveTo(a1.x, a1.y);
  if (low1) {
    ctx.quadraticCurveTo(b1.x, b1.y, mix(b1, tip, 0.5).x, mix(b1, tip, 0.5).y + 1.5);
    ctx.lineTo(tip.x, tip.y);
    ctx.quadraticCurveTo(mix(tip, c1, 0.5).x, mix(tip, c1, 0.5).y + 2, c1.x, c1.y);
  } else {
    ctx.quadraticCurveTo(b1.x, b1.y, c1.x, c1.y);
  }
  // revers déchiqueté
  for (let i = 1; i < 4; i++) {
    const q = mix(c1, c2, i / 4);
    const k = i % 2 ? 2.4 : -0.3;
    ctx.lineTo(q.x + d2.x * k, q.y + d2.y * k);
  }
  ctx.lineTo(c2.x, c2.y);
  if (!low1) {
    ctx.quadraticCurveTo(mix(tip, c2, 0.5).x, mix(tip, c2, 0.5).y + 2, tip.x, tip.y);
    ctx.lineTo(mix(b2, tip, 0.5).x, mix(b2, tip, 0.5).y + 1.5);
    ctx.quadraticCurveTo(b2.x, b2.y, a2.x, a2.y);
  } else {
    ctx.quadraticCurveTo(b2.x, b2.y, a2.x, a2.y);
  }
  ctx.closePath();
  const mid = mix(sh, cuff, 0.5);
  inkFill(ctx, clothGrad(ctx, mid.x - 8, mid.y - 8, mid.x + 8, mid.y + 10, c), 0.9);
  // pli creux du coude vers la pointe
  ctx.beginPath();
  ctx.moveTo(el.x, el.y);
  ctx.quadraticCurveTo(mix(el, tip, 0.5).x, mix(el, tip, 0.5).y, tip.x - side * 1.5, tip.y - 3);
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  ctx.stroke();
  // ouverture du revers (dans l'ombre)
  ctx.beginPath();
  ctx.ellipse(cuff.x + d2.x * 0.8, cuff.y + d2.y * 0.8, 6.8, 1.9, Math.atan2(n2.y, n2.x), 0, Math.PI * 2);
  ctx.fillStyle = c.deep;
  ctx.fill();
}

/** Pèlerine en lambeaux sur les épaules (le V reste dégagé). */
function drawMantle(ctx: CanvasRenderingContext2D, r: NRig, c: Cloth, t: number): void {
  const n = r.neck;
  for (const s of [-1, 1]) {
    const sh = s < 0 ? r.shL : r.shR;
    ctx.beginPath();
    ctx.moveTo(n.x + s * 6, n.y - 1.5);
    ctx.quadraticCurveTo(sh.x + s * 3, sh.y - 5, sh.x + s * 6.5, sh.y + 2);
    const N = 5;
    for (let i = 1; i <= N; i++) {
      const u = i / N;
      const x = sh.x + s * 6.5 - s * u * 15;
      const y = sh.y + 2 + (1 - u) * 10 + (i % 2 ? 4.5 : 0) + Math.sin(t * 2 + i) * 0.7 - u * 6;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(n.x + s * 7.5, n.y + 4);
    ctx.closePath();
    inkFill(ctx, clothGrad(ctx, sh.x - 8, sh.y - 6, sh.x + 8, sh.y + 10, c), 0.9);
  }
}

/** Capuche profonde : crâne au fond (dans l'ombre du bord), pointe qui retombe. */
function drawHood(ctx: CanvasRenderingContext2D, r: NRig, p: ActorPose, c: Cloth, mSkull: BoneMat): void {
  const n = r.neck;
  // mort : la capuche vidée se ferme, s'affaisse à moitié et bascule sur le flanc du tas d'étoffe
  const sl = r.slump;
  const open = clamp01(1 - sl * 2.2);
  const frame = () => {
    ctx.translate(n.x + sl * 3, n.y + sl * 2);
    ctx.rotate(r.torsoA * 0.8 + sl * 1.15);
    ctx.scale(1 + 0.15 * sl, 1 - 0.45 * sl);
  };
  const ow = 10.5 * open;
  const oh = 12.5 * open;
  if (open > 0.04) {
    // fond de la capuche
    ctx.save();
    frame();
    ctx.beginPath();
    ctx.ellipse(0.4, -11, ow, oh, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#060407';
    ctx.fill();
    ctx.restore();
  }
  // crâne au fond de la capuche ; à la mort il en sort en roulant, donc par-dessus l'étoffe
  if (sl <= 0) drawSkull(ctx, r, p, mSkull);
  ctx.save();
  frame();
  // ombre portée du bord de la capuche sur le haut du crâne
  if (sl < 0.3) {
    ctx.beginPath();
    ctx.ellipse(0.4, -11, ow - 0.5, oh - 0.5, 0, 0, Math.PI * 2);
    const og = ctx.createLinearGradient(0, -23, 0, -6);
    og.addColorStop(0, 'rgba(4,2,6,0.92)');
    og.addColorStop(0.55, 'rgba(4,2,6,0.5)');
    og.addColorStop(1, 'rgba(4,2,6,0)');
    ctx.fillStyle = og;
    ctx.fill();
  }
  // capuche : contour extérieur moins l'ouverture du visage
  ctx.beginPath();
  ctx.moveTo(-15, 2);
  ctx.bezierCurveTo(-18.5, -10, -17, -26, -8, -33);
  ctx.quadraticCurveTo(-2, -38.5, 3.5, -37);
  ctx.quadraticCurveTo(8.5, -35.5, 6.5, -31.5);
  ctx.bezierCurveTo(15, -27, 18.5, -12, 15, 2);
  ctx.quadraticCurveTo(0, 6, -15, 2);
  ctx.closePath();
  if (open > 0.04) {
    ctx.moveTo(0.4 + ow, -11);
    ctx.ellipse(0.4, -11, ow, oh, 0, 0, Math.PI * 2, true);
    ctx.closePath();
  }
  inkFill(ctx, clothGrad(ctx, -14, -34, 12, 2, c), 1);
  // bord de l'ouverture éclairé (côté torche), plis vers la pointe
  ctx.lineCap = 'round';
  if (open > 0.04) {
    ctx.beginPath();
    ctx.ellipse(0.4, -11, ow + 0.4, oh + 0.4, 0, Math.PI * 0.95, Math.PI * 1.6);
    ctx.strokeStyle = c.hi;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  for (const [x0, y0] of [
    [-12, -20],
    [11, -21],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x0 * 0.4, -31, 1.5, -35.5);
    ctx.stroke();
  }
  ctx.restore();
  if (sl > 0) drawSkull(ctx, r, p, mSkull);
}

/** Nécromancien complet (appelé par `drawEnemy`, look « caster »). */
export function drawNecro(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const r = rigFor(p);
  const c = clothOf(p.tint);
  const m = boneMat('#cfc6b0', 0.92);
  const mSkull = boneMat('#d8d0bc', 1);
  const t = p.t;
  const w = clamp01(p.windup);
  const a = clamp01(p.attack);
  ctx.save();
  runeCircle(ctx, p.accent, t, p.channel && p.dead <= 0 ? 1 : 0);
  const flame = drawStaff(ctx, r, m, p.accent, t);
  drawRobe(ctx, r, p, c, m);
  drawStoleAndBelt(ctx, r, p, m);
  drawMantle(ctx, r, c, t);
  drawHood(ctx, r, p, c, mSkull);
  drawSleeveArm(ctx, r.shL, r.elL, r.haL, -1, c, m, r.slump < 0.3);
  drawSleeveArm(ctx, r.shR, r.elR, r.haR, 1, c, m, false);
  // flamme de la lanterne (signature de l'ennemi), avivée par l'armé et la canalisation
  const lk = (0.45 + Math.sin(t * 7.3) * 0.08 + r.power * 0.5) * (1 - r.out);
  glowAt(ctx, flame.x, flame.y, 14 + r.power * 14, p.accent, lk);
  // télégraphe : l'énergie se rassemble dans la paume levée, puis jaillit au lâcher
  // (toutes les attaques du look `caster` sont à distance : l'anneau de lâcher suit `loose`, pas l'impact)
  const lo = clamp01(p.loose ?? 0);
  if (p.dead <= 0 && (w > 0 || a > 0 || p.channel)) {
    const d = norm(sub(r.haR, r.elR));
    const palm = add(r.haR, mul(d, 4));
    const gather = w * (1 - lo);
    const k = Math.max(gather, a * 0.6, p.channel ? 0.6 : 0);
    glowAt(ctx, palm.x, palm.y, 9 + k * 20, p.accent, 0.35 + k * 0.6);
    for (let i = 0; i < 3; i++) {
      const ang = t * 6 + (i / 3) * Math.PI * 2;
      const rr = 7 - w * 4;
      glowAt(ctx, palm.x + Math.cos(ang) * rr, palm.y + Math.sin(ang) * rr * 0.6, 3.5, p.accent, gather * 0.8);
    }
    if (lo > 0 && lo < 1) {
      ctx.beginPath();
      ctx.arc(palm.x, palm.y, 4 + lo * 16, 0, Math.PI * 2);
      ctx.strokeStyle = css(lerpC(hex(p.accent), [255, 255, 255], 0.4), (1 - lo) * 0.75);
      ctx.lineWidth = 1.8 * (1 - lo);
      ctx.stroke();
    }
  }
  ctx.restore();
}
