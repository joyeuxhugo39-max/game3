/**
 * Icônes d'objets en pixels (lot 2.1), au style de Marée Morte (D17).
 *
 * - Armes : `drawWeaponIcon` de MM (copié tel quel) à partir d'un descriptif `form` ; chaque base du jeu a sa
 *   silhouette (longueur, courbure, garde, tête…), la rareté choisit la famille de matériaux, et l'identifiant de
 *   l'objet tire la variante (matériau de lame, poignée, garde) : deux sabres rares ne se ressemblent pas forcément.
 * - Tenues et bijoux : icônes de MM (`iconCanvas` : bandana, tricorne, manteau, bottes…) teintées par variante ;
 *   gants, targe, morion, sandales et bagues manquaient à MM : dessinés ici avec son moteur (`PB`, ART_DIRECTION §0.4).
 * - Déterministe : la même entrée donne toujours la même icône (aucun `Math.random`, leçon T3).
 */
import { Rarity } from '../../config/gameConfig';
import { PB, type Px } from '../mm/client/render/pixel.js';
import { iconCanvas } from '../mm/client/render/sprites-items.js';
import { drawWeaponIcon, MAT, type WeaponForm } from '../mm/client/render/weapons.js';

export interface PixelIconInput {
  baseId: string;
  rarity: Rarity;
  /** Graine de variante : identifiant de l'objet (ou de l'unique). */
  seed?: string;
  uniqueId?: string;
  element?: string;
}

/** Hachage FNV-1a 32 bits d'une chaîne. */
function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Tirage n° k (0, 1, 2…) dans une liste, à partir de la graine. */
function pick<T>(list: readonly T[], seed: number, k: number): T {
  const v = Math.imul(seed ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b) >>> 0;
  return list[((v ^ (v >>> 13)) >>> 0) % list.length];
}

// Familles de matériaux par rareté (rampes de `MAT`, weapons.js).
const BLADE: Record<Rarity, readonly string[]> = {
  [Rarity.Common]: ['rust', 'iron', 'flint'],
  [Rarity.Uncommon]: ['steel', 'iron', 'bronze'],
  [Rarity.Rare]: ['steel', 'silver', 'brass'],
  [Rarity.Epic]: ['silver', 'dark', 'teal', 'bone'],
  [Rarity.Legendary]: ['gold', 'coral', 'crystal'],
  [Rarity.Mythic]: ['crystal', 'storm', 'dark', 'coral'],
};
const HILT: Record<Rarity, readonly string[]> = {
  [Rarity.Common]: ['wood', 'leather'],
  [Rarity.Uncommon]: ['wood', 'walnut', 'leather'],
  [Rarity.Rare]: ['walnut', 'leather', 'brass'],
  [Rarity.Epic]: ['ebony', 'walnut', 'silver'],
  [Rarity.Legendary]: ['gold', 'ebony'],
  [Rarity.Mythic]: ['silver', 'ebony', 'gold'],
};
const GUARD: Record<Rarity, readonly string[]> = {
  [Rarity.Common]: ['rust', 'iron'],
  [Rarity.Uncommon]: ['brass', 'iron', 'bronze'],
  [Rarity.Rare]: ['brass', 'silver'],
  [Rarity.Epic]: ['silver', 'gold', 'dark'],
  [Rarity.Legendary]: ['gold'],
  [Rarity.Mythic]: ['gold', 'silver'],
};
const ELEMENT_GLOW: Record<string, string> = { fire: 'red', frost: 'cold', poison: 'green', void: 'purple' };
const RARITY_GLOW: Partial<Record<Rarity, readonly string[]>> = {
  [Rarity.Legendary]: ['red', 'cold'],
  [Rarity.Mythic]: ['purple', 'cold', 'red', 'green'],
};

