/**
 * CombatSim — simulation de combat déterministe (graine), sans DOM.
 *
 * - Tourne à pas fixe (SIM_DT). En multijoueur, seul l'hôte l'exécute : les
 *   clients envoient leurs commandes (couloir, parade, frappe, potion, cible)
 *   et reçoivent des instantanés + des événements. Les statistiques d'un
 *   héros sont calculées par l'hôte à partir des objets vérifiés, jamais
 *   reçues telles quelles.
 * - Les impacts contre un héros distant sont résolus avec un délai égal à sa
 *   latence (compensation bornée), pour que parer reste juste en réseau.
 */
import { ACTS } from '../config/gameConfig';
import { Rng } from '../core/rng';
import { CharacterStats, defenseReduction } from '../game/stats';
import type { PowerId } from '../loot/uniques';
import { ACT_COMBAT, AttackPattern, DmgType, ELITE_DMG, ELITE_HP, EliteMod, Encounter, ENEMIES, EnemyDef, partyHpMult, SpawnDef } from './content';

export const LANES = 3;
export const SIM_DT = 1 / 30;
/** Fenêtre de parade (s) et fenêtre de parade parfaite. */
export const PARRY_WINDOW = 0.5;
export const PERFECT_WINDOW = 0.24;
/** Tolérance ajoutée à chaque impact (lisibilité). */
export const IMPACT_GRACE = 0.06;
export const MAX_LAG = 0.2;
export const POTION_HEAL = 0.4;
export const SKILL_CD = 7;
export const MAX_ENEMIES = 6;

export type WeaponStyle = 'melee' | 'ranged' | 'magic';

/** Bénédictions et malédictions de l'expédition (sanctuaires). */
export interface RunMods {
  dmg: number;
  hp: number;
  def: number;
  aps: number;
  taken: number;
}
export const NO_MODS: RunMods = { dmg: 1, hp: 1, def: 1, aps: 1, taken: 1 };

export interface HeroInit {
  id: string;
  name: string;
  stats: CharacterStats;
  style: WeaponStyle;
  lane?: number;
  /** PV restants (fraction) conservés d'une salle à l'autre. */
  hpFrac?: number;
  potions?: number;
  mods?: RunMods;
}

export type HeroCommand =
  | { t: 'lane'; dir: -1 | 1 }
  | { t: 'goto'; lane: number }
  | { t: 'parry' }
  | { t: 'skill' }
  | { t: 'potion' }
  | { t: 'target'; uid: number };

interface Dot {
  dps: number;
  until: number;
  type: DmgType;
}

export interface HeroState {
  id: string;
  name: string;
  style: WeaponStyle;
  stats: CharacterStats;
  mods: RunMods;
  powers: Set<PowerId>;
  lane: number;
  hp: number;
  hpMax: number;
  alive: boolean;
  atkT: number;
  atkCount: number;
  parryAt: number;
  parryReadyAt: number;
  skillReadyAt: number;
  skillCd: number;
  potions: number;
  potionReadyAt: number;
  laneReadyAt: number;
  rootedUntil: number;
  invulnUntil: number;
  windReadyAt: number;
  hasteUntil: number;
  ambush: boolean;
  dots: Dot[];
  deferred: Dot[];
  targetUid: number | null;
  hollow: Set<number>;
  lag: number;
  downAt: number;
  cataT: number;
  dealt: number;
  taken: number;
  perfects: number;
  dodges: number;
}

export interface Cast {
  p: AttackPattern;
  lanes: number[];
  target: string;
  start: number;
  end: number;
  hitsLeft: number;
  threatened: string[];
}

export interface EnemyState {
  uid: number;
  def: EnemyDef;
  lane: number;
  row: number;
  hp: number;
  hpMax: number;
  shield: number;
  shieldMax: number;
  level: number;
  elite?: EliteMod;
  armorBroken: boolean;
  alive: boolean;
  spawnAt: number;
  deadAt: number;
  nextAt: number;
  cast: Cast | null;
  patCd: Record<string, number>;
  stunUntil: number;
  burnUntil: number;
  burnDps: number;
  poison: Dot[];
  shred: number;
  shredUntil: number;
  phase: number;
  haste: number;
  forced: string | null;
  dmgBase: { phys: number; ele: number };
  lastTarget: string | null;
  isBoss: boolean;
}

export interface Hazard {
  id: number;
  lane: number;
  start: number;
  until: number;
  dps: number;
  type: DmgType;
}

export type CombatEvent =
  | { k: 'hit'; from: string; to: number; amount: number; crit: boolean; el: string; kind: 'attack' | 'skill' | 'proc' | 'dot' | 'reflect' | 'cata'; ranged?: boolean }
  | { k: 'hurt'; to: string; from: number; amount: number; el: DmgType; blocked?: boolean; parried?: boolean; punished?: boolean; dot?: boolean }
  | { k: 'parry'; hero: string; perfect: boolean; from: number }
  | { k: 'dodge'; hero: string; from: number }
  | { k: 'telegraph'; uid: number; pid: string; name: string; lanes: number[]; dur: number; parry: boolean; punish: boolean; all: boolean; ranged: boolean; channel?: string }
  | { k: 'impact'; uid: number; pid: string; lanes: number[]; type: DmgType; ranged: boolean }
  | { k: 'interrupt'; uid: number; by: string }
  | { k: 'stun'; uid: number; dur: number }
  | { k: 'death'; uid: number; boss: boolean; elite: boolean; lane: number }
  | { k: 'spawn'; uid: number }
  | { k: 'heroDown'; hero: string }
  | { k: 'revive'; hero: string }
  | { k: 'skill'; hero: string; aoe: boolean }
  | { k: 'swing'; hero: string; to: number; ranged: boolean }
  | { k: 'potion'; hero: string; amount: number }
  | { k: 'heal'; to: string; amount: number }
  | { k: 'lane'; hero: string; lane: number; invuln: boolean }
  | { k: 'rooted'; hero: string; dur: number }
  | { k: 'phase'; uid: number; text: string; darken: boolean }
  | { k: 'shield'; uid: number; amount: number }
  | { k: 'shieldBreak'; uid: number }
  | { k: 'armorBreak'; uid: number }
  | { k: 'enemyHeal'; uid: number; amount: number }
  | { k: 'proc'; hero: string; power: PowerId }
  | { k: 'hazard'; lane: number; dur: number; type: DmgType }
  | { k: 'end'; result: 'victory' | 'defeat' }
  // tour par tour (lot 3)
  | { k: 'guard'; hero: string; charges: number }
  | { k: 'weakness'; uid: number; text: string }
  | { k: 'turn'; n: number };

