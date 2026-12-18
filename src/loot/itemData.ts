/**
 * Données statiques des objets : catégories, bases, affixes, noms.
 */
import { Rarity } from '../config/gameConfig';

export type Category =
  | 'sword'
  | 'dagger'
  | 'axe'
  | 'bow'
  | 'staff'
  | 'helmet'
  | 'armor'
  | 'gloves'
  | 'boots'
  | 'ring'
  | 'amulet'
  | 'shield';

export type Slot = 'weapon' | 'offhand' | 'helmet' | 'armor' | 'gloves' | 'boots' | 'ring1' | 'ring2' | 'amulet';

export type Element = 'physical' | 'fire' | 'frost' | 'poison' | 'void';

export const WEAPON_CATEGORIES: readonly Category[] = ['sword', 'dagger', 'axe', 'bow', 'staff'];
export const TWO_HANDED: readonly Category[] = ['bow', 'staff'];

export interface CategoryDef {
  id: Category;
  name: string;
  plural: string;
  slot: Slot;
  /** Poids de tirage de la catégorie dans les coffres. */
  weight: number;
}

export const CATEGORIES: Record<Category, CategoryDef> = {
  sword: { id: 'sword', name: 'Sabre', plural: 'Sabres', slot: 'weapon', weight: 10 },
  dagger: { id: 'dagger', name: 'Coutelas', plural: 'Coutelas', slot: 'weapon', weight: 8 },
  axe: { id: 'axe', name: 'Hache d’abordage', plural: 'Haches d’abordage', slot: 'weapon', weight: 8 },
  bow: { id: 'bow', name: 'Pistolet', plural: 'Pistolets', slot: 'weapon', weight: 7 },
  staff: { id: 'staff', name: 'Bâton vaudou', plural: 'Bâtons vaudous', slot: 'weapon', weight: 7 },
  helmet: { id: 'helmet', name: 'Tricorne', plural: 'Tricornes', slot: 'helmet', weight: 10 },
  armor: { id: 'armor', name: 'Manteau', plural: 'Manteaux', slot: 'armor', weight: 10 },
  gloves: { id: 'gloves', name: 'Gants', plural: 'Gants', slot: 'gloves', weight: 9 },
  boots: { id: 'boots', name: 'Bottes', plural: 'Bottes', slot: 'boots', weight: 9 },
  ring: { id: 'ring', name: 'Bague', plural: 'Bagues', slot: 'ring1', weight: 8 },
  amulet: { id: 'amulet', name: 'Talisman', plural: 'Talismans', slot: 'amulet', weight: 6 },
  shield: { id: 'shield', name: 'Targe', plural: 'Targes', slot: 'offhand', weight: 8 },
};

export const CATEGORY_ORDER: readonly Category[] = [
  'sword', 'dagger', 'axe', 'bow', 'staff', 'shield', 'helmet', 'armor', 'gloves', 'boots', 'ring', 'amulet',
];

export const SLOT_NAMES: Record<Slot, string> = {
  weapon: 'Arme',
  offhand: 'Main gauche',
  helmet: 'Chapeau',
  armor: 'Manteau',
  gloves: 'Gants',
  boots: 'Bottes',
  ring1: 'Bague I',
  ring2: 'Bague II',
  amulet: 'Talisman',
};

export const SLOT_ORDER: readonly Slot[] = ['weapon', 'offhand', 'helmet', 'armor', 'gloves', 'boots', 'ring1', 'ring2', 'amulet'];

// ---------------------------------------------------------------------------
// STATISTIQUES / AFFIXES
// ---------------------------------------------------------------------------

export type StatKey =
  | 'physFlat'
  | 'physPct'
  | 'fireFlat'
  | 'frostFlat'
  | 'poisonFlat'
  | 'elePct'
  | 'atkSpd'
  | 'critChance'
  | 'critDmg'
  | 'hpFlat'
  | 'hpPct'
  | 'defFlat'
  | 'defPct'
  | 'fireRes'
  | 'poisonRes'
  | 'voidRes'
  | 'lifeSteal'
  | 'bossDmg'
  | 'block'
  | 'regen'
  | 'moveSpd'
  | 'goldFind'
  | 'findChance'
  | 'cdr'
  | 'thorns'
  | 'dmgTaken';