/** Silhouette de chaque base d'arme (les matériaux viennent de la rareté et de la variante). */
const WEAPON_SHAPE: Record<string, WeaponForm> = {
  sword_short: { k: 'blade', len: 11, w: 2, curve: 1.6, tip: 'point', guard: 'cross' },
  sword_sabre: { k: 'blade', len: 13, w: 2, curve: 2.2, tip: 'point', guard: 'basket' },
  sword_bastard: { k: 'blade', len: 14, w: 3, curve: 1, tip: 'clip', guard: 'cup' },
  sword_rune: { k: 'blade', len: 14, w: 3, curve: 2.4, tip: 'point', guard: 'basket', bl: 'coral' },
  sword_flamberge: { k: 'blade', len: 15, w: 3, curve: 2.6, wavy: 1, tip: 'point', guard: 'skull' },
  dagger_knife: { k: 'blade', len: 7, w: 2, tip: 'clip', guard: 'none' },
  dagger_plain: { k: 'blade', len: 8, w: 2, tip: 'point', guard: 'cross' },
  dagger_stiletto: { k: 'blade', len: 9, w: 1, tip: 'point', guard: 'cross' },
  dagger_kris: { k: 'blade', len: 9, w: 2, wavy: 1, tip: 'point', guard: 'cross' },
  dagger_bone: { k: 'blade', len: 9, w: 3, serr: 1, curve: 0.8, tip: 'point', guard: 'skull', bl: 'bone', hi: 'bone' },
  axe_hatchet: { k: 'axe', len: 11, head: 'single' },
  axe_battered: { k: 'axe', len: 12, head: 'single' },
  axe_battle: { k: 'axe', len: 13, head: 'double' },
  axe_headsman: { k: 'axe', len: 15, head: 'double' },
  bow_short: { k: 'gun', type: 'pistol', len: 6 },
  bow_hunter: { k: 'gun', type: 'pistol', len: 8, brass: 1 },
  bow_barbed: { k: 'gun', type: 'rifle', len: 7, muzzle: 'wide' },
  bow_spine: { k: 'gun', type: 'rifle', len: 11, muzzle: 'flare', brass: 1 },
  staff_gnarled: { k: 'staff', len: 14, bl: 'bone', hi: 'wood' },
  staff_crystal: { k: 'staff', len: 13, bl: 'coral', hi: 'walnut' },
  staff_wizard: { k: 'staff', len: 15, bl: 'copper', hi: 'ebony' },
  staff_fae: { k: 'staff', len: 15, bl: 'dark', hi: 'ebony' },
};

/** Descriptif complet d'une arme : silhouette + matériaux tirés par rareté et variante. */
export function weaponForm(input: PixelIconInput): WeaponForm | null {
  const shape = WEAPON_SHAPE[input.baseId];
  if (!shape) return null;
  const r = input.rarity;
  const s = fnv(input.uniqueId ?? input.seed ?? input.baseId);
  const f: WeaponForm = { ...shape };
  if (f.k === 'gun') {
    f.metal = pick(BLADE[r], s, 0);
    f.wood = pick(HILT[r].filter((h) => h !== 'brass' && h !== 'gold') .length ? HILT[r].filter((h) => h !== 'brass' && h !== 'gold') : ['walnut'], s, 1);
    if (r >= Rarity.Rare && !f.brass) f.brass = pick([0, 1], s, 2);
    if (r >= Rarity.Epic && f.type === 'pistol' && pick([0, 0, 1], s, 3)) f.barrels = r >= Rarity.Legendary ? 3 : 2;
  } else {
    // les bases à matériau signé (corail, os) le gardent jusqu'à Épique, puis prennent celui de la rareté
    if (!shape.bl || r >= Rarity.Legendary) f.bl = pick(BLADE[r], s, 0);
    if (!shape.hi || r >= Rarity.Legendary) f.hi = pick(HILT[r], s, 1);
    f.gu = pick(GUARD[r], s, 2);
  }
  const glow = (input.element && ELEMENT_GLOW[input.element]) || (RARITY_GLOW[r] ? pick(RARITY_GLOW[r]!, s, 4) : undefined);
  if (glow && (r >= Rarity.Epic || f.k === 'staff')) f.glow = glow;
  return f;
}