/** Vue minimale (instantané) consommée par le rendu, locale ou réseau. */
export interface HeroView {
  id: string;
  name: string;
  style: WeaponStyle;
  lane: number;
  hp: number;
  hpMax: number;
  alive: boolean;
  potions: number;
  skillLeft: number;
  skillCd: number;
  parryLeft: number;
  parrying: boolean;
  rooted: boolean;
  invuln: boolean;
  poisoned: boolean;
  /** Temps avant la prochaine attaque automatique (s), pour l'armé du coup à l'écran ; 1 sans cible. */
  atkIn: number;
}

export interface EnemyView {
  uid: number;
  id: string;
  lane: number;
  row: number;
  hp: number;
  hpMax: number;
  shield: number;
  shieldMax: number;
  alive: boolean;
  spawnAge: number;
  deadAge: number;
  elite?: EliteMod;
  armorBroken: boolean;
  stunned: boolean;
  burning: boolean;
  poisoned: boolean;
  cast: { pid: string; name: string; lanes: number[]; t: number; dur: number; parry: boolean; punish: boolean; all: boolean; channel?: string; ranged: boolean } | null;
  phase: number;
}

export interface CombatView {
  time: number;
  act: number;
  heroes: HeroView[];
  enemies: EnemyView[];
  hazards: { id: number; lane: number; left: number; dur: number; type: DmgType }[];
  outcome: 'running' | 'victory' | 'defeat';
  darken: boolean;
}

export interface CombatOptions {
  seed: number;
  act: number;
  encounter: Encounter;
  heroes: HeroInit[];
  /** Difficulté liée à la profondeur dans l'expédition (multiplie PV et dégâts). */
  depthScale?: number;
}

const RES_KEY: Record<Exclude<DmgType, 'physical'>, 'fireRes' | 'poisonRes' | 'voidRes'> = { fire: 'fireRes', poison: 'poisonRes', void: 'voidRes' };

export class CombatSim {
  time = 0;
  readonly act: number;
  readonly heroes: HeroState[] = [];
  readonly enemies: EnemyState[] = [];
  hazards: Hazard[] = [];
  outcome: 'running' | 'victory' | 'defeat' = 'running';
  darken = false;
  private events: CombatEvent[] = [];
  private rng: Rng;
  private nextUid = 1;
  private hazardId = 1;
  private pending: { at: number; enemy: EnemyState; cast: Cast; hero: HeroState }[] = [];
  private wave2: SpawnDef[] | undefined;
  private readonly depthScale: number;
  private readonly enemyLevel: number;
  private acc = 0;

  constructor(opts: CombatOptions) {
    this.act = opts.act;
    this.rng = new Rng(opts.seed);
    this.depthScale = opts.depthScale ?? 1;
    this.enemyLevel = ACTS[opts.act - 1].enemyLevel;
    opts.heroes.forEach((h, i) => this.addHero(h, i));
    for (const s of opts.encounter.spawns) this.spawn(s, 0);
    this.wave2 = opts.encounter.wave2;
  }

  // =========================================================================
  // Héros
  // =========================================================================

  addHero(init: HeroInit, index = this.heroes.length): HeroState {
    const mods = init.mods ?? NO_MODS;
    const powers = new Set(init.stats.powers);
    const hpMax = Math.max(1, Math.round(init.stats.hpMax * mods.hp));
    const h: HeroState = {
      id: init.id,
      name: init.name,
      style: init.style,
      stats: init.stats,
      mods,
      powers,
      lane: init.lane ?? [1, 0, 2, 1][index % 4],
      hp: Math.max(1, Math.round(hpMax * (init.hpFrac ?? 1))),
      hpMax,
      alive: true,
      atkT: 0.4 + index * 0.13,
      atkCount: 0,
      parryAt: -99,
      parryReadyAt: 0,
      skillReadyAt: 1.5,
      skillCd: SKILL_CD * (1 - init.stats.cdr / 100),
      potions: init.potions ?? 3,
      potionReadyAt: 0,
      laneReadyAt: 0,
      rootedUntil: -1,
      invulnUntil: -1,
      windReadyAt: 0,
      hasteUntil: -1,
      ambush: false,
      dots: [],
      deferred: [],
      targetUid: null,
      hollow: new Set(),
      lag: 0,
      downAt: -1,
      cataT: 8,
      dealt: 0,
      taken: 0,
      perfects: 0,
      dodges: 0,
    };
    this.heroes.push(h);
    return h;
  }

  hero(id: string): HeroState | undefined {
    return this.heroes.find((h) => h.id === id);
  }

  removeHero(id: string): void {
    const h = this.hero(id);
    if (!h) return;
    h.alive = false;
    h.hp = 0;
    this.heroes.splice(this.heroes.indexOf(h), 1);
    this.pending = this.pending.filter((p) => p.hero !== h);
  }

