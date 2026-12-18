/**
 * RaritySystem — normalisation exacte des poids et tirage de rareté.
 *
 * Les poids (pourcentages cibles, éventuellement de total ≠ 100) sont
 * convertis en entiers à la précision 1e-4 % puis tirés par un entier uniforme
 * sans biais (rejet). La distribution obtenue est exactement :
 *   P(rareté i) = poids_i / Σ poids
 * Exemple table de base : 75 / 100,01 = 74,9925 % ; 0,01 / 100,01 = 0,009999 %.
 */
import { PITY, RARITIES, Rarity, RARITY_COUNT } from '../config/gameConfig';
import { secureU32, uniformBelow } from '../core/rng';

/** Précision de conversion : 1 unité = 0,0001 %. */
const SCALE = 10000;

export interface RarityTable {
  /** Poids entiers (unité 1e-4 %). */
  readonly units: readonly number[];
  readonly total: number;
  /** Probabilités normalisées (somme exacte = 1). */
  readonly probabilities: readonly number[];
}

const cache = new WeakMap<readonly number[], RarityTable>();

export function buildRarityTable(weights: readonly number[]): RarityTable {
  const hit = cache.get(weights);
  if (hit) return hit;
  if (weights.length !== RARITY_COUNT) throw new Error(`Table de rareté invalide (${weights.length} entrées)`);
  const units = weights.map((w) => {
    if (!(w >= 0) || !Number.isFinite(w)) throw new Error(`Poids invalide : ${w}`);
    const u = Math.round(w * SCALE);
    if (Math.abs(u - w * SCALE) > 1e-6 * SCALE) {
      console.warn(`[RaritySystem] poids ${w} arrondi à ${u / SCALE}`);
    }
    return u;
  });
  const total = units.reduce((a, b) => a + b, 0);
  if (total <= 0) throw new Error('Table de rareté vide');
  const table: RarityTable = { units, total, probabilities: units.map((u) => u / total) };
  cache.set(weights, table);
  return table;
}

const findCache = new WeakMap<readonly number[], Map<number, readonly number[]>>();

/**
 * Chance de trouvaille (lot 2.3, D6) : poids Rare et au-delà multipliés par (1 + f/100), `f` entier en %,
 * arrondis à l'unité de la table (exacts : aucun avertissement d'arrondi). Même tableau renvoyé pour la même
 * entrée : la table normalisée affichée et celle du tirage sont la même (cache par identité).
 */
export function weightsWithFind(weights: readonly number[], findPct: number): readonly number[] {
  const f = Math.max(0, Math.round(findPct));
  if (f === 0) return weights;
  let m = findCache.get(weights);
  if (!m) findCache.set(weights, (m = new Map()));
  let w = m.get(f);
  if (!w) {
    w = weights.map((x, r) => (r >= Rarity.Rare ? Math.round(x * (1 + f / 100) * SCALE) / SCALE : x));
    m.set(f, w);
  }
  return w;
}

/** Tire une rareté à partir d'une source u32 (crypto par défaut). */
export function rollRarity(weights: readonly number[], u32: () => number = secureU32): Rarity {
  const table = buildRarityTable(weights);
  let r = uniformBelow(table.total, u32);
  for (let i = 0; i < table.units.length; i++) {
    if (r < table.units[i]) return i as Rarity;
    r -= table.units[i];
  }
  // Inatteignable : la somme des unités = total.
  return Rarity.Common;
}

export interface PityState {
  enabled: boolean;
  /** Ouvertures consécutives sans Rare ou mieux. */
  counter: number;
}

export interface PityResult {
  rarity: Rarity;
  /** La protection a promu le tirage. */
  promoted: boolean;
  rolled: Rarity;
}

/**
 * Applique la Protection du Destin (si activée) à un tirage déjà effectué.
 * Le tirage lui-même reste indépendant ; seule une promotion documentée peut
 * intervenir, et jamais au-delà de Rare.
 */
export function applyPity(rolled: Rarity, pity: PityState): PityResult {
  if (!pity.enabled) {
    pity.counter = rolled >= PITY.promoteTo ? 0 : pity.counter + 1;
    return { rarity: rolled, promoted: false, rolled };
  }
  if (rolled >= PITY.promoteTo) {
    pity.counter = 0;
    return { rarity: rolled, promoted: false, rolled };
  }
  if (pity.counter + 1 >= PITY.threshold) {
    pity.counter = 0;
    return { rarity: PITY.promoteTo, promoted: true, rolled };
  }
  pity.counter += 1;
  return { rarity: rolled, promoted: false, rolled };
}

/** Probabilité d'obtenir au moins un objet de rareté ≥ r en n tirages indépendants. */
export function chanceAtLeastOne(weights: readonly number[], minRarity: Rarity, n: number): number {
  const p = buildRarityTable(weights).probabilities.slice(minRarity).reduce((a, b) => a + b, 0);
  return 1 - Math.pow(1 - p, n);
}

export function formatPercent(p: number): string {
  const pct = p * 100;
  if (pct === 0) return '0 %';
  if (pct >= 10) return pct.toFixed(2).replace('.', ',') + ' %';
  if (pct >= 1) return pct.toFixed(3).replace('.', ',') + ' %';
  if (pct >= 0.1) return pct.toFixed(3).replace('.', ',') + ' %';
  return pct.toFixed(4).replace('.', ',') + ' %';
}

export function rarityDef(r: Rarity) {
  return RARITIES[r];
}
