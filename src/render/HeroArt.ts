/**
 * HeroArt — le héros vu de dos (3/4), figure articulée dessinée procéduralement.
 *
 * Repère local : origine entre les pieds, y vers le haut négatif, ~100 unités = 1,8 m
 * (proportions héroïques ≈ 7,5 têtes). Le personnage est calculé comme un squelette
 * (bassin, colonne, tête, bras, jambes) à partir de la pose de combat, puis habillé
 * selon l'équipement porté : casque, armure, gants, bottes, arme et bouclier changent
 * réellement l'apparence (ART_DIRECTION §4). Matière selon le type d'objet ; la rareté
 * se lit sur les incrustations et l'éclat, jamais en repeignant l'armure (§2).
 *
 * Rendu en deux temps : la figure est peinte dans un tampon hors écran, puis composée
 * avec un contour sombre de lecture, un contre-jour chaud (torches devant le héros)
 * et le flash de coup reçu limité à la silhouette.
 */
import { RARITIES, Rarity } from '../config/gameConfig';
import { hexToRgb } from '../core/math';
import type { Item } from '../loot/LootEngine';
import { BASES_BY_ID } from '../loot/itemData';
import { UNIQUES_BY_ID } from '../loot/uniques';
import { glowSprite } from './sprites';

// ===========================================================================
// Équipement visible
// ===========================================================================

/** Dégradé de matière : [ombre, moyen, reflet]. */
export type Mat = readonly [string, string, string];

export const MAT = {
  steel: ['#15181d', '#4d545d', '#b3bbc5'],
  iron: ['#0f1013', '#33363c', '#7d838b'],
  bronze: ['#1d1208', '#6c4523', '#bf8d50'],
  gold: ['#3a2406', '#b08436', '#f6dc98'],
  leather: ['#140d08', '#4a2f1e', '#946a4a'],
  darkLeather: ['#0d0907', '#2c1e16', '#6a4c37'],
  cloth: ['#13100e', '#3b332b', '#7e7062'],
  wool: ['#0d0c0e', '#29252a', '#5a4f52'],
  mail: ['#121417', '#454a52', '#a3aab4'],
  wood: ['#170e07', '#55371e', '#a2724a'],
  bone: ['#3a3328', '#a99d85', '#ede3c9'],
  cape: ['#140206', '#4e0c18', '#8e2632'],
  hair: ['#0c0806', '#2b1d14', '#5e4532'],
  skin: ['#3b2519', '#97674c', '#dfa983'],
  violet: ['#11091b', '#3a1d55', '#8a5ac0'],
  horn: ['#2a2219', '#8e7c60', '#e8dcc0'],
} as const satisfies Record<string, Mat>;

/** Éclat des incrustations selon la rareté (Commun → Mythique). */
const SHINE = [0, 0.22, 0.42, 0.62, 0.85, 1] as const;

export interface GearPiece {
  base: string;
  rarity: Rarity;
  /** Couleur d'incrustation / d'aura (rareté, ou palette de l'unique). */
  accent: string;
  /** Métal imposé par un objet unique. */
  metal?: Mat;
  unique: boolean;
}

export interface HeroGear {
  weapon: GearPiece | null;
  offhand: GearPiece | null;
  helmet: GearPiece | null;
  armor: GearPiece | null;
  gloves: GearPiece | null;
  boots: GearPiece | null;
}

type ItemLike = Pick<Item, 'baseId' | 'rarity' | 'uniqueId'>;

function piece(it: ItemLike | null | undefined): GearPiece | null {
  if (!it) return null;
  const u = it.uniqueId ? UNIQUES_BY_ID[it.uniqueId] : undefined;
  return { base: it.baseId, rarity: it.rarity, accent: u?.palette.glow ?? RARITIES[it.rarity].color, metal: u ? patina(u.palette.metal) : undefined, unique: !!u };
}

/**
 * Métal d'un unique, patiné vers l'acier : l'objet garde sa teinte propre (acier rougi, noirci,
 * bleui…) sans tourner au bonbon ; les couleurs vives restent aux halos et incrustations (§2).
 */
function patina(m: readonly string[]): Mat {
  return [mixHex(m[0], MAT.steel[0], 0.3), mixHex(m[1], MAT.steel[1], 0.55), mixHex(m[2], MAT.steel[2], 0.85)];
}

/** Apparence à partir de l'équipement porté (`profile.equipped`). */
export function gearOf(eq: Partial<Record<string, ItemLike | null | undefined>>): HeroGear {
  return {
    weapon: piece(eq.weapon),
    offhand: piece(eq.offhand),
    helmet: piece(eq.helmet),
    armor: piece(eq.armor),
    gloves: piece(eq.gloves),
    boots: piece(eq.boots),
  };
}

const category = (g: GearPiece | null) => (g ? BASES_BY_ID[g.base]?.category : undefined);

// ===========================================================================
// Pose
// ===========================================================================

export interface HeroPose {
  t: number;
  /** Élan d'attaque (1 → 0). */
  swing: number;
  /** Armé du coup suivant (0 → 1 juste avant l'impact) : lame ramenée haut derrière l'épaule. */
  windup?: number;
  /** Posture de parade (0..1). */
  parry: number;
  /** Éclat de parade parfaite (1 → 0). */
  perfect: number;
  hurt: number;
  /** Inclinaison pendant le changement de couloir (−1..1). */
  lean: number;
  down: number;
  rooted: boolean;
  invuln: boolean;
  potion: number;
  skill: number;
  ranged: boolean;
}

type V = { x: number; y: number };
const v = (x: number, y: number): V => ({ x, y });
const add = (a: V, b: V): V => v(a.x + b.x, a.y + b.y);
const mix = (a: V, b: V, t: number): V => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
function rot(p: V, a: number): V {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return v(p.x * c - p.y * s, p.x * s + p.y * c);
}

interface Rig {
  pelvis: V;
  neck: V;
  head: V;
  torsoA: number;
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
  /** Angle de l'arme (0 = pointe vers le haut). */
  weaponA: number;
  /** Bouclier levé devant le corps (0..1). */
  guard: number;
  /** Corde de l'arc tirée (0..1). */
  draw: number;
  /** Arme dessinée derrière le corps (devant le héros, côté ennemis). */
  weaponBehind: boolean;
  /** Mort : à genoux (0..1), puis buste affaissé (0..1). */
  kneel: number;
  slump: number;
}

/** Mort du héros : genoux à terre sur [0 ; 0,55] de `down`, buste et tête qui s'affaissent sur [0,4 ; 1]. */
const KNEEL_END = 0.55;
const SLUMP_START = 0.4;
/** Descente du bassin à genoux (unités locales ; le bassin debout est à -49). */
const KNEEL_DROP = 22;
const ease = (x: number) => x * x * (3 - 2 * x);

type Style = 'blade' | 'bow' | 'staff';

function styleOf(g: HeroGear, ranged: boolean): Style {
  const c = category(g.weapon);
  if (c === 'bow') return 'bow';
  if (c === 'staff') return 'staff';
  return ranged ? 'staff' : 'blade';
}

/** Squelette du héros pour la pose courante. */
function rigFor(p: HeroPose, style: Style, hasShield: boolean): Rig {
  const dn = clamp01(p.down);
  const kneel = ease(clamp01(dn / KNEEL_END));
  const slump = ease(clamp01((dn - SLUMP_START) / (1 - SLUMP_START)));
  // plus de respiration une fois à terre
  const b = Math.sin(p.t * 2.1) * (1 - kneel);
  const sway = Math.sin(p.t * 1.05) * 0.5;
  const sw = Math.max(0, p.swing);
  const sw1 = Math.min(1, sw);
  const parry = clamp01(p.parry);
  // l'armé cède devant la frappe et la parade
  const wu = clamp01(p.windup ?? 0) * (1 - sw1) * (1 - parry);
  const lean = Math.max(-1, Math.min(1, p.lean));
  const crouch = parry * 3 + sw1 * 1.5 + p.hurt * 1.5 + wu * 1.2 + kneel * KNEEL_DROP;
  // armé : le buste tourne côté arme (épaule droite en arrière), puis plonge dans le coup
  // affaissé : buste penché en avant (raccourci vu de dos), légèrement vers l'arme, tête basse
  const torsoA = lean * 0.1 + p.hurt * 0.05 - sw1 * 0.07 + wu * 0.07 + slump * 0.12;
  const pelvis = v(lean * 4 + sway * 0.4, -49 + crouch + b * 0.25);
  const neck = add(pelvis, rot(v(0, -31 * (1 - slump * 0.2) - b * 0.35), torsoA));
  const head = add(neck, rot(v(0.6 + slump * 1.6, -7.2 + slump * 6.2), torsoA * 0.6 + p.hurt * 0.08));
  // épaules : le côté de l'arme avance pendant la frappe (torsion)
  const shL = add(neck, rot(v(-14.5 - sw1 * 1.5, 4.6 + sw1 * 0.5), torsoA));
  const shR = add(neck, rot(v(13.5 - sw1 * 4.5 + wu * 1.2, 3.6 - sw1 * 1.5 - wu * 1.2), torsoA));
  // contrapposto : appui sur la jambe gauche, hanche droite plus basse
  const hipL = add(pelvis, rot(v(-6.8, 0.2), torsoA * 0.3));
  const hipR = add(pelvis, rot(v(6.8, 1.6), torsoA * 0.3));
  const stance = parry * 2.5 + sw1 * 2;
  let anL = v(-11 - stance + Math.min(0, lean) * 5, -3 - Math.max(0, -lean) * 3);
  let anR = v(11.5 + stance + Math.max(0, lean) * 5, -2.4 - Math.max(0, lean) * 3);
  let knL = add(mix(hipL, anL, 0.5), v(-1.6 - crouch * 0.45, 0.4));
  let knR = add(mix(hipR, anR, 0.5), v(2.2 + crouch * 0.45, 0));
  if (kneel > 0) {
    // à genoux vu de dos : cuisses verticales, genoux au sol, tibias couchés vers la caméra (raccourcis)
    knL = mix(knL, v(-9.5, -3.5), kneel);
    knR = mix(knR, v(10, -3.5), kneel);
    anL = mix(anL, v(-10.5, 4.5), kneel);
    anR = mix(anR, v(11, 4.5), kneel);
  }

  let elR: V;
  let haR: V;
  let weaponA: number;
  let weaponBehind = false;
  let elL = add(shL, v(-3.5, 13));
  let haL = add(elL, v(-0.5, 11.5));
  let guard = 0;
  let draw = 0;

  if (style === 'bow') {
    // arc tendu devant (bras gauche), main droite à la corde : corde mi-tendue au repos, tirée à l'armé
    draw = Math.min(clamp01(1 - sw * 1.6), 0.35 + 0.65 * wu);
    elL = add(shL, v(-6, -3));
    haL = add(shL, v(-9, -7));
    elR = add(shR, v(6 - draw * 2, 4));
    haR = add(shR, v(-2 + draw * 4, -4 + draw * 2));
    weaponA = 0;
    weaponBehind = true;
  } else if (style === 'staff') {
    const cast = Math.max(sw1, wu * 0.45);
    elR = add(shR, v(5, 12 - cast * 10));
    haR = add(elR, v(1 - cast * 4, 11 - cast * 16));
    weaponA = 0.08 - cast * 0.35;
    weaponBehind = cast > 0.4;
  } else {
    // repos : lame dressée, pointe légèrement vers l'extérieur ; frappe : arc de droite à gauche
    const restE = add(shR, v(4.5, 12.5));
    const restH = add(restE, v(2, 11.5));
    const hitE = add(shR, v(-6, 6));
    const hitH = v(-12, -64);
    // armé : coude levé en arrière, poing à hauteur d'épaule, lame couchée vers l'extérieur
    const windE = add(shR, v(8.5, 4));
    const windH = add(shR, v(10, -10));
    elR = mix(mix(restE, windE, wu), hitE, sw1);
    haR = mix(mix(restH, windH, wu), hitH, sw1);
    weaponA = lerp(lerp(0.32, 0.95, wu), -1.95, sw1) + (sw - sw1) * -0.6;
    weaponBehind = sw1 > 0.38;
    if (!hasShield && parry > 0) {
      // parade à l'arme : lame à l'horizontale au-dessus de la tête
      elR = mix(elR, add(shR, v(3, -9)), parry);
      haR = mix(haR, v(9, -95), parry);
      weaponA = lerp(weaponA, -1.5, parry);
      weaponBehind = parry > 0.5 || weaponBehind;
    }
  }
  if (hasShield) {
    guard = parry;
    // levé haut et dégagé à gauche de la tête : vu de dos, un bouclier tenu droit devant serait
    // caché par le corps ; on garde ~60 % de son disque hors de la silhouette
    elL = mix(elL, add(shL, v(-8, -1.5)), parry);
    haL = mix(haL, v(-19, -84), parry);
    if (style === 'blade' && parry > 0) {
      elR = mix(elR, add(shR, v(5.5, 9)), parry);
      haR = mix(haR, add(shR, v(7, 18.5)), parry);
      weaponA = lerp(weaponA, 0.75, parry);
    }
  }
  if (kneel > 0) {
    // bras ballants ; l'arme pend au bout du bras (la pointe est posée au sol dans paintFigure)
    const hangE = add(shR, v(3.5, 12.5));
    elR = mix(elR, hangE, kneel);
    haR = mix(haR, add(hangE, v(1.5, 11.5)), kneel);
    const hangL = add(shL, v(-3, 12.5));
    elL = mix(elL, hangL, kneel);
    haL = mix(haL, add(hangL, v(-1, 11.5)), kneel);
    guard *= 1 - kneel;
    draw *= 1 - kneel;
    if (kneel > 0.5) weaponBehind = false;
  }
  return { pelvis, neck, head, torsoA, shL, shR, elL, elR, haL, haR, hipL, hipR, knL, knR, anL, anR, weaponA, guard, draw, weaponBehind, kneel, slump };
}