  setLag(id: string, seconds: number): void {
    const h = this.hero(id);
    if (h) h.lag = Math.max(0, Math.min(MAX_LAG, seconds));
  }

  /** Commande d'un joueur (validée ici : un client ne peut rien forcer d'autre). */
  command(heroId: string, c: HeroCommand): boolean {
    const h = this.hero(heroId);
    if (!h || !h.alive || this.outcome !== 'running') return false;
    const now = this.time;
    switch (c.t) {
      case 'lane':
      case 'goto': {
        const to = c.t === 'lane' ? h.lane + c.dir : c.lane;
        if (!Number.isInteger(to) || to < 0 || to >= LANES || to === h.lane) return false;
        if (now < h.laneReadyAt) return false;
        if (now < h.rootedUntil) {
          this.emit({ k: 'rooted', hero: h.id, dur: h.rootedUntil - now });
          return false;
        }
        h.lane = to;
        h.laneReadyAt = now + 0.2;
        let invuln = false;
        if (h.powers.has('windStep') && now >= h.windReadyAt) {
          h.invulnUntil = now + 0.6;
          h.windReadyAt = now + 4;
          invuln = true;
        }
        this.emit({ k: 'lane', hero: h.id, lane: to, invuln });
        return true;
      }
      case 'parry':
        if (now < h.parryReadyAt) return false;
        h.parryAt = now;
        h.parryReadyAt = now + 0.85;
        return true;
      case 'skill':
        return this.powerStrike(h);
      case 'potion': {
        if (h.potions <= 0 || now < h.potionReadyAt || h.hp >= h.hpMax) return false;
        h.potions--;
        h.potionReadyAt = now + 1.2;
        let amount = h.hpMax * POTION_HEAL;
        if (h.powers.has('pilgrim')) {
          amount *= 1.5;
          h.dots = h.dots.filter((d) => d.type !== 'poison');
        }
        const healed = this.healHero(h, amount);
        this.emit({ k: 'potion', hero: h.id, amount: healed });
        return true;
      }
      case 'target': {
        const e = this.enemies.find((x) => x.uid === c.uid && x.alive);
        if (!e) return false;
        h.targetUid = e.uid;
        return true;
      }
    }
    return false;
  }

  // =========================================================================
  // Ennemis
  // =========================================================================

  private spawn(s: SpawnDef, delay: number): EnemyState | null {
    if (this.enemies.filter((e) => e.alive).length >= MAX_ENEMIES) return null;
    const def = ENEMIES[s.id];
    if (!def) return null;
    const ac = ACT_COMBAT[this.act - 1];
    const party = partyHpMult(this.heroes.length);
    const eliteHp = s.elite ? ELITE_HP : 1;
    const hpMax = Math.round(ac.hp * def.hp * eliteHp * party * this.depthScale);
    const dm = def.dmg * (s.elite ? ELITE_DMG : 1) * Math.sqrt(this.depthScale);
    // évite d'empiler deux ennemis au même endroit
    let row = s.row;
    if (this.enemies.some((e) => e.alive && e.lane === s.lane && e.row === row)) row = row === 0 ? 1 : 0;
    const e: EnemyState = {
      uid: this.nextUid++,
      def,
      lane: s.lane,
      row,
      hp: hpMax,
      hpMax,
      shield: 0,
      shieldMax: 0,
      level: this.enemyLevel,
      elite: s.elite,
      armorBroken: false,
      alive: true,
      spawnAt: this.time + delay,
      deadAt: -1,
      nextAt: this.time + delay + 1 + this.rng.range(0, 1.2),
      cast: null,
      patCd: {},
      stunUntil: -1,
      burnUntil: -1,
      burnDps: 0,
      poison: [],
      shred: 0,
      shredUntil: -1,
      phase: 0,
      haste: s.elite === 'frenzied' ? 0.72 : 1,
      forced: null,
      dmgBase: { phys: ac.phys * dm, ele: ac.ele * dm },
      lastTarget: null,
      isBoss: !!def.boss,
    };
    if (e.isBoss) e.nextAt = this.time + 2.2;
    this.enemies.push(e);
    this.emit({ k: 'spawn', uid: e.uid });
    return e;
  }

  // =========================================================================
  // Boucle
  // =========================================================================

  /** Avance la simulation de `dt` secondes (accumulateur à pas fixe). */
  update(dt: number): void {
    this.acc += Math.min(0.25, dt);
    while (this.acc >= SIM_DT) {
      this.acc -= SIM_DT;
      this.tick();
    }
  }

  tick(): void {
    if (this.outcome !== 'running') return;
    this.time += SIM_DT;
    const now = this.time;
    for (const h of this.heroes) this.tickHero(h, now);
    for (const e of this.enemies) this.tickEnemy(e, now);
    // impacts différés (compensation de latence)
    if (this.pending.length) {
      const due = this.pending.filter((p) => p.at <= now);
      if (due.length) {
        this.pending = this.pending.filter((p) => p.at > now);
        for (const d of due) this.resolveOn(d.enemy, d.cast, d.hero);
      }
    }
    // zones persistantes
    this.hazards = this.hazards.filter((z) => z.until > now);
    for (const z of this.hazards) {
      if (now < z.start) continue;
      for (const h of this.heroes) if (h.alive && h.lane === z.lane) this.damageHero(h, z.dps * SIM_DT, z.type, null, { dot: true });
    }
    // renforts
    const alive = this.enemies.filter((e) => e.alive);
    if (this.wave2 && alive.length <= 1) {
      for (const s of this.wave2) this.spawn(s, 0.4);
      this.wave2 = undefined;
    }
    // fin
    if (!this.enemies.some((e) => e.alive) && !this.wave2) this.finish('victory');
    else if (!this.heroes.some((h) => h.alive)) this.finish('defeat');
  }