/** Teinte d'étoffe d'une tenue (la même que son icône) : le héros porte la couleur qu'on voit dans le sac. */
export function clothTint(input: PixelIconInput): string {
  return pick(CLOTH[input.rarity], fnv(input.uniqueId ?? input.seed ?? input.baseId), 0);
}

// --- tenues : icônes de MM teintées ---
const CLOTH: Record<Rarity, readonly string[]> = {
  [Rarity.Common]: ['brown', 'grey', 'white'],
  [Rarity.Uncommon]: ['green', 'navy', 'brown', 'red'],
  [Rarity.Rare]: ['navy', 'teal', 'red'],
  [Rarity.Epic]: ['purple', 'black', 'teal'],
  [Rarity.Legendary]: ['red', 'yellow', 'black'],
  [Rarity.Mythic]: ['purple', 'black', 'red'],
};

interface MmIcon {
  icon: string;
  /** Teinte fixe, ou `true` : teinte d'étoffe tirée par rareté et variante. */
  tint?: string | true;
}
/** Rampes d'étoffe de MM (`sprites-items.js`, `CL`) : pour reteindre une icône dont la teinte est figée. */
const CL: Record<string, readonly Px[]> = {
  red: [0x521216, 0x821f26, 0xb03232, 0xd44e46],
  navy: [0x121a34, 0x1c284e, 0x2a3c70, 0x405696],
  brown: [0x352112, 0x55351e, 0x754b2a, 0x966438],
  black: [0x100e12, 0x1c1820, 0x2a2430, 0x3c3444],
  green: [0x16341f, 0x224e30, 0x326c44, 0x48895a],
  yellow: [0x745412, 0xa2781c, 0xcf9e2c, 0xebc24c],
  purple: [0x2a183a, 0x422656, 0x5e387a, 0x7a509a],
  teal: [0x0c3636, 0x144e4e, 0x1e6a66, 0x328c86],
  grey: [0x2e2e34, 0x46464e, 0x62626c, 0x82828c],
  orange: [0x6a2c0c, 0x9a4414, 0xc8621e, 0xe8883a],
};
/** Étoffe d'origine de l'icône de MM, à remplacer par la teinte tirée. */
const RECOLOR: Record<string, string> = {
  bonnet: 'navy',
  tricorne: 'black',
  tricorne_big: 'black',
  shirt_striped: 'navy',
  vest: 'brown',
  boots: 'black',
};

const MM_ICON: Record<string, MmIcon> = {
  helm_hood: { icon: 'bandana', tint: true },
  helm_barbute: { icon: 'bonnet', tint: true },
  helm_pointy: { icon: 'bandana', tint: true },
  helm_crested: { icon: 'tricorne', tint: true },
  helm_horned: { icon: 'tricorne_big', tint: true },
  helm_heavy: { icon: 'tricorne_big', tint: true },
  armor_leather: { icon: 'shirt', tint: true },
  armor_scale: { icon: 'shirt_striped', tint: true },
  armor_lamellar: { icon: 'vest', tint: true },
  armor_breast: { icon: 'coat', tint: true },
  armor_plate: { icon: 'captaincoat', tint: true },
  boots_boots: { icon: 'boots', tint: true },
  boots_greaves: { icon: 'boots', tint: true },
  boots_sabatons: { icon: 'boots', tint: true },
  amulet_pendant: { icon: 'tooth' },
  amulet_necklace: { icon: 'necklace' },
  amulet_key: { icon: 'key' },
};

// --- pièces dessinées ici (manquaient à MM) ---
const LEATHER = MAT.leather as Px[];
const GEMS: readonly Px[][] = [
  [0x5a1010, 0xa02020, 0xe04040, 0xff9a90],
  [0x10285a, 0x2050b0, 0x4a8cf0, 0xb0d8ff],
  [0x0e3a1c, 0x1e7a3a, 0x3ac060, 0xb0ffc0],
  [0x3a1050, 0x7030a0, 0xb060e0, 0xf0c0ff],
  [0x5a3a06, 0xb07a10, 0xf0c030, 0xfff0a0],
];

