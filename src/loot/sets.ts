/**
 * Ensembles d'objets (lot 2.3). Une pièce d'ensemble est un objet Inhabituel à Épique (jamais un unique) tiré
 * avec la génération 2 (`gv`) : 12 % de chance quand sa catégorie appartient à un ensemble. Bonus à 2 et 4 pièces
 * différentes portées (deux bagues du même ensemble comptent pour une pièce « bague »).
 */
import type { Category, StatKey } from './itemData';

export type SetId = 'morgane' | 'kraken' | 'contrebandier' | 'bokor';

export interface SetDef {
  id: SetId;
  name: string;
  /** Catégories qui peuvent appartenir à l'ensemble (une pièce par catégorie). */
  pieces: readonly Category[];
  /** Bonus cumulés : 2 pièces, puis 4 pièces. */
  bonus2: Partial<Record<StatKey, number>>;
  bonus4: Partial<Record<StatKey, number>>;
  text2: string;
  text4: string;
}

export const SET_CHANCE = 0.12;

export const SETS: Record<SetId, SetDef> = {
  morgane: {
    id: 'morgane',
    name: 'Atours de la capitaine Morgane',
    pieces: ['helmet', 'armor', 'gloves', 'boots'],
    bonus2: { critDmg: 20 },
    bonus4: { critChance: 5, physPct: 15 },
    text2: '+20 % Dégâts critiques',
    text4: '+5 % Chance critique, +15 % Dégâts physiques',
  },
  kraken: {
    id: 'kraken',
    name: 'Écailles du Kraken',
    pieces: ['armor', 'shield', 'boots', 'amulet'],
    bonus2: { hpPct: 10 },
    bonus4: { thorns: 40, defPct: 20 },
    text2: '+10 % Points de vie',
    text4: 'Renvoie 40 dégâts aux attaquants, +20 % Défense',
  },
  contrebandier: {
    id: 'contrebandier',
    name: 'Butin du Contrebandier',
    pieces: ['helmet', 'ring', 'amulet', 'boots'],
    bonus2: { goldFind: 25 },
    bonus4: { findChance: 15 },
    text2: '+25 % Or trouvé',
    text4: '+15 % Chance de trouvaille',
  },
  bokor: {
    id: 'bokor',
    name: 'Reliques du Bokor',
    pieces: ['staff', 'gloves', 'ring', 'amulet'],
    bonus2: { elePct: 15 },
    bonus4: { elePct: 25, cdr: 10 },
    text2: '+15 % Dégâts élémentaires',
    text4: '+25 % Dégâts élémentaires, −10 % Temps de recharge',
  },
};

export const SET_LIST: readonly SetDef[] = Object.values(SETS);

/** Ensembles auxquels une catégorie peut appartenir. */
export function setsFor(category: Category): SetDef[] {
  return SET_LIST.filter((s) => s.pieces.includes(category));
}

/** Pièces distinctes portées par ensemble (une par catégorie). */
export function setCounts(items: readonly ({ setId?: SetId; category: Category } | null | undefined)[]): Map<SetId, number> {
  const seen = new Map<SetId, Set<Category>>();
  for (const it of items) {
    if (!it?.setId) continue;
    if (!seen.has(it.setId)) seen.set(it.setId, new Set());
    seen.get(it.setId)!.add(it.category);
  }
  return new Map([...seen].map(([k, v]) => [k, v.size]));
}

/** Bonus d'ensemble actifs (somme des paliers atteints). */
export function setBonuses(counts: Map<SetId, number>): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  const add = (b: Partial<Record<StatKey, number>>) => {
    for (const [k, v] of Object.entries(b) as [StatKey, number][]) out[k] = (out[k] ?? 0) + v;
  };
  for (const [id, n] of counts) {
    if (n >= 2) add(SETS[id].bonus2);
    if (n >= 4) add(SETS[id].bonus4);
  }
  return out;
}