export interface AffixDef {
  key: StatKey;
  /** Libellé avec {v} remplacé par la valeur. */
  label: string;
  pct: boolean;
  decimals: number;
  categories: readonly Category[];
  weight: number;
  /** Valeur maximale à un niveau d'objet donné (avant qualité). */
  max: (ilvl: number) => number;
  /** Suffixe pour nommer les objets Inhabituels. */
  suffix: string;
  minIlvl?: number;
  /** Version de génération (`gv`) à partir de laquelle l'affixe peut être tiré (1 par défaut). */
  since?: number;
}

const W: readonly Category[] = ['sword', 'dagger', 'axe', 'bow', 'staff'];

export const AFFIXES: Record<StatKey, AffixDef> = {
  physFlat: { key: 'physFlat', label: '+{v} Dégâts physiques', pct: false, decimals: 0, categories: [...W, 'gloves', 'ring'], weight: 10, max: (l) => 3 + 1.0 * l, suffix: 'de la Brute' },
  physPct: { key: 'physPct', label: '+{v} % Dégâts physiques', pct: true, decimals: 0, categories: [...W, 'amulet'], weight: 9, max: (l) => 10 + 0.5 * l, suffix: 'du Massacre' },
  fireFlat: { key: 'fireFlat', label: '+{v} Dégâts de feu', pct: false, decimals: 0, categories: [...W, 'gloves', 'ring', 'amulet'], weight: 7, max: (l) => 3 + 0.95 * l, suffix: 'des Braises' },
  frostFlat: { key: 'frostFlat', label: '+{v} Dégâts de marée', pct: false, decimals: 0, categories: [...W, 'gloves', 'ring', 'amulet'], weight: 7, max: (l) => 3 + 0.95 * l, suffix: 'de la Marée' },
  poisonFlat: { key: 'poisonFlat', label: '+{v} Dégâts de poison', pct: false, decimals: 0, categories: [...W, 'gloves', 'ring', 'amulet'], weight: 7, max: (l) => 3 + 0.95 * l, suffix: 'de la Vipère' },
  elePct: { key: 'elePct', label: '+{v} % Dégâts élémentaires', pct: true, decimals: 0, categories: [...W, 'amulet', 'helmet'], weight: 7, max: (l) => 10 + 0.5 * l, suffix: 'du Vaudou' },
  atkSpd: { key: 'atkSpd', label: '+{v} % Vitesse d’attaque', pct: true, decimals: 0, categories: [...W, 'gloves', 'ring', 'amulet'], weight: 8, max: (l) => 5 + 0.18 * l, suffix: 'du Goéland' },
  critChance: { key: 'critChance', label: '+{v} % Chance critique', pct: true, decimals: 1, categories: [...W, 'helmet', 'gloves', 'ring', 'amulet'], weight: 8, max: (l) => 2.5 + 0.09 * l, suffix: 'de l’Albatros' },
  critDmg: { key: 'critDmg', label: '+{v} % Dégâts critiques', pct: true, decimals: 0, categories: [...W, 'ring', 'amulet', 'gloves'], weight: 7, max: (l) => 12 + 0.6 * l, suffix: 'du Boucher' },
  hpFlat: { key: 'hpFlat', label: '+{v} Points de vie', pct: false, decimals: 0, categories: ['helmet', 'armor', 'gloves', 'boots', 'ring', 'amulet', 'shield'], weight: 10, max: (l) => 10 + 3.4 * l, suffix: 'de l’Ours' },
  hpPct: { key: 'hpPct', label: '+{v} % Points de vie', pct: true, decimals: 0, categories: ['helmet', 'armor', 'amulet', 'shield'], weight: 6, max: (l) => 4 + 0.16 * l, suffix: 'du Colosse' },
  defFlat: { key: 'defFlat', label: '+{v} Défense', pct: false, decimals: 0, categories: ['helmet', 'armor', 'gloves', 'boots', 'shield'], weight: 9, max: (l) => 5 + 1.9 * l, suffix: 'de la Tortue' },
  defPct: { key: 'defPct', label: '+{v} % Défense', pct: true, decimals: 0, categories: ['helmet', 'armor', 'shield'], weight: 6, max: (l) => 8 + 0.35 * l, suffix: 'du Rempart' },
  fireRes: { key: 'fireRes', label: '+{v} % Résistance au feu', pct: true, decimals: 0, categories: ['helmet', 'armor', 'boots', 'ring', 'amulet', 'shield'], weight: 7, max: (l) => 8 + 0.36 * l, suffix: 'de la Salamandre' },
  poisonRes: { key: 'poisonRes', label: '+{v} % Résistance au poison', pct: true, decimals: 0, categories: ['helmet', 'armor', 'boots', 'ring', 'amulet', 'shield'], weight: 7, max: (l) => 8 + 0.36 * l, suffix: 'du Guérisseur' },
  voidRes: { key: 'voidRes', label: '+{v} % Résistance aux malédictions', pct: true, decimals: 0, categories: ['helmet', 'armor', 'boots', 'ring', 'amulet', 'shield'], weight: 5, max: (l) => 8 + 0.3 * l, suffix: 'de l’Aube', minIlvl: 30 },
  lifeSteal: { key: 'lifeSteal', label: '{v} % Vol de vie', pct: true, decimals: 1, categories: [...W, 'gloves', 'ring', 'amulet'], weight: 5, max: (l) => 1.2 + 0.05 * l, suffix: 'du Vampire' },
  bossDmg: { key: 'bossDmg', label: '+{v} % Dégâts contre les boss', pct: true, decimals: 0, categories: [...W, 'helmet', 'ring', 'amulet'], weight: 5, max: (l) => 8 + 0.4 * l, suffix: 'du Tueur de capitaines' },
  block: { key: 'block', label: '+{v} % Chance de blocage', pct: true, decimals: 0, categories: ['shield', 'armor'], weight: 5, max: (l) => 4 + 0.1 * l, suffix: 'du Garde' },
  regen: { key: 'regen', label: '+{v} PV par seconde', pct: false, decimals: 1, categories: ['helmet', 'armor', 'boots', 'amulet', 'shield'], weight: 5, max: (l) => 0.6 + 0.14 * l, suffix: 'du Kraken' },
  moveSpd: { key: 'moveSpd', label: '+{v} % Vitesse de déplacement', pct: true, decimals: 0, categories: ['boots'], weight: 9, max: (l) => 6 + 0.2 * l, suffix: 'du Vent arrière' },
  goldFind: { key: 'goldFind', label: '+{v} % Or trouvé', pct: true, decimals: 0, categories: ['helmet', 'boots', 'ring', 'amulet'], weight: 5, max: (l) => 10 + 0.45 * l, suffix: 'du Contrebandier' },
  findChance: { key: 'findChance', label: '+{v} % Chance de trouvaille', pct: true, decimals: 0, categories: ['helmet', 'boots', 'ring', 'amulet'], weight: 4, max: (l) => 5 + 0.2 * l, suffix: 'du Chercheur d’épaves', since: 2 },
  cdr: { key: 'cdr', label: '−{v} % Temps de recharge', pct: true, decimals: 0, categories: ['helmet', 'gloves', 'amulet'], weight: 4, max: (l) => 4 + 0.12 * l, suffix: 'du Navigateur' },
  thorns: { key: 'thorns', label: 'Renvoie {v} dégâts aux attaquants', pct: false, decimals: 0, categories: ['armor', 'shield'], weight: 4, max: (l) => 4 + 1.5 * l, suffix: 'des Oursins' },
  dmgTaken: { key: 'dmgTaken', label: '+{v} % Dégâts subis', pct: true, decimals: 0, categories: [], weight: 0, max: () => 10, suffix: '' },
};