  private finish(result: 'victory' | 'defeat'): void {
    if (this.outcome !== 'running') return;
    this.outcome = result;
    this.emit({ k: 'end', result });
  }

  private tickHero(h: HeroState, now: number): void {
    if (!h.alive) {
      // relève automatique en coopération si au moins un allié tient debout
      if (this.heroes.length > 1 && h.downAt > 0 && now - h.downAt > 12 && this.heroes.some((o) => o.alive)) {
        h.alive = true;
        h.hp = Math.round(h.hpMax * 0.3);
        h.downAt = -1;
        this.emit({ k: 'revive', hero: h.id });
      }
      return;
    }
    // régénération
    if (h.stats.regen > 0) this.healHero(h, h.stats.regen * SIM_DT, true);
    // poisons et douleur différée
    if (h.dots.length) {
      h.dots = h.dots.filter((d) => d.until > now);
      for (const d of h.dots) this.damageHero(h, d.dps * SIM_DT, d.type, null, { dot: true, raw: true });
    }
    if (h.deferred.length) {
      h.deferred = h.deferred.filter((d) => d.until > now);
      for (const d of h.deferred) this.loseHp(h, d.dps * SIM_DT);
    }
    if (!h.alive) return;
    // Cataclysme
    if (h.powers.has('cataclysm')) {
      h.cataT -= SIM_DT;
      if (h.cataT <= 0 && this.enemies.some((e) => e.alive && now >= e.spawnAt)) {
        h.cataT = 8;
        this.emit({ k: 'proc', hero: h.id, power: 'cataclysm' });
        const base = this.avgHit(h) * 6;
        for (const e of this.enemies) if (e.alive) this.dealDamage(h, e, base, false, 'void', 'cata');
      }
    }
    // attaque automatique
    h.atkT -= SIM_DT;
    if (h.atkT <= 0) {
      const target = this.pickTarget(h);
      if (target) {
        const haste = now < h.hasteUntil ? 1.3 : 1;
        h.atkT = 1 / Math.max(0.2, h.stats.aps * haste * h.mods.aps);
        this.autoAttack(h, target);
      } else h.atkT = 0.1;
    }
  }

  private tickEnemy(e: EnemyState, now: number): void {
    if (!e.alive || now < e.spawnAt) return;
    // brûlure et poison
    if (now < e.burnUntil) this.dealDot(e, e.burnDps * SIM_DT, 'fire');
    if (e.poison.length) {
      e.poison = e.poison.filter((p) => p.until > now);
      for (const p of e.poison) this.dealDot(e, p.dps * SIM_DT, 'poison');
    }
    if (!e.alive) return;
    if (now < e.stunUntil) return;
    if (e.cast) {
      if (now >= e.cast.end) this.completeCast(e, e.cast);
      return;
    }
    if (now < e.nextAt) return;
    this.startCast(e, now);
  }

  // =========================================================================
  // IA ennemie
  // =========================================================================

  private choosePattern(e: EnemyState, now: number): AttackPattern | null {
    if (e.forced) {
      const f = e.def.patterns.find((p) => p.id === e.forced);
      e.forced = null;
      if (f) return f;
    }
    const opts = e.def.patterns.filter((p) => p.weight > 0 && (p.minPhase ?? 0) <= e.phase && (e.patCd[p.id] ?? 0) <= now);
    // les canalisations d'invocation ne sont utiles que s'il reste de la place
    const list = opts.filter((p) => !(p.channel === 'summon' && this.enemies.filter((x) => x.alive).length >= 4) && !(p.channel === 'heal' && !this.enemies.some((x) => x.alive && x.hp < x.hpMax * 0.75)));
    if (!list.length) return null;
    let total = 0;
    for (const p of list) total += p.weight;
    let r = this.rng.next() * total;
    for (const p of list) {
      r -= p.weight;
      if (r < 0) return p;
    }
    return list[list.length - 1];
  }

  private startCast(e: EnemyState, now: number): void {
    const alive = this.heroes.filter((h) => h.alive);
    if (!alive.length) return;
    // jetons de menace : pas plus de 2 télégraphes simultanés sur un même héros
    const threats = (h: HeroState) => this.enemies.filter((x) => x.alive && x.cast && x.cast.target === h.id).length;
    const candidates = alive.filter((h) => threats(h) < (e.isBoss ? 3 : 2));
    if (!candidates.length) {
      e.nextAt = now + 0.3;
      return;
    }
    const p = this.choosePattern(e, now);
    if (!p) {
      e.nextAt = now + 0.5;
      return;
    }
    // l'ennemi garde souvent la même cible (lisibilité), sinon en change
    const target = candidates.find((h) => h.id === e.lastTarget && this.rng.next() < 0.6) ?? candidates[this.rng.int(0, candidates.length - 1)];
    e.lastTarget = target.id;
    const lanes = this.lanesFor(p, target.lane);
    const ac = ACT_COMBAT[this.act - 1];
    const dur = p.windup * ac.windup * e.haste;
    const threatened = this.heroes.filter((h) => h.alive && lanes.includes(h.lane)).map((h) => h.id);
    e.cast = { p, lanes, target: target.id, start: now, end: now + dur, hitsLeft: p.hits ?? 1, threatened };
    if (p.cd) e.patCd[p.id] = now + p.cd;
    if (p.channel === 'shield' && e.isBoss) {
      // Couronne : bouclier à briser avant la fin de la canalisation
      e.shieldMax = Math.round(e.hpMax * 0.12);
      e.shield = e.shieldMax;
      this.emit({ k: 'shield', uid: e.uid, amount: e.shield });
    }
    this.emit({ k: 'telegraph', uid: e.uid, pid: p.id, name: p.name, lanes, dur, parry: p.parry, punish: !!p.punishParry, all: p.lanes === 'all', ranged: !!p.ranged, channel: p.channel });
  }

