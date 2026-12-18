/**
 * TurnCombat — combat au tour par tour, difficile mais rapide (lot 3, D15, D22). Déterministe (graine + commandes),
 * sans DOM : la même suite de commandes rejoue le même combat (validation serveur des duels, D3).
 *
 * Tour du joueur : 3 points d'action (PA). Frapper (1), Garde (1), Briser (2 : interrompt une attaque lourde ou une
 * canalisation, ×3 contre les boucliers, brise l'armure des élites Blindés), Compétence (2, tous les ennemis, recharge
 * 3 tours), Potion (1). Les intentions ennemies du tour suivant sont affichées pendant le tour du joueur.
 * Tour ennemi : chaque ennemi exécute son intention, une par une (≈ 0,6 s chacune).
 *
 * Garde : chaque charge absorbe un coup. Attaque parable (or) : aucun dégât. Attaque lourde (rouge) ou de zone
 * (violet, non parable) : dégâts réduits de moitié. Regard (bleu) : garder est puni (dégâts ×1,5).
 *
 * Émet les mêmes événements et la même vue que l'ancien combat en temps réel : le rendu (ArenaRenderer) est réutilisé.
 */
import { ACTS } from '../config/gameConfig';
import { Rng } from '../core/rng';
import { CharacterStats, defenseReduction } from '../game/stats';
import type { PowerId } from '../loot/uniques';
import type { CombatEvent, CombatOptions, CombatView, EnemyView, HeroView, RunMods, WeaponStyle } from './CombatSim';
import { NO_MODS } from './CombatSim';
import { ACT_COMBAT, ACT_ROSTER, AFFINITY, AttackPattern, DmgType, ELEMENT_LABEL, ELITE_DMG, ELITE_HP, EliteMod, ENEMIES, EnemyDef, HitElement, RESIST_MULT, SpawnDef, WEAK_MULT } from './content';

export const TURN = {
  ap: 3,
  cost: { strike: 1, guard: 1, break: 2, skill: 2, potion: 1 } as const,
  skillCd: 3,
  guardMax: 3,
  potionHeal: 0.4,
  breakMult: 1.5,
  breakShield: 3,
  skillMult: 0.8,
  /**
   * Calibrage par zone sur le héros de référence (tests/turn.test.ts) : un ennemi de base tombe en ≈ 3 coups,
   * un coup ennemi ôte ≈ 10 % des PV. Le boss a moins de PV relatifs (ses phases ajoutent invocations et hâte).
   */
  hpScale: [0.45, 0.27, 0.28, 0.25, 0.25],
  dmgScale: [1.4, 1.15, 0.95, 0.88, 0.85],
  bossHp: 0.5,
  /** Durées (s) : action du joueur, armé et pas d'une action ennemie. */
  heroStep: 0.42,
  enemyWind: 0.34,
  enemyStep: 0.6,
  maxEnemies: 5,
} as const;

export type TurnAction = keyof typeof TURN.cost | 'end';
export type TurnCommand = { t: TurnAction } | { t: 'target'; uid: number };
export type IntentKind = 'strike' | 'heavy' | 'zone' | 'gaze' | 'channel' | 'stunned';

export interface IntentView {
  name: string;
  kind: IntentKind;
  /** Dégâts estimés pour le héros (après défense et résistance), tous coups compris. */
  dmg: number;
  hits: number;
  parry: boolean;
  interrupt: boolean;
  type: DmgType;
}

export interface TurnEnemyView extends EnemyView {
  intent: IntentView | null;
  /** Faiblesse connue (bestiaire) ou révélée pendant le combat. */
  weak: string | null;
  resist: string | null;
  isBoss: boolean;
  name: string;
}

export interface TurnView extends CombatView {
  enemies: TurnEnemyView[];
  turn: number;
  phase: 'player' | 'enemy' | 'over';
  busy: boolean;
  ap: number;
  apMax: number;
  guard: number;
  /** Coût de la prochaine Garde (0 avec Pas du vent, U22). */
  guardCost: number;
  skillCd: number;
  potions: number;
  targetUid: number | null;
  hpFrac: number;
}

interface Dot {
  perTurn: number;
  turns: number;
  type: DmgType;
}

interface Intent {
  p: AttackPattern;
  stunned: boolean;
  /** Seconde action d'un boss pressé : dégâts ×0,6. */
  quick?: boolean;
}

export interface TEnemy {
  uid: number;
  def: EnemyDef;
  lane: number;
  row: number;
  hp: number;
  hpMax: number;
  shield: number;
  shieldMax: number;
  elite?: EliteMod;
  armorBroken: boolean;
  alive: boolean;
  spawnAt: number;
  deadAt: number;
  isBoss: boolean;
  phase: number;
  hasted: boolean;
  forced: string | null;
  cds: Record<string, number>;
  intents: Intent[];
  dots: Dot[];
  /** Ennemi en train d'agir (vue : télégraphe). */
  acting: { p: AttackPattern; start: number; dur: number } | null;
}

