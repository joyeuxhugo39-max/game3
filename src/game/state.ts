/**
 * Profil du joueur : tout ce qui est sauvegardé. Les objets sont stockés sous
 * forme compacte (spécification + état mutable) et régénérés au chargement :
 * la sauvegarde ne contient jamais de statistiques modifiables à la main.
 */
import { ACTS, CHEST_ORDER, ChestId, CurrencyId, Rarity } from '../config/gameConfig';
import { randomId, secureSeed } from '../core/rng';
import type { Item, ItemSource } from '../loot/LootEngine';
import { createItem, generateItem } from '../loot/LootEngine';
import type { Category, Slot } from '../loot/itemData';
import type { PityState } from '../loot/RaritySystem';
import { GEM_ORDER, isGemId, socketCount, type GemId } from '../loot/gems';
import { SETS } from '../loot/sets';
import { APPEARANCE_DEFAULT, backfillSets, validAppearance, type Appearance } from './collection';

export const SAVE_VERSION = 1;

export type FeatureId =
  | 'inventory'
  | 'character'
  | 'objectives'
  | 'salvage'
  | 'codex'
  | 'forge'
  | 'chests'
  | 'dungeon'
  | 'achievements';

export interface Settings {
  master: number;
  sfx: number;
  music: number;
  muted: boolean;
  quality: 'high' | 'medium' | 'low';
  /** Réduit les secousses d'écran et flashs (accessibilité). */
  reduceShake: boolean;
  /** Accélère les ouvertures Commun / Inhabituel déjà découvertes. */
  quickOpen: boolean;
  /** Protection du Destin activée (documentée dans le panneau des taux). */
  pity: boolean;
  /** Recyclage automatique des nouveaux objets jusqu'à cette rareté (−1 : désactivé) ; jamais les uniques. */
  autoSalvage: number;
  /** Combats à vitesse ×2 (D15, lot 5.4). */
  fastCombat: boolean;
  /** Compteur d'images par seconde (lot 5.4). */
  showFps: boolean;
}

export interface LifetimeStats {
  opened: number;
  openedBy: Record<ChestId, number>;
  byRarity: number[];
  best: number;
  sold: number;
  salvaged: number;
  upgrades: number;
  upgradeFails: number;
  kills: number;
  elites: number;
  bosses: number;
  dungeons: number;
  deaths: number;
  goldEarned: number;
  coopRuns: number;
  /** Objets scellés identifiés (les premiers sont offerts par Isa, U20). */
  identified: number;
}

export interface Profile {
  version: number;
  playerId: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  level: number;
  xp: number;
  currencies: Record<CurrencyId, number>;
  inventory: Item[];
  equipped: Partial<Record<Slot, Item>>;
  invSlots: number;
  invExpansions: number;
  pity: Record<ChestId, PityState>;
  stats: LifetimeStats;
  /** Codex : rareté max obtenue par base (bitmask des raretés). */
  codexBases: Record<string, number>;
  /** Codex : nombre d'exemplaires obtenus par objet unique. */
  codexUniques: Record<string, number>;
  /** Raretés dont l'animation complète a déjà été vue (autorise l'accélération). */
  seenRarity: boolean[];
  unlocks: Partial<Record<FeatureId, boolean>>;
  /** Plus haut acte débloqué (1–4). */
  act: number;
  /** Acte actuellement sélectionné pour les coffres et donjons. */
  currentAct: number;
  bossesDefeated: string[];
  /** Coffres de boss gagnés et pas encore ouverts (acte d'origine). */
  bossChests: number[];
  /** Conseils de tutoriel déjà affichés. */
  tips: string[];
  /** Profondeur max atteinte par acte (donjons). */
  dungeonBest: Record<number, number>;
  /** Record des profondeurs sans fin par acte : étages franchis (lot 4.2). */
  endlessBest: Record<number, number>;
  objectivesClaimed: string[];
  achievements: Record<string, number>;
  settings: Settings;
  /** Gemmes taillées, pas encore serties (lot 2.4). */
  gems: Record<GemId, number>;
  /** Bestiaire (lot 3) : ennemis vaincus par identifiant. */
  bestiary: Record<string, number>;
  /** Ennemis dont la faiblesse est connue (révélée en combat). */
  weakKnown: string[];
  /** Fragments de clé (élites) : 3 → une Clé rouillée. */
  keyShards: number;
  /** Défis de la semaine (lot 5.2, D25) : semaine en cours, défis tirés, compteurs de départ, défis réclamés. */
  weekly: WeeklyState;
  /** Collection (lot 5, D27) : pièces d'ensemble découvertes, bit = rang de la catégorie dans l'ensemble. */
  codexSets: Record<string, number>;
  /** Apparence choisie du héros (peau, cheveux, coiffure, barbe). */
  appearance: Appearance;
}