  private lanesFor(p: AttackPattern, lane: number): number[] {
    switch (p.lanes) {
      case 'target':
        return [lane];
      case 'adjacent': {
        const opts = [lane - 1, lane + 1].filter((l) => l >= 0 && l < LANES);
        return [lane, opts[this.rng.int(0, opts.length - 1)]].sort();
      }
      case 'allButOne': {
        // le couloir sûr n'est jamais celui du héros visé
        const safeOpts = [0, 1, 2].filter((l) => l !== lane && !this.hazards.some((z) => z.lane === l && z.until > this.time + 1));
        const pool = safeOpts.length ? safeOpts : [0, 1, 2].filter((l) => l !== lane);
        const safe = pool[this.rng.int(0, pool.length - 1)];
        return [0, 1, 2].filter((l) => l !== safe);
      }
      case 'all':
        return [0, 1, 2];
    }
  }

  private completeCast(e: EnemyState, cast: Cast): void {
    const p = cast.p;
    const now = this.time;
    if (p.channel) {
      e.cast = null;
      this.afterCast(e, p);
      if (p.channel === 'summon') {
        const roster = ['a1_skel', 'a2_ghoul', 'a3_drowned', 'a4_spawn'][this.act - 1];
        const free = [0, 1, 2].filter((l) => !this.enemies.some((x) => x.alive && x.lane === l && x.row === 0));
        const lanes = free.length ? free : [0, 1, 2];
        for (let i = 0; i < 2; i++) this.spawn({ id: roster, lane: lanes[this.rng.int(0, lanes.length - 1)], row: 0 }, 0.2 * i);
      } else if (p.channel === 'heal') {
        for (const x of this.enemies) {
          if (!x.alive) continue;
          const amount = Math.min(x.hpMax - x.hp, x.hpMax * 0.25);
          if (amount > 0) {
            x.hp += amount;
            this.emit({ k: 'enemyHeal', uid: x.uid, amount });
          }
        }
      } else if (p.channel === 'shield') {
        if (e.isBoss) {
          // la couronne n'a pas été brisée : Déferlante
          if (e.shield > 0) {
            e.shield = 0;
            e.forced = 'deluge';
            e.nextAt = now;
          }
        } else {
          for (const x of this.enemies) {
            if (!x.alive) continue;
            x.shieldMax = Math.round(x.hpMax * 0.25);
            x.shield = x.shieldMax;
            this.emit({ k: 'shield', uid: x.uid, amount: x.shield });
          }
        }
      }
      return;
    }
    this.emit({ k: 'impact', uid: e.uid, pid: p.id, lanes: cast.lanes, type: p.type, ranged: !!p.ranged });
    for (const h of this.heroes) {
      if (!h.alive) continue;
      const at = now + IMPACT_GRACE + h.lag;
      this.pending.push({ at, enemy: e, cast: { ...cast }, hero: h });
    }
    if (p.hazard) {
      for (const l of cast.lanes) {
        this.hazards.push({ id: this.hazardId++, lane: l, start: now, until: now + p.hazard.dur, dps: p.hazard.dps * (p.hazard.type === 'physical' ? e.dmgBase.phys : e.dmgBase.ele), type: p.hazard.type });
        this.emit({ k: 'hazard', lane: l, dur: p.hazard.dur, type: p.hazard.type });
      }
    }
    cast.hitsLeft--;
    if (cast.hitsLeft > 0) {
      // combo : nouveau coup sur le couloir actuel de la cible
      const tgt = this.hero(cast.target);
      const lanes = tgt && tgt.alive && p.lanes === 'target' ? [tgt.lane] : cast.lanes;
      const gap = (p.gap ?? 0.4) * e.haste;
      e.cast = { ...cast, lanes, start: now, end: now + gap, threatened: this.heroes.filter((h) => h.alive && lanes.includes(h.lane)).map((h) => h.id) };
      this.emit({ k: 'telegraph', uid: e.uid, pid: p.id, name: p.name, lanes, dur: gap, parry: p.parry, punish: !!p.punishParry, all: p.lanes === 'all', ranged: !!p.ranged });
      return;
    }
    e.cast = null;
    this.afterCast(e, p);
  }

  private afterCast(e: EnemyState, p: AttackPattern): void {
    const now = this.time;
    e.nextAt = now + e.def.tempo * e.haste * this.rng.range(0.75, 1.2);
    if (p.then) {
      e.forced = p.then;
      e.nextAt = now + 0.35;
    }
  }