// ===========================================================================
// Peinture : outils
// ===========================================================================

const rgbCache = new Map<string, [number, number, number]>();
function rgbOf(hex: string): [number, number, number] {
  let c = rgbCache.get(hex);
  if (!c) {
    const r = hexToRgb(hex);
    rgbCache.set(hex, (c = [r.r, r.g, r.b]));
  }
  return c;
}
function mixHex(a: string, b: string, t: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return `rgb(${(x[0] + (y[0] - x[0]) * t) | 0},${(x[1] + (y[1] - x[1]) * t) | 0},${(x[2] + (y[2] - x[2]) * t) | 0})`;
}
function rgba(hex: string, a: number): string {
  const x = rgbOf(hex);
  return `rgba(${x[0]},${x[1]},${x[2]},${a})`;
}

/** Dégradé de matière entre deux points (bord gauche → bord droit). Lumière : lune en haut à gauche. */
function matGrad(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, m: Mat, metal: boolean): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  if (metal) {
    g.addColorStop(0, m[0]);
    g.addColorStop(0.16, m[1]);
    g.addColorStop(0.3, m[2]);
    g.addColorStop(0.42, m[1]);
    g.addColorStop(0.82, m[0]);
    g.addColorStop(1, mixHex(m[0], m[1], 0.6));
  } else {
    g.addColorStop(0, m[0]);
    g.addColorStop(0.3, m[1]);
    g.addColorStop(0.46, mixHex(m[1], m[2], 0.22));
    g.addColorStop(0.74, m[1]);
    g.addColorStop(1, m[0]);
  }
  return g;
}

const INK = 'rgba(6,4,6,0.62)';

/** Segment de membre effilé (capsule) ombré dans le sens de la largeur. */
function limb(ctx: CanvasRenderingContext2D, a: V, b: V, wa: number, wb: number, m: Mat, metal = false): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  let nx = -dy / L;
  let ny = dx / L;
  if (nx > 0) {
    nx = -nx;
    ny = -ny;
  }
  const ang = Math.atan2(ny, nx);
  ctx.beginPath();
  ctx.moveTo(a.x + (nx * wa) / 2, a.y + (ny * wa) / 2);
  ctx.lineTo(b.x + (nx * wb) / 2, b.y + (ny * wb) / 2);
  ctx.arc(b.x, b.y, wb / 2, ang, ang + Math.PI, dx * ny - dy * nx > 0);
  ctx.lineTo(a.x - (nx * wa) / 2, a.y - (ny * wa) / 2);
  ctx.arc(a.x, a.y, wa / 2, ang + Math.PI, ang, dx * ny - dy * nx > 0);
  ctx.closePath();
  const w = Math.max(wa, wb);
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  ctx.fillStyle = matGrad(ctx, mx + (nx * w) / 2, my + (ny * w) / 2, mx - (nx * w) / 2, my - (ny * w) / 2, m, metal);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.55;
  ctx.stroke();
}

/**
 * Membre galbé : comme `limb`, mais le contour gonfle à `at` (0 = a, 1 = b) de `bulge` unités de chaque côté
 * (`inner` : part du galbe côté intérieur, pour le mollet vu de dos). Lit comme un muscle et non comme un tube.
 */
function shapedLimb(ctx: CanvasRenderingContext2D, a: V, b: V, wa: number, wb: number, at: number, bulge: number, side: number, m: Mat, metal = false): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  let nx = -dy / L;
  let ny = dx / L;
  if (nx > 0) {
    nx = -nx;
    ny = -ny;
  }
  // n pointe vers la gauche de l'écran ; côté intérieur = vers le centre du corps (side < 0 : jambe gauche → droite)
  const inL = side > 0 ? 1.25 : 0.75;
  const inR = side > 0 ? 0.75 : 1.25;
  const c = mix(a, b, at);
  const wc = lerp(wa, wb, at) / 2;
  const l0 = v(a.x + (nx * wa) / 2, a.y + (ny * wa) / 2);
  const r0 = v(a.x - (nx * wa) / 2, a.y - (ny * wa) / 2);
  const l1 = v(b.x + (nx * wb) / 2, b.y + (ny * wb) / 2);
  const r1 = v(b.x - (nx * wb) / 2, b.y - (ny * wb) / 2);
  const lc = v(c.x + nx * (wc + bulge * inL), c.y + ny * (wc + bulge * inL));
  const rc = v(c.x - nx * (wc + bulge * inR), c.y - ny * (wc + bulge * inR));
  const ang = Math.atan2(ny, nx);
  ctx.beginPath();
  ctx.moveTo(l0.x, l0.y);
  // le galbe passe par lc : point de contrôle extrapolé (2·lc − milieu des extrémités)
  ctx.quadraticCurveTo(2 * lc.x - (l0.x + l1.x) / 2, 2 * lc.y - (l0.y + l1.y) / 2, l1.x, l1.y);
  ctx.arc(b.x, b.y, wb / 2, ang, ang + Math.PI, dx * ny - dy * nx > 0);
  ctx.quadraticCurveTo(2 * rc.x - (r0.x + r1.x) / 2, 2 * rc.y - (r0.y + r1.y) / 2, r0.x, r0.y);
  ctx.arc(a.x, a.y, wa / 2, ang + Math.PI, ang, dx * ny - dy * nx > 0);
  ctx.closePath();
  const w = Math.max(wa, wb) + bulge * 2;
  ctx.fillStyle = matGrad(ctx, c.x + (nx * w) / 2, c.y + (ny * w) / 2, c.x - (nx * w) / 2, c.y - (ny * w) / 2, m, metal);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.55;
  ctx.stroke();
}

function polyPath(ctx: CanvasRenderingContext2D, pts: V[]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function glowAt(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number): void {
  if (a <= 0.01) return;
  const c = rgbOf(color);
  const spr = glowSprite({ r: c[0], g: c[1], b: c[2] });
  const prevOp = ctx.globalCompositeOperation;
  const prevA = ctx.globalAlpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = prevA * Math.min(1, a);
  ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = prevA;
  ctx.globalCompositeOperation = prevOp;
}

/**
 * Halos de l'équipement (lame enchantée, gemme de bâton) : mis en file pendant la peinture de la
 * figure puis dessinés après la composition, pour ne pas entrer dans la silhouette (contour, liseré).
 */
interface QueuedGlow {
  x: number;
  y: number;
  r: number;
  color: string;
  a: number;
}
const glowQueue: QueuedGlow[] = [];
function queueGlow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number): void {
  if (a <= 0.01) return;
  const m = ctx.getTransform();
  const q = m.transformPoint({ x, y });
  glowQueue.push({ x: q.x, y: q.y, r: r * Math.hypot(m.a, m.b), color, a: a * ctx.globalAlpha });
}

/** Filet d'incrustation (rareté) le long d'un tracé déjà défini. */
function inlay(ctx: CanvasRenderingContext2D, g: GearPiece | null, width = 0.7): void {
  if (!g) return;
  const s = SHINE[g.rarity] + (g.unique ? 0.15 : 0);
  if (s <= 0.05) return;
  ctx.strokeStyle = rgba(g.accent, 0.35 + s * 0.6);
  ctx.lineWidth = width;
  ctx.stroke();
}

// ===========================================================================
// Pièces d'équipement
// ===========================================================================

function armorKind(g: HeroGear): 'tunic' | 'leather' | 'scale' | 'lamellar' | 'breast' | 'plate' {
  switch (g.armor?.base) {
    case 'armor_leather':
      return 'leather';
    case 'armor_scale':
      return 'scale';
    case 'armor_lamellar':
      return 'lamellar';
    case 'armor_breast':
      return 'breast';
    case 'armor_plate':
      return 'plate';
    default:
      return 'tunic';
  }
}

function armorMat(g: HeroGear): Mat {
  if (g.armor?.metal) return g.armor.metal;
  const k = armorKind(g);
  return k === 'leather' ? MAT.leather : k === 'scale' ? MAT.bronze : k === 'tunic' ? MAT.cloth : MAT.steel;
}

