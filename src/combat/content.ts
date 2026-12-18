/**
 * CONTENU DU COMBAT — ennemis, élites, boss et rencontres des 5 actes.
 *
 * Principe de difficulté : on n'augmente pas seulement les PV. Chaque palier
 * (Début → Ultime) ajoute des mécaniques qui demandent des décisions :
 * - attaques PARABLES (or) : parer au bon moment, ou changer de couloir ;
 * - attaques IMPARABLES (rouge) : il faut changer de couloir ;
 * - attaques de ZONE totale (violet) : impossible d'esquiver, il faut parer ;
 * - REGARD (bleu nuit) : parer est puni, il faut esquiver ;
 * - canalisations à interrompre (Frappe puissante), boucliers à briser,
 *   zones persistantes qui réduisent l'espace, racines, invocations.
 * Les fenêtres de réaction raccourcissent avec les actes, les résistances
 * élémentaires deviennent décisives contre les boss 2 à 4.
 */

export type DmgType = 'physical' | 'fire' | 'poison' | 'void';

/** Couloirs visés : relatif au couloir du héros ciblé au début du télégraphe. */
export type LaneTarget = 'target' | 'adjacent' | 'allButOne' | 'all';

export interface AttackPattern {
  id: string;
  name: string;
  /** Durée du télégraphe (s), avant le multiplicateur de l'acte. */
  windup: number;
  /** Multiplicateur des dégâts de base de l'ennemi. */
  mult: number;
  type: DmgType;
  lanes: LaneTarget;
  /** Peut être paré (or). Sinon il faut esquiver (rouge). */
  parry: boolean;
  /** Parer est puni (dégâts doublés) : mécanique « Regard ». */
  punishParry?: boolean;
  /** Recharge propre au motif (s). */
  cd: number;
  weight: number;
  /** Nombre de coups successifs (combo), espacés de `gap` s. */
  hits?: number;
  gap?: number;
  /** Laisse une zone persistante sur les couloirs touchés. */
  hazard?: { dur: number; dps: number; type: DmgType };
  /** Applique un poison : fraction des dégâts par seconde pendant `dur`. */
  dot?: { dur: number; frac: number };
  /** Projectile (visuel) plutôt que coup au contact. */
  ranged?: boolean;
  /** Canalisation interrompable par la Frappe puissante. */
  channel?: 'summon' | 'heal' | 'shield';
  /** Immobilise le héros touché (il ne peut plus changer de couloir). */
  root?: number;
  /** Motif disponible à partir de cette phase (boss). */
  minPhase?: number;
  /** Motif forcé immédiatement après celui-ci. */
  then?: string;
}

export type Look = 'skeleton' | 'archer' | 'brute' | 'caster' | 'shade' | 'warden' | 'briarmother' | 'drownedking' | 'velzhar';

export interface EnemyDef {
  id: string;
  name: string;
  look: Look;
  hp: number;
  dmg: number;
  /** Délai moyen entre deux attaques (s). */
  tempo: number;
  patterns: AttackPattern[];
  /** Couleur d'accent (yeux, magie). */
  accent: string;
  /** Teinte du corps. */
  tint: string;
  boss?: BossDef;
  /** Hauteur relative du sprite. */
  size: number;
}

export interface BossPhase {
  /** Seuil de PV (fraction) déclenchant la phase. */
  at: number;
  text: string;
  summon?: { id: string; count: number };
  /** Accélère le boss (multiplicateur de télégraphe et de tempo). */
  haste?: number;
  /** Assombrit l'arène (effet d'environnement). */
  darken?: boolean;
  /** Le boss lance immédiatement ce motif. */
  cast?: string;
}

export interface BossDef {
  title: string;
  intro: string;
  phases: BossPhase[];
  /** Point faible affiché au joueur avant le combat (choix d'équipement). */
  hint: string;
  element: DmgType;
}

// ---------------------------------------------------------------------------
// Barèmes par acte (calibrés sur le héros de référence de chaque palier :
// voir tests/combat.test.ts). hp = PV d'un ennemi de base, phys/ele = dégâts
// bruts d'un coup normal (physique réduit par la Défense, élémentaire par la
// résistance correspondante).
// ---------------------------------------------------------------------------

export interface ActCombat {
  hp: number;
  phys: number;
  ele: number;
  /** Multiplicateur des télégraphes : les fenêtres de réaction raccourcissent. */
  windup: number;
  /** Puissance recommandée affichée. */
  power: number;
}