  /** Résout un impact pour un héros donné (après compensation de latence). */
  private resolveOn(e: EnemyState, cast: Cast, h: HeroState): void {
    if (!h.alive || !e.alive && !cast.p.ranged) return;
    const p = cast.p;
    const now = this.time;
    const inLane = cast.lanes.includes(h.lane);
    if (!inLane) {
      if (cast.threatened.includes(h.id)) {
        h.dodges++;
        this.emit({ k: 'dodge', hero: h.id, from: e.uid });
        if (h.powers.has('tideAmbush')) {
          h.ambush = true;
          this.emit({ k: 'proc', hero: h.id, power: 'tideAmbush' });
        }
      }
      return;
    }
    if (now < h.invulnUntil) {
      this.emit({ k: 'dodge', hero: h.id, from: e.uid });
      return;
    }
    const raw = (p.type === 'physical' ? e.dmgBase.phys : e.dmgBase.ele) * p.mult;
    const since = now - h.parryAt;
    const parrying = since >= 0 && since <= PARRY_WINDOW + IMPACT_GRACE;
    const perfect = parrying && since <= PERFECT_WINDOW + IMPACT_GRACE;
    if (parrying && p.punishParry) {
      const dealt = this.damageHero(h, raw * 2, p.type, e, { punished: true });
      this.vampiric(e, dealt);
      return;
    }
    if (parrying && p.parry) {
      if (perfect) {
        h.perfects++;
        this.emit({ k: 'parry', hero: h.id, perfect: true, from: e.uid });
        // l'ennemi vacille : son combo est interrompu
        this.stagger(e, e.isBoss ? 0.6 : 1);
        if (h.powers.has('mirrorParry')) {
          this.emit({ k: 'proc', hero: h.id, power: 'mirrorParry' });
          this.dealDamage(h, e, raw * 3, false, 'physical', 'reflect');
        }
        if (h.powers.has('wardenParry')) {
          this.emit({ k: 'proc', hero: h.id, power: 'wardenParry' });
          this.healHero(h, h.hpMax * 0.08);
        }
        return;
      }
      this.emit({ k: 'parry', hero: h.id, perfect: false, from: e.uid });
      const dealt = this.damageHero(h, raw * 0.35, p.type, e, { parried: true });
      this.vampiric(e, dealt);
      return;
    }
    const dealt = this.damageHero(h, raw, p.type, e, {});
    this.vampiric(e, dealt);
    if (p.dot && dealt > 0 && h.alive && !h.powers.has('voidVeil')) h.dots.push({ dps: raw * p.dot.frac, until: now + p.dot.dur, type: p.type });
    if (p.root && h.alive) {
      h.rootedUntil = now + p.root;
      this.emit({ k: 'rooted', hero: h.id, dur: p.root });
    }
    // Cœur gelé : gèle l'attaquant
    if (h.powers.has('frostHeart') && this.rng.next() < 0.2) {
      this.emit({ k: 'proc', hero: h.id, power: 'frostHeart' });
      this.stagger(e, 1.5);
    }
    // Épines
    if (h.stats.thorns > 0 && !p.ranged) this.dealDamage(h, e, h.stats.thorns, false, 'physical', 'reflect');
  }

  private vampiric(e: EnemyState, dealt: number): void {
    if (e.elite === 'vampiric' && dealt > 0 && e.alive) {
      const amount = Math.min(e.hpMax - e.hp, dealt * 0.4);
      if (amount > 0) {
        e.hp += amount;
        this.emit({ k: 'enemyHeal', uid: e.uid, amount });
      }
    }
  }

  /** Étourdit un ennemi : son attaque en cours est annulée (la Couronne du boss, elle, continue). */
  private stagger(e: EnemyState, dur: number): void {
    if (!e.alive) return;
    if (e.cast && !(e.isBoss && e.cast.p.channel === 'shield')) {
      if (e.cast.p.channel) this.emit({ k: 'interrupt', uid: e.uid, by: '' });
      e.cast = null;
    }
    e.stunUntil = Math.max(e.stunUntil, this.time + dur);
    e.nextAt = Math.max(e.nextAt, this.time + dur + 0.3);
    this.emit({ k: 'stun', uid: e.uid, dur });
  }

  // =========================================================================
  // Dégâts infligés par les héros
  // =========================================================================

  private avgHit(h: HeroState): number {
    return ((h.stats.hitMin + h.stats.hitMax) / 2) * h.mods.dmg;
  }

  private mainElement(h: HeroState): string {
    let best = 'physical';
    let v = -1;
    for (const [k, x] of Object.entries(h.stats.elements)) if (x > v) ((v = x), (best = k));
    return best;
  }

  pickTarget(h: HeroState): EnemyState | null {
    const now = this.time;
    const alive = this.enemies.filter((e) => e.alive && now >= e.spawnAt);
    if (!alive.length) return null;
    const cur = alive.find((e) => e.uid === h.targetUid);
    if (cur) return cur;
    // même couloir d'abord, puis le plus proche ; rang avant prioritaire
    alive.sort((a, b) => Math.abs(a.lane - h.lane) - Math.abs(b.lane - h.lane) || a.row - b.row || a.uid - b.uid);
    h.targetUid = alive[0].uid;
    return alive[0];
  }

  private rollHit(h: HeroState, e: EnemyState, mult: number): { dmg: number; crit: boolean } {
    let crit = this.rng.next() < h.stats.critChance / 100;
    if (h.powers.has('hollowEye') && !h.hollow.has(e.uid)) {
      h.hollow.add(e.uid);
      crit = true;
    }
    const base = (h.stats.hitMin + (h.stats.hitMax - h.stats.hitMin) * this.rng.next()) * h.mods.dmg * mult;
    return { dmg: crit ? (base * h.stats.critDmg) / 100 : base, crit };
  }

  private autoAttack(h: HeroState, target: EnemyState): void {
    h.atkCount++;
    const ranged = h.style !== 'melee';
    this.emit({ k: 'swing', hero: h.id, to: target.uid, ranged });
    const el = this.mainElement(h);
    const strikes = h.powers.has('doubleStrike') ? 2 : 1;
    const each = strikes === 2 ? 0.65 : 1;
    let ambush = 1;
    if (h.ambush) {
      ambush = 3;
      h.ambush = false;
    }
    for (let i = 0; i < strikes; i++) {
      const r = this.rollHit(h, target, each * ambush);
      this.dealDamage(h, target, r.dmg, r.crit, el, 'attack', ranged);
      this.onHitProcs(h, target, r.dmg, r.crit);
    }
    // Crépuscule : rebonds
    if (h.powers.has('chainShot') && h.style === 'ranged') {
      const others = this.enemies.filter((e) => e.alive && e !== target).slice(0, 2);
      for (const o of others) {
        const r = this.rollHit(h, o, 0.7);
        this.dealDamage(h, o, r.dmg, r.crit, el, 'proc', true);
      }
    }
    // Volée sylvestre
    if (h.powers.has('pierceVolley') && h.atkCount % 5 === 0) {
      this.emit({ k: 'proc', hero: h.id, power: 'pierceVolley' });
      for (const o of this.enemies) if (o.alive) this.dealDamage(h, o, this.rollHit(h, o, 1.2).dmg, false, el, 'proc', true);
    }
  }