export interface WeeklyState {
  /** Semaine ISO (UTC) des défis en cours, « 2026-W51 » ; vide : pas encore tirés. */
  key: string;
  ids: string[];
  /** Valeur de chaque compteur au début de la semaine. */
  base: Record<string, number>;
  claimed: string[];
}

/** Forme sauvegardée d'un objet. */
export interface SavedItem {
  i: string;
  s: number;
  r: Rarity;
  l: number;
  src: ItemSource;
  a: number;
  b?: string;
  c?: Category;
  u?: string;
  up: number;
  lk?: 1;
  n?: 1;
  t: number;
  p?: 1;
  /** Version de génération (absente : 1). */
  g?: number;
  /** Ennemis vaincus (arme évolutive). */
  k?: number;
  /** Gemmes serties. */
  gm?: GemId[];
  /** Scellé. */
  sl?: 1;
}

export function packItem(it: Item): SavedItem {
  const o: SavedItem = { i: it.id, s: it.seed, r: it.rarity, l: it.ilvl, src: it.source, a: it.act, up: it.upgrade, t: it.obtainedAt };
  if (it.source === 'starter') {
    o.b = it.baseId;
    o.c = it.category;
    if (it.uniqueId) o.u = it.uniqueId;
  }
  // Transmutation : seule la catégorie est imposée (la base est tirée de la graine, comme à la création).
  if (it.source === 'forge') o.c = it.category;
  if (it.locked) o.lk = 1;
  if (it.isNew) o.n = 1;
  if (it.purified) o.p = 1;
  if (it.gv > 1) o.g = it.gv;
  if (it.kills > 0) o.k = it.kills;
  if (it.gems.length) o.gm = [...it.gems];
  if (it.sealed) o.sl = 1;
  return o;
}

export function unpackItem(s: SavedItem): Item {
  const it = generateItem({ seed: s.s, rarity: s.r, ilvl: s.l, source: s.src, act: s.a, baseId: s.b, category: s.c, uniqueId: s.u, gv: s.g });
  it.id = s.i;
  it.kills = Math.max(0, Math.floor(s.k ?? 0));
  it.upgrade = s.up | 0;
  it.locked = !!s.lk;
  it.isNew = !!s.n;
  it.obtainedAt = s.t;
  if (s.p) it.purified = true;
  if (Array.isArray(s.gm)) it.gems = s.gm.filter(isGemId).slice(0, socketCount(it));
  if (s.sl) it.sealed = true;
  return it;
}

export function defaultSettings(): Settings {
  return { master: 0.8, sfx: 0.9, music: 0.55, muted: false, quality: 'high', reduceShake: false, quickOpen: true, pity: true, autoSalvage: -1, fastCombat: false, showFps: false };
}

function emptyStats(): LifetimeStats {
  return {
    opened: 0,
    openedBy: Object.fromEntries(CHEST_ORDER.map((c) => [c, 0])) as Record<ChestId, number>,
    byRarity: [0, 0, 0, 0, 0, 0],
    best: -1,
    identified: 0,
    sold: 0,
    salvaged: 0,
    upgrades: 0,
    upgradeFails: 0,
    kills: 0,
    elites: 0,
    bosses: 0,
    dungeons: 0,
    deaths: 0,
    goldEarned: 0,
    coopRuns: 0,
  };
}

/** Équipement de départ : modeste mais complet pour les premiers combats. */
function starterItem(baseId: string, category: Category): Item {
  return createItem({ seed: secureSeed(), rarity: Rarity.Common, ilvl: 1, source: 'starter', act: 1, baseId, category });
}