export const ACT_COMBAT: readonly ActCombat[] = [
  { hp: 500, phys: 38, ele: 24, windup: 1.15, power: 440 },
  { hp: 2100, phys: 85, ele: 48, windup: 1.0, power: 1050 },
  { hp: 4800, phys: 165, ele: 88, windup: 0.9, power: 2300 },
  { hp: 9200, phys: 240, ele: 124, windup: 0.82, power: 3900 },
  { hp: 13500, phys: 330, ele: 170, windup: 0.78, power: 5600 },
];

/** Multiplicateur de PV des ennemis selon le nombre de joueurs. */
export function partyHpMult(n: number): number {
  return 1 + 0.8 * (Math.max(1, n) - 1);
}

// ---------------------------------------------------------------------------
// Motifs d'attaque réutilisables
// ---------------------------------------------------------------------------

const strike = (o: Partial<AttackPattern> = {}): AttackPattern => ({ id: 'strike', name: 'Coup', windup: 0.85, mult: 1, type: 'physical', lanes: 'target', parry: true, cd: 0, weight: 3, ...o });
const heavy = (o: Partial<AttackPattern> = {}): AttackPattern => ({ id: 'heavy', name: 'Coup écrasant', windup: 1.35, mult: 2.6, type: 'physical', lanes: 'target', parry: false, cd: 5, weight: 2, ...o });
const shot = (o: Partial<AttackPattern> = {}): AttackPattern => ({ id: 'shot', name: 'Tir', windup: 1.0, mult: 0.9, type: 'physical', lanes: 'target', parry: true, cd: 0, weight: 3, ranged: true, ...o });
const volley = (o: Partial<AttackPattern> = {}): AttackPattern => ({ id: 'volley', name: 'Salve', windup: 1.35, mult: 0.85, type: 'physical', lanes: 'allButOne', parry: false, cd: 6, weight: 1.5, ranged: true, ...o });

// ---------------------------------------------------------------------------
// Ennemis par acte (même archétypes, identités et éléments différents)
// ---------------------------------------------------------------------------

