/**
 * Héros pirate (lot 2.2) : la feuille de personnage de Marée Morte (`humanSheet`) habillée par l'équipement porté.
 * Chapeau, haut, bottes et leurs couleurs viennent des objets (mêmes teintes que leurs icônes, `clothTint`) ;
 * l'arme tenue vient du même descriptif que son icône (`weaponForm` → `heldWeapon`).
 */
import type { Item } from '../../loot/LootEngine';
import { BASES_BY_ID, type Slot } from '../../loot/itemData';
import type { CharLook } from '../mm/client/render/sprites-chars.js';
import { heldWeapon } from '../mm/client/render/weapons.js';
import { clothTint, weaponForm } from './ItemPixelIcons';
import { Dir, frameRect, humanSheet } from './pixel';

const HAT: Record<string, string> = {
  helm_hood: 'bandana',
  helm_barbute: 'bonnet',
  helm_pointy: 'foulard',
  helm_crested: 'tricorne',
  helm_visored: 'morion',
  helm_horned: 'plume',
  helm_heavy: 'capitaine',
};
const TOP: Record<string, string> = {
  armor_leather: 'chemise',
  armor_scale: 'rayee',
  armor_lamellar: 'gilet',
  armor_breast: 'manteau',
  armor_plate: 'capitaine',
};

type Equipped = Partial<Record<Slot, Item | null>>;

const tintOf = (it: Item) => clothTint({ baseId: it.baseId, rarity: it.rarity, seed: it.id, uniqueId: it.uniqueId });

/** Traits choisis par le joueur (peau, cheveux, coiffure, barbe : lot 5, collection). */
export interface HeroTraits {
  skin: number;
  hair: number;
  hairStyle: string;
  beard: number;
}

/** Apparence du héros d'après son équipement (sans armure : chemise de toile ; sans chapeau : tête nue). */
export function heroLook(eq: Equipped, traits?: HeroTraits): CharLook {
  const t = traits ?? { skin: 1, hair: 1, hairStyle: 'queue', beard: 1 };
  const look: CharLook = { skin: t.skin, hair: t.hair, hairStyle: t.hairStyle, beard: t.beard, top: 'chemise', topCol: 'white', pants: 'brown', boots: 'black', seed: 7 };
  const helm = eq.helmet;
  if (helm && HAT[helm.baseId]) {
    look.hat = HAT[helm.baseId];
    look.hatCol = tintOf(helm);
  }
  const armor = eq.armor;
  if (armor && TOP[armor.baseId]) {
    look.top = TOP[armor.baseId];
    look.topCol = tintOf(armor);
  }
  const boots = eq.boots;
  if (boots) look.boots = boots.baseId === 'boots_sandal' ? 'brown' : tintOf(boots);
  return look;
}

/**
 * Le héros de face, arme tenue droite (pointe en haut, rotation exacte de 90° : pas de pixel déformé), sur un
 * canevas transparent à l'échelle entière `scale`. `frame` : image du cycle de marche (0 = repos).
 */
export function heroCanvas(eq: Equipped, scale: number, frame = 0, traits?: HeroTraits): HTMLCanvasElement {
  const sheet = humanSheet(heroLook(eq, traits));
  const f = ((frame % 4) + 4) % 4;
  const r = frameRect(sheet, Dir.Down, f);
  const meta = sheet.meta[Dir.Down]?.[f];
  const w = eq.weapon;
  const held = w ? heldWeapon(weaponForm({ baseId: w.baseId, rarity: w.rarity, seed: w.id, uniqueId: w.uniqueId, element: BASES_BY_ID[w.baseId]?.element }) ?? undefined) : null;
  // main droite tenue à l'écart du corps : l'arme ne cache pas la tenue
  const h0 = meta?.hand ?? [r.sw - 4, Math.round(r.sh * 0.6)];
  const hand: [number, number] = [Math.max(h0[0], r.sw - 2), h0[1]];
  // arme verticale : la poignée dans la main, la lame vers le haut ; marges pour qu'elle tienne dans le canevas
  const up = held ? held.cv.width - held.gx : 0; // longueur au-dessus de la main
  const down = held ? held.gx : 0; // pommeau sous la main
  const side = held ? held.cv.height : 0;
  const padT = Math.max(0, up - hand[1]) + 1;
  const padR = Math.max(0, hand[0] + side - r.sw) + 1;
  const padB = Math.max(0, hand[1] + down - r.sh);
  const W = r.sw + padR, H = r.sh + padT + padB;
  const cv = document.createElement('canvas');
  cv.width = W * scale;
  cv.height = H * scale;
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(sheet.cv, r.sx, r.sy, r.sw, r.sh, 0, padT * scale, r.sw * scale, r.sh * scale);
  if (held) {
    g.save();
    g.translate(hand[0] * scale, (padT + hand[1]) * scale);
    g.rotate(-Math.PI / 2);
    g.drawImage(held.cv, -held.gx * scale, -held.gy * scale, held.cv.width * scale, held.cv.height * scale);
    g.restore();
  }
  return cv;
}

/** Arme tenue par le héros (même descriptif que son icône), ou null à mains nues. */
export function heroWeapon(eq: Equipped): ReturnType<typeof heldWeapon> {
  const w = eq.weapon;
  return w ? heldWeapon(weaponForm({ baseId: w.baseId, rarity: w.rarity, seed: w.id, uniqueId: w.uniqueId, element: BASES_BY_ID[w.baseId]?.element }) ?? undefined) : null;
}