function drawGloves(pb: PB, ramp: readonly Px[], cuff: readonly Px[]): void {
  // gant gauche, doigts vers le haut, pouce à droite
  pb.rect(4, 7, 7, 6, ramp[2]);
  pb.vl(4, 7, 6, ramp[3]);
  pb.vl(10, 7, 6, ramp[1]);
  for (let i = 0; i < 4; i++) {
    const x = 4 + i * 2 - (i > 1 ? 1 : 0);
    const top = i === 1 || i === 2 ? 2 : 3;
    pb.rect(x, top, 2, 8 - top, ramp[i === 0 ? 3 : 2]);
    pb.set(x + 1, top, ramp[1]);
  }
  pb.line(11, 9, 13, 6, ramp[2], 1.4);
  pb.set(13, 6, ramp[3]);
  pb.rect(4, 12, 7, 3, cuff[2]);
  pb.hl(4, 12, 7, cuff[3]);
  pb.hl(4, 14, 7, cuff[1]);
}

function drawTarge(pb: PB, wood: readonly Px[], rim: readonly Px[]): void {
  pb.disc(8, 8, 6.5, rim[1]);
  pb.disc(8, 8, 5.6, wood[2]);
  pb.disc(7, 7, 3.5, wood[3]);
  for (let y = 3; y < 14; y += 3) pb.hl(3, y, 10, wood[1]);
  pb.disc(8, 8, 2, rim[2]);
  pb.disc(7.5, 7.5, 1, rim[4]);
  for (const [x, y] of [
    [8, 2],
    [14, 8],
    [8, 14],
    [2, 8],
  ])
    pb.set(x, y, rim[3]);
}

function drawMorion(pb: PB, m: readonly Px[], plume: Px | null): void {
  pb.ellipse(8, 11, 7.5, 2, m[1]);
  pb.hl(1, 11, 14, m[2]);
  pb.ellipse(8, 8, 4.5, 4, m[2]);
  pb.ellipse(7, 7, 2.5, 2.5, m[3]);
  pb.line(8, 3, 8, 10, m[4]);
  pb.set(8, 3, m[3]);
  pb.set(8, 2, m[2]);
  if (plume !== null) {
    pb.line(9, 3, 13, 1, plume, 1.4);
    pb.set(14, 1, plume);
  }
}

function drawSandal(pb: PB, sole: readonly Px[], strap: readonly Px[]): void {
  pb.rect(3, 11, 11, 2, sole[2]);
  pb.hl(3, 13, 11, sole[0]);
  pb.hl(4, 11, 9, sole[3]);
  pb.rect(4, 4, 4, 7, strap[2]);
  pb.vl(4, 4, 7, strap[3]);
  pb.line(7, 8, 12, 10, strap[2], 1.4);
  pb.line(4, 6, 9, 9, strap[1]);
}

function drawRing(pb: PB, band: readonly Px[], gem: readonly Px[] | null): void {
  // anneau vu de trois quarts : bord avant clair, bord arrière sombre, trou au centre
  pb.ellipse(8, 10, 5.5, 4.5, band[2]);
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 16; y++) {
      if (!pb.has(x, y)) continue;
      if (((x - 8) / 3.2) ** 2 + ((y - 10.4) / 2.4) ** 2 < 1) {
        pb.clear(x, y);
        continue;
      }
      if (y >= 12) pb.set(x, y, band[x < 8 ? 3 : 2]);
      else if (y <= 7) pb.set(x, y, band[1]);
    }
  pb.set(5, 13, band[4]);
  pb.set(6, 14, band[4]);
  if (gem) {
    // chaton serti sur le dessus
    pb.rect(6, 4, 5, 3, band[3]);
    pb.disc(8.5, 3.5, 2.2, gem[1]);
    pb.disc(8.1, 3.1, 1.4, gem[2]);
    pb.set(7, 2, gem[3]);
  } else {
    pb.rect(6, 5, 5, 2, band[3]);
    pb.set(7, 5, band[4]);
  }
}