const E: EnemyDef[] = [
  // ===== ACTE 1 — Crypte des Oubliés (physique, apprentissage) =====
  { id: 'a1_skel', name: 'Squelette légionnaire', look: 'skeleton', hp: 1, dmg: 1, tempo: 2.2, accent: '#7fd3ff', tint: '#d8d0bc', size: 1, patterns: [strike({ weight: 4 }), strike({ id: 'double', name: 'Double taille', hits: 2, gap: 0.45, mult: 0.7, cd: 5, weight: 1.5 })] },
  { id: 'a1_archer', name: 'Arquebusier squelette', look: 'archer', hp: 0.75, dmg: 1, tempo: 2.6, accent: '#7fd3ff', tint: '#cfc6b0', size: 0.95, patterns: [shot(), volley({ weight: 1 })] },
  { id: 'a1_brute', name: 'Bourreau', look: 'brute', hp: 2.4, dmg: 1.15, tempo: 2.8, accent: '#ffb347', tint: '#bfb39a', size: 1.35, patterns: [strike({ windup: 1, mult: 1.2, weight: 2 }), heavy({ weight: 2.5 })] },
  {
    id: 'a1_necro', name: 'Sorcière du cimetière', look: 'caster', hp: 0.9, dmg: 0.9, tempo: 2.8, accent: '#9d7bff', tint: '#2a2433', size: 1.05,
    patterns: [strike({ id: 'bolt', name: 'Trait d’ombre', type: 'void', ranged: true, windup: 1, mult: 1.1 }), { id: 'raise', name: 'Rappel des morts', windup: 3, mult: 0, type: 'void', lanes: 'target', parry: false, cd: 14, weight: 2, channel: 'summon' }],
  },
  // ===== ACTE 2 — Forêt Cendrée (poison, zones) =====
  { id: 'a2_ghoul', name: 'Goule', look: 'skeleton', hp: 1, dmg: 1, tempo: 2.0, accent: '#c9ff6a', tint: '#6b6a55', size: 1, patterns: [strike({ weight: 4 }), strike({ id: 'rake', name: 'Griffes', hits: 3, gap: 0.35, mult: 0.5, cd: 5, weight: 1.5, type: 'poison', dot: { dur: 3, frac: 0.15 } })] },
  { id: 'a2_thorn', name: 'Contrebandier mort', look: 'archer', hp: 0.8, dmg: 1, tempo: 2.4, accent: '#c9ff6a', tint: '#4b5a34', size: 0.95, patterns: [shot({ type: 'poison', dot: { dur: 4, frac: 0.12 } }), volley({ type: 'poison', weight: 1.2 })] },
  { id: 'a2_sylvan', name: 'Goule alpha', look: 'brute', hp: 2.5, dmg: 1.15, tempo: 2.7, accent: '#d4ff4a', tint: '#3d3a2a', size: 1.4, patterns: [heavy({ weight: 2.5 }), heavy({ id: 'stomp', name: 'Piétinement', lanes: 'adjacent', mult: 1.9, windup: 1.5, cd: 6, weight: 1.5, hazard: { dur: 5, dps: 0.35, type: 'poison' } })] },
  {
    id: 'a2_druid', name: 'Sirène de mangrove', look: 'caster', hp: 0.9, dmg: 1, tempo: 2.6, accent: '#a6ff3d', tint: '#2a3020', size: 1.05,
    patterns: [strike({ id: 'spore', name: 'Spore', type: 'poison', ranged: true, windup: 1, dot: { dur: 4, frac: 0.15 } }), { id: 'bloom', name: 'Floraison toxique', windup: 1.4, mult: 0.6, type: 'poison', lanes: 'target', parry: false, cd: 7, weight: 2, ranged: true, hazard: { dur: 6, dps: 0.45, type: 'poison' } }, { id: 'mend', name: 'Sève régénératrice', windup: 3, mult: 0, type: 'poison', lanes: 'target', parry: false, cd: 12, weight: 1.5, channel: 'heal' }],
  },
  // ===== ACTE 3 — Citadelle Engloutie (feu froid, balayages) =====
  { id: 'a3_drowned', name: 'Pendu', look: 'skeleton', hp: 1, dmg: 1, tempo: 1.9, accent: '#4fd2ff', tint: '#55707a', size: 1, patterns: [strike({ weight: 4, windup: 0.75 }), strike({ id: 'lunge', name: 'Ruée', lanes: 'adjacent', parry: false, mult: 1.3, windup: 1.1, cd: 5, weight: 1.5 })] },
  { id: 'a3_xbow', name: 'Arquebusier damné', look: 'archer', hp: 0.8, dmg: 1.05, tempo: 2.4, accent: '#4fd2ff', tint: '#3e5660', size: 0.95, patterns: [shot({ windup: 0.9, mult: 1 }), volley({ type: 'fire', weight: 1.4 })] },
  { id: 'a3_colossus', name: 'Molosse damné', look: 'brute', hp: 2.6, dmg: 1.2, tempo: 2.6, accent: '#66e0ff', tint: '#5a4a48', size: 1.45, patterns: [heavy({ weight: 2 }), heavy({ id: 'sweep', name: 'Balayage', lanes: 'allButOne', mult: 1.6, windup: 1.4, cd: 6, weight: 2 })] },
  {
    id: 'a3_priest', name: 'Médecin de peste', look: 'caster', hp: 0.95, dmg: 1, tempo: 2.4, accent: '#5fe8ff', tint: '#1d2a33', size: 1.05,
    patterns: [strike({ id: 'coldfire', name: 'Flamme froide', type: 'fire', ranged: true, windup: 0.95, mult: 1.15 }), { id: 'ward', name: 'Égide glacée', windup: 3, mult: 0, type: 'fire', lanes: 'target', parry: false, cd: 13, weight: 1.5, channel: 'shield' }, { id: 'pyre', name: 'Bûcher froid', windup: 1.3, mult: 0.7, type: 'fire', lanes: 'adjacent', parry: false, cd: 8, weight: 1.5, ranged: true, hazard: { dur: 5, dps: 0.4, type: 'fire' } }],
  },
  // ===== ACTE 4 — Volcan (feu, tout combiné) =====
  { id: 'a4_spawn', name: 'Calciné', look: 'shade', hp: 1, dmg: 1, tempo: 1.8, accent: '#ff2d55', tint: '#1a1020', size: 1, patterns: [strike({ weight: 4, windup: 0.7, type: 'fire' }), strike({ id: 'flurry', name: 'Frénésie', hits: 3, gap: 0.3, mult: 0.55, cd: 5, weight: 1.5 })] },
  { id: 'a4_eye', name: 'Flibustier calciné', look: 'archer', hp: 0.8, dmg: 1.05, tempo: 2.3, accent: '#ff4d7a', tint: '#2b1730', size: 0.95, patterns: [shot({ type: 'fire' }), { id: 'gaze', name: 'Regard de braise', windup: 1.1, mult: 1.3, type: 'fire', lanes: 'target', parry: false, punishParry: true, cd: 6, weight: 2, ranged: true }] },
  { id: 'a4_devourer', name: 'Brasier', look: 'brute', hp: 2.7, dmg: 1.2, tempo: 2.5, accent: '#ff2d55', tint: '#24141f', size: 1.5, patterns: [heavy({ weight: 2, type: 'fire' }), heavy({ id: 'maw', name: 'Gueule béante', lanes: 'allButOne', mult: 1.7, windup: 1.35, cd: 6, weight: 2, type: 'fire', hazard: { dur: 6, dps: 0.4, type: 'fire' } })] },
  {
    id: 'a4_voice', name: 'Damné', look: 'caster', hp: 1, dmg: 1.05, tempo: 2.3, accent: '#ff3d6e', tint: '#150b18', size: 1.1,
    patterns: [strike({ id: 'whisper', name: 'Cendre ardente', type: 'fire', ranged: true, windup: 0.9, mult: 1.15 }), { id: 'chorus', name: 'Pluie de cendres', windup: 1.2, mult: 1, type: 'fire', lanes: 'all', parry: true, cd: 7, weight: 1.5, ranged: true }, { id: 'call', name: 'Appel du brasier', windup: 3, mult: 0, type: 'fire', lanes: 'target', parry: false, cd: 13, weight: 1.5, channel: 'summon' }],
  },
  // ===== ACTE 5 — Ys la Noyée (malédiction et froid des abysses, lot 6) =====
  { id: 'a5_drowned', name: 'Noyé d’Ys', look: 'skeleton', hp: 1.05, dmg: 1, tempo: 1.8, accent: '#6fe8ff', tint: '#2f5050', size: 1, patterns: [strike({ weight: 4, windup: 0.7, type: 'void' }), strike({ id: 'grasp', name: 'Étreinte des noyés', lanes: 'adjacent', parry: false, mult: 1.25, windup: 1.1, cd: 5, weight: 1.5 })] },
  { id: 'a5_guard', name: 'Garde maudit d’Ys', look: 'archer', hp: 0.85, dmg: 1.05, tempo: 2.3, accent: '#8af0ff', tint: '#3a2a30', size: 0.95, patterns: [shot({ type: 'void' }), { id: 'gaze', name: 'Regard des abysses', windup: 1.1, mult: 1.3, type: 'void', lanes: 'target', parry: false, punishParry: true, cd: 6, weight: 2, ranged: true }, volley({ type: 'physical', weight: 1.2 })] },
  { id: 'a5_crab', name: 'Crabe de corail', look: 'brute', hp: 2.9, dmg: 1.2, tempo: 2.5, accent: '#ff7a84', tint: '#5a1830', size: 1.4, patterns: [heavy({ weight: 2 }), heavy({ id: 'pincer', name: 'Pinces de corail', hits: 2, gap: 0.4, mult: 0.9, windup: 1.2, cd: 5, weight: 2 }), heavy({ id: 'tide', name: 'Lame de fond', lanes: 'allButOne', mult: 1.6, windup: 1.4, cd: 7, weight: 1.5 })] },
  {
    id: 'a5_bell', name: 'Capitaine noyé', look: 'caster', hp: 1.05, dmg: 1.05, tempo: 2.3, accent: '#c8fff4', tint: '#123038', size: 1.1,
    patterns: [strike({ id: 'brine', name: 'Saumure', type: 'physical', ranged: true, windup: 0.9, mult: 1.15 }), { id: 'knell', name: 'Glas', windup: 1.2, mult: 1, type: 'void', lanes: 'all', parry: true, cd: 7, weight: 1.5, ranged: true }, { id: 'call', name: 'Appel des noyés', windup: 3, mult: 0, type: 'void', lanes: 'target', parry: false, cd: 13, weight: 1.5, channel: 'summon' }],
  },
];