export interface THero {
  id: string;
  name: string;
  style: WeaponStyle;
  stats: CharacterStats;
  mods: RunMods;
  powers: Set<PowerId>;
  hp: number;
  hpMax: number;
  alive: boolean;
  potions: number;
  ap: number;
  guard: number;
  skillCd: number;
  targetUid: number | null;
  dots: Dot[];
  rootNext: boolean;
  hasteUsed: boolean;
  /** Pas du vent : la première Garde du tour est gratuite. */
  freeGuard: boolean;
  /** Ressac : prochaine frappe ×3 après un coup paré. */
  ambush: boolean;
  strikes: number;
  hollow: Set<number>;
  dealt: number;
  taken: number;
  perfects: number;
  interrupts: number;
  weakHits: number;
}

export interface TurnCombatOptions extends CombatOptions {
  /** Identifiants d'ennemis dont la faiblesse est déjà connue (bestiaire). */
  knownWeak?: Iterable<string>;
}

type Step = { at: number; fn: () => void };

const RES_KEY: Record<Exclude<DmgType, 'physical'>, 'fireRes' | 'poisonRes' | 'voidRes'> = { fire: 'fireRes', poison: 'poisonRes', void: 'voidRes' };
const ROW_SLOTS: [number, number][] = [
  [1, 0],
  [0, 0],
  [2, 0],
  [0, 1],
  [2, 1],
  [1, 1],
];

export function intentKind(p: AttackPattern): IntentKind {
  if (p.channel) return 'channel';
  if (p.punishParry) return 'gaze';
  if (p.lanes === 'all') return 'zone';
  if (!p.parry) return 'heavy';
  return 'strike';
}

export function interruptible(p: AttackPattern): boolean {
  return !!p.channel || !!p.root || (!p.parry && !p.punishParry && p.mult >= 1.8);
}

export class TurnCombat {
  time = 0;
  readonly act: number;
  readonly heroes: THero[] = [];
  readonly enemies: TEnemy[] = [];
  outcome: 'running' | 'victory' | 'defeat' = 'running';
  darken = false;
  turn = 1;
  phase: 'player' | 'enemy' | 'over' = 'player';
  /** Commandes acceptées, dans l'ordre (rejeu serveur, D3). */
  readonly log: { turn: number; c: TurnCommand }[] = [];
  /** Ennemis dont la faiblesse est connue (bestiaire) ou révélée pendant ce combat. */
  readonly knownWeak: Set<string>;
  /** Faiblesses découvertes pendant ce combat (à consigner au bestiaire). */
  readonly revealed = new Set<string>();
  private steps: Step[] = [];
  private events: CombatEvent[] = [];
  private rng: Rng;
  private nextUid = 1;
  private wave2: SpawnDef[] | undefined;
  private readonly depthScale: number;
  private readonly enemyLevel: number;

  constructor(opts: TurnCombatOptions) {
    this.act = opts.act;
    this.rng = new Rng(opts.seed ^ 0x7a3c19);
    this.depthScale = opts.depthScale ?? 1;
    this.enemyLevel = ACTS[opts.act - 1].enemyLevel;
    this.knownWeak = new Set(opts.knownWeak ?? []);
    for (const hi of opts.heroes) {
      const s = hi.stats;
      const mods = hi.mods ?? NO_MODS;
      const hpMax = Math.round(s.hpMax * mods.hp);
      this.heroes.push({
        id: hi.id,
        name: hi.name,
        style: hi.style,
        stats: s,
        mods,
        powers: new Set(s.powers),
        hp: Math.max(1, Math.round(hpMax * (hi.hpFrac ?? 1))),
        hpMax,
        alive: true,
        potions: hi.potions ?? 3,
        ap: TURN.ap,
        guard: 0,
        skillCd: 0,
        targetUid: null,
        dots: [],
        rootNext: false,
        hasteUsed: false,
        freeGuard: true,
        ambush: false,
        strikes: 0,
        hollow: new Set(),
        dealt: 0,
        taken: 0,
        perfects: 0,
        interrupts: 0,
        weakHits: 0,
      });
    }
    for (const sp of opts.encounter.spawns) this.spawn(sp);
    this.wave2 = opts.encounter.wave2;
    for (const e of this.enemies) this.chooseIntents(e);
    this.retarget(this.heroes[0]);
  }

  // =========================================================================
  // Mise en place
  // =========================================================================

  private spawn(sp: SpawnDef): TEnemy | null {
    const def = ENEMIES[sp.id];
    if (!def) return null;
    const c = ACT_COMBAT[this.act - 1];
    const isBoss = !!def.boss;
    const hpMax = Math.round(c.hp * def.hp * (sp.elite ? ELITE_HP : 1) * this.depthScale * TURN.hpScale[this.act - 1] * (isBoss ? TURN.bossHp : 1));
    const e: TEnemy = {
      uid: this.nextUid++,
      def,
      lane: sp.lane,
      row: sp.row,
      hp: hpMax,
      hpMax,
      shield: 0,
      shieldMax: 0,
      elite: sp.elite,
      armorBroken: false,
      alive: true,
      spawnAt: this.time,
      deadAt: 0,
      isBoss,
      phase: 0,
      hasted: false,
      forced: null,
      cds: {},
      intents: [],
      dots: [],
      acting: null,
    };
    this.enemies.push(e);
    this.emit({ k: 'spawn', uid: e.uid });
    return e;
  }

