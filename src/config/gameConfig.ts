/**
 * CONFIGURATION CENTRALE DES COFFRES DE LA MARÉE MORTE (anciennement LOOT RUSH)
 * ===================================
 * Toutes les probabilités, tables de loot et règles d'équilibrage sont ici.
 * Modifier ce fichier suffit pour rééquilibrer le jeu : aucune valeur de
 * probabilité n'est codée en dur ailleurs.
 *
 * Les poids de rareté sont exprimés en « pourcentages cibles ». Ils sont
 * normalisés exactement par RaritySystem (arithmétique entière), ce qui
 * permet par exemple au total 100,01 % de la table de base de produire une
 * distribution valide sans altérer les rapports entre raretés.
 */

export enum Rarity {
  Common = 0,
  Uncommon = 1,
  Rare = 2,
  Epic = 3,
  Legendary = 4,
  Mythic = 5,
}

export const RARITY_COUNT = 6;

export interface RarityDef {
  id: Rarity;
  key: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
  name: string;
  /** Couleur principale (UI, lumière). */
  color: string;
  /** Couleur secondaire (dégradés, particules). */
  color2: string;
  /** Multiplicateur des statistiques de base. */
  baseMult: number;
  /** Nombre d'affixes [min, max]. */
  affixes: [number, number];
  /** Plage de qualité des tirages d'affixes. */
  rollQuality: [number, number];
  /** Multiplicateur de valeur marchande. */
  valueMult: number;
  /** XP bonus à l'obtention. */
  xpBonus: number;
}

export const RARITIES: readonly RarityDef[] = [
  { id: Rarity.Common, key: 'common', name: 'Commun', color: '#cfc6b4', color2: '#8f877a', baseMult: 1.0, affixes: [0, 1], rollQuality: [0.55, 0.9], valueMult: 1, xpBonus: 0 },
  { id: Rarity.Uncommon, key: 'uncommon', name: 'Inhabituel', color: '#4fe07a', color2: '#1d8f45', baseMult: 1.08, affixes: [1, 2], rollQuality: [0.6, 0.95], valueMult: 2.5, xpBonus: 4 },
  { id: Rarity.Rare, key: 'rare', name: 'Rare', color: '#3d8cff', color2: '#1a4fd1', baseMult: 1.16, affixes: [2, 3], rollQuality: [0.65, 1.0], valueMult: 6, xpBonus: 12 },
  { id: Rarity.Epic, key: 'epic', name: 'Épique', color: '#b552ff', color2: '#6a1fc2', baseMult: 1.27, affixes: [3, 4], rollQuality: [0.72, 1.0], valueMult: 15, xpBonus: 30 },
  { id: Rarity.Legendary, key: 'legendary', name: 'Légendaire', color: '#ffb21e', color2: '#d9700a', baseMult: 1.38, affixes: [4, 5], rollQuality: [0.8, 1.0], valueMult: 40, xpBonus: 80 },
  { id: Rarity.Mythic, key: 'mythic', name: 'Mythique', color: '#ff2d55', color2: '#7a0b3a', baseMult: 1.55, affixes: [5, 6], rollQuality: [0.88, 1.0], valueMult: 120, xpBonus: 250 },
];

/** Table de base demandée (total 100,01 %), normalisée par RaritySystem. */
export const BASE_RARITY_WEIGHTS: readonly number[] = [75, 17, 6, 1.5, 0.5, 0.01];

// ---------------------------------------------------------------------------
// COFFRES
// ---------------------------------------------------------------------------

export type ChestId = 'ordinary' | 'reinforced' | 'rare' | 'cursed' | 'boss' | 'legendary';

export type CurrencyId = 'gold' | 'iron' | 'essence' | 'ember' | 'voidshard' | 'shadowKey' | 'cursedSigil' | 'legendSeal';

export interface ChestDef {
  id: ChestId;
  name: string;
  description: string;
  /** Poids cibles par rareté [Commun … Mythique] (normalisés à l'exécution). */
  weights: readonly number[];
  /** Bonus de niveau d'objet par rapport à la zone. */
  ilvlBonus: number;
  /** Coût d'ouverture (null = gratuit). Le coût en or est multiplié par l'acte. */
  cost: Partial<Record<CurrencyId, number>> | null;
  /** Récompenses déterministes garanties en plus de l'objet. */
  guaranteed: Partial<Record<CurrencyId, number>>;
  /** Le coffre est-il éligible à la Protection du Destin ? */
  pityEligible: boolean;
  /** Les objets obtenus portent une malédiction. */
  cursed?: boolean;
  /** Ne peut pas être acheté : obtenu uniquement en battant un boss. */
  dropOnly?: boolean;
}