// ---------------------------------------------------------------------------
// Boss d'acte
// ---------------------------------------------------------------------------

const BOSSES: EnemyDef[] = [
  {
    id: 'warden', name: 'Le Roi squelette', look: 'warden', hp: 12, dmg: 1.1, tempo: 1.55, accent: '#7fd3ff', tint: '#cfc6b0', size: 1.56,
    patterns: [
      strike({ name: 'Taille', mult: 1.3, windup: 0.9, weight: 3 }),
      strike({ id: 'combo', name: 'Double taille', hits: 2, gap: 0.5, mult: 1, cd: 5, weight: 2 }),
      heavy({ name: 'Couperet', mult: 3, windup: 1.45, cd: 6, weight: 2 }),
      heavy({ id: 'quake', name: 'Fracas des tombes', lanes: 'allButOne', mult: 2, windup: 1.7, cd: 9, weight: 2, minPhase: 1 }),
    ],
    boss: {
      title: 'Seigneur du cimetière',
      intro: 'Sous sa couronne, les os du port se lèvent pour lui.',
      hint: 'Gardez contre ses tailles (or), brisez le Couperet (rouge). Faible au feu.',
      element: 'physical',
      phases: [
        { at: 0.6, text: 'Le Roi squelette appelle ses légionnaires !', summon: { id: 'a1_skel', count: 2 }, cast: 'quake' },
        { at: 0.25, text: 'La fureur du Roi squelette s’éveille.', haste: 0.82 },
      ],
    },
  },
  {
    id: 'briarmother', name: 'La Reine de la mangrove', look: 'briarmother', hp: 12.5, dmg: 1.1, tempo: 1.5, accent: '#c9ff6a', tint: '#3d3a2a', size: 2.2,
    patterns: [
      strike({ name: 'Fouet de ronces', type: 'poison', mult: 1.1, dot: { dur: 4, frac: 0.15 }, weight: 3 }),
      volley({ id: 'spores', name: 'Nuée de spores', type: 'poison', mult: 1, dot: { dur: 4, frac: 0.2 }, cd: 6, weight: 2 }),
      { id: 'roots', name: 'Racines', windup: 1.2, mult: 0.4, type: 'poison', lanes: 'target', parry: false, cd: 11, weight: 2, root: 3, then: 'crush', minPhase: 1 },
      heavy({ id: 'crush', name: 'Étreinte', type: 'poison', mult: 3, windup: 1.8, cd: 99, weight: 0 }),
      { id: 'thicket', name: 'Fourré vénéneux', windup: 1.5, mult: 0.5, type: 'poison', lanes: 'target', parry: false, cd: 8, weight: 2, hazard: { dur: 7, dps: 0.5, type: 'poison' } },
    ],
    boss: {
      title: 'Cœur de la Mangrove',
      intro: 'Chaque racine de la mangrove lui obéit.',
      hint: 'Résistance au poison recommandée. Interrompez ses canalisations avec Briser. Faible au feu.',
      element: 'poison',
      phases: [
        { at: 0.5, text: 'La mangrove répond à son appel !', summon: { id: 'a2_thorn', count: 2 }, cast: 'roots' },
        { at: 0.2, text: 'La Reine de la mangrove se déchaîne.', haste: 0.8 },
      ],
    },
  },
  {
    id: 'drownedking', name: 'Le Docteur Corbeau', look: 'drownedking', hp: 13, dmg: 1.3, tempo: 1.35, accent: '#5fe8ff', tint: '#55707a', size: 2.2,
    patterns: [
      strike({ name: 'Trident', mult: 1.25, windup: 0.85, weight: 3 }),
      heavy({ id: 'tide', name: 'Marée', lanes: 'allButOne', mult: 2.2, windup: 1.4, cd: 5, weight: 2.5 }),
      strike({ id: 'coldflame', name: 'Flamme froide', type: 'fire', ranged: true, mult: 1.2, windup: 0.9, weight: 2, cd: 3 }),
      { id: 'crown', name: 'Masque de flamme froide', windup: 8, mult: 0, type: 'fire', lanes: 'all', parry: false, cd: 99, weight: 0, channel: 'shield' },
      { id: 'deluge', name: 'Déferlante', windup: 0.6, mult: 7, type: 'fire', lanes: 'all', parry: false, cd: 99, weight: 0 },
    ],
    boss: {
      title: 'Maître du Marais des pendus',
      intro: 'Son masque de corbeau cache une flamme qui ne réchauffe pas.',
      hint: 'Résistance au feu recommandée. Brisez son bouclier avant la Déferlante : Briser inflige ×3 aux boucliers.',
      element: 'fire',
      phases: [
        { at: 0.66, text: 'Le masque s’embrase de froid…', cast: 'crown' },
        { at: 0.33, text: 'Le masque s’embrase de nouveau !', cast: 'crown', haste: 0.85 },
      ],
    },
  },
  {
    id: 'velzhar', name: 'Le Golem de lave', look: 'velzhar', hp: 13.5, dmg: 1.1, tempo: 1.35, accent: '#ff6a2a', tint: '#1a0c08', size: 2.4,
    patterns: [
      { id: 'blade', name: 'Poing de lave', windup: 1.0, mult: 1.5, type: 'fire', lanes: 'all', parry: true, cd: 4, weight: 2.5 },
      { id: 'gaze', name: 'Regard du Golem', windup: 1.1, mult: 2, type: 'fire', lanes: 'target', parry: false, punishParry: true, cd: 4, weight: 2.5, ranged: true },
      strike({ name: 'Griffe', type: 'fire', mult: 1.2, windup: 0.75, weight: 2 }),
      { id: 'rift', name: 'Coulée', windup: 1.4, mult: 0.8, type: 'fire', lanes: 'target', parry: false, cd: 9, weight: 2, hazard: { dur: 8, dps: 0.5, type: 'fire' } },
      heavy({ id: 'collapse', name: 'Effondrement', lanes: 'allButOne', type: 'fire', mult: 2.4, windup: 1.3, cd: 6, weight: 3, minPhase: 2 }),
    ],
    boss: {
      title: 'Cœur du Volcan',
      intro: 'La montagne s’est levée. Il ne reste que lui.',
      hint: 'Résistance au feu recommandée ; il craint le givre. Gardez contre le Poing (violet), mais jamais contre le Regard (bleu) : frappez.',
      element: 'fire',
      phases: [
        { at: 0.5, text: 'La fumée du Volcan engloutit la lumière.', darken: true, summon: { id: 'a4_spawn', count: 2 } },
        { at: 0.2, text: 'Le Golem de lave s’effondre sur vous !', haste: 0.8, cast: 'collapse' },
      ],
    },
  },
  {
    id: 'ysking', name: 'Le Roi d’Ys', look: 'drownedking', hp: 19, dmg: 1.4, tempo: 1.35, accent: '#6fe8ff', tint: '#0e2830', size: 2.4,
    patterns: [
      { id: 'knell', name: 'Grand glas', windup: 1.0, mult: 1.5, type: 'void', lanes: 'all', parry: true, cd: 4, weight: 2.5, ranged: true },
      { id: 'gaze', name: 'Regard du Roi noyé', windup: 1.1, mult: 2, type: 'void', lanes: 'target', parry: false, punishParry: true, cd: 4, weight: 2.5, ranged: true },
      strike({ name: 'Trident', type: 'physical', mult: 1.25, windup: 0.75, weight: 2 }),
      { id: 'undertow', name: 'Ressac', windup: 1.4, mult: 0.8, type: 'physical', lanes: 'target', parry: false, cd: 9, weight: 2, hazard: { dur: 8, dps: 0.5, type: 'physical' } },
      heavy({ id: 'flood', name: 'Marée engloutissante', lanes: 'allButOne', type: 'void', mult: 2.4, windup: 1.3, cd: 6, weight: 3, minPhase: 2 }),
    ],
    boss: {
      title: 'Seigneur de la cité engloutie',
      intro: 'Les cloches d’Ys sonnent pour vous. Le Roi se lève de son trône de corail.',
      hint: 'Résistance aux malédictions recommandée ; il craint le feu. Gardez contre le Grand glas (violet), jamais contre le Regard (bleu) : frappez.',
      element: 'void',
      phases: [
        { at: 0.5, text: 'Les cloches d’Ys appellent les noyés.', darken: true, summon: { id: 'a5_drowned', count: 2 } },
        { at: 0.2, text: 'La mer entière se referme sur vous !', haste: 0.8, cast: 'flood' },
      ],
    },
  },
];

