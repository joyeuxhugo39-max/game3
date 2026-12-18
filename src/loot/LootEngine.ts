/**
 * LootEngine — génération procédurale déterministe des objets.
 *
 * `generateItem(spec)` est une fonction pure : pour une même spécification
 * (graine, rareté, niveau, source), elle produit toujours le même objet. Cela
 * permet :
 *  - de sauvegarder un objet de façon compacte et vérifiable ;
 *  - à l'hôte d'une partie multijoueur de régénérer un objet déclaré par un
 *    client et de vérifier qu'il n'a pas été falsifié.
 */
import {
  CHESTS,
  ChestId,
  MAX_ILVL,
  RARITIES,
  Rarity,
  UPGRADE,
} from '../config/gameConfig';
import { Rng, randomId } from '../core/rng';
import {
  AFFIXES,
  AffixDef,
  BASES_BY_ID,
  CATEGORIES,
  CURSES,
  Category,
  Element,
  ITEM_BASES,
  ItemBase,
  LORE_LINES,
  NAME_HEADS,
  NAME_TAILS,
  StatKey,
  TWO_HANDED,
  WEAPON_CATEGORIES,
  defenseAt,
  nameGroup,
  weaponDamageAt,
} from './itemData';
import { UNIQUES, UNIQUES_BY_ID, UniqueDef } from './uniques';
import { SET_CHANCE, setsFor, type SetId } from './sets';
import type { GemId } from './gems';

export interface Affix {
  key: StatKey;
  value: number;
}

export interface BaseStats {
  dmgMin?: number;
  dmgMax?: number;
  aps?: number;
  element?: Element;
  defense?: number;
  block?: number;
}

export type ItemSource = ChestId | 'starter' | 'dungeon' | 'coop' | 'forge';

export interface Item {
  /** Identifiant d'instance (unique par joueur). */
  id: string;
  /** Graine de génération. */
  seed: number;
  rarity: Rarity;
  ilvl: number;
  source: ItemSource;
  /** Acte d'origine (exclusivités de boss). */
  act: number;
  // --- dérivés de la génération (régénérables) ---
  baseId: string;
  category: Category;
  name: string;
  subtitle: string;
  uniqueId?: string;
  base: BaseStats;
  implicit: Affix | null;
  affixes: Affix[];
  curse?: Affix & { name: string };
  reqLevel: number;
  value: number;
  lore: string;
  // --- état mutable ---
  upgrade: number;
  locked: boolean;
  isNew: boolean;
  obtainedAt: number;
  /** Malédiction purifiée à la forge. */
  purified?: boolean;
  /** Version de génération (1 : objets d'avant le lot 2.3). */
  gv: number;
  /** Pièce d'ensemble (génération 2+). */
  setId?: SetId;
  /** Arme évolutive : ennemis vaincus en la portant. */
  kills: number;
  /** Gemmes serties (lot 2.4). */
  gems: GemId[];
  /** Objet scellé : affixes cachés jusqu'à l'identification (Épique et au-delà, lot 2.4). */
  sealed?: boolean;
}

export interface ItemSpec {
  seed: number;
  rarity: Rarity;
  ilvl: number;
  source: ItemSource;
  act: number;
  /** Forcer une catégorie (objet de départ, tests). */
  category?: Category;
  baseId?: string;
  uniqueId?: string;
  /** Version de génération ; absente = 1 (objets d'avant le lot 2.3). */
  gv?: number;
}

/**
 * Version de génération des nouveaux objets. 2 (lot 2.3) : affixe « Chance de trouvaille » et pièces d'ensemble,
 * tirés après tout le reste pour que les objets de version 1 se régénèrent à l'identique.
 */
export const GEN_VERSION = 2;

const round = (v: number, decimals: number) => {
  const k = Math.pow(10, decimals);
  return Math.round(v * k) / k;
};