/** Malédictions possibles (coffre maudit). Valeurs négatives = pénalités. */
export const CURSES: readonly { key: StatKey; value: (ilvl: number) => number; name: string }[] = [
  { key: 'hpPct', value: () => -10, name: 'Malédiction de faiblesse' },
  { key: 'defPct', value: () => -15, name: 'Malédiction de fragilité' },
  { key: 'fireRes', value: () => -15, name: 'Malédiction des cendres' },
  { key: 'poisonRes', value: () => -15, name: 'Malédiction putride' },
  { key: 'atkSpd', value: () => -7, name: 'Malédiction de lenteur' },
  { key: 'dmgTaken', value: () => 8, name: 'Malédiction du sang' },
];

// ---------------------------------------------------------------------------
// BASES D'OBJETS
// ---------------------------------------------------------------------------

export interface ItemBase {
  id: string;
  name: string;
  category: Category;
  icon: string;
  minIlvl: number;
  /** Multiplicateur de dégâts / défense de la base. */
  mult: number;
  /** Attaques par seconde (armes). */
  aps?: number;
  element?: Element;
  /** Écart min/max des dégâts (0.3 = ±30 %). */
  spread?: number;
  implicit?: { key: StatKey; value: (ilvl: number) => number };
  /** Chance de blocage (boucliers). */
  block?: number;
}