// ---------------------------------------------------------------------------
// Surprises des salles (lot 4.2, D23) : hors bestiaire des zones, même barème que la zone où on les croise.
// ---------------------------------------------------------------------------

const SPECIAL: EnemyDef[] = [
  {
    id: 'mimic', name: 'Mimique', look: 'brute', hp: 3.2, dmg: 1.15, tempo: 2.4, accent: '#ffcf5a', tint: '#6a4a2a', size: 1.1,
    patterns: [strike({ name: 'Morsure', mult: 1.2, weight: 3 }), heavy({ id: 'gulp', name: 'Engloutir', mult: 2.4, cd: 4, weight: 2 })],
  },
  {
    id: 'captain', name: 'Capitaine Barbe-Cendre', look: 'warden', hp: 8, dmg: 1.15, tempo: 1.6, accent: '#ff9a3a', tint: '#3a2a22', size: 1.5,
    patterns: [
      strike({ name: 'Sabre', mult: 1.3, weight: 3 }),
      shot({ id: 'pistol', name: 'Pistolet', mult: 1.5, cd: 3, weight: 2 }),
      heavy({ id: 'broadside', name: 'Bordée', lanes: 'all', type: 'fire', mult: 1.8, cd: 6, weight: 2, ranged: true }),
    ],
    boss: {
      title: 'Gardien errant',
      intro: 'Sa barbe fume encore du dernier abordage.',
      hint: 'Gardez contre le Sabre (or), brisez la Bordée (rouge).',
      element: 'fire',
      phases: [{ at: 0.4, text: 'Barbe-Cendre allume ses mèches !', haste: 0.85, cast: 'broadside' }],
    },
  },
];