  private onHitProcs(h: HeroState, e: EnemyState, dmg: number, crit: boolean): void {
    const now = this.time;
    if (h.powers.has('burnAmp')) {
      e.burnUntil = now + 3;
      e.burnDps = Math.max(e.burnDps * (now < e.burnUntil ? 1 : 0), this.avgHit(h) * 0.15);
    }
    if (h.powers.has('briarVenom') && e.alive) {
      if (e.poison.length >= 5) e.poison.shift();
      e.poison.push({ dps: dmg * 0.04 * 4, until: now + 4, type: 'poison' });
    }
    if (crit) {
      if (h.powers.has('critHaste')) h.hasteUntil = now + 3;
      if (h.powers.has('abyssCrit') && e.alive) {
        this.dealDamage(h, e, dmg * 0.25, false, 'void', 'proc');
        e.shred = Math.min(3, e.shred + 1);
        e.shredUntil = now + 6;
      }
      if (h.powers.has('deadGod') && e.alive) this.dealDamage(h, e, e.hpMax * (e.isBoss ? 0.005 : 0.02), false, 'void', 'proc');
    }
  }

  private powerStrike(h: HeroState): boolean {
    const now = this.time;
    if (now < h.skillReadyAt) return false;
    const target = this.pickTarget(h);
    if (!target) return false;
    h.skillReadyAt = now + h.skillCd;
    const aoe = h.powers.has('fireballStrike');
    this.emit({ k: 'skill', hero: h.id, aoe });
    // briser les racines
    if (now < h.rootedUntil) h.rootedUntil = now;
    const targets = aoe ? this.enemies.filter((e) => e.alive && now >= e.spawnAt) : [target];
    for (const e of targets) {
      const r = this.rollHit(h, e, 3);
      // les canalisations (hors couronne) sont interrompues
      if (e.cast && e.cast.p.channel && e.cast.p.channel !== 'shield' && (e === target || aoe)) {
        this.emit({ k: 'interrupt', uid: e.uid, by: h.id });
        e.cast = null;
        e.nextAt = now + 1.2;
      }
      if (e.elite === 'armored' && !e.armorBroken) {
        e.armorBroken = true;
        this.emit({ k: 'armorBreak', uid: e.uid });
      }
      this.dealDamage(h, e, r.dmg, r.crit, aoe ? 'fire' : this.mainElement(h), 'skill', false, 3);
      this.onHitProcs(h, e, r.dmg, r.crit);
      if (h.powers.has('stunStrike') && e.alive) {
        this.emit({ k: 'proc', hero: h.id, power: 'stunStrike' });
        this.stagger(e, 1.5);
      }
    }
    return true;
  }

  private dealDamage(h: HeroState, e: EnemyState, amount: number, crit: boolean, el: string, kind: 'attack' | 'skill' | 'proc' | 'reflect' | 'cata', ranged = false, shieldMult = 1): void {
    if (!e.alive || amount <= 0) return;
    const now = this.time;
    let dmg = amount;
    if (e.isBoss) dmg *= 1 + h.stats.bossDmg / 100;
    if (h.powers.has('execute') && e.hp < e.hpMax * 0.3) dmg *= 2;
    if (h.powers.has('burnAmp') && now < e.burnUntil) dmg *= 1.2;
    if (now < e.shredUntil) dmg *= 1 + 0.1 * e.shred;
    if (e.elite === 'armored' && !e.armorBroken) dmg *= 0.4;
    dmg = Math.max(1, Math.round(dmg));
    const shown = dmg;
    // bouclier
    if (e.shield > 0) {
      const absorbed = Math.min(e.shield, dmg * shieldMult);
      e.shield -= absorbed;
      dmg = Math.max(0, dmg - absorbed / shieldMult);
      if (e.shield <= 0.5) {
        e.shield = 0;
        this.emit({ k: 'shieldBreak', uid: e.uid });
        if (e.isBoss && e.cast && e.cast.p.channel === 'shield') {
          e.cast = null;
          this.stagger(e, 2.5);
        }
      }
    }
    e.hp -= dmg;
    h.dealt += dmg;
    this.emit({ k: 'hit', from: h.id, to: e.uid, amount: shown, crit, el, kind, ranged });
    // vol de vie
    let ls = h.stats.lifeSteal;
    if (h.powers.has('bloodCrown')) ls += h.hp < h.hpMax * 0.5 ? 9 : 3;
    if (ls > 0 && kind !== 'reflect') this.healHero(h, dmg * (ls / 100), true);
    this.checkEnemy(e);
  }

  private dealDot(e: EnemyState, amount: number, el: string): void {
    e.hp -= amount;
    this.checkEnemy(e);
    void el;
  }

