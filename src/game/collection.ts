/**
 * Collection (lot 5, D27) : pièces d'ensemble découvertes et apparence choisie du héros.
 * Une pièce compte dès qu'on la trouve, comme les reliques uniques du codex (scellée ou non).
 */
import type { Item } from '../loot/LootEngine';
import { SET_LIST, SETS, type SetId } from '../loot/sets';
import type { Profile } from './state';

/** Marque la pièce d'ensemble d'un objet comme découverte (bit = rang de sa catégorie dans l'ensemble). */
export function recordSetPiece(p: Profile, it: Pick<Item, 'setId' | 'category'>): boolean {
  if (!it.setId || !SETS[it.setId]) return false;
  const i = SETS[it.setId].pieces.indexOf(it.category);
  if (i < 0) return false;
  const was = p.codexSets[it.setId] ?? 0;
  p.codexSets[it.setId] = was | (1 << i);
  return !(was & (1 << i));
}

/** Pièces possédées aujourd'hui (inventaire et équipement) : rattrape les sauvegardes d'avant la collection. */
export function backfillSets(p: Profile): void {
  for (const it of [...p.inventory, ...Object.values(p.equipped)]) if (it) recordSetPiece(p, it);
}

export interface SetProgress {
  id: SetId;
  found: boolean[];
  count: number;
}

export function setCollection(p: Profile): SetProgress[] {
  return SET_LIST.map((s) => {
    const mask = p.codexSets[s.id] ?? 0;
    const found = s.pieces.map((_, i) => !!(mask & (1 << i)));
    return { id: s.id, found, count: found.filter(Boolean).length };
  });
}

export const SET_PIECES_TOTAL = SET_LIST.reduce((n, s) => n + s.pieces.length, 0);

// ---------------------------------------------------------------------------
// Apparence
// ---------------------------------------------------------------------------

export interface Appearance {
  skin: number;
  hair: number;
  hairStyle: string;
  beard: number;
}

export const APPEARANCE_DEFAULT: Appearance = { skin: 1, hair: 1, hairStyle: 'queue', beard: 1 };

/** Choix proposés (palettes et coiffures de Marée Morte). */
export const APPEARANCE_CHOICES = {
  skin: ['Pâle', 'Hâlée', 'Cuivrée', 'Ébène'],
  hair: ['Noir', 'Châtain', 'Roux', 'Blond', 'Gris', 'Bleu nuit', 'Vert d’algue'],
  hairStyle: [
    ['queue', 'Catogan'],
    ['court', 'Court'],
    ['long', 'Long'],
    ['hirsute', 'Hirsute'],
    ['chauve', 'Rasé'],
  ] as const,
  beard: ['Glabre', 'Barbe courte', 'Grande barbe'],
};

export function validAppearance(a: unknown): Appearance {
  const o = (a && typeof a === 'object' ? a : {}) as Partial<Appearance>;
  const int = (v: unknown, n: number, d: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n ? v : d);
  const styles = APPEARANCE_CHOICES.hairStyle.map((s) => s[0]) as readonly string[];
  return {
    skin: int(o.skin, APPEARANCE_CHOICES.skin.length, APPEARANCE_DEFAULT.skin),
    hair: int(o.hair, APPEARANCE_CHOICES.hair.length, APPEARANCE_DEFAULT.hair),
    hairStyle: typeof o.hairStyle === 'string' && styles.includes(o.hairStyle) ? o.hairStyle : APPEARANCE_DEFAULT.hairStyle,
    beard: int(o.beard, APPEARANCE_CHOICES.beard.length, APPEARANCE_DEFAULT.beard),
  };
}