export const CHESTS: Record<ChestId, ChestDef> = {
  ordinary: {
    id: 'ordinary',
    name: 'Coffre de matelot',
    description: 'Un vieux coffre de bois cerclé de fer. Il en apparaît toujours un nouveau.',
    weights: BASE_RARITY_WEIGHTS,
    ilvlBonus: 0,
    cost: null,
    guaranteed: { gold: 3 },
    pityEligible: true,
  },
  reinforced: {
    id: 'reinforced',
    name: 'Coffre cerclé de fer',
    description: 'Plaques d’acier et rivets lourds. Objets de meilleur niveau et fer garanti.',
    weights: [60, 25, 11, 3, 0.98, 0.02],
    ilvlBonus: 2,
    cost: { gold: 60 },
    guaranteed: { iron: 4, gold: 5 },
    pityEligible: true,
  },
  rare: {
    id: 'rare',
    name: 'Coffre du quartier-maître',
    description: 'Scellé par une clé d’ombre. Jamais d’objet commun.',
    weights: [0, 62, 30, 6, 1.95, 0.05],
    ilvlBonus: 3,
    cost: { shadowKey: 1 },
    guaranteed: { iron: 6, essence: 1 },
    pityEligible: false,
  },
  cursed: {
    id: 'cursed',
    name: 'Coffre maudit',
    description: 'Les chances sont meilleures… mais chaque objet porte une malédiction à purifier à la forge.',
    weights: [45, 25, 18, 8.5, 3.4, 0.1],
    ilvlBonus: 4,
    cost: { cursedSigil: 1 },
    guaranteed: { essence: 1 },
    pityEligible: false,
    cursed: true,
  },
  boss: {
    id: 'boss',
    name: 'Coffre de capitaine',
    description: 'Arraché à un gardien vaincu. Peut contenir ses reliques exclusives.',
    weights: [0, 35, 45, 15, 4.85, 0.15],
    ilvlBonus: 4,
    cost: null,
    guaranteed: { iron: 12, essence: 3 },
    pityEligible: false,
    dropOnly: true,
  },
  legendary: {
    id: 'legendary',
    name: 'Coffre royal',
    description: 'Forgé dans l’or des rois morts. Ne s’ouvre qu’avec un Sceau légendaire.',
    weights: [0, 0, 55, 35, 9.7, 0.3],
    ilvlBonus: 5,
    cost: { legendSeal: 1 },
    guaranteed: { essence: 6, ember: 1 },
    pityEligible: false,
  },
};

export const CHEST_ORDER: readonly ChestId[] = ['ordinary', 'reinforced', 'rare', 'cursed', 'boss', 'legendary'];

/**
 * PROTECTION DU DESTIN (anti-malchance) — documentée et affichée en jeu.
 * Si activée par le joueur, après `threshold` ouvertures consécutives de
 * coffres éligibles sans objet Rare ou mieux, l'objet suivant est promu au
 * rang Rare (les tirages Épique+ ne sont jamais forcés). Ne garantit JAMAIS
 * un Légendaire ni un Mythique.
 */
export const PITY = {
  threshold: 40,
  promoteTo: Rarity.Rare,
};

// ---------------------------------------------------------------------------
// MONNAIES / MATÉRIAUX
// ---------------------------------------------------------------------------

export interface CurrencyDef {
  id: CurrencyId;
  name: string;
  short: string;
  color: string;
  icon: string;
  description: string;
}

export const CURRENCIES: Record<CurrencyId, CurrencyDef> = {
  gold: { id: 'gold', name: 'Doublons', short: 'Doublons', color: '#f2c14e', icon: 'coins', description: 'Vente d’objets, coffres, combats.' },
  iron: { id: 'iron', name: 'Ferraille', short: 'Ferraille', color: '#a7a9ad', icon: 'anvil', description: 'Recyclage d’objets Communs et Inhabituels. Améliorations de base.' },
  essence: { id: 'essence', name: 'Sel de lune', short: 'Sel', color: '#5aa2ff', icon: 'crystal-growth', description: 'Recyclage d’objets Rares et Épiques. Améliorations avancées.' },
  ember: { id: 'ember', name: 'Braise de rhum', short: 'Braise', color: '#ff9a2e', icon: 'burning-embers', description: 'Recyclage d’objets Légendaires, boss. Améliorations légendaires.' },
  voidshard: { id: 'voidshard', name: 'Perle noire', short: 'Perle', color: '#ff2d55', icon: 'cursed-star', description: 'Recyclage d’objets Mythiques, boss de l’Abîme.' },
  shadowKey: { id: 'shadowKey', name: 'Clé rouillée', short: 'Clé', color: '#8f7bff', icon: 'skeleton-key', description: 'Forgée avec 3 fragments de clé (élites et gardiens de donjon). Ouvre le Coffre du quartier-maître.' },
  cursedSigil: { id: 'cursedSigil', name: 'Sceau maudit', short: 'Sceau maudit', color: '#9dff5c', icon: 'rune-stone', description: 'Butin des ennemis maudits. Ouvre le Coffre maudit.' },
  legendSeal: { id: 'legendSeal', name: 'Sceau royal', short: 'Sceau', color: '#ffcf5a', icon: 'crown-coin', description: 'Récompense des boss de zone. Ouvre le Coffre royal.' },
};

