/**
 * Gemmes à sertir (lot 2.4, D21). Une gemme se taille à la forge (prix fixe, aucun hasard) et se sertit dans une
 * châsse d'objet. Le nombre de châsses dépend de la rareté. Retirer une gemme la rend contre des doublons ; recycler
 * ou vendre un objet serti rend ses gemmes.
 */
import { Rarity } from '../config/gameConfig';
import type { CurrencyId } from '../config/gameConfig';
import type { StatKey } from './itemData';

export type GemId = 'rubis' | 'saphir' | 'emeraude' | 'amethyste' | 'ambre';

export interface GemDef {
  id: GemId;
  name: string;
  stat: StatKey;
  value: number;
  text: string;
  color: string;
}

export const GEMS: Record<GemId, GemDef> = {
  rubis: { id: 'rubis', name: 'Rubis du corsaire', stat: 'physPct', value: 8, text: '+8 % Dégâts physiques', color: '#e0505a' },
  saphir: { id: 'saphir', name: 'Saphir des abysses', stat: 'hpPct', value: 6, text: '+6 % Points de vie', color: '#4f8cf0' },
  emeraude: { id: 'emeraude', name: 'Émeraude de la mangrove', stat: 'critChance', value: 3, text: '+3 % Chance critique', color: '#46c46e' },
  amethyste: { id: 'amethyste', name: 'Améthyste du bokor', stat: 'elePct', value: 8, text: '+8 % Dégâts élémentaires', color: '#a66ee8' },
  ambre: { id: 'ambre', name: 'Ambre de contrebande', stat: 'goldFind', value: 10, text: '+10 % Doublons trouvés', color: '#e8a640' },
};

export const GEM_ORDER: readonly GemId[] = ['rubis', 'saphir', 'emeraude', 'amethyste', 'ambre'];

export const isGemId = (x: unknown): x is GemId => typeof x === 'string' && x in GEMS;

/** Châsses par rareté : aucune en Commun et Inhabituel, 1 en Rare et Épique, 2 en Légendaire et Mythique. */
export const SOCKETS: Record<Rarity, number> = {
  [Rarity.Common]: 0,
  [Rarity.Uncommon]: 0,
  [Rarity.Rare]: 1,
  [Rarity.Epic]: 1,
  [Rarity.Legendary]: 2,
  [Rarity.Mythic]: 2,
};

export const socketCount = (it: { rarity: Rarity }): number => SOCKETS[it.rarity];

/** Taille d'une gemme : prix fixe. */
export const GEM_CUT_COST: { gold: number; mats: Partial<Record<CurrencyId, number>> } = { gold: 120, mats: { essence: 3 } };
/** Retrait d'une gemme sertie (elle revient intacte). */
export const GEM_UNSOCKET_GOLD = 60;

/** Bonus des gemmes serties sur une liste d'objets. */
export function gemBonuses(items: Iterable<{ gems?: readonly GemId[] } | undefined>): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  for (const it of items) {
    for (const g of it?.gems ?? []) {
      const d = GEMS[g];
      out[d.stat] = (out[d.stat] ?? 0) + d.value;
    }
  }
  return out;
}