const imp = (key: StatKey, value: (l: number) => number) => ({ key, value });

export const ITEM_BASES: readonly ItemBase[] = [
  // Épées — équilibrées
  { id: 'sword_short', name: 'Sabre d’abordage', category: 'sword', icon: 'broadsword', minIlvl: 1, mult: 1.0, aps: 1.2, spread: 0.25, implicit: imp('physPct', () => 8) },
  { id: 'sword_sabre', name: 'Sabre de bosco', category: 'sword', icon: 'katana', minIlvl: 6, mult: 1.0, aps: 1.3, spread: 0.3, implicit: imp('critChance', () => 3) },
  { id: 'sword_bastard', name: 'Sabre d’officier', category: 'sword', icon: 'relic-blade', minIlvl: 14, mult: 1.12, aps: 1.12, spread: 0.25, implicit: imp('physPct', () => 12) },
  { id: 'sword_rune', name: 'Lame de corail', category: 'sword', icon: 'lightning-saber', minIlvl: 28, mult: 1.08, aps: 1.22, spread: 0.2, implicit: imp('elePct', () => 15) },
  { id: 'sword_flamberge', name: 'Sabre du Kraken', category: 'sword', icon: 'bloody-sword', minIlvl: 40, mult: 1.18, aps: 1.15, spread: 0.3, implicit: imp('critDmg', () => 20) },
  // Dagues — rapides, critiques
  { id: 'dagger_knife', name: 'Couteau de cambusier', category: 'dagger', icon: 'bowie-knife', minIlvl: 1, mult: 0.68, aps: 1.6, spread: 0.3, implicit: imp('critChance', () => 4) },
  { id: 'dagger_plain', name: 'Coutelas', category: 'dagger', icon: 'plain-dagger', minIlvl: 4, mult: 0.72, aps: 1.55, spread: 0.25, implicit: imp('critChance', () => 5) },
  { id: 'dagger_stiletto', name: 'Stylet de contrebandier', category: 'dagger', icon: 'stiletto', minIlvl: 12, mult: 0.7, aps: 1.7, spread: 0.2, implicit: imp('critDmg', () => 20) },
  { id: 'dagger_kris', name: 'Kriss des îles', category: 'dagger', icon: 'curvy-knife', minIlvl: 24, mult: 0.76, aps: 1.6, spread: 0.3, implicit: imp('lifeSteal', () => 1.5) },
  { id: 'dagger_bone', name: 'Lame d’os de baleine', category: 'dagger', icon: 'bone-knife', minIlvl: 38, mult: 0.8, aps: 1.62, spread: 0.25, implicit: imp('critChance', () => 6) },
  // Haches — lourdes, critiques puissants
  { id: 'axe_hatchet', name: 'Hachette de pont', category: 'axe', icon: 'hatchets', minIlvl: 1, mult: 1.25, aps: 0.95, spread: 0.35, implicit: imp('critDmg', () => 20) },
  { id: 'axe_battered', name: 'Hache ébréchée', category: 'axe', icon: 'battered-axe', minIlvl: 7, mult: 1.3, aps: 0.92, spread: 0.4, implicit: imp('critDmg', () => 25) },
  { id: 'axe_battle', name: 'Hache d’abordage', category: 'axe', icon: 'battle-axe', minIlvl: 18, mult: 1.36, aps: 0.95, spread: 0.35, implicit: imp('bossDmg', () => 12) },
  { id: 'axe_headsman', name: 'Hache du bourreau', category: 'axe', icon: 'fire-axe', minIlvl: 34, mult: 1.45, aps: 0.88, spread: 0.4, implicit: imp('critDmg', () => 35) },
  // Arcs — deux mains, gros dégâts
  { id: 'bow_short', name: 'Pistolet de poche', category: 'bow', icon: 'pocket-bow', minIlvl: 1, mult: 1.4, aps: 1.05, spread: 0.3, implicit: imp('atkSpd', () => 5) },
  { id: 'bow_hunter', name: 'Pistolet à silex', category: 'bow', icon: 'bow-arrow', minIlvl: 10, mult: 1.48, aps: 1.05, spread: 0.3, implicit: imp('critChance', () => 4) },
  { id: 'bow_barbed', name: 'Tromblon', category: 'bow', icon: 'barbed-arrow', minIlvl: 26, mult: 1.55, aps: 1.0, spread: 0.3, implicit: imp('bossDmg', () => 15) },
  { id: 'bow_spine', name: 'Espingole', category: 'bow', icon: 'spine-arrow', minIlvl: 42, mult: 1.62, aps: 1.05, spread: 0.25, implicit: imp('critDmg', () => 30) },
  // Bâtons — deux mains, dégâts élémentaires
  { id: 'staff_gnarled', name: 'Bâton vaudou noueux', category: 'staff', icon: 'bo', minIlvl: 1, mult: 1.5, aps: 0.85, spread: 0.25, element: 'poison', implicit: imp('elePct', () => 15) },
  { id: 'staff_crystal', name: 'Baguette de corail', category: 'staff', icon: 'crystal-wand', minIlvl: 8, mult: 1.45, aps: 0.95, spread: 0.2, element: 'frost', implicit: imp('elePct', () => 18) },
  { id: 'staff_wizard', name: 'Bâton des braises', category: 'staff', icon: 'wizard-staff', minIlvl: 20, mult: 1.6, aps: 0.85, spread: 0.3, element: 'fire', implicit: imp('elePct', () => 22) },
  { id: 'staff_fae', name: 'Sceptre maudit', category: 'staff', icon: 'fairy-wand', minIlvl: 40, mult: 1.62, aps: 0.9, spread: 0.25, element: 'void', implicit: imp('elePct', () => 28) },
  // Casques
  { id: 'helm_hood', name: 'Bandana', category: 'helmet', icon: 'hood', minIlvl: 1, mult: 0.42 },
  { id: 'helm_barbute', name: 'Bonnet de marin', category: 'helmet', icon: 'barbute', minIlvl: 5, mult: 0.5 },
  { id: 'helm_pointy', name: 'Foulard de sorcière', category: 'helmet', icon: 'pointy-hat', minIlvl: 10, mult: 0.36, implicit: imp('elePct', () => 8) },
  { id: 'helm_crested', name: 'Tricorne', category: 'helmet', icon: 'crested-helmet', minIlvl: 16, mult: 0.55 },
  { id: 'helm_visored', name: 'Morion', category: 'helmet', icon: 'visored-helm', minIlvl: 26, mult: 0.6 },
  { id: 'helm_horned', name: 'Chapeau à plume', category: 'helmet', icon: 'horned-helm', minIlvl: 36, mult: 0.62, implicit: imp('bossDmg', () => 8) },
  { id: 'helm_heavy', name: 'Bicorne d’amiral', category: 'helmet', icon: 'heavy-helm', minIlvl: 46, mult: 0.68 },
  // Armures
  { id: 'armor_leather', name: 'Chemise de toile', category: 'armor', icon: 'leather-armor', minIlvl: 1, mult: 0.9 },
  { id: 'armor_scale', name: 'Vareuse', category: 'armor', icon: 'scale-mail', minIlvl: 8, mult: 1.0 },
  { id: 'armor_lamellar', name: 'Gilet de bosco', category: 'armor', icon: 'lamellar', minIlvl: 18, mult: 1.05 },
  { id: 'armor_breast', name: 'Manteau de capitaine', category: 'armor', icon: 'breastplate', minIlvl: 30, mult: 1.12 },
  { id: 'armor_plate', name: 'Manteau d’amiral', category: 'armor', icon: 'chest-armor', minIlvl: 44, mult: 1.2 },
  // Gants
  { id: 'gloves_wool', name: 'Mitaines de mousse', category: 'gloves', icon: 'winter-gloves', minIlvl: 1, mult: 0.28, implicit: imp('atkSpd', () => 3) },
  { id: 'gloves_leather', name: 'Gants de cuir', category: 'gloves', icon: 'gloves', minIlvl: 6, mult: 0.32, implicit: imp('atkSpd', () => 4) },
  { id: 'gloves_gauntlet', name: 'Gants de canonnier', category: 'gloves', icon: 'gauntlet', minIlvl: 20, mult: 0.4, implicit: imp('physFlat', (l) => 2 + l * 0.3) },
  { id: 'gloves_mailed', name: 'Gantelets d’abordage', category: 'gloves', icon: 'mailed-fist', minIlvl: 36, mult: 0.45, implicit: imp('critDmg', () => 15) },
  // Bottes
  { id: 'boots_sandal', name: 'Sandales de pont', category: 'boots', icon: 'sandal', minIlvl: 1, mult: 0.26, implicit: imp('moveSpd', () => 8) },
  { id: 'boots_boots', name: 'Bottes de marin', category: 'boots', icon: 'boots', minIlvl: 4, mult: 0.32, implicit: imp('moveSpd', () => 10) },
  { id: 'boots_greaves', name: 'Bottes de quartier-maître', category: 'boots', icon: 'leg-armor', minIlvl: 18, mult: 0.42, implicit: imp('moveSpd', () => 8) },
  { id: 'boots_sabatons', name: 'Bottes de capitaine', category: 'boots', icon: 'steeltoe-boots', minIlvl: 32, mult: 0.46, implicit: imp('moveSpd', () => 10) },
  // Anneaux
  { id: 'ring_band', name: 'Anneau de cuivre', category: 'ring', icon: 'ring', minIlvl: 1, mult: 0, implicit: imp('critChance', () => 2) },
  { id: 'ring_set', name: 'Bague sertie', category: 'ring', icon: 'diamond-ring', minIlvl: 10, mult: 0, implicit: imp('lifeSteal', () => 1) },
  { id: 'ring_signet', name: 'Chevalière de corsaire', category: 'ring', icon: 'ring', minIlvl: 25, mult: 0, implicit: imp('hpFlat', (l) => 10 + l * 1.5) },
  // Amulettes
  { id: 'amulet_pendant', name: 'Dent de requin', category: 'amulet', icon: 'gem-pendant', minIlvl: 1, mult: 0, implicit: imp('hpPct', () => 4) },
  { id: 'amulet_necklace', name: 'Collier de perles', category: 'amulet', icon: 'gem-necklace', minIlvl: 12, mult: 0, implicit: imp('elePct', () => 10) },
  { id: 'amulet_key', name: 'Clé de la Marée', category: 'amulet', icon: 'pendant-key', minIlvl: 28, mult: 0, implicit: imp('cdr', () => 5) },
  // Boucliers
  { id: 'shield_round', name: 'Targe de bois', category: 'shield', icon: 'checked-shield', minIlvl: 1, mult: 0.6, block: 12 },
  { id: 'shield_heater', name: 'Targe cloutée', category: 'shield', icon: 'shield', minIlvl: 6, mult: 0.7, block: 14 },
  { id: 'shield_viking', name: 'Targe de bosco', category: 'shield', icon: 'viking-shield', minIlvl: 14, mult: 0.76, block: 15 },
  { id: 'shield_pavise', name: 'Pavois de bastingage', category: 'shield', icon: 'bordered-shield', minIlvl: 26, mult: 0.9, block: 13 },
  { id: 'shield_spiked', name: 'Targe à pointes', category: 'shield', icon: 'edged-shield', minIlvl: 38, mult: 0.8, block: 16, implicit: imp('thorns', (l) => 5 + l) },
];