  private freeSlot(): [number, number] | null {
    for (const [lane, row] of ROW_SLOTS) if (!this.enemies.some((e) => e.alive && !e.isBoss && e.lane === lane && e.row === row)) return [lane, row];
    return null;
  }

  private summon(id: string, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.enemies.filter((e) => e.alive).length >= TURN.maxEnemies) return;
      const slot = this.freeSlot();
      if (!slot) return;
      const e = this.spawn({ id, lane: slot[0], row: slot[1] });
      if (e) this.chooseIntents(e);
    }
  }

  // =========================================================================
  // Intentions
  // =========================================================================

  private pickPattern(e: TEnemy): AttackPattern {
    if (e.forced) {
      const f = e.def.patterns.find((p) => p.id === e.forced);
      e.forced = null;
      if (f) return f;
    }
    const pool = e.def.patterns.filter((p) => p.weight > 0 && (p.minPhase ?? 0) <= e.phase && !(e.cds[p.id] > 0));
    // une canalisation d'invocation n'a pas de sens quand l'arène est pleine
    const full = this.enemies.filter((x) => x.alive).length >= TURN.maxEnemies;
    const ok = pool.filter((p) => !(p.channel === 'summon' && full) && !(p.channel === 'shield' && e.shield > 0) && !(p.channel === 'heal' && !this.enemies.some((x) => x.alive && x.hp < x.hpMax * 0.8)));
    const list = ok.length ? ok : e.def.patterns.filter((p) => p.weight > 0 && !p.channel);
    const tot = list.reduce((s, p) => s + p.weight, 0);
    let r = this.rng.next() * tot;
    for (const p of list) {
      r -= p.weight;
      if (r <= 0) return p;
    }
    return list[list.length - 1];
  }

  private chooseIntents(e: TEnemy): void {
    e.intents = [];
    const n = e.hasted ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const p = this.pickPattern(e);
      if (p.cd > 0) e.cds[p.id] = Math.max(1, Math.round(p.cd / 2.5)) + 1;
      if (p.then) e.forced = p.then;
      e.intents.push({ p, stunned: false, quick: i > 0 });
    }
  }

  /** Dégâts bruts d'un coup ennemi (avant défense du héros). */
  private rawHit(e: TEnemy, p: AttackPattern, quick = false): number {
    const c = ACT_COMBAT[this.act - 1];
    const base = p.type === 'physical' ? c.phys : c.ele;
    return base * e.def.dmg * p.mult * this.depthScale * TURN.dmgScale[this.act - 1] * (e.elite ? ELITE_DMG : 1) * (e.elite === 'frenzied' ? 1.15 : 1) * (quick ? 0.6 : 1);
  }

  /** Dégâts après défense et résistances du héros. */
  private reduce(h: THero, raw: number, type: DmgType): number {
    let d = raw;
    if (type === 'physical') d *= 1 - defenseReduction(h.stats.defense * h.mods.def, this.enemyLevel);
    else d *= 1 - Math.min(75, Math.max(-50, h.stats[RES_KEY[type]])) / 100;
    return d * Math.max(0.2, 1 + h.stats.dmgTaken / 100) * h.mods.taken;
  }

  // =========================================================================
  // Commandes du joueur
  // =========================================================================

  get busy(): boolean {
    return this.steps.length > 0;
  }

  canAct(a: TurnAction): boolean {
    const h = this.heroes[0];
    if (this.phase !== 'player' || this.busy || !h?.alive || this.outcome !== 'running') return false;
    if (a === 'end') return true;
    if (h.ap < this.cost(h, a)) return false;
    if (a === 'skill' && h.skillCd > 0) return false;
    if (a === 'potion' && (h.potions <= 0 || h.hp >= h.hpMax)) return false;
    if (a === 'guard' && h.guard >= TURN.guardMax) return false;
    if ((a === 'strike' || a === 'break') && !this.target(h)) return false;
    return true;
  }

  command(heroId: string, c: TurnCommand): boolean {
    const h = this.heroes.find((x) => x.id === heroId);
    if (!h) return false;
    if (c.t === 'target') {
      const e = this.enemies.find((x) => x.uid === c.uid && x.alive);
      if (!e) return false;
      h.targetUid = e.uid;
      this.log.push({ turn: this.turn, c });
      return true;
    }
    if (!this.canAct(c.t)) return false;
    this.log.push({ turn: this.turn, c });
    if (c.t === 'end') {
      this.startEnemyPhase();
      return true;
    }
    const free = c.t === 'guard' && this.cost(h, 'guard') === 0;
    h.ap -= this.cost(h, c.t);
    if (free) h.freeGuard = false;
    const t = this.time;
    switch (c.t) {
      case 'strike':
        this.doStrike(h, t);
        break;
      case 'guard':
        h.guard++;
        this.emit({ k: 'guard', hero: h.id, charges: h.guard });
        this.at(t + TURN.heroStep * 0.6, () => {});
        break;
      case 'break':
        this.doBreak(h, t);
        break;
      case 'skill':
        this.doSkill(h, t);
        break;
      case 'potion': {
        h.potions--;
        if (h.powers.has('pilgrim')) h.dots = h.dots.filter((d) => d.type !== 'poison');
        const amt = this.heal(h, h.hpMax * TURN.potionHeal * (h.powers.has('pilgrim') ? 1.5 : 1));
        this.emit({ k: 'potion', hero: h.id, amount: amt });
        this.at(t + TURN.heroStep * 0.6, () => {});
        break;
      }
    }
    // fin de tour automatique quand il ne reste rien d'utile à faire
    this.at(this.time + TURN.heroStep + 0.01, () => {
      if (this.outcome === 'running' && this.phase === 'player' && h.ap <= 0) this.startEnemyPhase();
    });
    return true;
  }

  /** Coût d'une action en PA pour ce héros (Pas du vent : première Garde du tour gratuite). */
  cost(h: THero, a: Exclude<TurnAction, 'end'>): number {
    if (a === 'guard' && h.freeGuard && h.powers.has('windStep')) return 0;
    return TURN.cost[a];
  }

  private target(h: THero): TEnemy | null {
    let e = this.enemies.find((x) => x.uid === h.targetUid && x.alive) ?? null;
    if (!e) {
      this.retarget(h);
      e = this.enemies.find((x) => x.uid === h.targetUid && x.alive) ?? null;
    }
    return e;
  }

  private retarget(h: THero | undefined): void {
    if (!h) return;
    const alive = this.enemies.filter((e) => e.alive);
    // priorité : le plus menaçant de devant (canalisation, coup lourd), sinon le premier rang
    const score = (e: TEnemy) => (e.row === 0 ? 10 : 0) + (e.intents.some((i) => interruptible(i.p)) ? 5 : 0) - e.lane * 0.1;
    alive.sort((a, b) => score(b) - score(a));
    h.targetUid = alive[0]?.uid ?? null;
  }

  private doStrike(h: THero, t: number): void {
    const e = this.target(h)!;
    h.strikes++;
    const ranged = h.style !== 'melee';
    this.emit({ k: 'swing', hero: h.id, to: e.uid, ranged });
    this.at(t + 0.14, () => {
      const n = h.powers.has('doubleStrike') ? 2 : 1;
      const amb = h.ambush ? 3 : 1;
      if (h.ambush) {
        h.ambush = false;
        this.emit({ k: 'proc', hero: h.id, power: 'tideAmbush' });
      }
      for (let i = 0; i < n; i++) this.hitEnemy(h, e, (i ? 0.6 : 1) * amb, 'attack', ranged);
      const others = this.enemies.filter((o) => o.alive && o !== e);
      if (h.powers.has('pierceVolley') && h.strikes % 3 === 0) for (const o of others) this.hitEnemy(h, o, 0.7, 'proc', ranged);
      else if (h.powers.has('chainShot')) for (const o of others.slice(0, 2)) this.hitEnemy(h, o, 0.5, 'proc', ranged);
    });
    this.at(t + TURN.heroStep, () => {});
  }

  private doBreak(h: THero, t: number): void {
    const e = this.target(h)!;
    this.emit({ k: 'swing', hero: h.id, to: e.uid, ranged: false });
    this.emit({ k: 'skill', hero: h.id, aoe: false });
    this.at(t + 0.2, () => {
      if (e.elite === 'armored' && !e.armorBroken) {
        e.armorBroken = true;
        this.emit({ k: 'armorBreak', uid: e.uid });
      }
      let interrupted = false;
      for (const it of e.intents) {
        if (!it.stunned && interruptible(it.p)) {
          it.stunned = true;
          interrupted = true;
        }
      }
      if (h.powers.has('stunStrike') && !interrupted) {
        for (const it of e.intents) it.stunned = true;
        interrupted = true;
      }
      if (interrupted) {
        h.interrupts++;
        this.emit({ k: 'interrupt', uid: e.uid, by: h.id });
        this.emit({ k: 'stun', uid: e.uid, dur: 1 });
      }
      this.hitEnemy(h, e, TURN.breakMult, 'skill', false, TURN.breakShield);
    });
    this.at(t + TURN.heroStep + 0.12, () => {});
  }

  private doSkill(h: THero, t: number): void {
    h.skillCd = TURN.skillCd - (h.powers.has('cataclysm') ? 1 : 0);
    this.emit({ k: 'skill', hero: h.id, aoe: true });
    const mult = TURN.skillMult * (h.powers.has('fireballStrike') ? 1.3 : 1) * (h.powers.has('cataclysm') ? 1.5 : 1);
    this.at(t + 0.22, () => {
      for (const e of this.enemies.filter((x) => x.alive)) this.hitEnemy(h, e, mult, 'skill', false);
    });
    this.at(t + TURN.heroStep + 0.15, () => {});
  }

  // =========================================================================
  // Dégâts infligés
  // =========================================================================

  private hitEnemy(h: THero, e: TEnemy, mult: number, kind: 'attack' | 'skill' | 'proc', ranged: boolean, shieldMult = 1): void {
    if (!e.alive || !h.alive) return;
    const s = h.stats;
    const roll = s.hitMin + (s.hitMax - s.hitMin) * this.rng.next();
    const els = s.elements as Record<HitElement, number>;
    const tot = Object.values(els).reduce((a, b) => a + b, 0) || 1;
    const aff = AFFINITY[e.def.id];
    let dmg = 0;
    let weak = false;
    let main: HitElement = 'physical';
    let mainPart = -1;
    for (const k of Object.keys(els) as HitElement[]) {
      const part = (roll * els[k]) / tot;
      if (part <= 0) continue;
      let m = 1;
      if (aff?.weak === k) {
        m = WEAK_MULT;
        if (part > roll * 0.15) weak = true;
      } else if (aff?.resist === k) m = RESIST_MULT;
      dmg += part * m;
      if (part > mainPart) {
        mainPart = part;
        main = k;
      }
    }
    const hollow = h.powers.has('hollowEye') && !h.hollow.has(e.uid);
    if (hollow) h.hollow.add(e.uid);
    const crit = this.rng.next() < s.critChance / 100 || hollow;
    if (crit) dmg *= s.critDmg / 100;
    dmg *= mult * h.mods.dmg;
    if (e.isBoss) dmg *= 1 + s.bossDmg / 100;
    if (h.powers.has('execute') && e.hp < e.hpMax * 0.3) dmg *= 2;
    if (h.powers.has('burnAmp') && e.dots.some((d) => d.type === 'fire')) dmg *= 1.2;
    if (e.elite === 'armored' && !e.armorBroken) dmg *= 0.4;
    dmg = Math.max(1, Math.round(dmg));
    const shown = dmg;
    if (e.shield > 0) {
      const absorbed = Math.min(e.shield, dmg * shieldMult);
      e.shield -= absorbed;
      dmg = Math.max(0, dmg - absorbed / shieldMult);
      if (e.shield <= 0.5) {
        e.shield = 0;
        this.emit({ k: 'shieldBreak', uid: e.uid });
      }
    }
    e.hp -= dmg;
    h.dealt += dmg;
    this.emit({ k: 'hit', from: h.id, to: e.uid, amount: shown, crit, el: main, kind, ranged });
    if (weak) {
      h.weakHits++;
      if (!this.knownWeak.has(e.def.id)) {
        this.knownWeak.add(e.def.id);
        this.revealed.add(e.def.id);
        this.emit({ k: 'weakness', uid: e.uid, text: `Faiblesse : ${ELEMENT_LABEL[aff!.weak]}` });
      }
    }
    // vol de vie
    let ls = s.lifeSteal;
    if (h.powers.has('bloodCrown')) ls += h.hp < h.hpMax * 0.5 ? 9 : 3;
    if (ls > 0) this.heal(h, dmg * (ls / 100), true);
    // effets d'objets uniques sur coup
    if (crit && h.powers.has('critHaste') && !h.hasteUsed) {
      h.hasteUsed = true;
      h.ap++;
      this.emit({ k: 'proc', hero: h.id, power: 'critHaste' });
    }
    if (e.alive && h.powers.has('briarVenom')) e.dots.push({ perTurn: shown * 0.25, turns: 2, type: 'poison' });
    if (e.alive && h.powers.has('frostHeart') && this.rng.next() < 0.2) {
      for (const it of e.intents) it.stunned = true;
      this.emit({ k: 'stun', uid: e.uid, dur: 1 });
    }
    if (e.alive && crit && h.powers.has('abyssCrit')) e.dots.push({ perTurn: shown * 0.3, turns: 2, type: 'void' });
    if (e.alive && h.powers.has('burnAmp')) {
      e.dots = e.dots.filter((d) => d.type !== 'fire');
      e.dots.push({ perTurn: shown * 0.15, turns: 2, type: 'fire' });
    }
    if (e.alive && crit && h.powers.has('deadGod') && kind !== 'proc') {
      const extra = Math.round(e.hpMax * (e.isBoss ? 0.005 : 0.02));
      e.hp -= extra;
      h.dealt += extra;
      this.emit({ k: 'hit', from: h.id, to: e.uid, amount: extra, crit: false, el: 'void', kind: 'proc', ranged: false });
    }
    this.checkEnemy(e);
  }

  private checkEnemy(e: TEnemy): void {
    if (!e.alive) return;
    // phases de boss
    const ph = e.def.boss?.phases;
    if (ph) {
      while (e.phase < ph.length && e.hp > 0 && e.hp <= e.hpMax * ph[e.phase].at) {
        const p = ph[e.phase++];
        this.emit({ k: 'phase', uid: e.uid, text: p.text, darken: !!p.darken });
        if (p.darken) this.darken = true;
        if (p.summon) this.summon(p.summon.id, p.summon.count);
        if (p.haste && p.haste <= 0.85) e.hasted = true;
        if (p.cast) {
          const f = e.def.patterns.find((x) => x.id === p.cast);
          if (f) e.intents = [{ p: f, stunned: false }, ...(e.hasted ? [{ p: this.pickPattern(e), stunned: false, quick: true }] : [])];
        }
      }
    }
    if (e.hp > 0) return;
    e.hp = 0;
    e.alive = false;
    e.deadAt = this.time;
    e.intents = [];
    this.emit({ k: 'death', uid: e.uid, boss: e.isBoss, elite: !!e.elite, lane: e.lane });
    if (this.knownWeak.has(e.def.id) === false && AFFINITY[e.def.id]) {
      this.knownWeak.add(e.def.id);
      this.revealed.add(e.def.id);
    }
    const alive = this.enemies.filter((x) => x.alive);
    if (this.wave2 && alive.length <= 1) {
      const w = this.wave2;
      this.wave2 = undefined;
      for (const sp of w) {
        const ne = this.spawn(sp);
        if (ne) this.chooseIntents(ne);
      }
    }
    const h = this.heroes[0];
    if (h && h.targetUid === e.uid) this.retarget(h);
    if (!this.enemies.some((x) => x.alive)) this.finish('victory');
  }

  // =========================================================================
  // Tour ennemi
  // =========================================================================

  private startEnemyPhase(): void {
    if (this.phase !== 'player' || this.outcome !== 'running') return;
    this.phase = 'enemy';
    let t = this.time + 0.15;
    // poisons et brûlures sur les ennemis
    this.at(t, () => {
      for (const e of this.enemies) {
        if (!e.alive || !e.dots.length) continue;
        let d = 0;
        for (const dot of e.dots) {
          d += dot.perTurn;
          dot.turns--;
        }
        e.dots = e.dots.filter((x) => x.turns > 0);
        const h = this.heroes[0];
        e.hp -= d;
        if (h) h.dealt += d;
        this.emit({ k: 'hit', from: h?.id ?? '', to: e.uid, amount: Math.round(d), crit: false, el: 'poison', kind: 'dot' });
        this.checkEnemy(e);
      }
    });
    const actors = this.enemies.filter((e) => e.alive);
    for (const e of actors) {
      for (const it of e.intents) {
        t += 0.05;
        const start = t;
        this.at(start, () => this.beginAction(e, it));
        this.at(start + TURN.enemyWind, () => this.resolveAction(e, it));
        t += TURN.enemyStep;
      }
    }
    this.at(t + 0.1, () => this.startPlayerTurn());
  }

  private beginAction(e: TEnemy, it: Intent): void {
    if (!e.alive || this.outcome !== 'running') return;
    if (it.stunned) return;
    const p = it.p;
    e.acting = { p, start: this.time, dur: TURN.enemyWind };
    const kind = intentKind(p);
    this.emit({ k: 'telegraph', uid: e.uid, pid: p.id, name: p.name, lanes: [1], dur: TURN.enemyWind, parry: p.parry, punish: !!p.punishParry, all: kind === 'zone', ranged: !!p.ranged, channel: p.channel });
  }

  private resolveAction(e: TEnemy, it: Intent): void {
    e.acting = null;
    if (!e.alive || this.outcome !== 'running') return;
    const h = this.heroes[0];
    if (!h?.alive) return;
    if (it.stunned) return;
    const p = it.p;
    if (p.channel === 'summon') {
      const roster = ACT_ROSTER[this.act - 1];
      this.summon(roster[0], e.isBoss ? 2 : 1);
      return;
    }
    if (p.channel === 'heal') {
      for (const o of this.enemies) {
        if (!o.alive) continue;
        const a = Math.min(o.hpMax - o.hp, o.hpMax * 0.22);
        if (a > 0) {
          o.hp += a;
          this.emit({ k: 'enemyHeal', uid: o.uid, amount: Math.round(a) });
        }
      }
      return;
    }
    if (p.channel === 'shield') {
      e.shieldMax = Math.round(e.hpMax * (e.isBoss ? 0.2 : 0.35));
      e.shield = e.shieldMax;
      this.emit({ k: 'shield', uid: e.uid, amount: e.shield });
      if (e.isBoss) e.forced = 'deluge';
      return;
    }
    // la Déferlante n'a lieu que si le masque (bouclier) tient encore
    if (p.id === 'deluge' && e.shield <= 0) {
      this.emit({ k: 'phase', uid: e.uid, text: 'Le masque est brisé : la Déferlante échoue.', darken: false });
      return;
    }
    this.emit({ k: 'impact', uid: e.uid, pid: p.id, lanes: [1], type: p.type, ranged: !!p.ranged });
    const hits = p.hits ?? 1;
    const kind = intentKind(p);
    for (let i = 0; i < hits && h.alive; i++) {
      let dmg = this.reduce(h, this.rawHit(e, p, it.quick), p.type);
      let parried = false;
      let blocked = false;
      let punished = false;
      if (kind === 'gaze' && h.guard > 0) {
        punished = true;
        dmg *= 1.5;
      } else if (h.guard > 0) {
        h.guard--;
        if (p.parry) {
          parried = true;
          h.perfects++;
          this.emit({ k: 'parry', hero: h.id, perfect: true, from: e.uid });
          // reflet : Miroir et Gardien renvoient le coup paré
          if (h.powers.has('mirrorParry')) this.hitEnemy(h, e, 0.9, 'proc', false);
          if (h.powers.has('wardenParry')) this.heal(h, h.hpMax * 0.08);
          if (h.powers.has('tideAmbush')) h.ambush = true;
          if (h.powers.has('ysBell')) {
            this.emit({ k: 'proc', hero: h.id, power: 'ysBell' });
            for (const o of this.enemies) if (o.alive) this.hitEnemy(h, o, 0.4, 'proc', false);
          }
          continue;
        }
        blocked = true;
        dmg *= 0.5;
      } else if (this.rng.next() < h.stats.block / 100) {
        blocked = true;
        dmg *= 0.5;
      }
      if (h.powers.has('voidVeil') && p.type === 'poison') dmg = 0;
      if (h.powers.has('voidVeil') && dmg > 0) {
        const def = dmg * 0.25;
        dmg -= def;
        h.dots.push({ perTurn: def / 2, turns: 2, type: 'void' });
      }
      dmg = Math.round(dmg);
      this.emit({ k: 'hurt', to: h.id, from: e.uid, amount: dmg, el: p.type, blocked, parried, punished });
      this.loseHp(h, dmg);
      if (e.elite === 'vampiric' && dmg > 0) {
        const a = Math.min(e.hpMax - e.hp, dmg * 0.4);
        if (a > 0) {
          e.hp += a;
          this.emit({ k: 'enemyHeal', uid: e.uid, amount: Math.round(a) });
        }
      }
      if (h.stats.thorns > 0 && dmg > 0 && e.alive) {
        e.hp -= h.stats.thorns;
        this.emit({ k: 'hit', from: h.id, to: e.uid, amount: Math.round(h.stats.thorns), crit: false, el: 'physical', kind: 'reflect' });
        this.checkEnemy(e);
      }
      if (dmg > 0 && p.dot && !(h.powers.has('voidVeil') && p.type === 'poison')) h.dots.push({ perTurn: this.reduce(h, this.rawHit(e, p), p.type) * p.dot.frac * 2, turns: 2, type: p.type });
      if (dmg > 0 && p.hazard) h.dots.push({ perTurn: this.reduce(h, ACT_COMBAT[this.act - 1].ele * p.hazard.dps * TURN.dmgScale[this.act - 1] * this.depthScale, p.hazard.type), turns: 2, type: p.hazard.type });
      if (p.root && dmg > 0) {
        h.rootNext = true;
        this.emit({ k: 'rooted', hero: h.id, dur: 1 });
      }
    }
  }

  private startPlayerTurn(): void {
    if (this.outcome !== 'running') return;
    const h = this.heroes[0];
    if (!h) return;
    // poisons sur le héros, régénération
    if (h.dots.length) {
      let d = 0;
      for (const dot of h.dots) {
        d += dot.perTurn;
        dot.turns--;
      }
      h.dots = h.dots.filter((x) => x.turns > 0);
      d = Math.round(d);
      if (d > 0) {
        this.emit({ k: 'hurt', to: h.id, from: 0, amount: d, el: 'poison', dot: true });
        this.loseHp(h, d);
        if (!h.alive) return;
      }
    }
    if (h.stats.regen > 0) this.heal(h, h.stats.regen * 2, true);
    this.turn++;
    this.phase = 'player';
    h.guard = 0;
    h.hasteUsed = false;
    h.freeGuard = true;
    h.ap = TURN.ap - (h.rootNext ? 1 : 0);
    h.rootNext = false;
    if (h.skillCd > 0) h.skillCd--;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      for (const k of Object.keys(e.cds)) if (e.cds[k] > 0) e.cds[k]--;
      this.chooseIntents(e);
    }
    if (!this.target(h)) this.retarget(h);
    this.emit({ k: 'turn', n: this.turn });
  }

  // =========================================================================
  // Héros
  // =========================================================================

  private loseHp(h: THero, dmg: number): void {
    h.hp -= dmg;
    h.taken += dmg;
    if (h.hp <= 0) {
      h.hp = 0;
      h.alive = false;
      this.emit({ k: 'heroDown', hero: h.id });
      this.finish('defeat');
    }
  }

  private heal(h: THero, amount: number, silent = false): number {
    if (!h.alive) return 0;
    let a = amount;
    if (h.powers.has('ironBlood')) a *= 1.25;
    const real = Math.min(h.hpMax - h.hp, a);
    h.hp += real;
    if (!silent && real > 0) this.emit({ k: 'heal', to: h.id, amount: real });
    return real;
  }

  private finish(r: 'victory' | 'defeat'): void {
    if (this.outcome !== 'running') return;
    this.outcome = r;
    this.phase = 'over';
    this.steps = [];
    for (const e of this.enemies) e.acting = null;
    this.emit({ k: 'end', result: r });
  }

  // =========================================================================
  // Temps
  // =========================================================================

  private at(t: number, fn: () => void): void {
    this.steps.push({ at: t, fn });
    this.steps.sort((a, b) => a.at - b.at);
  }

  /** Avance le temps : exécute les étapes dues (animation des actions). */
  update(dt: number): void {
    this.time += Math.min(0.25, Math.max(0, dt));
    while (this.steps.length && this.steps[0].at <= this.time) {
      const s = this.steps.shift()!;
      s.fn();
    }
  }

  /** Termine immédiatement toutes les étapes en attente (tests, simulation rapide). */
  flush(): void {
    let guard = 0;
    while (this.steps.length && guard++ < 10000) {
      const s = this.steps.shift()!;
      this.time = Math.max(this.time, s.at);
      s.fn();
    }
  }

  // =========================================================================
  // Sorties
  // =========================================================================

  private emit(ev: CombatEvent): void {
    this.events.push(ev);
  }

  drainEvents(): CombatEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  intentView(e: TEnemy, it: Intent): IntentView {
    const h = this.heroes[0];
    const p = it.p;
    const kind = it.stunned ? 'stunned' : intentKind(p);
    const raw = p.mult > 0 ? this.rawHit(e, p, it.quick) * (p.hits ?? 1) : 0;
    return { name: it.stunned ? 'Étourdi' : p.name, kind, dmg: h ? Math.round(this.reduce(h, raw, p.type)) : Math.round(raw), hits: p.hits ?? 1, parry: p.parry, interrupt: interruptible(p), type: p.type };
  }

  view(): TurnView {
    const h = this.heroes[0];
    const heroes: HeroView[] = this.heroes.map((x) => ({
      id: x.id,
      name: x.name,
      style: x.style,
      lane: 1,
      hp: x.hp,
      hpMax: x.hpMax,
      alive: x.alive,
      potions: x.potions,
      skillLeft: x.skillCd,
      skillCd: TURN.skillCd,
      parryLeft: 0,
      parrying: x.guard > 0,
      rooted: x.rootNext,
      invuln: false,
      poisoned: x.dots.length > 0,
      atkIn: 1,
    }));
    const enemies: TurnEnemyView[] = this.enemies.map((e) => {
      const aff = AFFINITY[e.def.id];
      const known = this.knownWeak.has(e.def.id);
      const a = e.acting;
      return {
        uid: e.uid,
        id: e.def.id,
        lane: e.lane,
        row: e.row,
        hp: e.hp,
        hpMax: e.hpMax,
        shield: e.shield,
        shieldMax: e.shieldMax,
        alive: e.alive,
        spawnAge: this.time - e.spawnAt,
        deadAge: e.alive ? 0 : this.time - e.deadAt,
        elite: e.elite,
        armorBroken: e.armorBroken,
        stunned: e.intents.length > 0 && e.intents.every((i) => i.stunned),
        burning: e.dots.some((d) => d.type === 'fire'),
        poisoned: e.dots.some((d) => d.type === 'poison'),
        cast: a ? { pid: a.p.id, name: a.p.name, lanes: [1], t: this.time - a.start, dur: a.dur, parry: a.p.parry, punish: !!a.p.punishParry, all: intentKind(a.p) === 'zone', channel: a.p.channel, ranged: !!a.p.ranged } : null,
        phase: e.phase,
        intent: e.alive && this.phase !== 'over' && e.intents[0] ? this.intentView(e, e.intents[0]) : null,
        weak: known && aff ? ELEMENT_LABEL[aff.weak] : null,
        resist: known && aff?.resist ? ELEMENT_LABEL[aff.resist] : null,
        isBoss: e.isBoss,
        name: e.def.name,
      };
    });
    return {
      time: this.time,
      act: this.act,
      heroes,
      enemies,
      hazards: [],
      outcome: this.outcome,
      darken: this.darken,
      turn: this.turn,
      phase: this.phase,
      busy: this.busy,
      ap: h?.ap ?? 0,
      apMax: TURN.ap,
      guard: h?.guard ?? 0,
      guardCost: h ? this.cost(h, 'guard') : TURN.cost.guard,
      skillCd: h?.skillCd ?? 0,
      potions: h?.potions ?? 0,
      targetUid: h?.targetUid ?? null,
      hpFrac: h ? h.hp / h.hpMax : 0,
    };
  }

  /** Toutes les intentions d'un ennemi (boss pressé : deux actions par tour). */
  intentsOf(uid: number): IntentView[] {
    const e = this.enemies.find((x) => x.uid === uid);
    return e && e.alive ? e.intents.map((i) => this.intentView(e, i)) : [];
  }

  summary(): { id: string; dealt: number; taken: number; perfects: number; dodges: number; hpFrac: number; potions: number; alive: boolean; turns: number; interrupts: number; weakHits: number }[] {
    return this.heroes.map((h) => ({ id: h.id, dealt: Math.round(h.dealt), taken: Math.round(h.taken), perfects: h.perfects, dodges: 0, hpFrac: h.hp / h.hpMax, potions: h.potions, alive: h.alive, turns: this.turn, interrupts: h.interrupts, weakHits: h.weakHits }));
  }
}