// ---------------------------------------------------------------------------
// ACTES / ZONES
// ---------------------------------------------------------------------------

export interface ActDef {
  id: number;
  name: string;
  subtitle: string;
  tier: 'Début' | 'Intermédiaire' | 'Avancé' | 'Expert' | 'Ultime';
  ilvl: [number, number];
  /** Niveau des ennemis de base. */
  enemyLevel: number;
  bossId: string;
  /** Teinte de l'environnement (shader). */
  ambient: string;
  torch: string;
}

export const ACTS: readonly ActDef[] = [
  { id: 1, name: 'Cimetière de Port-Lanterne', subtitle: 'Les morts du port y gardent encore leurs trésors.', tier: 'Début', ilvl: [1, 12], enemyLevel: 4, bossId: 'warden', ambient: '#1a2233', torch: '#ff9a3c' },
  { id: 2, name: 'Mangrove', subtitle: 'Les racines y boivent une eau empoisonnée.', tier: 'Intermédiaire', ilvl: [12, 26], enemyLevel: 16, bossId: 'briarmother', ambient: '#16241a', torch: '#c9ff6a' },
  { id: 3, name: 'Marais des pendus', subtitle: 'Un médecin au masque de corbeau y soigne les morts.', tier: 'Avancé', ilvl: [26, 42], enemyLevel: 31, bossId: 'drownedking', ambient: '#0f2430', torch: '#4fd2ff' },
  { id: 4, name: 'Volcan', subtitle: 'La lave y garde les trésors des naufrageurs.', tier: 'Expert', ilvl: [42, 60], enemyLevel: 46, bossId: 'velzhar', ambient: '#1c0f24', torch: '#ff2d55' },
  { id: 5, name: 'Ys la Noyée', subtitle: 'Sous la mer, la cité maudite sonne encore ses cloches.', tier: 'Ultime', ilvl: [60, 75], enemyLevel: 60, bossId: 'ysking', ambient: '#0a2230', torch: '#6fe8ff' },
];

export const MAX_ILVL = 75;
export const MAX_LEVEL = 60;

/** XP nécessaire pour passer du niveau `lvl` à `lvl + 1`. */
export function xpToNext(lvl: number): number {
  return Math.round(45 * Math.pow(lvl, 1.55) + 15 * lvl);
}

/** XP gagnée à l'ouverture d'un coffre. */
export function chestXp(ilvl: number, rarity: Rarity): number {
  return 9 + Math.round(ilvl * 1.6) + RARITIES[rarity].xpBonus;
}

// ---------------------------------------------------------------------------
// FORGE (amélioration) — règles transparentes affichées au joueur
// ---------------------------------------------------------------------------

export const UPGRADE = {
  maxLevel: 10,
  /** Gain des statistiques de base par niveau d'amélioration. */
  baseGainPerLevel: 0.07,
  /** Gain des affixes par niveau d'amélioration. */
  affixGainPerLevel: 0.03,
  /** Chance de réussite pour passer au niveau +N (index = N). */
  successChance: [1, 1, 1, 1, 1, 1, 0.9, 0.8, 0.65, 0.5, 0.35],
  /** À partir de ce palier, un échec fait perdre 1 niveau (sauf Sceau de stabilité). */
  downgradeFrom: 9,
};

/** Monnaies utilisées pour améliorer selon la rareté de l'objet. */
export const UPGRADE_MATERIALS: Record<Rarity, CurrencyId[]> = {
  [Rarity.Common]: ['iron'],
  [Rarity.Uncommon]: ['iron'],
  [Rarity.Rare]: ['iron', 'essence'],
  [Rarity.Epic]: ['iron', 'essence'],
  [Rarity.Legendary]: ['essence', 'ember'],
  [Rarity.Mythic]: ['ember', 'voidshard'],
};

/** Produits du recyclage selon la rareté. */
export const SALVAGE_YIELD: Record<Rarity, Partial<Record<CurrencyId, number>>> = {
  [Rarity.Common]: { iron: 2 },
  [Rarity.Uncommon]: { iron: 4 },
  [Rarity.Rare]: { iron: 4, essence: 1 },
  [Rarity.Epic]: { iron: 6, essence: 3 },
  [Rarity.Legendary]: { essence: 6, ember: 2 },
  [Rarity.Mythic]: { ember: 6, voidshard: 2 },
};

export const INVENTORY = {
  baseSlots: 36,
  maxSlots: 96,
  slotsPerExpansion: 12,
  expansionCost: (n: number) => 400 * Math.pow(2.2, n),
};

// ---------------------------------------------------------------------------
// TIMINGS DES ANIMATIONS (secondes)
// ---------------------------------------------------------------------------

export const ANIM = {
  /** Durée de chaque palier d'escalade de couleur (une marche de rareté). */
  escalationStep: 0.42,
  /** Facteur d'accélération lorsque le joueur passe une animation déjà découverte. */
  skipTimeScale: 5,
  /** Délai d'apparition du prochain coffre après la révélation. */
  nextChestDelay: 0.35,
};