export const BASES_BY_ID: Record<string, ItemBase> = Object.fromEntries(ITEM_BASES.map((b) => [b.id, b]));

// ---------------------------------------------------------------------------
// FORMULES DE BASE
// ---------------------------------------------------------------------------

/** Dégâts moyens d'une arme de référence au niveau d'objet `ilvl`. */
export function weaponDamageAt(ilvl: number): number {
  return 6 + 2.4 * ilvl + 0.03 * ilvl * ilvl;
}

/** Défense d'une pièce de référence (multiplicateur 1) au niveau `ilvl`. */
export function defenseAt(ilvl: number): number {
  return 8 + 3.2 * ilvl;
}

// ---------------------------------------------------------------------------
// NOMS ET DESCRIPTIONS
// ---------------------------------------------------------------------------

export const NAME_HEADS: Record<'weapon' | 'armor' | 'jewel', readonly string[]> = {
  weapon: ['Croc', 'Fléau', 'Morsure', 'Murmure', 'Serment', 'Glas', 'Chant', 'Épine', 'Faim', 'Colère', 'Soupir', 'Écho', 'Griffe', 'Larme', 'Ruine', 'Lame'],
  armor: ['Rempart', 'Bastion', 'Égide', 'Voile', 'Peau', 'Linceul', 'Garde', 'Carapace', 'Mur', 'Manteau', 'Étreinte', 'Promesse', 'Veille'],
  jewel: ['Œil', 'Larme', 'Sceau', 'Cercle', 'Étoile', 'Cœur', 'Souffle', 'Prière', 'Énigme', 'Secret', 'Reflet', 'Présage'],
};