export function newProfile(now = Date.now()): Profile {
  const weapon = starterItem('sword_short', 'sword');
  const armor = starterItem('armor_leather', 'armor');
  for (const it of [weapon, armor]) it.isNew = false;
  return {
    version: SAVE_VERSION,
    playerId: randomId(16),
    name: 'Pilleur',
    createdAt: now,
    updatedAt: now,
    level: 1,
    xp: 0,
    currencies: { gold: 0, iron: 0, essence: 0, ember: 0, voidshard: 0, shadowKey: 0, cursedSigil: 0, legendSeal: 0 },
    inventory: [],
    equipped: { weapon, armor },
    invSlots: 36,
    invExpansions: 0,
    pity: Object.fromEntries(CHEST_ORDER.map((c) => [c, { enabled: true, counter: 0 }])) as Record<ChestId, PityState>,
    stats: emptyStats(),
    codexBases: {},
    codexUniques: {},
    seenRarity: [false, false, false, false, false, false],
    unlocks: { inventory: true, character: true },
    act: 1,
    currentAct: 1,
    bossesDefeated: [],
    bossChests: [],
    tips: [],
    dungeonBest: {},
    endlessBest: {},
    weekly: { key: '', ids: [], base: {}, claimed: [] },
    codexSets: {},
    appearance: { ...APPEARANCE_DEFAULT },
    objectivesClaimed: [],
    achievements: {},
    settings: defaultSettings(),
    gems: { rubis: 0, saphir: 0, emeraude: 0, amethyste: 0, ambre: 0 },
    bestiary: {},
    weakKnown: [],
    keyShards: 0,
  };
}

// ---------------------------------------------------------------------------
// Sérialisation
// ---------------------------------------------------------------------------

type SavedProfile = Omit<Profile, 'inventory' | 'equipped'> & {
  inventory: SavedItem[];
  equipped: Partial<Record<Slot, SavedItem>>;
};

export function serializeProfile(p: Profile): string {
  const out: SavedProfile = {
    ...p,
    inventory: p.inventory.map(packItem),
    equipped: Object.fromEntries(Object.entries(p.equipped).filter(([, v]) => v).map(([k, v]) => [k, packItem(v as Item)])),
  };
  return JSON.stringify(out);
}

const isNum = (v: unknown, min = -Infinity, max = Infinity): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/**
 * Désérialise et valide un profil. Toute valeur invalide est remplacée par la
 * valeur par défaut correspondante : une sauvegarde partiellement corrompue ne
 * doit jamais empêcher de jouer.
 */