export const ENEMIES: Record<string, EnemyDef> = Object.fromEntries([...E, ...BOSSES, ...SPECIAL].map((e) => [e.id, e]));

/** Gardien de chaque acte (même ordre que `ACTS`). */
export const BOSS_IDS = ['warden', 'briarmother', 'drownedking', 'velzhar', 'ysking'] as const;

export const ACT_ROSTER: readonly string[][] = [
  ['a1_skel', 'a1_archer', 'a1_brute', 'a1_necro'],
  ['a2_ghoul', 'a2_thorn', 'a2_sylvan', 'a2_druid'],
  ['a3_drowned', 'a3_xbow', 'a3_colossus', 'a3_priest'],
  ['a4_spawn', 'a4_eye', 'a4_devourer', 'a4_voice'],
  ['a5_drowned', 'a5_guard', 'a5_crab', 'a5_bell'],
];

// ---------------------------------------------------------------------------
// Élites
// ---------------------------------------------------------------------------

export type EliteMod = 'armored' | 'vampiric' | 'frenzied' | 'cursed';

export const ELITE_MODS: Record<EliteMod, { name: string; text: string; color: string }> = {
  armored: { name: 'Blindé', text: '−60 % de dégâts subis tant que son armure n’est pas brisée par une Frappe puissante.', color: '#c9d2dc' },
  vampiric: { name: 'Vampirique', text: 'Se soigne de 40 % des dégâts qu’il inflige.', color: '#ff4d6a' },
  frenzied: { name: 'Frénétique', text: 'Attaque bien plus vite, télégraphes plus courts.', color: '#ffb347' },
  cursed: { name: 'Maudit', text: 'Laisse une zone maudite en mourant. Lâche un Sceau maudit.', color: '#9dff5c' },
};