export const NAME_TAILS: readonly string[] = [
  'du Crépuscule', 'des Cendres', 'de l’Oubli', 'du Kraken', 'de la Veuve', 'des Damnés', 'du Roi mort', 'des Abysses',
  'de l’Aube grise', 'du Corbeau', 'des Lamentations', 'du Dernier Naufrage', 'de la Fosse aux noyés', 'des Sept Mers', 'du Pendu',
  'de l’Éclipse', 'des Profondeurs', 'du Requin blanc', 'de la Lune noire', 'des Mutins', 'du Serpent de mer', 'des Brumes',
  'du Bûcher', 'de la Marée', 'des Ossements', 'du Fléau rouge',
];

export const LORE_LINES: Record<'weapon' | 'armor' | 'jewel', readonly string[]> = {
  weapon: [
    'Le tranchant garde la mémoire de chaque gorge.',
    'Forgée dans une fosse où l’on ne revient pas.',
    'Son ancien porteur n’a pas eu le temps de crier.',
    'Le métal est froid, même près du feu.',
    'Gravée de runes que plus personne ne sait lire.',
    'On dit qu’elle a goûté le sang d’un roi.',
    'Équilibrée pour tuer, pas pour parader.',
  ],
  armor: [
    'Cabossée par cent batailles, toujours debout.',
    'Le cuir craque comme une vieille prière.',
    'Ses rivets ont été bénis, puis maudits.',
    'Elle a déjà vu mourir son précédent propriétaire.',
    'Lourde comme un serment.',
    'Le métal porte encore l’odeur de la cendre.',
  ],
  jewel: [
    'La gemme palpite, comme un cœur endormi.',
    'Murmure la nuit des noms oubliés.',
    'Un bijou de deuil, poli par les larmes.',
    'Sa lumière ne réchauffe pas.',
    'Trouvé au doigt d’un squelette souriant.',
    'L’argent en est noirci par le temps.',
  ],
};

export function nameGroup(cat: Category): 'weapon' | 'armor' | 'jewel' {
  if (WEAPON_CATEGORIES.includes(cat)) return 'weapon';
  if (cat === 'ring' || cat === 'amulet') return 'jewel';
  return 'armor';
}

export const RARITY_MATERIAL: Record<Rarity, string> = {
  [Rarity.Common]: 'iron',
  [Rarity.Uncommon]: 'steel',
  [Rarity.Rare]: 'bluesteel',
  [Rarity.Epic]: 'voidsteel',
  [Rarity.Legendary]: 'gold',
  [Rarity.Mythic]: 'obsidian',
};