export function deserializeProfile(json: string): Profile {
  const raw = JSON.parse(json) as Partial<SavedProfile>;
  if (!raw || typeof raw !== 'object') throw new Error('profil illisible');
  const def = newProfile();
  const p: Profile = { ...def };
  if (typeof raw.playerId === 'string' && raw.playerId.length <= 40) p.playerId = raw.playerId;
  if (typeof raw.name === 'string') p.name = raw.name.slice(0, 20);
  if (isNum(raw.createdAt)) p.createdAt = raw.createdAt;
  if (isNum(raw.level, 1, 60)) p.level = Math.floor(raw.level);
  if (isNum(raw.xp, 0)) p.xp = raw.xp;
  if (raw.currencies && typeof raw.currencies === 'object') {
    for (const k of Object.keys(def.currencies) as CurrencyId[]) {
      const v = (raw.currencies as Record<string, unknown>)[k];
      if (isNum(v, 0, 1e12)) p.currencies[k] = Math.floor(v);
    }
  }
  const unpack = (s: SavedItem): Item | null => {
    try {
      if (!s || typeof s.i !== 'string' || !isNum(s.s) || !isNum(s.r, 0, 5) || !isNum(s.l, 1, 75)) return null;
      return unpackItem(s);
    } catch {
      return null;
    }
  };
  if (Array.isArray(raw.inventory)) p.inventory = raw.inventory.map(unpack).filter((x): x is Item => !!x);
  if (raw.equipped && typeof raw.equipped === 'object') {
    const eq: Partial<Record<Slot, Item>> = {};
    for (const [slot, s] of Object.entries(raw.equipped)) {
      const it = unpack(s as SavedItem);
      if (it) eq[slot as Slot] = it;
    }
    p.equipped = eq;
  }
  if (isNum(raw.invSlots, 36, 96)) p.invSlots = raw.invSlots;
  if (isNum(raw.invExpansions, 0, 10)) p.invExpansions = raw.invExpansions;
  if (raw.pity && typeof raw.pity === 'object') {
    for (const c of CHEST_ORDER) {
      const v = (raw.pity as Record<string, PityState>)[c];
      if (v && isNum(v.counter, 0, 1000)) p.pity[c] = { enabled: true, counter: Math.floor(v.counter) };
    }
  }
  if (raw.stats && typeof raw.stats === 'object') p.stats = { ...def.stats, ...raw.stats, openedBy: { ...def.stats.openedBy, ...(raw.stats.openedBy ?? {}) } };
  if (raw.codexBases && typeof raw.codexBases === 'object') p.codexBases = raw.codexBases;
  if (raw.codexUniques && typeof raw.codexUniques === 'object') p.codexUniques = raw.codexUniques;
  if (Array.isArray(raw.seenRarity)) p.seenRarity = def.seenRarity.map((_, i) => !!raw.seenRarity![i]);
  if (raw.unlocks && typeof raw.unlocks === 'object') p.unlocks = { ...def.unlocks, ...raw.unlocks };
  if (isNum(raw.act, 1, ACTS.length)) p.act = Math.floor(raw.act);
  if (isNum(raw.currentAct, 1, ACTS.length)) p.currentAct = Math.min(p.act, Math.floor(raw.currentAct));
  if (Array.isArray(raw.bossesDefeated)) p.bossesDefeated = raw.bossesDefeated.filter((x) => typeof x === 'string');
  if (Array.isArray(raw.bossChests)) p.bossChests = raw.bossChests.filter((x) => isNum(x, 1, ACTS.length)).slice(0, 50);
  if (Array.isArray(raw.tips)) p.tips = raw.tips.filter((x) => typeof x === 'string' && x.length < 40).slice(0, 64);
  if (raw.dungeonBest && typeof raw.dungeonBest === 'object') p.dungeonBest = raw.dungeonBest;
  if (raw.endlessBest && typeof raw.endlessBest === 'object')
    for (const [k, v] of Object.entries(raw.endlessBest as Record<string, unknown>)) if (isNum(Number(k), 1, ACTS.length) && isNum(v, 0, 1e5)) p.endlessBest[Number(k)] = Math.floor(v as number);
  if (Array.isArray(raw.objectivesClaimed)) p.objectivesClaimed = raw.objectivesClaimed.filter((x) => typeof x === 'string');
  if (raw.achievements && typeof raw.achievements === 'object') p.achievements = raw.achievements;
  if (raw.settings && typeof raw.settings === 'object') p.settings = { ...def.settings, ...raw.settings };
  if (raw.gems && typeof raw.gems === 'object') {
    for (const k of GEM_ORDER) {
      const v = (raw.gems as Record<string, unknown>)[k];
      if (isNum(v, 0, 1e6)) p.gems[k] = Math.floor(v);
    }
  }
  if (raw.bestiary && typeof raw.bestiary === 'object') {
    for (const [k, v] of Object.entries(raw.bestiary as Record<string, unknown>)) {
      if (typeof k === 'string' && k.length < 32 && isNum(v, 0, 1e9)) p.bestiary[k] = Math.floor(v);
    }
  }
  if (Array.isArray(raw.weakKnown)) p.weakKnown = [...new Set(raw.weakKnown.filter((x): x is string => typeof x === 'string' && x.length < 32))].slice(0, 128);
  if (isNum(raw.keyShards, 0, 1e6)) p.keyShards = Math.floor(raw.keyShards as number);
  const w = raw.weekly as Partial<WeeklyState> | undefined;
  if (w && typeof w === 'object' && typeof w.key === 'string' && w.key.length < 12) {
    const str = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && x.length < 24).slice(0, 8) : []);
    const base: Record<string, number> = {};
    if (w.base && typeof w.base === 'object') for (const [k, v] of Object.entries(w.base)) if (k.length < 24 && isNum(v, 0, 1e9)) base[k] = Math.floor(v as number);
    p.weekly = { key: w.key, ids: str(w.ids), base, claimed: str(w.claimed) };
  }
  if (raw.codexSets && typeof raw.codexSets === 'object')
    for (const [k, v] of Object.entries(raw.codexSets as Record<string, unknown>)) if (k in SETS && isNum(v, 0, 15)) p.codexSets[k] = Math.floor(v as number);
  backfillSets(p);
  p.appearance = validAppearance(raw.appearance);
  p.version = SAVE_VERSION;
  return p;
}