/** Remplace une rampe de 4 couleurs par une autre, puis agrandit à l'échelle entière (pixels nets). */
function recolor(src: HTMLCanvasElement, from: readonly Px[], to: readonly Px[], scale: number): HTMLCanvasElement {
  const w = src.width, h = src.height;
  const g = src.getContext('2d')!;
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    const k = from.indexOf(c);
    if (k < 0) continue;
    d[i] = (to[k] >> 16) & 255;
    d[i + 1] = (to[k] >> 8) & 255;
    d[i + 2] = to[k] & 255;
  }
  const out = document.createElement('canvas');
  out.width = w * scale;
  out.height = h * scale;
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  const og = out.getContext('2d')!;
  og.imageSmoothingEnabled = false;
  og.drawImage(tmp, 0, 0, w * scale, h * scale);
  return out;
}

const ICON_CACHE = new Map<string, HTMLCanvasElement>();

/** Icône 16×16 (× scale), contour automatique ; `null` si la base n'a pas d'icône pixel. */
export function pixelItemIcon(input: PixelIconInput, scale = 1): HTMLCanvasElement | null {
  const r = input.rarity;
  const s = fnv(input.uniqueId ?? input.seed ?? input.baseId);
  const key = `${input.baseId}|${r}|${s}|${input.element ?? ''}|${scale}`;
  const hit = ICON_CACHE.get(key);
  if (hit) return hit;
  let cv: HTMLCanvasElement | null = null;
  const form = weaponForm(input);
  const pb = new PB(16, 16);
  const metal = (k: number) => MAT[pick(BLADE[r], s, k)] as Px[];
  if (form) {
    drawWeaponIcon(pb, form);
    pb.outline('auto');
    cv = pb.toCanvas(scale);
  } else if (MM_ICON[input.baseId]) {
    const m = MM_ICON[input.baseId];
    const tint = m.tint === true ? pick(CLOTH[r], s, 0) : m.tint;
    const from = RECOLOR[m.icon];
    if (from) {
      // icône figée : dessinée à l'échelle 1, étoffe d'origine remplacée par la teinte tirée, puis agrandie
      const src = iconCanvas(m.icon, from === 'black' && m.icon === 'boots' ? 'black' : undefined, 1);
      cv = recolor(src, CL[from], CL[tint ?? from] ?? CL[from], scale);
    } else cv = iconCanvas(m.icon, tint, scale);
  } else {
    const b = input.baseId;
    if (b.startsWith('gloves_')) {
      const ramp = b === 'gloves_wool' ? (MAT.leather as Px[]).map((c) => c) : b === 'gloves_leather' ? LEATHER : metal(0);
      drawGloves(pb, b === 'gloves_wool' ? [0x2a2420, 0x5a4a3a, 0x8a7a62, 0xb0a084, 0xd8ccb0] : ramp, b === 'gloves_mailed' ? metal(1) : LEATHER);
    } else if (b.startsWith('shield')) drawTarge(pb, MAT[pick(HILT[r].filter((h) => h !== 'brass' && h !== 'gold' && h !== 'silver').concat(['walnut']), s, 1)] as Px[], metal(0));
    else if (b === 'helm_visored') drawMorion(pb, metal(0), r >= Rarity.Rare ? pick([0xc03030, 0xf0ece0, 0x3050c0], s, 3) : null);
    else if (b === 'boots_sandal') drawSandal(pb, MAT.walnut as Px[], LEATHER);
    else if (b.startsWith('ring_')) {
      const band = MAT[r >= Rarity.Legendary ? 'gold' : b === 'ring_band' ? 'copper' : pick(['silver', 'gold', 'brass'], s, 0)] as Px[];
      drawRing(pb, band, b === 'ring_band' && r < Rarity.Rare ? null : pick(GEMS, s, 2));
    } else return null;
    pb.outline('auto');
    cv = pb.toCanvas(scale);
  }
  ICON_CACHE.set(key, cv);
  return cv;
}