function pickWeighted<T>(rng: Rng, items: readonly T[], weight: (t: T) => number): T {
  let total = 0;
  for (const it of items) total += weight(it);
  let r = rng.next() * total;
  for (const it of items) {
    r -= weight(it);
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

function pickCategory(rng: Rng): Category {
  const cats = Object.values(CATEGORIES);
  return pickWeighted(rng, cats, (c) => c.weight).id;
}

function pickBase(rng: Rng, category: Category, ilvl: number): ItemBase {
  const eligible = ITEM_BASES.filter((b) => b.category === category && b.minIlvl <= ilvl);
  const list = eligible.length ? eligible : ITEM_BASES.filter((b) => b.category === category);
  // Favorise légèrement les bases les plus récentes débloquées.
  return pickWeighted(rng, list, (b) => 1 + b.minIlvl / 20);
}

export function eligibleUniques(rarity: Rarity, ilvl: number, source: ItemSource, act: number): UniqueDef[] {
  return UNIQUES.filter((u) => {
    if (u.rarity !== rarity) return false;
    if (u.minIlvl > ilvl) return false;
    if (u.bossAct !== undefined) return source === 'boss' && u.bossAct === act;
    return true;
  });
}

function pickUnique(rng: Rng, rarity: Rarity, ilvl: number, source: ItemSource, act: number): UniqueDef {
  const pool = eligibleUniques(rarity, ilvl, source, act);
  const bossPool = pool.filter((u) => u.bossAct !== undefined);
  // Coffre de boss : 50 % de chances que le légendaire soit l'exclusivité du boss.
  if (bossPool.length && rng.chance(0.5)) return rng.pick(bossPool);
  const normal = pool.filter((u) => u.bossAct === undefined);
  const list = normal.length ? normal : UNIQUES.filter((u) => u.rarity === rarity && u.bossAct === undefined);
  return rng.pick(list);
}

function rollAffixValue(def: AffixDef, ilvl: number, quality: number, mult = 1): number {
  const v = def.max(ilvl) * quality * mult;
  return Math.max(def.decimals > 0 ? 0.1 : 1, round(v, def.decimals));
}

function buildBaseStats(base: ItemBase, ilvl: number, rarity: Rarity, rng: Rng): BaseStats {
  const rm = RARITIES[rarity].baseMult;
  if (WEAPON_CATEGORIES.includes(base.category)) {
    const avg = weaponDamageAt(ilvl) * base.mult * rm * rng.range(0.94, 1.06);
    const spread = base.spread ?? 0.25;
    return {
      dmgMin: Math.max(1, Math.round(avg * (1 - spread))),
      dmgMax: Math.max(2, Math.round(avg * (1 + spread))),
      aps: base.aps ?? 1,
      element: base.element ?? 'physical',
    };
  }
  if (base.category === 'ring' || base.category === 'amulet') return {};
  const def = Math.round(defenseAt(ilvl) * base.mult * rm * rng.range(0.92, 1.08));
  const stats: BaseStats = { defense: def };
  if (base.block) stats.block = base.block;
  return stats;
}

function genericName(rng: Rng, base: ItemBase, rarity: Rarity, affixes: Affix[]): { name: string; subtitle: string } {
  if (rarity === Rarity.Common) return { name: base.name, subtitle: CATEGORIES[base.category].name };
  if (rarity === Rarity.Uncommon) {
    const main = affixes[0];
    const suffix = main ? AFFIXES[main.key].suffix : '';
    return { name: suffix ? `${base.name} ${suffix}` : base.name, subtitle: CATEGORIES[base.category].name };
  }
  const group = nameGroup(base.category);
  const head = rng.pick(NAME_HEADS[group]);
  const tail = rng.pick(NAME_TAILS);
  return { name: `${head} ${tail}`, subtitle: base.name };
}

/** Génère un objet de façon déterministe à partir de sa spécification. */
export function generateItem(spec: ItemSpec): Item {
  const rng = new Rng(spec.seed ^ 0x5bd1e995);
  const rarity = spec.rarity;
  const gv = spec.gv ?? 1;
  const ilvl = Math.max(1, Math.min(MAX_ILVL, Math.round(spec.ilvl)));
  const rdef = RARITIES[rarity];

  let unique: UniqueDef | undefined;
  if (spec.uniqueId) unique = UNIQUES_BY_ID[spec.uniqueId];
  else if (rarity >= Rarity.Legendary) unique = pickUnique(rng, rarity, ilvl, spec.source, spec.act);

  let base: ItemBase;
  if (unique) base = BASES_BY_ID[unique.baseId];
  else if (spec.baseId && BASES_BY_ID[spec.baseId]) base = BASES_BY_ID[spec.baseId];
  else base = pickBase(rng, spec.category ?? pickCategory(rng), ilvl);

  const baseStats = buildBaseStats(base, ilvl, rarity, rng);
  const implicit: Affix | null = base.implicit
    ? { key: base.implicit.key, value: round(base.implicit.value(ilvl), AFFIXES[base.implicit.key].decimals) }
    : null;

  const affixes: Affix[] = [];
  if (unique) {
    for (const a of unique.affixes) {
      const def = AFFIXES[a.key];
      affixes.push({ key: a.key, value: rollAffixValue(def, ilvl, rng.range(0.9, 1.0), a.mult) });
    }
  } else {
    const count = rng.int(rdef.affixes[0], rdef.affixes[1]);
    const pool = Object.values(AFFIXES).filter(
      (a) => a.categories.includes(base.category) && (a.minIlvl ?? 0) <= ilvl && a.key !== implicit?.key && (a.since ?? 1) <= gv,
    );
    const used = new Set<StatKey>();
    for (let i = 0; i < count && pool.length > used.size; i++) {
      const choices = pool.filter((a) => !used.has(a.key));
      const def = pickWeighted(rng, choices, (a) => a.weight);
      used.add(def.key);
      const q = rng.range(rdef.rollQuality[0], rdef.rollQuality[1]);
      affixes.push({ key: def.key, value: rollAffixValue(def, ilvl, q) });
    }
  }

  let curse: Item['curse'];
  if (CHESTS[spec.source as ChestId]?.cursed) {
    const c = rng.pick(CURSES);
    curse = { key: c.key, value: c.value(ilvl), name: c.name };
  }

  const naming = unique
    ? { name: unique.name, subtitle: `${base.name} — ${rdef.name}` }
    : genericName(rng, base, rarity, affixes);
  const lore = unique ? unique.lore : rng.pick(LORE_LINES[nameGroup(base.category)]);
  const value = Math.round(4 * (1 + ilvl * 0.18) * rdef.valueMult * (1 + affixes.length * 0.1));
  // pièce d'ensemble : tirée en dernier (génération 2+), jamais un unique
  let setId: SetId | undefined;
  if (gv >= 2 && !unique && rarity >= Rarity.Uncommon && rarity <= Rarity.Epic) {
    const sets = setsFor(base.category);
    if (sets.length && rng.next() < SET_CHANCE) setId = rng.pick(sets).id;
  }

  return {
    id: '',
    seed: spec.seed >>> 0,
    rarity,
    ilvl,
    source: spec.source,
    act: spec.act,
    baseId: base.id,
    category: base.category,
    name: naming.name,
    subtitle: naming.subtitle,
    uniqueId: unique?.id,
    base: baseStats,
    implicit,
    affixes,
    curse,
    reqLevel: Math.max(1, Math.floor(ilvl * 0.85)),
    value,
    lore,
    upgrade: 0,
    locked: false,
    isNew: true,
    obtainedAt: 0,
    gv,
    setId,
    kills: 0,
    gems: [],
  };
}

/** Rareté à partir de laquelle un objet de coffre ou de donjon arrive scellé (D21). */
export const SEAL_FROM = Rarity.Epic;

/** Scelle un objet trouvé (coffre, donjon) s'il est Épique ou au-delà. */
export function sealFound(item: Item): Item {
  if (item.rarity >= SEAL_FROM) item.sealed = true;
  return item;
}

/** Crée une instance d'objet (identifiant unique) à partir d'une spécification. */
export function createItem(spec: ItemSpec, now = Date.now()): Item {
  const item = generateItem({ ...spec, gv: spec.gv ?? GEN_VERSION });
  item.id = randomId(14);
  item.obtainedAt = now;
  return item;
}

/** Spécification minimale permettant de régénérer un objet. */
export function specOf(item: Item): ItemSpec {
  return {
    seed: item.seed,
    rarity: item.rarity,
    ilvl: item.ilvl,
    source: item.source,
    act: item.act,
    baseId: item.source === 'starter' ? item.baseId : undefined,
    category: item.source === 'starter' ? item.category : undefined,
    uniqueId: item.source === 'starter' ? item.uniqueId : undefined,
    gv: item.gv,
  };
}

/**
 * Vérifie qu'un objet correspond exactement à sa génération (anti-falsification).
 * Renvoie la liste des écarts (vide si valide).
 */
export function verifyItem(item: Item): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(item.rarity) || item.rarity < 0 || item.rarity > 5) return ['rareté invalide'];
  if (!Number.isFinite(item.ilvl) || item.ilvl < 1 || item.ilvl > MAX_ILVL) return ['niveau invalide'];
  if (!Number.isInteger(item.upgrade) || item.upgrade < 0 || item.upgrade > UPGRADE.maxLevel) errors.push('amélioration invalide');
  const ref = generateItem(specOf(item));
  if (ref.baseId !== item.baseId) errors.push('base');
  if (ref.uniqueId !== item.uniqueId) errors.push('unique');
  if (JSON.stringify(ref.base) !== JSON.stringify(item.base)) errors.push('stats de base');
  if (JSON.stringify(ref.affixes) !== JSON.stringify(item.affixes)) errors.push('affixes');
  if (JSON.stringify(ref.implicit) !== JSON.stringify(item.implicit)) errors.push('implicite');
  if ((ref.curse?.key ?? null) !== (item.curse?.key ?? null)) errors.push('malédiction');
  return errors;
}