export const ELITE_HP = 2.6;
export const ELITE_DMG = 1.2;

// ---------------------------------------------------------------------------
// Rencontres
// ---------------------------------------------------------------------------

export interface SpawnDef {
  id: string;
  lane: number;
  /** 0 = rang avant, 1 = rang arrière. */
  row: number;
  elite?: EliteMod;
}

export interface Encounter {
  kind: 'fight' | 'elite' | 'boss';
  spawns: SpawnDef[];
  /** Renforts déclenchés quand il reste ≤ n ennemis. */
  wave2?: SpawnDef[];
}

/** Rencontres possibles par acte (indices dans ACT_ROSTER : 0 grunt, 1 archer, 2 brute, 3 caster). */
const FIGHTS: number[][][] = [
  [[0, 0], [0, 1], [0, 0, 1]],
  [[0, 1, 0], [2, 0], [0, 3, 0], [1, 1, 0]],
  [[2, 1, 0], [0, 3, 1], [0, 0, 0, 1]],
  [[2, 3, 1], [0, 2, 0, 1], [1, 3, 1]],
  [[2, 3, 0], [0, 2, 1, 0], [1, 3, 0, 1]],
];

export function buildEncounter(act: number, kind: Encounter['kind'], depth: number, rand: () => number): Encounter {
  const roster = ACT_ROSTER[act - 1];
  const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  if (kind === 'boss') {
    const bossId = BOSS_IDS[act - 1];
    return { kind, spawns: [{ id: bossId, lane: 1, row: 1 }] };
  }
  // Profondeur : les premières salles de l'acte 1 restent douces (apprentissage).
  const tier = Math.min(FIGHTS.length - 1, (act - 1) + (depth >= 2 && act < 5 ? 1 : 0));
  const layout = pick(FIGHTS[Math.min(FIGHTS.length - 1, act === 1 && depth === 0 ? 0 : tier)]);
  const lanesFor = (n: number) => (n === 1 ? [1] : n === 2 ? (rand() < 0.5 ? [0, 2] : [1, rand() < 0.5 ? 0 : 2]) : n === 3 ? [0, 1, 2] : [0, 1, 2, 1]);
  const lanes = lanesFor(layout.length);
  const spawns: SpawnDef[] = layout.map((idx, i) => ({ id: roster[idx], lane: lanes[i], row: i >= 3 || idx === 1 || idx === 3 ? 1 : 0 }));
  if (kind === 'elite') {
    const mods: EliteMod[] = ['armored', 'vampiric', 'frenzied', 'cursed'];
    // l'élite est l'ennemi le plus robuste de la rencontre
    let best = 0;
    for (let i = 0; i < spawns.length; i++) if (ENEMIES[spawns[i].id].hp > ENEMIES[spawns[best].id].hp) best = i;
    spawns[best].elite = pick(mods);
    if (spawns.length > 2) spawns.splice(spawns.length - 1, 1);
  }
  const enc: Encounter = { kind, spawns };
  if (depth >= 2 && kind === 'fight' && act >= 2) enc.wave2 = [{ id: roster[0], lane: Math.floor(rand() * 3), row: 0 }];
  return enc;
}