/** Jambes : cuisses (chausses), genoux, tibias, bottes selon l'équipement. */
function drawLegs(ctx: CanvasRenderingContext2D, r: Rig, g: HeroGear): void {
  const boots = g.boots?.base;
  const metalLegs = boots === 'boots_greaves' || boots === 'boots_sabatons';
  const plateSkirt = armorKind(g) === 'plate';
  for (const side of [-1, 1] as const) {
    const hip = side < 0 ? r.hipL : r.hipR;
    const kn = side < 0 ? r.knL : r.knR;
    const an = side < 0 ? r.anL : r.anR;
    // cuisse (chausses sombres ; cuissot d'acier pour l'armure de plates)
    shapedLimb(ctx, hip, kn, 10.6, 7.4, 0.38, 0.9, side, plateSkirt ? MAT.steel : MAT.wool, plateSkirt);
    // pli au genou
    ctx.beginPath();
    ctx.moveTo(kn.x - 2.6, kn.y - 2.2);
    ctx.quadraticCurveTo(kn.x, kn.y - 0.8, kn.x + 2.6, kn.y - 2.4);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    // tibia
    const shinMat: Mat = metalLegs ? (g.boots?.metal ?? MAT.steel) : MAT.wool;
    // mollet : galbe haut et côté intérieur (vu de dos), cheville fine
    shapedLimb(ctx, kn, an, 7.4, 4.8, 0.3, metalLegs ? 0.7 : 1.5, side, shinMat, metalLegs);
    if (!metalLegs) {
      // creux du mollet : ombre médiane qui donne le volume
      const c0 = mix(kn, an, 0.18);
      const c1 = mix(kn, an, 0.62);
      ctx.beginPath();
      ctx.moveTo(c0.x + side * 0.4, c0.y);
      ctx.quadraticCurveTo((c0.x + c1.x) / 2 + side * 1.1, (c0.y + c1.y) / 2, c1.x + side * 0.3, c1.y);
      ctx.strokeStyle = 'rgba(0,0,0,0.32)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    // genouillère
    if (metalLegs || plateSkirt) {
      ctx.beginPath();
      ctx.ellipse(kn.x, kn.y + 0.5, 4.2, 3.3, 0, 0, Math.PI * 2);
      ctx.fillStyle = matGrad(ctx, kn.x - 4, kn.y, kn.x + 4, kn.y, g.boots?.metal ?? MAT.steel, true);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.5;
      ctx.stroke();
      inlay(ctx, g.boots, 0.5);
    }
    // botte / pied (vu de dos : talon et tige)
    const footMat: Mat = boots === 'boots_sabatons' ? (g.boots?.metal ?? MAT.steel) : boots === 'boots_sandal' || !boots ? MAT.leather : MAT.darkLeather;
    const top = boots === 'boots_boots' || boots === 'boots_sabatons' ? mix(an, kn, 0.55) : boots === 'boots_greaves' ? mix(an, kn, 0.2) : mix(an, kn, 0.16);
    if (boots === 'boots_boots') {
      // tige de cuir avec revers
      limb(ctx, top, an, 7, 5.6, MAT.leather);
      ctx.beginPath();
      ctx.ellipse(top.x, top.y, 3.9, 1.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = MAT.leather[1];
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    } else if (boots === 'boots_sandal' || !boots) {
      // bandes molletières
      ctx.strokeStyle = 'rgba(150,120,90,0.45)';
      ctx.lineWidth = 0.55;
      for (let i = 0; i < 4; i++) {
        const q = mix(an, top, i / 4 + 0.1);
        ctx.beginPath();
        ctx.moveTo(q.x - 2.6, q.y + 0.6);
        ctx.lineTo(q.x + 2.6, q.y - 0.6);
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.ellipse(an.x + side * 0.6, an.y + 1.6, 3.6, 2.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = matGrad(ctx, an.x - 3.6, an.y, an.x + 3.6, an.y, footMat, boots === 'boots_sabatons');
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.55;
    ctx.stroke();
    if (boots === 'boots_sabatons' || boots === 'boots_greaves') {
      ctx.beginPath();
      ctx.moveTo(top.x - 2.8, top.y);
      ctx.lineTo(an.x - 2.4, an.y - 1);
      inlay(ctx, g.boots, 0.45);
    }
  }
}

/** Bras : épaulière dessinée à part ; manche selon l'armure, main selon les gants. */
function drawArm(ctx: CanvasRenderingContext2D, sh: V, el: V, ha: V, g: HeroGear): void {
  const k = armorKind(g);
  const plated = k === 'plate' || k === 'breast' || k === 'lamellar';
  limb(ctx, sh, el, 7.6, 6.2, plated ? armorMat(g) : MAT.cloth, plated);
  const glove = g.gloves?.base;
  const gMat: Mat = g.gloves?.metal ?? (glove === 'gloves_gauntlet' || glove === 'gloves_mailed' ? MAT.steel : glove === 'gloves_leather' ? MAT.leather : glove === 'gloves_wool' ? MAT.cloth : MAT.darkLeather);
  const metalG = glove === 'gloves_gauntlet' || glove === 'gloves_mailed';
  // avant-bras : brassard (cuir ou acier)
  limb(ctx, el, ha, 6.2, 4.9, metalG ? gMat : glove ? gMat : MAT.leather, metalG);
  if (glove === 'gloves_gauntlet') {
    // manchette évasée
    const c = mix(el, ha, 0.62);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 3.4, 2, Math.atan2(ha.y - el.y, ha.x - el.x) + Math.PI / 2, 0, Math.PI * 2);
    ctx.fillStyle = matGrad(ctx, c.x - 3, c.y, c.x + 3, c.y, gMat, true);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.45;
    ctx.stroke();
    inlay(ctx, g.gloves, 0.45);
  } else if (glove === 'gloves_mailed') {
    ctx.fillStyle = 'rgba(220,226,235,0.35)';
    for (let i = 0; i < 5; i++) {
      const c = mix(el, ha, 0.2 + i * 0.16);
      ctx.fillRect(c.x - 1.2, c.y - 0.3, 0.6, 0.6);
      ctx.fillRect(c.x + 0.6, c.y + 0.2, 0.6, 0.6);
    }
  }
  // main : poing vu de dos — dos de la main carré, jointures, pouce replié (plus de « boule »)
  const fa = Math.atan2(ha.y - el.y, ha.x - el.x) - Math.PI / 2;
  const hm: Mat = glove ? gMat : MAT.skin;
  ctx.save();
  ctx.translate(ha.x, ha.y);
  ctx.rotate(fa);
  ctx.beginPath();
  ctx.moveTo(-2.9, -1.6);
  ctx.lineTo(2.9, -1.6);
  ctx.quadraticCurveTo(3.4, 1.4, 2.6, 3.4);
  ctx.quadraticCurveTo(0, 4.4, -2.6, 3.4);
  ctx.quadraticCurveTo(-3.4, 1.4, -2.9, -1.6);
  ctx.closePath();
  ctx.fillStyle = matGrad(ctx, -3, 0, 3, 0, hm, metalG);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // jointures
  ctx.strokeStyle = metalG ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(-2.4, 2.3);
  ctx.quadraticCurveTo(0, 3.2, 2.4, 2.3);
  ctx.stroke();
  if (metalG) {
    // lames articulées du gantelet
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.moveTo(-2.8, 0.2);
    ctx.lineTo(2.8, 0.2);
    ctx.stroke();
  }
  // pouce, côté intérieur
  ctx.beginPath();
  ctx.ellipse(-2.6, 1.2, 1.1, 1.8, 0.4, 0, Math.PI * 2);
  ctx.fillStyle = hm[1];
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  ctx.restore();
}

function torsoPath(ctx: CanvasRenderingContext2D, r: Rig): void {
  const a = r.torsoA;
  const p = (x: number, y: number) => add(r.pelvis, rot(v(x, y), a));
  const tl = add(r.shL, v(2.5, -1.2));
  const tr = add(r.shR, v(-2.5, -1.2));
  const wl = p(-10.2, -9);
  const wr = p(10.2, -9);
  const hl = p(-11.2, 2.5);
  const hr = p(11.2, 2.5);
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.quadraticCurveTo(r.neck.x, r.neck.y - 1.5, tr.x, tr.y);
  ctx.quadraticCurveTo(tr.x + 2.8, (tr.y + wr.y) / 2 - 2, wr.x, wr.y);
  ctx.lineTo(hr.x, hr.y);
  ctx.lineTo(hl.x, hl.y);
  ctx.lineTo(wl.x, wl.y);
  ctx.quadraticCurveTo(tl.x - 2.8, (tl.y + wl.y) / 2 - 2, tl.x, tl.y);
  ctx.closePath();
}

/** Dos du torse : matière et détails propres à chaque armure. */
function drawTorso(ctx: CanvasRenderingContext2D, r: Rig, g: HeroGear, t: number): void {
  const kind = armorKind(g);
  const m = armorMat(g);
  const metal = kind === 'breast' || kind === 'plate' || kind === 'lamellar' || kind === 'scale';
  const a = r.torsoA;
  const p = (x: number, y: number) => add(r.pelvis, rot(v(x, y), a));
  const top = r.neck.y;
  const bot = r.pelvis.y + 3;
  // jupe / pans sous la ceinture
  const skirtMat: Mat = kind === 'plate' ? m : kind === 'lamellar' ? MAT.darkLeather : MAT.cloth;
  for (let i = 0; i < 4; i++) {
    const x0 = -11 + i * 5.6;
    const sway = Math.sin(t * 2.4 + i) * 0.3;
    const q = [p(x0, 1), p(x0 + 5.6, 1), p(x0 + 5.4 + sway, 11.5), p(x0 + 0.4 + sway, 12)];
    polyPath(ctx, q);
    ctx.fillStyle = matGrad(ctx, q[0].x, q[0].y, q[1].x, q[1].y, skirtMat, kind === 'plate');
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
  torsoPath(ctx, r);
  const xL = Math.min(r.shL.x, r.pelvis.x - 11);
  const xR = Math.max(r.shR.x, r.pelvis.x + 11);
  ctx.fillStyle = matGrad(ctx, xL, top, xR, top, m, metal && kind !== 'scale');
  ctx.fill();
  ctx.save();
  ctx.clip();
  // ombre basse (bas du dos moins éclairé)
  const vg = ctx.createLinearGradient(0, top, 0, bot);
  vg.addColorStop(0, 'rgba(255,240,220,0.06)');
  vg.addColorStop(0.55, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(xL - 4, top - 4, xR - xL + 8, bot - top + 8);
  ctx.lineWidth = 0.5;
  if (kind === 'tunic') {
    // gambison matelassé
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    for (let x = -12; x <= 12; x += 3.6) {
      const a0 = p(x, -32);
      const a1 = p(x * 0.92, 0);
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      ctx.lineTo(a1.x, a1.y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,230,200,0.08)';
    for (let y = -30; y < 0; y += 5) {
      const a0 = p(-13, y);
      const a1 = p(13, y);
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      ctx.lineTo(a1.x, a1.y);
      ctx.stroke();
    }
  } else if (kind === 'leather') {
    // couture centrale, panneaux, sangles croisées à boucles
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    const c0 = p(0, -33);
    const c1 = p(0, -1);
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.stroke();
    ctx.setLineDash([0.9, 0.9]);
    ctx.strokeStyle = 'rgba(230,190,140,0.35)';
    for (const sx of [-1.2, 1.2]) {
      const s0 = p(sx, -33);
      const s1 = p(sx, -1);
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y);
      ctx.lineTo(s1.x, s1.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const sg of [-1, 1]) {
      const a0 = p(-11 * sg, -31);
      const a1 = p(9 * sg, -8);
      ctx.strokeStyle = MAT.darkLeather[0];
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      ctx.lineTo(a1.x, a1.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(160,110,70,0.5)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    const bk = p(0, -19.5);
    ctx.fillStyle = MAT.bronze[1];
    ctx.fillRect(bk.x - 1.6, bk.y - 1.6, 3.2, 3.2);
    ctx.strokeStyle = MAT.bronze[2];
    ctx.strokeRect(bk.x - 1.6, bk.y - 1.6, 3.2, 3.2);
  } else if (kind === 'scale') {
    // écailles de bronze en quinconce
    for (let row = 0; row < 11; row++) {
      const y = -32 + row * 2.9;
      const off = row % 2 ? 1.8 : 0;
      for (let x = -14 + off; x <= 14; x += 3.6) {
        const c = p(x, y);
        ctx.beginPath();
        ctx.arc(c.x, c.y, 1.9, 0.05 * Math.PI, 0.95 * Math.PI);
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 0.55;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(c.x - 0.4, c.y - 0.5, 1.2, 0.6 * Math.PI, 1.1 * Math.PI);
        ctx.strokeStyle = `rgba(255,220,160,${0.18 + Math.max(0, -x) * 0.012})`;
        ctx.stroke();
      }
    }
  } else if (kind === 'lamellar') {
    // lamelles d'acier lacées
    for (let row = 0; row < 8; row++) {
      const y = -31 + row * 3.9;
      const a0 = p(-15, y);
      const a1 = p(15, y);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      ctx.lineTo(a1.x, a1.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(230,235,245,0.18)';
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y + 0.7);
      ctx.lineTo(a1.x, a1.y + 0.7);
      ctx.stroke();
      ctx.fillStyle = 'rgba(120,40,30,0.55)';
      for (let x = -12 + (row % 2) * 1.5; x <= 12; x += 3) {
        const c = p(x, y + 1.9);
        ctx.fillRect(c.x - 0.35, c.y - 0.6, 0.7, 1.2);
      }
    }
  } else {
    // dossière d'acier : arête dorsale, omoplates, lames de taille
    const s0 = p(0, -34);
    const s1 = p(0, -9);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(s0.x - 0.4, s0.y);
    ctx.lineTo(s1.x - 0.4, s1.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.moveTo(s0.x + 0.6, s0.y);
    ctx.lineTo(s1.x + 0.6, s1.y);
    ctx.stroke();
    for (const sg of [-1, 1]) {
      const c = p(sg * 6.5, -24);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 5.5, 4, sg * 0.3, Math.PI * 0.05, Math.PI * 0.95);
      ctx.strokeStyle = 'rgba(0,0,0,0.32)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    const lames = kind === 'plate' ? 3 : 2;
    for (let i = 0; i < lames; i++) {
      const y = -8 + i * 2.8;
      const a0 = p(-11, y);
      const a1 = p(11, y);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      ctx.quadraticCurveTo((a0.x + a1.x) / 2, a0.y + 1, a1.x, a1.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,245,255,0.16)';
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y + 0.6);
      ctx.quadraticCurveTo((a0.x + a1.x) / 2, a0.y + 1.6, a1.x, a1.y + 0.6);
      ctx.stroke();
    }
    if (kind === 'plate') {
      ctx.fillStyle = 'rgba(230,200,140,0.7)';
      for (let i = 0; i < 6; i++) {
        for (const sg of [-1, 1]) {
          const c = p(sg * (12.2 - i * 0.35), -31 + i * 4.3);
          ctx.beginPath();
          ctx.arc(c.x, c.y, 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();
  // incrustation de rareté sur le pourtour
  torsoPath(ctx, r);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  if (g.armor && SHINE[g.armor.rarity] > 0.05) {
    const c0 = p(0, -33);
    const c1 = p(0, -10);
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    inlay(ctx, g.armor, 0.6);
  }
  // ceinture, rivets, bourse et fourreau de dague
  const b0 = p(-11.4, -2.2);
  const b1 = p(11.4, -2.2);
  const b2 = p(11.6, 0.9);
  const b3 = p(-11.6, 0.9);
  polyPath(ctx, [b0, b1, b2, b3]);
  ctx.fillStyle = matGrad(ctx, b0.x, b0.y, b1.x, b1.y, MAT.darkLeather, false);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.fillStyle = MAT.bronze[2];
  for (let i = -3; i <= 3; i++) {
    const c = p(i * 3.2, -0.65);
    ctx.beginPath();
    ctx.arc(c.x, c.y, 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  const pouch = p(8.5, 2.6);
  ctx.beginPath();
  ctx.moveTo(pouch.x - 2.6, pouch.y - 2);
  ctx.lineTo(pouch.x + 2.6, pouch.y - 2);
  ctx.quadraticCurveTo(pouch.x + 3, pouch.y + 3.6, pouch.x, pouch.y + 4);
  ctx.quadraticCurveTo(pouch.x - 3, pouch.y + 3.6, pouch.x - 2.6, pouch.y - 2);
  ctx.fillStyle = matGrad(ctx, pouch.x - 3, pouch.y, pouch.x + 3, pouch.y, MAT.leather, false);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/** Épaulière : lames superposées (cuir, bronze ou acier selon l'armure). */
function drawPauldron(ctx: CanvasRenderingContext2D, sh: V, side: number, g: HeroGear): void {
  const kind = armorKind(g);
  if (kind === 'tunic') {
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y - 0.5, 5.4, 4, side * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = matGrad(ctx, sh.x - 5, sh.y, sh.x + 5, sh.y, MAT.cloth, false);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    return;
  }
  const m = armorMat(g);
  const metal = kind !== 'leather';
  const lames = kind === 'plate' ? 4 : kind === 'breast' || kind === 'lamellar' ? 3 : 2;
  const w = kind === 'plate' ? 8.4 : kind === 'leather' ? 6.4 : 7.4;
  for (let i = lames - 1; i >= 0; i--) {
    const cx = sh.x + side * (1.2 + i * 0.9);
    const cy = sh.y - 1.5 + i * 2.6;
    const rw = w - i * 0.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, 4.4 - i * 0.3, side * 0.32, Math.PI, Math.PI * 2);
    ctx.ellipse(cx, cy, rw, 1.6, side * 0.32, 0, Math.PI);
    ctx.fillStyle = matGrad(ctx, cx - rw, cy, cx + rw, cy, m, metal);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.55;
    ctx.stroke();
    if (i === 0) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw - 0.8, 3.6, side * 0.32, Math.PI * 1.1, Math.PI * 1.9);
      ctx.strokeStyle = kind === 'plate' || kind === 'breast' ? 'rgba(214,164,76,0.75)' : 'rgba(255,235,210,0.25)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
      inlay(ctx, g.armor, 0.45);
    }
  }
}

/** Robe longue des porteurs de bâton sans armure : jupe évasée jusqu'aux chevilles, ourlet brodé. */
function drawRobe(ctx: CanvasRenderingContext2D, r: Rig, t: number, trim: string): void {
  const wl = add(r.hipL, v(-3.5, -3));
  const wr = add(r.hipR, v(3.5, -3));
  const N = 8;
  const hem: V[] = [];
  const left = r.anL.x - 4;
  const right = r.anR.x + 4;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    hem.push(v(lerp(left, right, u) + Math.sin(t * 2.2 + i * 1.7) * 0.5, -9 + Math.sin(u * Math.PI) * 2.5 + (i % 2 ? 1.4 : 0)));
  }
  ctx.beginPath();
  ctx.moveTo(wl.x, wl.y);
  ctx.lineTo(wr.x, wr.y);
  ctx.quadraticCurveTo(wr.x + 5, (wr.y + hem[N].y) / 2, hem[N].x, hem[N].y);
  for (let i = N - 1; i >= 0; i--) ctx.lineTo(hem[i].x, hem[i].y);
  ctx.quadraticCurveTo(wl.x - 5, (wl.y + hem[0].y) / 2, wl.x, wl.y);
  ctx.closePath();
  ctx.fillStyle = matGrad(ctx, left, 0, right, 0, MAT.violet, false);
  ctx.fill();
  ctx.save();
  ctx.clip();
  const vg = ctx.createLinearGradient(0, wl.y, 0, -8);
  vg.addColorStop(0, 'rgba(0,0,0,0.35)');
  vg.addColorStop(0.4, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = vg;
  ctx.fillRect(left - 8, wl.y - 2, right - left + 16, 60);
  // plis verticaux
  for (let i = 1; i < 5; i++) {
    const xw = lerp(wl.x, wr.x, i / 5);
    const xb = lerp(left, right, i / 5) + Math.sin(t * 1.7 + i) * 0.6;
    ctx.beginPath();
    ctx.moveTo(xw, wl.y + 2);
    ctx.quadraticCurveTo((xw + xb) / 2 + (i % 2 ? 1 : -1), (wl.y - 9) / 2, xb, -8);
    ctx.strokeStyle = i % 2 ? 'rgba(0,0,0,0.42)' : 'rgba(190,150,255,0.12)';
    ctx.lineWidth = i % 2 ? 1.4 : 0.8;
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hem[0].x, hem[0].y - 1.2);
  for (let i = 1; i <= N; i++) ctx.lineTo(hem[i].x, hem[i].y - 1.2);
  ctx.strokeStyle = rgba(trim, 0.8);
  ctx.lineWidth = 0.9;
  ctx.stroke();
}

/** Cape accrochée aux épaules, drapée sur le côté gauche (côté bouclier), bord frangé. */
function drawCape(ctx: CanvasRenderingContext2D, r: Rig, p: HeroPose, trim: string): void {
  const t = p.t;
  const lean = Math.max(-1, Math.min(1, p.lean));
  const trail = -lean * 6;
  const whip = Math.max(0, Math.min(1, p.swing)) * 3;
  const tl = add(r.shL, v(1, 1));
  const tr = add(r.neck, rot(v(3.5, 2.5), r.torsoA));
  const N = 7;
  const bottom: V[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const x = lerp(-22, -5.5, u) + trail * (1 - u * 0.4) + Math.sin(t * 2.6 + i * 1.3) * 0.7 + whip * (1 - u);
    const y = Math.min(-0.8, lerp(-19, -35, u * u) + (i % 2 ? 2.4 : 0) + Math.sin(t * 3.1 + i) * 0.5 + r.kneel * KNEEL_DROP);
    bottom.push(v(x, y));
  }
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.quadraticCurveTo((tl.x + tr.x) / 2, Math.min(tl.y, tr.y) - 1.2, tr.x, tr.y);
  ctx.bezierCurveTo(tr.x + 1, tr.y + 12, bottom[N].x + 3, bottom[N].y - 12, bottom[N].x, bottom[N].y);
  for (let i = N - 1; i >= 0; i--) ctx.lineTo(bottom[i].x, bottom[i].y);
  ctx.bezierCurveTo(bottom[0].x - 1.5 - trail * 0.3, bottom[0].y - 16, tl.x - 6 + trail * 0.2, tl.y + 16, tl.x, tl.y);
  ctx.closePath();
  const g = ctx.createLinearGradient(-23, 0, 0, 0);
  g.addColorStop(0, MAT.cape[0]);
  g.addColorStop(0.35, MAT.cape[1]);
  g.addColorStop(0.55, mixHex(MAT.cape[1], MAT.cape[2], 0.35));
  g.addColorStop(1, MAT.cape[0]);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const vg = ctx.createLinearGradient(0, tl.y, 0, -16);
  vg.addColorStop(0, 'rgba(0,0,0,0.05)');
  vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(-40, tl.y - 4, 60, 70);
  // plis : ombres et lumières alternées
  for (let i = 0; i < 4; i++) {
    const x0 = lerp(tl.x + 2, tr.x - 2, i / 3);
    const xb = lerp(bottom[0].x + 2, bottom[N].x - 2, i / 3) + Math.sin(t * 2 + i) * 0.6;
    ctx.beginPath();
    ctx.moveTo(x0, tl.y + 3);
    ctx.quadraticCurveTo((x0 + xb) / 2 + 1.5, (tl.y + bottom[0].y) / 2, xb, bottom[Math.round((i / 3) * N)].y);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,140,140,0.08)';
    ctx.lineWidth = 0.7;
    ctx.translate(-1.2, 0);
    ctx.stroke();
    ctx.translate(1.2, 0);
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // ourlet brodé (couleur du joueur)
  ctx.beginPath();
  ctx.moveTo(bottom[0].x, bottom[0].y - 1);
  for (let i = 1; i <= N; i++) ctx.lineTo(bottom[i].x, bottom[i].y - 1);
  ctx.strokeStyle = rgba(trim, 0.85);
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // fibule
  const f = add(tr, v(-1.5, 1.5));
  ctx.beginPath();
  ctx.arc(f.x, f.y, 1.7, 0, Math.PI * 2);
  ctx.fillStyle = matGrad(ctx, f.x - 2, f.y, f.x + 2, f.y, MAT.gold, true);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.4;
  ctx.stroke();
}

/** Bandeau de bord riveté d'un casque (arc inférieur de la calotte). */
function helmBand(ctx: CanvasRenderingContext2D, h: V, rx: number, y: number, m: Mat): void {
  ctx.beginPath();
  ctx.moveTo(h.x - rx, y - 1.2);
  ctx.quadraticCurveTo(h.x, y + 1.6, h.x + rx, y - 1.2);
  ctx.lineTo(h.x + rx * 0.98, y + 0.9);
  ctx.quadraticCurveTo(h.x, y + 3.7, h.x - rx * 0.98, y + 0.9);
  ctx.closePath();
  ctx.fillStyle = matGrad(ctx, h.x - rx, y, h.x + rx, y, m, true);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  for (let i = -2; i <= 2; i++) {
    const u = i / 2.6;
    const x = h.x + u * rx;
    const yy = y + 0.25 + (1 - u * u) * 1.4;
    ctx.beginPath();
    ctx.arc(x, yy, 0.55, 0, Math.PI * 2);
    ctx.fillStyle = m[2];
    ctx.fill();
  }
}

/** Camail : maille qui tombe du casque sur la nuque et le haut des épaules. */
function drawAventail(ctx: CanvasRenderingContext2D, h: V, top: number, rx: number): void {
  ctx.beginPath();
  ctx.moveTo(h.x - rx, top);
  ctx.lineTo(h.x + rx, top);
  ctx.quadraticCurveTo(h.x + rx + 3, top + 4.5, h.x + rx + 2.4, top + 7.5);
  ctx.quadraticCurveTo(h.x, top + 9.5, h.x - rx - 2.4, top + 7.5);
  ctx.quadraticCurveTo(h.x - rx - 3, top + 4.5, h.x - rx, top);
  ctx.closePath();
  ctx.fillStyle = matGrad(ctx, h.x - rx - 3, top, h.x + rx + 3, top, MAT.mail, true);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // anneaux : rangées décalées de petits arcs
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 0.35;
  for (let row = 0; row < 5; row++) {
    const y = top + 1 + row * 1.8;
    for (let x = -rx - 3 + (row % 2) * 0.9; x <= rx + 3; x += 1.8) {
      ctx.beginPath();
      ctx.arc(h.x + x, y, 0.8, 0, Math.PI);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.5;
  ctx.stroke();
}

/** Reflets d'un casque de métal : lune froide en haut à gauche, torches chaudes sur les flancs (contre-jour). */
function helmShine(ctx: CanvasRenderingContext2D, h: V, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(h.x - rx * 0.38, h.y - ry * 0.48, rx * 0.26, ry * 0.18, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(210,232,255,0.28)';
  ctx.fill();
  ctx.lineWidth = 0.7;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(h.x, h.y, rx - 0.6, ry - 0.6, 0, s < 0 ? Math.PI * 0.62 : Math.PI * 0.08, s < 0 ? Math.PI * 0.92 : Math.PI * 0.38);
    ctx.strokeStyle = 'rgba(255,170,90,0.42)';
    ctx.stroke();
  }
}

/** Tête vue de dos : cheveux ou casque selon l'équipement. */
function drawHead(ctx: CanvasRenderingContext2D, r: Rig, g: HeroGear, t: number, lean: number): void {
  const h = r.head;
  const style = g.helmet?.base ?? 'none';
  const m: Mat = g.helmet?.metal ?? (style === 'helm_crested' ? MAT.bronze : style === 'helm_horned' || style === 'helm_heavy' ? MAT.iron : MAT.steel);
  // nuque
  limb(ctx, add(r.neck, v(0, 2)), add(h, v(0, 4)), 5.2, 4.6, style === 'none' || style === 'helm_pointy' || style === 'helm_hood' ? MAT.skin : MAT.darkLeather);
  const dome = (rx: number, ry: number, mat: Mat, metal: boolean) => {
    ctx.beginPath();
    ctx.ellipse(h.x, h.y, rx, ry, r.torsoA * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = matGrad(ctx, h.x - rx, h.y, h.x + rx, h.y, mat, metal);
    ctx.fill();
    ctx.save();
    ctx.clip();
    const vg = ctx.createLinearGradient(0, h.y - ry, 0, h.y + ry);
    vg.addColorStop(0, 'rgba(255,245,230,0.10)');
    vg.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = vg;
    ctx.fillRect(h.x - rx - 1, h.y - ry - 1, rx * 2 + 2, ry * 2 + 2);
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    if (metal) {
      helmShine(ctx, h, rx, ry);
      helmBand(ctx, h, rx * 0.97, h.y + ry * 0.55, mat);
    }
  };
  switch (style) {
    case 'none': {
      // oreilles puis chevelure courte nouée
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(h.x + s * 6.1, h.y + 0.8, 1.4, 2.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = MAT.skin[1];
        ctx.fill();
      }
      dome(6.4, 7.4, MAT.hair, false);
      ctx.strokeStyle = 'rgba(120,90,60,0.35)';
      ctx.lineWidth = 0.45;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(h.x + i * 1.6, h.y - 6.5);
        ctx.quadraticCurveTo(h.x + i * 1.9, h.y, h.x + i * 1.3, h.y + 5.5);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(h.x + 0.3, h.y + 6.2, 1.6, 2.4, 0.1, 0, Math.PI * 2);
      ctx.fillStyle = MAT.hair[1];
      ctx.fill();
      break;
    }
    case 'helm_hood': {
      const hm = g.helmet?.metal ?? MAT.cloth;
      // pèlerine : le capuchon s'évase sur le haut des épaules
      ctx.beginPath();
      ctx.moveTo(h.x - 7, h.y + 3);
      ctx.quadraticCurveTo(h.x - 11.5, h.y + 7, h.x - 11, h.y + 12.5);
      ctx.quadraticCurveTo(h.x, h.y + 15.5, h.x + 11, h.y + 12.5);
      ctx.quadraticCurveTo(h.x + 11.5, h.y + 7, h.x + 7, h.y + 3);
      ctx.closePath();
      ctx.fillStyle = matGrad(ctx, h.x - 11, h.y, h.x + 11, h.y, hm, false);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      // ourlet de la pèlerine (liseré de la couleur de l'objet)
      ctx.beginPath();
      ctx.moveTo(h.x - 10.6, h.y + 11.8);
      ctx.quadraticCurveTo(h.x, h.y + 14.6, h.x + 10.6, h.y + 11.8);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // capuchon
      ctx.beginPath();
      ctx.moveTo(h.x - 7.4, h.y + 6);
      ctx.quadraticCurveTo(h.x - 8.4, h.y - 7, h.x + 1, h.y - 10.5);
      ctx.quadraticCurveTo(h.x + 8.4, h.y - 6, h.x + 7.4, h.y + 6);
      ctx.quadraticCurveTo(h.x, h.y + 10, h.x - 7.4, h.y + 6);
      ctx.fillStyle = matGrad(ctx, h.x - 8, h.y, h.x + 8, h.y, hm, false);
      ctx.fill();
      ctx.save();
      ctx.clip();
      // modelé : lune froide en haut à gauche, ombre en bas (le tissu retombe)
      const hg = ctx.createRadialGradient(h.x - 3, h.y - 6, 0.5, h.x - 3, h.y - 6, 9);
      hg.addColorStop(0, 'rgba(190,215,255,0.22)');
      hg.addColorStop(1, 'rgba(190,215,255,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(h.x - 9, h.y - 11, 18, 21);
      const vg = ctx.createLinearGradient(0, h.y - 2, 0, h.y + 9);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.4)');
      ctx.fillStyle = vg;
      ctx.fillRect(h.x - 9, h.y - 2, 18, 12);
      // plis qui convergent vers la pointe, couture dorsale
      ctx.lineWidth = 0.7;
      for (const [x0, bend] of [[-5.2, -1.6], [-2.2, -0.6], [3.4, 1.2], [5.8, 1.8]] as const) {
        ctx.beginPath();
        ctx.moveTo(h.x + 0.8, h.y - 9.5);
        ctx.quadraticCurveTo(h.x + x0 * 0.5 + bend, h.y - 1, h.x + x0, h.y + 7.4);
        ctx.strokeStyle = 'rgba(0,0,0,0.38)';
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(h.x + 0.6, h.y - 10);
      ctx.quadraticCurveTo(h.x - 0.2, h.y - 1, h.x + 0.2, h.y + 8.5);
      ctx.strokeStyle = 'rgba(255,230,200,0.16)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      // contre-jour chaud des torches sur les flancs du capuchon
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(255,170,90,0.4)';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(h.x + s * 7.2, h.y + 4.5);
        ctx.quadraticCurveTo(h.x + s * 8, h.y - 3, h.x + s * 4.5, h.y - 7.4);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(h.x - 7.4, h.y + 6);
      ctx.quadraticCurveTo(h.x, h.y + 10, h.x + 7.4, h.y + 6);
      inlay(ctx, g.helmet, 0.5);
      break;
    }
    case 'helm_pointy': {
      // chapeau de mage : large bord, cône cassé
      const cm = g.helmet?.metal ?? MAT.violet;
      ctx.beginPath();
      ctx.ellipse(h.x, h.y - 2.5, 12.5, 3.4, r.torsoA * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = matGrad(ctx, h.x - 12, h.y, h.x + 12, h.y, cm, false);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(h.x - 6.2, h.y - 3.5);
      ctx.quadraticCurveTo(h.x - 3, h.y - 14, h.x + 1 + Math.sin(t * 1.7) * 0.6, h.y - 21);
      ctx.quadraticCurveTo(h.x + 7 + Math.sin(t * 1.7), h.y - 23, h.x + 9.5 - lean * 2, h.y - 19.5);
      ctx.quadraticCurveTo(h.x + 5, h.y - 16, h.x + 6.2, h.y - 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(h.x - 6, h.y - 5);
      ctx.quadraticCurveTo(h.x, h.y - 6.5, h.x + 6, h.y - 5);
      ctx.strokeStyle = rgba(g.helmet?.accent ?? '#d6a44c', 0.8);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      break;
    }
    case 'helm_crested': {
      dome(6.9, 7.8, m, true);
      // garde-nuque
      ctx.beginPath();
      ctx.ellipse(h.x, h.y + 5.4, 7.6, 2.4, 0, 0, Math.PI);
      ctx.fillStyle = m[1];
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.stroke();
      // cimier de crin rouge + queue qui flotte
      ctx.beginPath();
      ctx.moveTo(h.x - 1.6, h.y - 9.6);
      ctx.quadraticCurveTo(h.x, h.y - 12.5, h.x + 1.6, h.y - 9.6);
      ctx.lineTo(h.x + 1.4, h.y + 3);
      const tail = Math.sin(t * 2.3) * 1.2 - lean * 2.5;
      ctx.quadraticCurveTo(h.x + 2 + tail, h.y + 12, h.x + tail * 1.6, h.y + 17);
      ctx.quadraticCurveTo(h.x - 2 + tail, h.y + 11, h.x - 1.4, h.y + 3);
      ctx.closePath();
      ctx.fillStyle = matGrad(ctx, h.x - 2, h.y, h.x + 2, h.y, MAT.cape, false);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,150,150,0.18)';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(h.x + i * 0.6, h.y - 9.5);
        ctx.lineTo(h.x + i * 0.6 + tail * 0.4, h.y + 6);
        ctx.stroke();
      }
      inlay(ctx, g.helmet, 0.4);
      break;
    }
    case 'helm_horned': {
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(h.x + s * 5, h.y - 3);
        ctx.quadraticCurveTo(h.x + s * 13, h.y - 3, h.x + s * 14.5, h.y - 13);
        ctx.quadraticCurveTo(h.x + s * 11.5, h.y - 6.5, h.x + s * 5.5, h.y - 6.5);
        ctx.closePath();
        ctx.fillStyle = matGrad(ctx, h.x + s * 5, h.y, h.x + s * 15, h.y, MAT.horn, false);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
      dome(7, 7.6, m, true);
      ctx.beginPath();
      ctx.moveTo(h.x - 7, h.y + 1);
      ctx.quadraticCurveTo(h.x, h.y + 2.6, h.x + 7, h.y + 1);
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      inlay(ctx, g.helmet, 0.5);
      break;
    }
    case 'helm_heavy': {
      // heaume : cylindre à sommet plat, renforts en croix
      ctx.beginPath();
      ctx.moveTo(h.x - 7.4, h.y + 6.5);
      ctx.lineTo(h.x - 7.6, h.y - 6);
      ctx.quadraticCurveTo(h.x, h.y - 10.4, h.x + 7.6, h.y - 6);
      ctx.lineTo(h.x + 7.4, h.y + 6.5);
      ctx.quadraticCurveTo(h.x, h.y + 8.5, h.x - 7.4, h.y + 6.5);
      ctx.fillStyle = matGrad(ctx, h.x - 7.6, h.y, h.x + 7.6, h.y, m, true);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(214,164,76,0.6)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(h.x, h.y - 8.4);
      ctx.lineTo(h.x, h.y + 7.4);
      ctx.moveTo(h.x - 7.5, h.y - 1);
      ctx.quadraticCurveTo(h.x, h.y + 0.8, h.x + 7.5, h.y - 1);
      ctx.stroke();
      inlay(ctx, g.helmet, 0.5);
      break;
    }
    default: {
      // bassinet (visored) / barbute : calotte d'acier ; pointe et pivots pour le bassinet
      const pointed = style === 'helm_visored';
      drawAventail(ctx, h, h.y + 4.5, 6.6);
      ctx.beginPath();
      ctx.moveTo(h.x - 7, h.y + 6);
      ctx.quadraticCurveTo(h.x - 8, h.y - 5, h.x, pointed ? h.y - 12 : h.y - 9);
      ctx.quadraticCurveTo(h.x + 8, h.y - 5, h.x + 7, h.y + 6);
      ctx.quadraticCurveTo(h.x, h.y + 9, h.x - 7, h.y + 6);
      ctx.fillStyle = matGrad(ctx, h.x - 8, h.y, h.x + 8, h.y, m, true);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      // arête centrale : ombre à droite, lumière à gauche
      ctx.beginPath();
      ctx.moveTo(h.x + 0.3, pointed ? h.y - 11 : h.y - 8.5);
      ctx.quadraticCurveTo(h.x + 0.1, h.y - 1, h.x + 0.3, h.y + 5);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(h.x - 0.5, pointed ? h.y - 11 : h.y - 8.5);
      ctx.quadraticCurveTo(h.x - 0.8, h.y - 1, h.x - 0.5, h.y + 5);
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
      helmShine(ctx, v(h.x, h.y - 1.5), 7.2, 7.5);
      helmBand(ctx, h, 7, h.y + 4.6, m);
      if (pointed) {
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(h.x + s * 7, h.y - 0.5, 1.1, 0, Math.PI * 2);
          ctx.fillStyle = MAT.bronze[2];
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.ellipse(h.x, h.y + 6.2, 7.8, 2.2, 0, 0, Math.PI);
        ctx.fillStyle = m[1];
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(h.x - 7, h.y + 6);
      ctx.quadraticCurveTo(h.x, h.y + 9, h.x + 7, h.y + 6);
      inlay(ctx, g.helmet, 0.6);
    }
  }
}

// ----- Armes (repère de la main : poignée à l'origine, pointe vers −y) -----

function bladeMat(w: GearPiece): Mat {
  return w.metal ?? MAT.steel;
}

function drawSword(ctx: CanvasRenderingContext2D, w: GearPiece, t: number): void {
  const base = w.base;
  const dims: Record<string, [number, number, number]> = {
    sword_short: [34, 4.6, 6],
    sword_sabre: [40, 4, 6],
    sword_bastard: [50, 5, 11],
    sword_rune: [44, 5.2, 7],
    sword_flamberge: [52, 5, 10],
  };
  const [L, W, grip] = dims[base] ?? dims.sword_short;
  const m = bladeMat(w);
  const y0 = -3.5;
  // lame
  ctx.beginPath();
  if (base === 'sword_flamberge') {
    ctx.moveTo(-W / 2, y0);
    for (let i = 1; i <= 10; i++) ctx.lineTo(-W / 2 + Math.sin(i * 1.6) * 0.9 + (i / 10) * (W / 2 - 0.3), y0 - (L - 6) * (i / 10));
    ctx.lineTo(0, y0 - L);
    for (let i = 10; i >= 1; i--) ctx.lineTo(W / 2 + Math.sin(i * 1.6) * 0.9 - (i / 10) * (W / 2 - 0.3), y0 - (L - 6) * (i / 10));
    ctx.lineTo(W / 2, y0);
  } else if (base === 'sword_sabre') {
    ctx.moveTo(-W / 2, y0);
    ctx.quadraticCurveTo(-W / 2 + 4, y0 - L * 0.6, 3, y0 - L);
    ctx.quadraticCurveTo(W / 2 + 4.5, y0 - L * 0.55, W / 2, y0);
  } else {
    ctx.moveTo(-W / 2, y0);
    ctx.lineTo(-W / 2 + 0.3, y0 - L + W * 1.3);
    ctx.lineTo(0, y0 - L);
    ctx.lineTo(W / 2 - 0.3, y0 - L + W * 1.3);
    ctx.lineTo(W / 2, y0);
  }
  ctx.closePath();
  const g = ctx.createLinearGradient(-W / 2, 0, W / 2, 0);
  g.addColorStop(0, m[2]);
  g.addColorStop(0.48, m[1]);
  g.addColorStop(0.52, m[0]);
  g.addColorStop(1, mixHex(m[0], m[1], 0.5));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // gouttière + incrustation
  ctx.beginPath();
  ctx.moveTo(0, y0 - 1);
  ctx.lineTo(base === 'sword_sabre' ? 1.6 : 0, y0 - L * 0.72);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  inlay(ctx, w, 0.55);
  if (base === 'sword_rune' || w.rarity >= Rarity.Epic) {
    ctx.fillStyle = rgba(w.accent, 0.55 + Math.sin(t * 4) * 0.2);
    for (let i = 0; i < 5; i++) ctx.fillRect(-0.6, y0 - 5 - i * (L * 0.12), 1.2, 1.8);
    queueGlow(ctx, 0, y0 - L * 0.4, L * 0.5, w.accent, 0.12 + SHINE[w.rarity] * 0.25);
  }
  // garde, fusée, pommeau
  const gw = base === 'sword_bastard' || base === 'sword_flamberge' ? 9 : 7;
  ctx.beginPath();
  ctx.moveTo(-gw, y0 + 0.2);
  ctx.quadraticCurveTo(0, y0 - 1.6, gw, y0 + 0.2);
  ctx.lineTo(gw - 0.6, y0 + 1.8);
  ctx.quadraticCurveTo(0, y0 + 0.4, -gw + 0.6, y0 + 1.8);
  ctx.closePath();
  ctx.fillStyle = matGrad(ctx, -gw, 0, gw, 0, w.unique ? m : MAT.bronze, true);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = matGrad(ctx, -1.4, 0, 1.4, 0, MAT.darkLeather, false);
  ctx.fillRect(-1.3, y0 + 1.6, 2.6, grip);
  ctx.strokeStyle = 'rgba(160,120,80,0.35)';
  ctx.lineWidth = 0.35;
  for (let i = 0; i < grip; i += 1.4) {
    ctx.beginPath();
    ctx.moveTo(-1.3, y0 + 2 + i);
    ctx.lineTo(1.3, y0 + 2.8 + i);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, y0 + grip + 2.6, 1.9, 0, Math.PI * 2);
  ctx.fillStyle = matGrad(ctx, -2, 0, 2, 0, w.unique ? m : MAT.bronze, true);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function drawDagger(ctx: CanvasRenderingContext2D, w: GearPiece): void {
  const base = w.base;
  const [L, W] = ({ dagger_knife: [16, 5], dagger_plain: [18, 3.8], dagger_stiletto: [20, 2.2], dagger_kris: [18, 3.8], dagger_bone: [17, 4.2] } as Record<string, [number, number]>)[base] ?? [18, 3.8];
  const m: Mat = base === 'dagger_bone' ? MAT.bone : bladeMat(w);
  const y0 = -2.5;
  ctx.beginPath();
  ctx.moveTo(-W / 2, y0);
  if (base === 'dagger_kris') {
    for (let i = 1; i <= 6; i++) ctx.lineTo(-W / 2 + Math.sin(i * 1.8) * 0.8 + (i / 6) * (W / 2 - 0.3), y0 - (L - 3) * (i / 6));
  } else if (base === 'dagger_knife') {
    ctx.quadraticCurveTo(-W / 2 - 0.5, y0 - L * 0.7, 0.8, y0 - L);
  } else {
    ctx.lineTo(-0.5, y0 - L + 2);
  }
  ctx.lineTo(0, y0 - L);
  ctx.lineTo(W / 2, y0 - L * 0.4);
  ctx.lineTo(W / 2, y0);
  ctx.closePath();
  ctx.fillStyle = matGrad(ctx, -W / 2, 0, W / 2, 0, m, base !== 'dagger_bone');
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  inlay(ctx, w, 0.45);
  ctx.fillStyle = MAT.bronze[1];
  ctx.fillRect(-3.5, y0, 7, 1.4);
  ctx.fillStyle = MAT.darkLeather[1];
  ctx.fillRect(-1.1, y0 + 1.4, 2.2, 5);
  ctx.beginPath();
  ctx.arc(0, y0 + 7.4, 1.4, 0, Math.PI * 2);
  ctx.fillStyle = MAT.bronze[2];
  ctx.fill();
}

function drawAxe(ctx: CanvasRenderingContext2D, w: GearPiece): void {
  const base = w.base;
  const haft = base === 'axe_headsman' || base === 'axe_battle' ? 46 : 36;
  const m = bladeMat(w);
  // manche de bois
  ctx.fillStyle = matGrad(ctx, -1.3, 0, 1.3, 0, MAT.wood, false);
  ctx.fillRect(-1.3, -haft + 6, 2.6, haft);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.4;
  ctx.strokeRect(-1.3, -haft + 6, 2.6, haft);
  const hy = -haft + 9;
  const head = (dir: number, size: number) => {
    ctx.beginPath();
    ctx.moveTo(dir * 1.2, hy - 3);
    ctx.lineTo(dir * (5 + size * 0.4), hy - 4);
    ctx.quadraticCurveTo(dir * (8 + size), hy - 8 - size * 0.6, dir * (9 + size), hy - 7 - size * 0.4);
    ctx.quadraticCurveTo(dir * (11 + size * 1.2), hy + 1, dir * (9 + size), hy + 8 + size * 0.5);
    ctx.quadraticCurveTo(dir * (7 + size), hy + 6, dir * (5 + size * 0.4), hy + 3);
    ctx.lineTo(dir * 1.2, hy + 2.5);
    ctx.closePath();
    ctx.fillStyle = matGrad(ctx, -12, 0, 12, 0, m, true);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(dir * (9 + size), hy - 7 - size * 0.4);
    ctx.quadraticCurveTo(dir * (11 + size * 1.2), hy + 1, dir * (9 + size), hy + 8 + size * 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    inlay(ctx, w, 0.45);
  };
  const size = base === 'axe_headsman' ? 5 : base === 'axe_battle' ? 2.5 : base === 'axe_battered' ? 1.5 : 0;
  head(-1, size);
  if (base === 'axe_battle') head(1, size);
  else {
    ctx.fillStyle = m[0];
    ctx.fillRect(1.2, hy - 2.5, 3, 4.5);
  }
  if (base === 'axe_battered') {
    ctx.fillStyle = 'rgba(10,8,8,0.9)';
    ctx.beginPath();
    ctx.moveTo(-10.4, hy - 1);
    ctx.lineTo(-8.8, hy);
    ctx.lineTo(-10.6, hy + 1.6);
    ctx.fill();
  }
}

function drawStaff(ctx: CanvasRenderingContext2D, w: GearPiece, t: number, charge: number): void {
  const base = w.base;
  const top = -64;
  ctx.beginPath();
  ctx.moveTo(-1.4, 30);
  ctx.quadraticCurveTo(-2.2, -10, -1.1, top);
  ctx.lineTo(1.1, top);
  ctx.quadraticCurveTo(2.2, -10, 1.4, 30);
  ctx.closePath();
  ctx.fillStyle = matGrad(ctx, -2, 0, 2, 0, MAT.wood, false);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  for (const y of [-40, -12, 14]) {
    ctx.fillStyle = MAT.bronze[1];
    ctx.fillRect(-1.8, y, 3.6, 1.6);
  }
  const accent = w.accent;
  if (base === 'staff_gnarled') {
    ctx.beginPath();
    ctx.ellipse(0, top - 2, 3.4, 4.6, 0.3, 0, Math.PI * 2);
    ctx.fillStyle = matGrad(ctx, -3, 0, 3, 0, MAT.wood, false);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.stroke();
  } else if (base === 'staff_wizard') {
    ctx.beginPath();
    ctx.arc(-3, top - 3, 5, Math.PI * 0.1, Math.PI * 1.7);
    ctx.strokeStyle = MAT.wood[1];
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // gemme ou cristal focal
  const pulse = 0.65 + Math.sin(t * 3.2) * 0.15 + charge * 0.6;
  ctx.beginPath();
  if (base === 'staff_crystal') {
    ctx.moveTo(0, top - 13);
    ctx.lineTo(3.2, top - 5);
    ctx.lineTo(0, top);
    ctx.lineTo(-3.2, top - 5);
  } else {
    ctx.arc(base === 'staff_wizard' ? -3 : 0, top - (base === 'staff_wizard' ? 3 : 7), 2.6, 0, Math.PI * 2);
  }
  ctx.closePath();
  ctx.fillStyle = rgba(accent, 0.95);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  queueGlow(ctx, 0, top - 6, 10 + charge * 16, accent, 0.35 * pulse + SHINE[w.rarity] * 0.25);
}

/** Arc tenu à la verticale (vu de dos, devant le héros). `draw` : corde tirée 0..1. */
function drawBow(ctx: CanvasRenderingContext2D, w: GearPiece, bowHand: V, stringHand: V, drawK: number): void {
  const H = 31;
  const m: Mat = w.base === 'bow_spine' ? MAT.bone : w.base === 'bow_barbed' ? MAT.darkLeather : MAT.wood;
  const top = add(bowHand, v(-1.5, -H));
  const bot = add(bowHand, v(-1.5, H));
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.quadraticCurveTo(bowHand.x - 9, bowHand.y - H * 0.55, bowHand.x - 1, bowHand.y);
  ctx.quadraticCurveTo(bowHand.x - 9, bowHand.y + H * 0.55, bot.x, bot.y);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = m[1];
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = m[2];
  ctx.stroke();
  inlay(ctx, w, 0.5);
  // corde
  const nock = drawK > 0.05 ? stringHand : v((top.x + bot.x) / 2 + 0.5, bowHand.y);
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(nock.x, nock.y);
  ctx.lineTo(bot.x, bot.y);
  ctx.strokeStyle = 'rgba(230,220,200,0.75)';
  ctx.lineWidth = 0.4;
  ctx.stroke();
  if (drawK > 0.3) {
    ctx.beginPath();
    ctx.moveTo(nock.x, nock.y);
    ctx.lineTo(bowHand.x - 4, bowHand.y - 1);
    ctx.strokeStyle = MAT.wood[2];
    ctx.lineWidth = 0.8;
    ctx.stroke();
    queueGlow(ctx, bowHand.x - 4, bowHand.y - 1, 6, w.accent, SHINE[w.rarity] * 0.6);
  }
}

function drawWeapon(ctx: CanvasRenderingContext2D, w: GearPiece, t: number, charge: number): void {
  switch (category(w)) {
    case 'dagger':
      return drawDagger(ctx, w);
    case 'axe':
      return drawAxe(ctx, w);
    case 'staff':
      return drawStaff(ctx, w, t, charge);
    default:
      return drawSword(ctx, w, t);
  }
}

/**
 * Bouclier au bras gauche. `guard` 0 : porté sur le côté, face visible en raccourci ;
 * 1 : levé devant le corps (côté ennemis), on en voit le revers (planches, sangles).
 */
function drawShield(ctx: CanvasRenderingContext2D, s: GearPiece, at: V, guard: number): void {
  const base = s.base;
  const m: Mat = s.metal ?? (base === 'shield_heater' || base === 'shield_spiked' ? MAT.steel : MAT.iron);
  const shape = (sx: number) => {
    ctx.beginPath();
    if (base === 'shield_round' || base === 'shield_viking') {
      const r = base === 'shield_viking' ? 15.5 : 13.5;
      ctx.ellipse(0, 0, r * sx, r, 0, 0, Math.PI * 2);
    } else if (base === 'shield_pavise') {
      ctx.moveTo(-11 * sx, -17);
      ctx.quadraticCurveTo(0, -21, 11 * sx, -17);
      ctx.lineTo(11 * sx, 15);
      ctx.quadraticCurveTo(0, 19, -11 * sx, 15);
    } else {
      // écu (heater) / pavois de pointe (spiked)
      const hw = base === 'shield_spiked' ? 11 : 12;
      ctx.moveTo(-hw * sx, -14);
      ctx.quadraticCurveTo(0, -16.5, hw * sx, -14);
      ctx.quadraticCurveTo(hw * sx, 4, 0, 18);
      ctx.quadraticCurveTo(-hw * sx, 4, -hw * sx, -14);
    }
    ctx.closePath();
  };
  ctx.save();
  ctx.translate(at.x, at.y);
  const face = guard < 0.5;
  const sx = face ? lerp(0.58, 0.85, guard * 2) : lerp(0.85, 1, (guard - 0.5) * 2);
  ctx.rotate(face ? 0.12 : -0.05 - (guard - 0.5) * 0.5);
  shape(sx);
  if (face) {
    // face peinte ou métallique
    const wood = base === 'shield_round' || base === 'shield_viking' || base === 'shield_pavise';
    ctx.fillStyle = wood ? matGrad(ctx, -15 * sx, 0, 15 * sx, 0, base === 'shield_pavise' ? MAT.cape : MAT.wood, false) : matGrad(ctx, -12 * sx, 0, 12 * sx, 0, m, true);
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (base === 'shield_round') {
      ctx.fillStyle = 'rgba(101,16,32,0.75)';
      ctx.fillRect(-20, -20, 20, 20);
      ctx.fillRect(0, 0, 20, 20);
    } else if (base === 'shield_viking') {
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 0.6;
      for (let x = -14; x <= 14; x += 3.4) {
        ctx.beginPath();
        ctx.moveTo(x * sx, -16);
        ctx.lineTo(x * sx, 16);
        ctx.stroke();
      }
    } else if (base === 'shield_pavise' || base === 'shield_heater') {
      ctx.beginPath();
      ctx.moveTo(-12 * sx, -3);
      ctx.lineTo(0, 6);
      ctx.lineTo(12 * sx, -3);
      ctx.strokeStyle = base === 'shield_pavise' ? 'rgba(214,164,76,0.85)' : 'rgba(101,16,32,0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    const vg = ctx.createLinearGradient(0, -18, 0, 18);
    vg.addColorStop(0, 'rgba(255,240,220,0.12)');
    vg.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = vg;
    ctx.fillRect(-20, -22, 40, 44);
    ctx.restore();
    // bord renforcé
    shape(sx);
    ctx.strokeStyle = m[1];
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    inlay(ctx, s, 0.6);
    // umbo
    if (base !== 'shield_heater' && base !== 'shield_pavise') {
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.6 * sx, 3.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = matGrad(ctx, -3.6 * sx, 0, 3.6 * sx, 0, m, true);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    if (base === 'shield_spiked') {
      ctx.fillStyle = m[2];
      for (const [x, y] of [[-11, -14], [11, -14], [0, 18]] as const) {
        ctx.beginPath();
        ctx.moveTo(x * sx - 1, y);
        ctx.lineTo(x * sx * 1.25, y + (y < 0 ? -3 : 3));
        ctx.lineTo(x * sx + 1, y);
        ctx.fill();
      }
    }
  } else {
    // revers : planches, énarmes de cuir, bord métallique
    ctx.fillStyle = matGrad(ctx, -15 * sx, 0, 15 * sx, 0, MAT.wood, false);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 0.6;
    for (let x = -15; x <= 15; x += 3.2) {
      ctx.beginPath();
      ctx.moveTo(x * sx, -20);
      ctx.lineTo(x * sx, 20);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-20, -22, 40, 44);
    ctx.restore();
    shape(sx);
    ctx.strokeStyle = m[1];
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.fillStyle = MAT.darkLeather[1];
    ctx.fillRect(-7, -2.5, 14, 2.6);
    ctx.fillRect(-1.6, -9, 3.2, 14);
  }
  ctx.restore();
}

// ===========================================================================
// Figure complète
// ===========================================================================

function paintFigure(ctx: CanvasRenderingContext2D, p: HeroPose, g: HeroGear, trim: string): void {
  const style = styleOf(g, p.ranged);
  const shield = style === 'bow' ? null : g.offhand;
  const r = rigFor(p, style, !!shield);
  const t = p.t;
  const w = g.weapon;
  if (r.kneel > 0 && style !== 'bow') {
    // la pointe vient se poser au sol, du côté de l'arme
    const L = style === 'staff' ? 40 : weaponReach(w);
    const ground = Math.acos(Math.max(-1, Math.min(1, (r.haR.y - 2) / L)));
    r.weaponA = lerp(r.weaponA, ground, r.kneel);
  }
  const charge = Math.max(p.skill, Math.min(1, Math.max(0, p.swing)));

  const weaponAtHand = () => {
    if (!w || style === 'bow') return;
    ctx.save();
    ctx.translate(r.haR.x, r.haR.y);
    ctx.rotate(r.weaponA);
    drawWeapon(ctx, w, t, charge);
    ctx.restore();
  };

  // 1. ce qui est devant le héros (côté ennemis) : bouclier levé, arc, arme en fin de frappe
  if (shield && r.guard >= 0.5) drawShield(ctx, shield, add(r.haL, v(-2.5, -2)), r.guard);
  if (style === 'bow' && w) drawBow(ctx, w, r.haL, r.haR, r.draw);
  if (r.weaponBehind) {
    weaponAtHand();
    drawArm(ctx, r.shR, r.elR, r.haR, g);
  }
  // 2. jambes, bras gauche, bouclier porté sur le côté
  drawLegs(ctx, r, g);
  if (style === 'staff' && armorKind(g) === 'tunic') drawRobe(ctx, r, t, trim);
  drawArm(ctx, r.shL, r.elL, r.haL, g);
  if (shield && r.guard < 0.5) drawShield(ctx, shield, add(r.haL, v(-4.5, -1)), r.guard);
  // 3. torse, cape, épaulières, tête
  drawTorso(ctx, r, g, t);
  drawCape(ctx, r, p, trim);
  drawPauldron(ctx, r.shL, -1, g);
  drawHead(ctx, r, g, t, p.lean);
  // 4. bras de l'arme (côté caméra)
  if (!r.weaponBehind) {
    if (style !== 'bow') weaponAtHand();
    drawArm(ctx, r.shR, r.elR, r.haR, g);
  }
  drawPauldron(ctx, r.shR, 1, g);
  if (style === 'blade') queueTrail(ctx, p, g, !!shield);
}

/** Longueur utile de l'arme (de la main à la pointe), en unités locales. */
function weaponReach(w: GearPiece | null): number {
  if (!w) return 30;
  switch (category(w)) {
    case 'dagger':
      return 19;
    case 'axe':
      return w.base === 'axe_headsman' || w.base === 'axe_battle' ? 42 : 33;
    default:
      return ({ sword_short: 37, sword_sabre: 43, sword_bastard: 53, sword_rune: 47, sword_flamberge: 55 } as Record<string, number>)[w.base] ?? 37;
  }
}

/**
 * Traînée de la frappe : ruban entre 62 % et 100 % de la lame, le long du trajet réel de la pointe
 * entre l'armé (swing 0,3) et l'impact (swing 1). Le combat place l'impact d'un coup (swing = 1)
 * puis ramène le bras : la traînée reste sur l'arc tranché et s'éteint avec swing. Dégradé conique
 * continu (pas de bandes), plus opaque côté impact. Mise en file comme les halos.
 */
interface QueuedTrail {
  outer: V[];
  inner: V[];
  c: V;
  a: number;
  accent: string | null;
  shine: number;
}
const trailQueue: QueuedTrail[] = [];
function queueTrail(ctx: CanvasRenderingContext2D, p: HeroPose, g: HeroGear, hasShield: boolean): void {
  const sw = Math.min(1, Math.max(0, p.swing));
  if (sw < 0.06) return;
  const L = weaponReach(g.weapon);
  const m = ctx.getTransform();
  const outer: V[] = [];
  const inner: V[] = [];
  let cx = 0;
  let cy = 0;
  const N = 16;
  for (let i = 0; i <= N; i++) {
    // arc réel : de l'armé (lame derrière l'épaule) jusqu'à l'impact
    const s = lerp(0.12, 1, i / N);
    const rg = rigFor({ ...p, swing: s, windup: 1, parry: 0, hurt: 0 }, 'blade', hasShield);
    const dir = rot(v(0, -1), rg.weaponA);
    outer.push(m.transformPoint(add(rg.haR, v(dir.x * L, dir.y * L))));
    inner.push(m.transformPoint(add(rg.haR, v(dir.x * L * 0.62, dir.y * L * 0.62))));
    const h = m.transformPoint(rg.haR);
    cx += h.x / (N + 1);
    cy += h.y / (N + 1);
  }
  const w = g.weapon;
  trailQueue.push({ outer, inner, c: v(cx, cy), a: sw * Math.sqrt(sw), accent: w ? w.accent : null, shine: w ? SHINE[w.rarity] : 0 });
}

function flushTrail(ctx: CanvasRenderingContext2D, tr: QueuedTrail, ox: number, oy: number, alpha: number): void {
  const n = tr.outer.length;
  const cx = tr.c.x + ox;
  const cy = tr.c.y + oy;
  const ang = (q: V) => Math.atan2(q.y + oy - cy, q.x + ox - cx);
  const aNew = ang(tr.outer[n - 1]);
  const aOld = ang(tr.outer[0]);
  // le coup va de droite à gauche par le haut : sens antihoraire à l'écran
  let span = (aOld - aNew) / (Math.PI * 2);
  span = ((span % 1) + 1) % 1 || 1;
  const a = alpha * tr.a;
  const grad = (peak: string, k: number) => {
    const gg = ctx.createConicGradient(aNew, cx, cy);
    gg.addColorStop(0, rgba(peak, k * a));
    gg.addColorStop(Math.min(0.999, span * 0.35), rgba(peak, k * a * 0.55));
    gg.addColorStop(Math.min(0.999, span), rgba(peak, 0));
    gg.addColorStop(1, rgba(peak, 0));
    return gg;
  };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.beginPath();
  ctx.moveTo(tr.outer[0].x + ox, tr.outer[0].y + oy);
  for (let i = 1; i < n; i++) ctx.lineTo(tr.outer[i].x + ox, tr.outer[i].y + oy);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(tr.inner[i].x + ox, tr.inner[i].y + oy);
  ctx.closePath();
  ctx.fillStyle = grad('#ffe2b4', 0.42);
  ctx.fill();
  // fil de lumière sur le bord tranchant
  ctx.beginPath();
  ctx.moveTo(tr.outer[0].x + ox, tr.outer[0].y + oy);
  for (let i = 1; i < n; i++) ctx.lineTo(tr.outer[i].x + ox, tr.outer[i].y + oy);
  ctx.strokeStyle = grad(tr.accent && tr.shine > 0.3 ? tr.accent : '#fff0d7', tr.accent && tr.shine > 0.3 ? 0.3 + tr.shine * 0.45 : 0.55);
  ctx.lineWidth = 1.3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

// Tampons hors écran (figure + silhouette teintée), réutilisés d'une image à l'autre.
let bufFig: HTMLCanvasElement | null = null;
let bufSil: HTMLCanvasElement | null = null;
const BOX: [number, number, number, number] = [-64, -176, 64, 16];

/**
 * Dessine le héros, pieds en (x, y), à l'échelle `s` (unités par 100). Le contexte peut porter
 * une transformation de caméra ; le tampon suit la transformation courante.
 */
export function drawHero(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, p: HeroPose, gear: HeroGear, trim: string): void {
  const k = s / 100;
  // ombre de contact
  ctx.save();
  const sh = ctx.createRadialGradient(x, y, 0, x, y, 30 * k);
  sh.addColorStop(0, 'rgba(0,0,0,0.75)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(x, y, 30 * k, 8 * k, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (p.rooted) {
    ctx.save();
    ctx.strokeStyle = '#4b5a24';
    ctx.lineWidth = 3 * k;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 24 * k, y + Math.sin(a) * 6 * k);
      ctx.quadraticCurveTo(x + Math.cos(a) * 8 * k, y - 20 * k, x + Math.cos(a) * 12 * k, y - 34 * k);
      ctx.stroke();
    }
    ctx.restore();
  }

  // mort : à genoux, tête basse (rigFor) ; la figure s'assombrit sans quitter son couloir
  const fall = clamp01(p.down);
  const m = ctx.getTransform().translate(x, y).scale(k, k);
  const pts = [
    m.transformPoint({ x: BOX[0], y: BOX[1] }),
    m.transformPoint({ x: BOX[2], y: BOX[1] }),
    m.transformPoint({ x: BOX[0], y: BOX[3] }),
    m.transformPoint({ x: BOX[2], y: BOX[3] }),
  ];
  const minx = Math.floor(Math.min(pts[0].x, pts[1].x, pts[2].x, pts[3].x)) - 3;
  const miny = Math.floor(Math.min(pts[0].y, pts[1].y, pts[2].y, pts[3].y)) - 3;
  const bw = Math.ceil(Math.max(pts[0].x, pts[1].x, pts[2].x, pts[3].x)) - minx + 3;
  const bh = Math.ceil(Math.max(pts[0].y, pts[1].y, pts[2].y, pts[3].y)) - miny + 3;
  if (bw <= 0 || bh <= 0 || bw > 4096 || bh > 4096) return;
  if (!bufFig) bufFig = document.createElement('canvas');
  if (!bufSil) bufSil = document.createElement('canvas');
  for (const b of [bufFig, bufSil]) {
    if (b.width < bw) b.width = bw;
    if (b.height < bh) b.height = bh;
  }
  const f = bufFig.getContext('2d')!;
  f.setTransform(1, 0, 0, 1, 0, 0);
  f.clearRect(0, 0, bw, bh);
  f.globalAlpha = 1;
  f.globalCompositeOperation = 'source-over';
  f.setTransform(m.a, m.b, m.c, m.d, m.e - minx, m.f - miny);
  glowQueue.length = 0;
  trailQueue.length = 0;
  paintFigure(f, p, gear, trim);
  f.setTransform(1, 0, 0, 1, 0, 0);

  const sil = bufSil.getContext('2d')!;
  const tint = (color: string) => {
    sil.setTransform(1, 0, 0, 1, 0, 0);
    sil.globalCompositeOperation = 'source-over';
    sil.clearRect(0, 0, bw, bh);
    sil.drawImage(bufFig!, 0, 0, bw, bh, 0, 0, bw, bh);
    sil.globalCompositeOperation = 'source-in';
    sil.fillStyle = color;
    sil.fillRect(0, 0, bw, bh);
    sil.globalCompositeOperation = 'source-over';
  };
  const o = Math.max(1, k * 0.45);
  const alpha = 1 - fall * 0.35;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  // contour de lecture
  tint('rgba(4,3,5,0.9)');
  for (const [dx, dy] of [[-o, 0], [o, 0], [0, -o], [0, o]] as const) ctx.drawImage(bufSil, 0, 0, bw, bh, minx + dx, miny + dy, bw, bh);
  // contre-jour chaud des torches (devant le héros, des deux côtés)
  tint('rgb(255,172,96)');
  const rr = Math.max(1, k * 0.6);
  ctx.globalAlpha = alpha * 0.55;
  ctx.drawImage(bufSil, 0, 0, bw, bh, minx - rr, miny - rr * 0.9, bw, bh);
  ctx.drawImage(bufSil, 0, 0, bw, bh, minx + rr, miny - rr * 0.9, bw, bh);
  ctx.globalAlpha = alpha;
  ctx.drawImage(bufFig, 0, 0, bw, bh, minx, miny, bw, bh);
  if (p.hurt > 0.02) {
    // éclair bref et chaud, puis s'éteint : lisible sans repeindre l'armure en rouge
    // la vignette rouge des bords porte le message « touché » ; ici seulement un éclair chaud qui retombe vite
    const h = Math.min(1, p.hurt);
    tint('rgb(255,168,128)');
    ctx.globalAlpha = alpha * h * h * h * 0.28;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(bufSil, 0, 0, bw, bh, minx, miny, bw, bh);
    ctx.globalCompositeOperation = 'source-over';
  }
  for (const tr of trailQueue) flushTrail(ctx, tr, minx, miny, alpha);
  ctx.globalAlpha = 1;
  for (const gq of glowQueue) glowAt(ctx, gq.x + minx, gq.y + miny, gq.r, gq.color, gq.a * alpha);
  glowQueue.length = 0;
  trailQueue.length = 0;
  ctx.restore();

  // éclats d'état (additifs, hors silhouette)
  const at = (lx: number, ly: number) => m.transformPoint({ x: lx, y: ly });
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (p.perfect > 0.02) {
    const q = at(-4, -80);
    // reflet froid sur la garde, pas un halo qui avale la silhouette (l'onde de choc et les étincelles font le reste)
    glowAt(ctx, q.x, q.y, (16 + p.perfect * 14) * k, '#bfe4ff', p.perfect * 0.5);
  }
  if (p.potion > 0.02) {
    const q = at(0, -50);
    glowAt(ctx, q.x, q.y, 50 * k, '#ff4d6a', p.potion * 0.7);
  }
  if (p.skill > 0.02) {
    const q = at(20, -70);
    glowAt(ctx, q.x, q.y, 28 * k, '#ffb860', p.skill * 0.45);
  }
  if (p.invuln) {
    const q = at(0, -50);
    glowAt(ctx, q.x, q.y, 60 * k, '#9fe8ff', 0.35);
  }
  ctx.restore();
}