// ---------------------------------------------------------------------------
// Valeurs effectives (avec amélioration)
// ---------------------------------------------------------------------------

export function baseUpgradeMult(item: Pick<Item, 'upgrade'>): number {
  return 1 + UPGRADE.baseGainPerLevel * item.upgrade;
}

export function affixUpgradeMult(item: Pick<Item, 'upgrade'>): number {
  return 1 + UPGRADE.affixGainPerLevel * item.upgrade;
}

export function effectiveBase(item: Item): BaseStats {
  const m = baseUpgradeMult(item);
  const b = item.base;
  return {
    dmgMin: b.dmgMin !== undefined ? Math.round(b.dmgMin * m) : undefined,
    dmgMax: b.dmgMax !== undefined ? Math.round(b.dmgMax * m) : undefined,
    aps: b.aps,
    element: b.element,
    defense: b.defense !== undefined ? Math.round(b.defense * m) : undefined,
    block: b.block,
  };
}

export function effectiveAffixValue(item: Item, a: Affix): number {
  const def = AFFIXES[a.key];
  return round(a.value * affixUpgradeMult(item), def.decimals);
}

/** Toutes les contributions statistiques de l'objet (implicite + affixes + malédiction active). */
export function itemStatContributions(item: Item): Affix[] {
  const out: Affix[] = [];
  if (item.implicit) out.push({ key: item.implicit.key, value: effectiveAffixValue(item, item.implicit) });
  for (const a of item.affixes) out.push({ key: a.key, value: effectiveAffixValue(item, a) });
  if (item.curse && !item.purified) out.push({ key: item.curse.key, value: item.curse.value });
  return out;
}

export function formatAffix(a: Affix): string {
  const def = AFFIXES[a.key];
  const abs = Math.abs(a.value);
  const v = def.decimals > 0 ? abs.toFixed(def.decimals).replace('.', ',') : String(Math.round(abs));
  let label = def.label.replace('{v}', v);
  if (a.value < 0) label = label.replace(/^\+/, '−');
  return label;
}

export function isTwoHanded(item: Item): boolean {
  return TWO_HANDED.includes(item.category);
}

export function isWeapon(item: Item): boolean {
  return WEAPON_CATEGORIES.includes(item.category);
}

export function uniqueOf(item: Item): UniqueDef | undefined {
  return item.uniqueId ? UNIQUES_BY_ID[item.uniqueId] : undefined;
}

export const ELEMENT_NAMES: Record<Element, string> = {
  physical: 'physiques',
  fire: 'de feu',
  frost: 'de givre',
  poison: 'de poison',
  void: 'd’ombre',
};