// ---------------------------------------------------------------------------
// Faiblesses et résistances (combat au tour par tour, lot 3, D22). Une faiblesse multiplie la part de dégâts de cet
// élément par WEAK_MULT, une résistance par RESIST_MULT. Révélées au bestiaire après le premier ennemi de ce type
// vaincu, ou dès qu'un coup les touche.
// ---------------------------------------------------------------------------

export type HitElement = 'physical' | 'fire' | 'frost' | 'poison' | 'void';
export const WEAK_MULT = 1.5;
export const RESIST_MULT = 0.6;
export const ELEMENT_LABEL: Record<HitElement, string> = { physical: 'physique', fire: 'feu', frost: 'givre', poison: 'poison', void: 'ombre' };

export const AFFINITY: Record<string, { weak: HitElement; resist?: HitElement }> = {
  a1_skel: { weak: 'fire', resist: 'poison' },
  a1_archer: { weak: 'physical' },
  a1_brute: { weak: 'poison', resist: 'physical' },
  a1_necro: { weak: 'physical', resist: 'void' },
  a2_ghoul: { weak: 'fire', resist: 'poison' },
  a2_thorn: { weak: 'frost' },
  a2_sylvan: { weak: 'fire', resist: 'poison' },
  a2_druid: { weak: 'physical', resist: 'poison' },
  a3_drowned: { weak: 'fire', resist: 'frost' },
  a3_xbow: { weak: 'physical' },
  a3_colossus: { weak: 'poison', resist: 'physical' },
  a3_priest: { weak: 'physical', resist: 'fire' },
  a4_spawn: { weak: 'frost', resist: 'fire' },
  a4_eye: { weak: 'physical', resist: 'void' },
  a4_devourer: { weak: 'frost', resist: 'fire' },
  a4_voice: { weak: 'physical', resist: 'void' },
  warden: { weak: 'fire' },
  briarmother: { weak: 'fire', resist: 'poison' },
  drownedking: { weak: 'poison', resist: 'fire' },
  velzhar: { weak: 'frost', resist: 'fire' },
  a5_drowned: { weak: 'fire', resist: 'frost' },
  a5_guard: { weak: 'physical', resist: 'void' },
  a5_crab: { weak: 'poison', resist: 'physical' },
  a5_bell: { weak: 'fire', resist: 'frost' },
  ysking: { weak: 'fire', resist: 'void' },
  mimic: { weak: 'fire', resist: 'physical' },
  captain: { weak: 'frost', resist: 'fire' },
};