  private checkEnemy(e: EnemyState): void {
    if (!e.alive) return;
    if (e.hp <= 0) {
      e.hp = 0;
      e.alive = false;
      e.cast = null;
      e.deadAt = this.time;
      this.emit({ k: 'death', uid: e.uid, boss: e.isBoss, elite: !!e.elite, lane: e.lane });
      if (e.elite === 'cursed') {
        this.hazards.push({ id: this.hazardId++, lane: e.lane, start: this.time + 0.3, until: this.time + 5, dps: e.dmgBase.ele * 0.4, type: 'void' });
        this.emit({ k: 'hazard', lane: e.lane, dur: 5, type: 'void' });
      }
      for (const h of this.heroes) if (h.targetUid === e.uid) h.targetUid = null;
      return;
    }
    // phases de boss
    const b = e.def.boss;
    if (b && e.phase < b.phases.length && e.hp <= e.hpMax * b.phases[e.phase].at) {
      const ph = b.phases[e.phase];
      e.phase++;
      this.emit({ k: 'phase', uid: e.uid, text: ph.text, darken: !!ph.darken });
      if (ph.darken) this.darken = true;
      if (ph.haste) e.haste *= ph.haste;
      if (ph.summon) {
        const lanes = [0, 2, 1];
        for (let i = 0; i < ph.summon.count; i++) this.spawn({ id: ph.summon.id, lane: lanes[i % 3], row: 0 }, 0.6 + i * 0.25);
      }
      if (ph.cast) {
        if (e.cast && !e.cast.p.channel) e.cast = null;
        e.forced = ph.cast;
        e.nextAt = Math.min(e.nextAt, this.time + 1.2);
      }
    }
  }

  // =========================================================================
  // Dégâts subis par les héros
  // =========================================================================

  /** Applique un coup au héros ; renvoie les PV réellement perdus. */
  private damageHero(h: HeroState, raw: number, type: DmgType, from: EnemyState | null, o: { dot?: boolean; raw?: boolean; parried?: boolean; punished?: boolean }): number {
    if (!h.alive || raw <= 0) return 0;
    let dmg = raw;
    if (!o.raw) {
      if (type === 'physical') dmg *= 1 - defenseReduction(h.stats.defense * h.mods.def, this.enemyLevel);
      else dmg *= 1 - Math.max(-50, h.stats[RES_KEY[type]]) / 100;
      dmg *= Math.max(0.2, 1 + h.stats.dmgTaken / 100) * h.mods.taken;
    }
    if (type === 'poison' && h.powers.has('voidVeil')) return 0;
    let blocked = false;
    if (!o.dot && !o.parried && from && this.rng.next() < h.stats.block / 100) {
      blocked = true;
      dmg *= 0.35;
    }
    if (!o.dot && h.powers.has('voidVeil')) {
      const later = dmg * 0.25;
      dmg -= later;
      h.deferred.push({ dps: later / 4, until: this.time + 4, type });
    }
    if (!o.dot) {
      this.emit({ k: 'hurt', to: h.id, from: from?.uid ?? 0, amount: Math.round(dmg), el: type, blocked, parried: o.parried, punished: o.punished });
    }
    this.loseHp(h, dmg);
    return dmg;
  }

  private loseHp(h: HeroState, dmg: number): void {
    h.hp -= dmg;
    h.taken += dmg;
    if (h.hp <= 0) {
      h.hp = 0;
      h.alive = false;
      h.downAt = this.time;
      h.dots = [];
      h.deferred = [];
      this.emit({ k: 'heroDown', hero: h.id });
    }
  }

  private healHero(h: HeroState, amount: number, silent = false): number {
    if (!h.alive) return 0;
    let a = amount;
    if (h.powers.has('ironBlood')) a *= 1.25;
    const real = Math.min(h.hpMax - h.hp, a);
    h.hp += real;
    if (!silent && real > 0) this.emit({ k: 'heal', to: h.id, amount: real });
    return real;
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

  view(): CombatView {
    const now = this.time;
    return {
      time: now,
      act: this.act,
      outcome: this.outcome,
      darken: this.darken,
      heroes: this.heroes.map((h) => ({
        id: h.id,
        name: h.name,
        style: h.style,
        lane: h.lane,
        hp: h.hp,
        hpMax: h.hpMax,
        alive: h.alive,
        potions: h.potions,
        skillLeft: Math.max(0, h.skillReadyAt - now),
        skillCd: h.skillCd,
        parryLeft: Math.max(0, h.parryReadyAt - now),
        parrying: now - h.parryAt <= PARRY_WINDOW,
        rooted: now < h.rootedUntil,
        invuln: now < h.invulnUntil,
        poisoned: h.dots.length > 0,
        atkIn: this.enemies.some((e) => e.alive && now >= e.spawnAt) ? Math.max(0, h.atkT) : 1,
      })),
      enemies: this.enemies
        .filter((e) => e.alive || now - e.deadAt < 2)
        .map((e) => ({
          uid: e.uid,
          id: e.def.id,
          lane: e.lane,
          row: e.row,
          hp: e.hp,
          hpMax: e.hpMax,
          shield: e.shield,
          shieldMax: e.shieldMax,
          alive: e.alive,
          spawnAge: now - e.spawnAt,
          deadAge: e.alive ? -1 : now - e.deadAt,
          elite: e.elite,
          armorBroken: e.armorBroken,
          stunned: now < e.stunUntil,
          burning: now < e.burnUntil,
          poisoned: e.poison.length > 0,
          phase: e.phase,
          cast: e.cast
            ? { pid: e.cast.p.id, name: e.cast.p.name, lanes: e.cast.lanes, t: now - e.cast.start, dur: e.cast.end - e.cast.start, parry: e.cast.p.parry, punish: !!e.cast.p.punishParry, all: e.cast.p.lanes === 'all', channel: e.cast.p.channel, ranged: !!e.cast.p.ranged }
            : null,
        })),
      hazards: this.hazards.map((z) => ({ id: z.id, lane: z.lane, left: z.until - now, dur: z.until - z.start, type: z.type })),
    };
  }

  /** Bilan par héros (récompenses, statistiques de fin de combat). */
  summary(): { id: string; dealt: number; taken: number; perfects: number; dodges: number; hpFrac: number; potions: number; alive: boolean }[] {
    return this.heroes.map((h) => ({ id: h.id, dealt: Math.round(h.dealt), taken: Math.round(h.taken), perfects: h.perfects, dodges: h.dodges, hpFrac: h.hp / h.hpMax, potions: h.potions, alive: h.alive }));
  }
}
