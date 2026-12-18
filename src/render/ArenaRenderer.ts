/**
 * ArenaRenderer — rendu du combat dans la salle (mêmes murs, mêmes lumières).
 *
 * Lit une `CombatView` (locale ou reçue du réseau) et des événements, et
 * produit : couloirs, télégraphes lisibles (balayage jusqu'à l'impact, zone
 * de parade parfaite, consigne), zones persistantes, combattants, projectiles,
 * chiffres de dégâts, éclats, ondes de choc et lumières dynamiques.
 */
import { audio } from '../audio/AudioManager';
import { ENEMIES } from '../combat/content';
import type { CombatEvent, CombatView, EnemyView, HeroView } from '../combat/CombatSim';
import type { IntentKind, TurnEnemyView, TurnView } from '../combat/TurnCombat';
import { clamp01, outBack, outCubic } from '../core/easing';
import { hexToRgb, RGB } from '../core/math';
import { ActorPose, deathDuration, drawEnemy } from './ActorArt';
import { drawHero, HeroGear } from './HeroArt';
import { archerMuzzle } from './SkeletonArcher';
import { necroPalm } from './NecroArt';
import type { Light } from './Compositor';
import { PKind, PLayer } from './ParticleSystem';
import type { Renderer } from './Renderer';
import { glowSprite } from './sprites';

export const HERO_Z = 2.65;
const HERO_X = [-1.15, 0, 1.15];
const ENEMY_X = [-1.3, 0, 1.3];
const ROW_Z = [4.9, 5.75];
const BOSS_Z = 6.1;
/**
 * Profondeur propre à un boss redessiné (look → Z). La caméra est à 1,7 m : la tête d'une figure plus haute passe
 * au-dessus de l'horizon (≈ 96 px en 1280×720), sous la barre du boss ; plus proche, le boss domine les serviteurs
 * qu'il invoque au premier rang (Z 4,9) sans sortir du cadre (A9).
 */
const BOSS_Z_LOOK: Record<string, number> = { warden: 5.25 };

const TYPE_COLOR: Record<string, string> = { physical: '#ffd9a0', fire: '#5fe8ff', poison: '#a6ff3d', void: '#ff2d55', frost: '#9fe8ff' };
const HAZ_COLOR: Record<string, string> = { physical: '#c9b48a', fire: '#4fd2ff', poison: '#8cff3a', void: '#ff2d55' };
/** Pastille de consigne (PAREZ, ESQUIVEZ) : décalage depuis les pieds du héros, en unités d'échelle du sol. */
const BADGE_DX = 0.36;
const BADGE_DY = 0.64;
/** Nom de l'attaque : au-dessus du nom de l'ennemi (barre de vie à tête - 8, nom à tête - 14). */
const ATTACK_LABEL_DY = 31;
/** Hauteur d'un bloc d'étiquettes (nom d'attaque, nom, barre) : écart minimal entre deux ennemis d'un même couloir. */
const LABEL_STACK = 46;

/** Code couleur des télégraphes (identique dans le tutoriel et l'aide). */
export const TELE = {
  parry: '#ffcf5a',
  dodge: '#ff3b30',
  all: '#b06bff',
  punish: '#4a7bff',
};

/** Couleur d'une intention (combat au tour par tour, D22) : mêmes couleurs réservées que les télégraphes. */
export const INTENT_COLOR: Record<IntentKind, string> = {
  strike: TELE.parry,
  heavy: TELE.dodge,
  zone: TELE.all,
  gaze: '#6f9bff',
  channel: '#7fe8ff',
  stunned: '#9a958c',
};
export const INTENT_HINT: Record<IntentKind, string> = {
  strike: 'Garde',
  heavy: 'Briser',
  zone: 'Zone',
  gaze: 'Sans garde',
  channel: 'Briser',
  stunned: 'Étourdi',
};

interface HeroFx {
  x: number;
  lean: number;
  swing: number;
  parry: number;
  perfect: number;
  hurt: number;
  potion: number;
  skill: number;
  down: number;
}

interface EnemyFx {
  x: number;
  z: number;
  hurt: number;
  attack: number;
  shake: number;
  seen: number;
  /** Orientation vers la cible (−1 gauche, +1 droite), lissée ; `faceTo` : orientation visée. */
  face: number;
  faceTo: number;
  /** Effondrement : les os ont touché le sol (poussière émise une fois). */
  landed: boolean;
  /** Dernière attaque au corps à corps télégraphiée (voir `ActorPose.move`), gardée pendant l'élan. */
  move: number;
}

/** Armé de l'attaque automatique du héros (s) : visible avant l'impact, sans retarder le coup (N1). */
const HERO_WINDUP = 0.24;
const inOutQuad = (x: number) => (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x));
/** Durée de la frappe après l'impact (s) : tenue + suite du geste, puis retour au repos. */
const SWING_DECAY = 0.3;
/** Part de cette durée tenue à l'impact (la lame dépasse un peu : suite du geste). */
const SWING_HOLD = 0.28;
/** Élan (1 → 0, linéaire) → pose : tenue à l'impact avec léger dépassement, puis retour lissé sur ≈ 6 images. */
function swingPose(k: number): number {
  if (k <= 0) return 0;
  if (k > 1 - SWING_HOLD) return 1 + 0.1 * Math.sin((Math.PI * (1 - k)) / SWING_HOLD);
  return inOutQuad(k / (1 - SWING_HOLD));
}

/** Instant où les os d'un squelette touchent le sol après la mort (s), cf. `fallOf`. */
const BONES_LAND = 0.66;

/** Durée de vol d'un projectile ennemi : il part `ENEMY_FLIGHT` s avant l'impact. */
const ENEMY_FLIGHT = 0.28;

interface FloatText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  t: number;
  life: number;
  pop: number;
}

interface Projectile {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  color: string;
  big: boolean;
}

interface FlashLight {
  x: number;
  y: number;
  z: number;
  color: RGB;
  i: number;
  r: number;
  decay: number;
}

export interface HeroLook {
  gear: HeroGear;
  trim: string;
}

const NO_GEAR: HeroGear = { weapon: null, offhand: null, helmet: null, armor: null, gloves: null, boots: null };

/** Source ponctuelle qui projette les ombres des combattants au sol (torches murales). */
export interface ShadowCaster {
  X: number;
  Y: number;
  Z: number;
  /** Intensité 0..1 (scintillement × torches allumées). */
  i: number;
}

/** Arrêt sur image d'un coup du héros local (s) : coup normal, puis critique ou compétence. */
const HITSTOP = 0.06;
const HITSTOP_BIG = 0.09;
/** Âge (s) en dessous duquel un texte flottant est repoussé vers le haut par un nouveau texte au même endroit. */
const TEXT_STACK_AGE = 0.7;
/** Décalage latéral (× échelle au sol) du mot « PARFAIT » par rapport au héros. */
const PERFECT_TEXT_DX = 0.42;
/** Ennemis faits d'os : des éclats volent quand on les frappe. */
const BONY = new Set(['skeleton', 'archer', 'brute', 'warden']);

/** Teinte chaude des torches sur les flancs des combattants : intensité au contact et portée (m). */
const TORCH_WARM_MAX = 0.7;
const TORCH_WARM_R = 2.4;

let shadowSpr: HTMLCanvasElement | null = null;
/** Ombre portée floue : dense aux pieds (x = 0), fondue vers la pointe (x = 1) et sur les côtés. */
function shadowSprite(): HTMLCanvasElement {
  if (shadowSpr) return shadowSpr;
  const W = 128;
  const H = 32;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = ((y + 0.5) / H) * 2 - 1;
    const side = Math.exp(-v * v * 3.2);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const along = Math.pow(1 - u, 1.5) * Math.min(1, u / 0.06);
      img.data[(y * W + x) * 4 + 3] = Math.round(255 * along * side);
    }
  }
  g.putImageData(img, 0, 0);
  return (shadowSpr = c);
}

export class ArenaRenderer {
  view: CombatView | null = null;
  localId = '';
  /** Torches de la salle (renseignées par la scène) : ombres portées des combattants. */
  casters: ShadowCaster[] = [];
  /** Libellé de la touche de compétence (disposition clavier). */
  skillKey = 'E';
  private heroFx = new Map<string, HeroFx>();
  private enemyFx = new Map<number, EnemyFx>();
  private looks = new Map<string, HeroLook>();
  private texts: FloatText[] = [];
  private shots: Projectile[] = [];
  private flashes: FlashLight[] = [];
  private time = 0;
  /** Rappel UI : phase de boss, KO, etc. */
  onCallout: (text: string, kind: 'phase' | 'info' | 'bad' | 'good') => void = () => undefined;

  constructor(private readonly r: Renderer) {}

  setLook(id: string, look: HeroLook): void {
    this.looks.set(id, look);
  }

  reset(): void {
    this.heroFx.clear();
    this.enemyFx.clear();
    this.texts = [];
    this.shots = [];
    this.flashes = [];
    this.view = null;
  }

  // =========================================================================
  // Positions
  // =========================================================================

  heroPos(h: HeroView, view: CombatView): { X: number; Z: number } {
    const same = view.heroes.filter((o) => o.lane === h.lane);
    const idx = same.indexOf(h);
    const off = same.length > 1 ? (idx - (same.length - 1) / 2) * 0.42 : 0;
    return { X: HERO_X[h.lane] + off, Z: HERO_Z + (same.length > 1 ? idx * 0.08 : 0) };
  }

  enemyPos(e: EnemyView): { X: number; Z: number } {
    const def = ENEMIES[e.id];
    if (def?.boss) return { X: 0, Z: BOSS_Z_LOOK[def.look] ?? BOSS_Z };
    return { X: ENEMY_X[e.lane], Z: ROW_Z[e.row] ?? ROW_Z[0] };
  }

  private floor(X: number, Z: number) {
    return this.r.floorPoint(X, Z);
  }

  /** Point au-dessus d'un ennemi (tête). */
  enemyHead(e: EnemyView): { x: number; y: number } {
    const fx = this.enemyFx.get(e.uid);
    const pos = this.enemyPos(e);
    const p = this.floor(fx?.x ?? pos.X, fx?.z ?? pos.Z);
    const def = ENEMIES[e.id];
    return { x: p.x, y: p.y - p.s * 1.12 * (def?.size ?? 1) };
  }

  /**
   * Point d'ancrage de la barre, du nom et du nom d'attaque d'un ennemi. Un ennemi du second rang placé derrière
   * un autre (même couloir) a ses étiquettes empilées au-dessus de celles de l'ennemi de devant, jamais mêlées.
   */
  private labelAnchor(e: EnemyView, v: CombatView): { x: number; y: number } {
    const head = this.enemyHead(e);
    let top = head.y;
    for (const f of v.enemies) {
      if (f === e || !f.alive || f.lane !== e.lane || f.row >= e.row || ENEMIES[f.id]?.boss) continue;
      top = Math.min(top, this.enemyHead(f).y - LABEL_STACK);
    }
    return { x: head.x, y: top };
  }

  private enemyChest(e: EnemyView): { x: number; y: number } {
    const fx = this.enemyFx.get(e.uid);
    const pos = this.enemyPos(e);
    const p = this.floor(fx?.x ?? pos.X, fx?.z ?? pos.Z);
    const def = ENEMIES[e.id];
    return { x: p.x, y: p.y - p.s * 0.62 * (def?.size ?? 1) };
  }

  /** Pointe de la flèche à pleine traction (archers) : départ des projectiles. */
  private enemyMuzzle(e: EnemyView): { x: number; y: number } {
    const fx = this.efx(e);
    const p = this.floor(fx.x, fx.z);
    const k = (p.s / 100) * (ENEMIES[e.id]?.size ?? 1);
    const m = archerMuzzle(fx.face);
    return { x: p.x + m.x * k, y: p.y + m.y * k };
  }

  /** Paume levée du nécromancien (look `caster`) : départ de ses projectiles. */
  private enemyPalm(e: EnemyView): { x: number; y: number } {
    const fx = this.efx(e);
    const p = this.floor(fx.x, fx.z);
    const k = (p.s / 100) * (ENEMIES[e.id]?.size ?? 1);
    const m = necroPalm();
    return { x: p.x + m.x * k, y: p.y + m.y * k };
  }

  private heroChest(h: HeroView): { x: number; y: number; s: number } {
    const fx = this.heroFx.get(h.id);
    const pos = this.heroPos(h, this.view!);
    const p = this.floor(fx?.x ?? pos.X, pos.Z);
    return { x: p.x, y: p.y - p.s * 0.6, s: p.s };
  }

  /** Ennemi sous le pointeur (coordonnées virtuelles). */
  enemyAt(vx: number, vy: number): number | null {
    if (!this.view) return null;
    let best: number | null = null;
    let bestD = Infinity;
    for (const e of this.view.enemies) {
      if (!e.alive) continue;
      const pos = this.enemyPos(e);
      const p = this.floor(pos.X, pos.Z);
      const size = ENEMIES[e.id]?.size ?? 1;
      const w = p.s * 0.38 * size;
      const top = p.y - p.s * 1.15 * size;
      if (vx > p.x - w && vx < p.x + w && vy > top && vy < p.y + 10) {
        const d = Math.abs(vx - p.x);
        if (d < bestD) ((bestD = d), (best = e.uid));
      }
    }
    return best;
  }

  /** Couloir le plus proche d'un point de l'écran (déplacement au clic). */
  laneAt(vx: number): number {
    let best = 1;
    let bd = Infinity;
    for (let l = 0; l < 3; l++) {
      const p = this.floor(HERO_X[l], HERO_Z);
      const d = Math.abs(vx - p.x);
      if (d < bd) ((bd = d), (best = l));
    }
    return best;
  }

  // =========================================================================
  // Événements → effets
  // =========================================================================

  consume(events: CombatEvent[], view: CombatView): void {
    this.view = view;
    const P = this.r.particles;
    const cam = this.r.camera;
    const hero = (id: string) => view.heroes.find((h) => h.id === id);
    const enemy = (uid: number) => view.enemies.find((e) => e.uid === uid);
    const local = view.heroes.find((h) => h.id === this.localId);
    for (const ev of events) {
      switch (ev.k) {
        case 'swing': {
          const h = hero(ev.hero);
          const e = enemy(ev.to);
          const fx = h && this.hfx(h);
          if (fx) fx.swing = 1;
          if (h && e && ev.ranged) {
            const a = this.heroChest(h);
            const b = this.enemyChest(e);
            this.shots.push({ x0: a.x + 20, y0: a.y - 40, x1: b.x, y1: b.y, t: 0, dur: 0.16, color: '#ffe2a8', big: false });
          }
          if (ev.hero === this.localId) audio.swing();
          break;
        }
        case 'hit': {
          const e = enemy(ev.to);
          if (!e) break;
          const fx = this.efx(e);
          fx.hurt = Math.max(fx.hurt, ev.crit || ev.kind === 'skill' ? 1 : 0.6);
          fx.shake = Math.max(fx.shake, ev.crit ? 1 : 0.5);
          const c = this.enemyChest(e);
          const col = TYPE_COLOR[ev.el] ?? '#ffd9a0';
          const mine = ev.from === this.localId;
          const big = ev.kind === 'skill' || ev.kind === 'cata';
          // étincelles au point de contact, projetées vers le haut et le fond (loin du héros, qui est devant)
          P.burst(ev.crit || big ? 16 : 10, { x: c.x, y: c.y, kind: PKind.Spark, color: ev.crit ? '#ffd76a' : col, size: 5.5, sizeEnd: 1, life: 0.36, gravity: 620, drag: 1.4, stretch: 2.4, layer: PLayer.Front }, [300, ev.crit ? 720 : 540], [-Math.PI * 0.92, -Math.PI * 0.08]);
          // éclats d'os sur les ennemis osseux : ils retombent et s'arrêtent au sol
          const look = ENEMIES[e.id]?.look;
          if (look && BONY.has(look)) {
            const foot = this.floor(fx.x, fx.z).y;
            P.burst(ev.crit || big ? 8 : 5, { x: c.x, y: c.y, kind: PKind.Shard, color: '#d6c8ab', size: 5.2, sizeEnd: 2.4, life: 0.8, gravity: 950, vrot: 14, floor: foot, layer: PLayer.Front }, [160, 360], [-Math.PI * 0.95, -Math.PI * 0.05]);
          }
          // arrêt sur image : le coup « porte » (40-80 ms, ART_DIRECTION §7)
          if (mine) this.r.hitStop(ev.crit || big ? HITSTOP_BIG : HITSTOP);
          if (big) {
            this.r.shockwave(c.x, c.y, 260, 0.6, 0.45, 30);
            cam.addTrauma(0.22);
            this.flashLight(c.x, c.y, col, 2.2, 1.6);
          }
          if (ev.crit && mine) cam.punch(0.006);
          const shown = mine || view.heroes.length === 1;
          this.text(c.x + (Math.random() - 0.5) * 40, c.y - 20, fmt(ev.amount), ev.crit ? '#ffd24a' : big ? '#ffb070' : mine ? '#f3ead8' : 'rgba(220,215,205,0.6)', ev.crit ? 34 : big ? 30 : shown ? 22 : 16, ev.crit ? 1.4 : 1);
          if (mine || ev.crit) audio.hit(ev.crit, ev.el);
          break;
        }
        case 'hurt': {
          const h = hero(ev.to);
          if (!h) break;
          const fx = this.hfx(h);
          fx.hurt = 1;
          const c = this.heroChest(h);
          const isLocal = ev.to === this.localId;
          const frac = ev.amount / Math.max(1, h.hpMax);
          if (ev.parried) this.text(c.x, c.y - 70, 'PARÉ', '#cfe6ff', 20, 1);
          if (ev.blocked) this.text(c.x, c.y - 70, 'BLOQUÉ', '#cfd6e0', 20, 1);
          if (ev.punished) this.text(c.x, c.y - 90, 'NE PAREZ PAS LE REGARD !', '#8fb0ff', 22, 1.3);
          this.text(c.x + 30, c.y - 30, '−' + fmt(ev.amount), '#ff5a5a', isLocal ? 26 : 18, 1);
          P.burst(10, { x: c.x, y: c.y, kind: PKind.Spark, color: '#ff4a3a', size: 3, sizeEnd: 0.5, life: 0.4, gravity: 500, layer: PLayer.Front }, [150, 420]);
          if (isLocal) {
            audio.playerHurt();
            cam.addTrauma(Math.min(0.6, 0.15 + frac * 1.6));
            this.r.hurtVignette(Math.min(0.9, 0.38 + frac * 3));
          }
          break;
        }
        case 'parry': {
          const h = hero(ev.hero);
          if (!h) break;
          const fx = this.hfx(h);
          const c = this.heroChest(h);
          const wx = c.x + 10;
          const wy = c.y - c.s * 0.35;
          if (ev.perfect) {
            fx.perfect = 1;
            // à côté du casque, côté opposé à la consigne : jamais sur l'ennemi d'en face (ART_DIRECTION §6, U13)
            this.text(c.x + c.s * PERFECT_TEXT_DX, c.y - 40, 'PARFAIT', '#d8f0ff', 34, 1.5);
            P.burst(30, { x: wx, y: wy, kind: PKind.Spark, color: '#d8f0ff', size: 5, sizeEnd: 0.6, life: 0.5, drag: 2.5, stretch: 2.2, layer: PLayer.Front }, [300, 900]);
            P.burst(12, { x: wx, y: wy, kind: PKind.Star, color: '#ffe9b0', size: 10, sizeEnd: 0, life: 0.5, layer: PLayer.Front }, [80, 260]);
            this.r.shockwave(wx, wy, 420, 0.9, 0.5, 34);
            this.flashLight(wx, wy, '#cfe8ff', 2, 2);
            if (ev.hero === this.localId) {
              this.r.slowMotion(0.25, 0.28);
              this.r.flash('#e8f4ff', 0.1, 6);
              cam.punch(0.012);
            }
          } else {
            P.burst(14, { x: wx, y: wy, kind: PKind.Spark, color: '#ffe2a8', size: 4, sizeEnd: 0.6, life: 0.35, stretch: 2, layer: PLayer.Front }, [200, 500]);
          }
          audio.parry(ev.perfect);
          break;
        }
        case 'dodge': {
          const h = hero(ev.hero);
          if (h && ev.hero === this.localId) {
            const c = this.heroChest(h);
            this.text(c.x, c.y - 80, 'ESQUIVE', '#bfe8ff', 18, 0.9);
          }
          break;
        }
        case 'telegraph': {
          const threatsLocal = local && ev.lanes.includes(local.lane);
          if (threatsLocal || ev.channel) audio.telegraph();
          break;
        }
        case 'impact': {
          const e = enemy(ev.uid);
          if (!e) break;
          this.efx(e).attack = 1;
          const col = TYPE_COLOR[ev.type];
          for (const l of ev.lanes) {
            const p = this.floor(HERO_X[l], HERO_Z - 0.1);
            P.burst(ev.lanes.length > 1 ? 10 : 6, { x: p.x, y: p.y - 10, kind: PKind.Debris, color: '#3a332c', size: 4, sizeEnd: 2, life: 0.6, gravity: 900, floor: p.y + 6, layer: PLayer.Front }, [120, 340], [-Math.PI * 0.9, -Math.PI * 0.1]);
            // lumière au sol, couleur du télégraphe (plus de boule de halos additifs saturée en blanc aux pieds du héros)
            this.flashLight(p.x, p.y - 12, col, ev.lanes.length > 1 ? 2 : 1.1, 1.6);
          }
          if (ev.lanes.length > 1) cam.addTrauma(0.3);
          break;
        }
        case 'death': {
          const e = enemy(ev.uid);
          if (!e) break;
          const c = this.enemyChest(e);
          const def = ENEMIES[e.id];
          const size = def?.size ?? 1;
          P.burst(ev.boss ? 120 : 34, { x: c.x, y: c.y, kind: PKind.Ember, color: def?.accent ?? '#ffb060', size: 4, sizeEnd: 0.5, life: 1.4, gravity: -60, drag: 1.2, layer: PLayer.Front }, [60, 260 * size]);
          // squelettes : peu de fumée, pour voir les os s'effondrer (la poussière vient à l'impact au sol)
          const collapse = deathDuration(def?.look ?? '') > 1;
          P.burst(ev.boss ? 30 : collapse ? 3 : 10, { x: c.x, y: c.y + 20, kind: PKind.Smoke, color: '#141016', size: 30, sizeEnd: 90, life: 1.6, alpha: collapse ? 0.35 : 0.6, layer: PLayer.Front }, [20, 90]);
          this.flashLight(c.x, c.y, def?.accent ?? '#ffb060', ev.boss ? 4 : 1.6, ev.boss ? 0.8 : 1.4);
          audio.enemyDie(ev.boss || ev.elite);
          if (ev.boss) {
            this.r.slowMotion(0.2, 1.1);
            this.r.flash('#fff2d8', 0.5, 2.5);
            this.r.shockwave(c.x, c.y, 1300, 1.2, 1.3, 70);
            cam.addTrauma(0.8);
            P.burst(80, { x: c.x, y: c.y, kind: PKind.Star, color: '#ffd76a', size: 12, sizeEnd: 0, life: 1.6, drag: 1.5, gravity: 80, layer: PLayer.Front }, [200, 900]);
          } else if (ev.elite) {
            this.r.shockwave(c.x, c.y, 500, 0.8, 0.7, 40);
            cam.addTrauma(0.35);
          }
          break;
        }
        case 'spawn': {
          const e = enemy(ev.uid);
          if (!e) break;
          const pos = this.enemyPos(e);
          const p = this.floor(pos.X, pos.Z);
          P.burst(14, { x: p.x, y: p.y, kind: PKind.Smoke, color: '#1a1418', size: 20, sizeEnd: 60, life: 1.1, alpha: 0.6, layer: PLayer.Back }, [20, 80], [-Math.PI, 0]);
          break;
        }
        case 'heroDown': {
          const h = hero(ev.hero);
          if (h) this.hfx(h).down = 0.01;
          if (ev.hero === this.localId) {
            this.r.flash('#400000', 0.6, 1.2);
            audio.defeat();
          }
          this.onCallout(ev.hero === this.localId ? 'Vous êtes à terre' : `${h?.name ?? 'Un allié'} est à terre`, 'bad');
          break;
        }
        case 'revive': {
          const h = hero(ev.hero);
          if (h) this.hfx(h).down = 0;
          this.onCallout(`${h?.name ?? 'Allié'} se relève`, 'good');
          break;
        }
        case 'potion': {
          const h = hero(ev.hero);
          if (!h) break;
          const fx = this.hfx(h);
          fx.potion = 1;
          const c = this.heroChest(h);
          this.text(c.x, c.y - 60, '+' + fmt(ev.amount), '#7dff9a', 26, 1.2);
          P.burst(24, { x: c.x, y: c.y, kind: PKind.Glow, color: '#ff4d6a', size: 14, sizeEnd: 0, life: 0.9, gravity: -160, layer: PLayer.Front }, [20, 120]);
          if (ev.hero === this.localId) audio.heal();
          break;
        }
        case 'heal': {
          const h = hero(ev.to);
          if (h && ev.amount > h.hpMax * 0.03) {
            const c = this.heroChest(h);
            this.text(c.x - 30, c.y - 50, '+' + fmt(ev.amount), '#7dff9a', 18, 1);
          }
          break;
        }
        case 'skill': {
          const h = hero(ev.hero);
          if (!h) break;
          const fx = this.hfx(h);
          fx.skill = 1;
          fx.swing = 1;
          if (ev.hero === this.localId) {
            audio.skill();
            cam.punch(0.01);
          }
          if (ev.aoe) {
            const c = this.heroChest(h);
            for (const e of view.enemies.filter((x) => x.alive)) {
              const b = this.enemyChest(e);
              this.shots.push({ x0: c.x, y0: c.y - 40, x1: b.x, y1: b.y, t: 0, dur: 0.22, color: '#ff8a3a', big: true });
            }
          }
          break;
        }
        case 'lane': {
          const h = hero(ev.hero);
          if (!h) break;
          const pos = this.heroPos(h, view);
          const p = this.floor(pos.X, pos.Z);
          P.burst(6, { x: p.x, y: p.y, kind: PKind.Smoke, color: '#2a2420', size: 14, sizeEnd: 40, life: 0.6, alpha: 0.5, layer: PLayer.Front }, [30, 90], [-Math.PI, 0]);
          if (ev.invuln) this.text(p.x, p.y - 200, 'PAS DU VENT', '#9fe8ff', 18, 1);
          if (ev.hero === this.localId) audio.whoosh(0.22, 0.08);
          break;
        }
        case 'rooted': {
          const h = hero(ev.hero);
          if (h && ev.hero === this.localId) {
            const c = this.heroChest(h);
            this.text(c.x, c.y - 100, 'IMMOBILISÉ — Frappe puissante pour vous libérer', '#c9ff6a', 18, 1.6);
          }
          break;
        }
        case 'phase': {
          const e = enemy(ev.uid);
          cam.addTrauma(0.6);
          this.r.flash(ev.darken ? '#30001a' : '#ffffff', ev.darken ? 0.5 : 0.25, 2);
          if (e) {
            const c = this.enemyChest(e);
            this.r.shockwave(c.x, c.y, 900, 1, 1, 60);
          }
          audio.thud(1.4);
          this.onCallout(ev.text, 'phase');
          break;
        }
        case 'shield': {
          const e = enemy(ev.uid);
          if (e) {
            const c = this.enemyChest(e);
            P.burst(20, { x: c.x, y: c.y, kind: PKind.Glow, color: '#9fe8ff', size: 20, sizeEnd: 0, life: 0.6, layer: PLayer.Front }, [60, 200]);
          }
          break;
        }
        case 'shieldBreak':
        case 'armorBreak': {
          const e = enemy(ev.uid);
          if (!e) break;
          const c = this.enemyChest(e);
          P.burst(30, { x: c.x, y: c.y, kind: PKind.Shard, color: ev.k === 'shieldBreak' ? '#bff0ff' : '#d0d6de', size: 7, sizeEnd: 2, life: 0.9, gravity: 700, vrot: 10, layer: PLayer.Front }, [200, 600]);
          this.text(c.x, c.y - 60, ev.k === 'shieldBreak' ? 'BOUCLIER BRISÉ' : 'ARMURE BRISÉE', '#e6f6ff', 24, 1.3);
          audio.lockBreak();
          cam.addTrauma(0.3);
          break;
        }
        case 'interrupt': {
          const e = enemy(ev.uid);
          if (!e) break;
          const c = this.enemyHead(e);
          this.text(c.x, c.y - 10, 'INTERROMPU', '#ffe08a', 24, 1.3);
          P.burst(18, { x: c.x, y: c.y + 30, kind: PKind.Spark, color: '#ffe08a', size: 3, life: 0.5, layer: PLayer.Front }, [150, 400]);
          break;
        }
        case 'enemyHeal': {
          const e = enemy(ev.uid);
          if (e && ev.amount > e.hpMax * 0.04) {
            const c = this.enemyHead(e);
            this.text(c.x, c.y, '+' + fmt(ev.amount), '#7dff9a', 18, 1);
          }
          break;
        }
        case 'proc': {
          const h = hero(ev.hero);
          if (!h) break;
          const c = this.heroChest(h);
          const NAMES: Record<string, string> = {
            cataclysm: 'CATACLYSME',
            pierceVolley: 'Volée sylvestre',
            mirrorParry: 'Miroir d’acier',
            wardenParry: 'Garde éternelle',
            stunStrike: 'Poigne écrasante',
            frostHeart: 'Cœur gelé',
            tideAmbush: 'Ressac',
            ysBell: 'Glas d’Ys',
          };
          const name = NAMES[ev.power];
          if (name) this.text(c.x, c.y - 120, name, '#ffcf6a', ev.power === 'cataclysm' ? 30 : 18, 1.2);
          if (ev.power === 'cataclysm') {
            this.r.flash('#7a2bff', 0.35, 3);
            this.r.shockwave(0, -60, 1500, 1.1, 1.1, 80);
            cam.addTrauma(0.5);
            for (const e of view.enemies.filter((x) => x.alive)) {
              const b = this.enemyChest(e);
              P.burst(30, { x: b.x, y: b.y, kind: PKind.Glow, color: '#b06bff', size: 30, sizeEnd: 0, life: 0.8, layer: PLayer.Front }, [50, 300]);
            }
          }
          break;
        }
        case 'hazard': {
          const p = this.floor(HERO_X[ev.lane], HERO_Z + 1.2);
          P.burst(16, { x: p.x, y: p.y, kind: PKind.Glow, color: HAZ_COLOR[ev.type], size: 30, sizeEnd: 0, life: 0.9, gravity: -40, layer: PLayer.Back }, [20, 120]);
          break;
        }
        case 'end':
          break;
      }
    }
  }

  private hfx(h: HeroView): HeroFx {
    let fx = this.heroFx.get(h.id);
    if (!fx) {
      fx = { x: HERO_X[h.lane], lean: 0, swing: 0, parry: 0, perfect: 0, hurt: 0, potion: 0, skill: 0, down: h.alive ? 0 : 1 };
      this.heroFx.set(h.id, fx);
    }
    return fx;
  }

  private efx(e: EnemyView): EnemyFx {
    let fx = this.enemyFx.get(e.uid);
    if (!fx) {
      const pos = this.enemyPos(e);
      const face = pos.X < -0.2 ? 1 : -1;
      fx = { x: pos.X, z: pos.Z, hurt: 0, attack: 0, shake: 0, seen: this.time, face, faceTo: face, landed: false, move: 0 };
      this.enemyFx.set(e.uid, fx);
    }
    return fx;
  }

  private text(x: number, y: number, text: string, color: string, size: number, life: number): void {
    // pile : un nombre encore jeune au même endroit monte d'un cran au lieu d'être recouvert
    let below = y, belowSize = size, belowW = text.length * size * 0.34;
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const o = this.texts[i];
      if (o.t > TEXT_STACK_AGE) continue;
      const w = o.text.length * o.size * 0.34;
      if (Math.abs(o.x - x) > w + belowW) continue;
      const gap = (o.size + belowSize) * 0.55;
      if (o.y > below - gap) o.y = below - gap;
      below = o.y; belowSize = o.size; belowW = w;
    }
    this.texts.push({ x, y, vy: -70, text, color, size, t: 0, life, pop: 1 });
    if (this.texts.length > 40) this.texts.shift();
  }

  private flashLight(x: number, y: number, color: string, i: number, decay: number): void {
    // position virtuelle → point de la salle (approximatif, devant le mur)
    const Z = 3.2;
    const X = (x * Z) / this.r.room.F;
    const Y = ((this.r.room.vy0 - y) * Z) / this.r.room.F;
    this.flashes.push({ x: X, y: Y, z: Z, color: hexToRgb(color), i, r: 1.6, decay });
    if (this.flashes.length > 4) this.flashes.shift();
  }

  // =========================================================================
  // Mise à jour
  // =========================================================================

  update(dt: number): void {
    this.time += dt;
    const v = this.view;
    if (!v) return;
    for (const h of v.heroes) {
      const fx = this.hfx(h);
      const pos = this.heroPos(h, v);
      const prev = fx.x;
      fx.x += (pos.X - fx.x) * Math.min(1, dt * 16);
      fx.lean += ((fx.x - prev) / Math.max(dt, 1e-3) * 0.25 - fx.lean) * Math.min(1, dt * 12);
      fx.swing = Math.max(0, fx.swing - dt / SWING_DECAY);
      fx.parry += ((h.parrying ? 1 : 0) - fx.parry) * Math.min(1, dt * 18);
      fx.perfect = Math.max(0, fx.perfect - dt * 2.5);
      fx.hurt = Math.max(0, fx.hurt - dt * 4);
      fx.potion = Math.max(0, fx.potion - dt * 1.5);
      fx.skill = Math.max(0, fx.skill - dt * 2.5);
      fx.down += ((h.alive ? 0 : 1) - fx.down) * Math.min(1, dt * 4);
    }
    for (const e of v.enemies) {
      const fx = this.efx(e);
      const pos = this.enemyPos(e);
      if (!e.alive && !fx.landed && e.deadAge >= BONES_LAND) {
        fx.landed = true;
        const def = ENEMIES[e.id];
        if (def && deathDuration(def.look) > 1) {
          const p = this.floor(fx.x, fx.z);
          const k = (p.s / 100) * def.size;
          this.r.particles.burst(9, { x: p.x, y: p.y - 4 * k, kind: PKind.Smoke, color: '#3a322b', size: 10 * k, sizeEnd: 34 * k, life: 0.9, alpha: 0.4, drag: 3, layer: PLayer.Front }, [30 * k, 110 * k], [-Math.PI, 0]);
        }
      }
      fx.x += (pos.X - fx.x) * Math.min(1, dt * 6);
      fx.z += (pos.Z - fx.z) * Math.min(1, dt * 6);
      fx.hurt = Math.max(0, fx.hurt - dt * 6);
      fx.attack = Math.max(0, fx.attack - dt * 3.5);
      fx.shake = Math.max(0, fx.shake - dt * 6);
      // orientation : vers le(s) couloir(s) visé(s), sinon vers le héros local
      let tx: number | null = null;
      const c = e.cast;
      if (c && c.lanes.length) tx = c.lanes.reduce((sum, l) => sum + HERO_X[l], 0) / c.lanes.length;
      else {
        const h = v.heroes.find((o) => o.id === this.localId) ?? v.heroes[0];
        if (h) tx = HERO_X[h.lane];
      }
      if (tx !== null && Math.abs(tx - fx.x) > 0.2) fx.faceTo = Math.sign(tx - fx.x);
      fx.face += (fx.faceTo - fx.face) * Math.min(1, dt * 10);
    }
    for (const t of this.texts) {
      t.t += dt;
      t.y += t.vy * dt;
      t.vy *= Math.exp(-dt * 2.5);
    }
    this.texts = this.texts.filter((t) => t.t < t.life);
    for (const s of this.shots) s.t += dt;
    this.shots = this.shots.filter((s) => s.t < s.dur);
    for (const f of this.flashes) f.i *= Math.exp(-dt * f.decay * 2);
    this.flashes = this.flashes.filter((f) => f.i > 0.05);
    // zones : particules qui montent
    for (const z of v.hazards) {
      if (Math.random() < dt * 14) {
        const Z = HERO_Z - 0.3 + Math.random() * 3.3;
        const p = this.floor(HERO_X[z.lane] + (Math.random() - 0.5) * 0.8, Z);
        this.r.particles.spawn({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 10, vy: -30 - Math.random() * 40, kind: PKind.Glow, color: HAZ_COLOR[z.type], size: 12 * (p.s / 300), sizeEnd: 0, life: 1 + Math.random(), alpha: 0.6, layer: PLayer.Back });
      }
    }
  }

  // =========================================================================
  // Lumières
  // =========================================================================

  lights(): Light[] {
    const v = this.view;
    const out: Light[] = [];
    if (!v) return out;
    const local = v.heroes.find((h) => h.id === this.localId);
    if (local) {
      const fx = this.heroFx.get(local.id);
      out.push({ x: fx?.x ?? HERO_X[local.lane], y: -0.6, z: HERO_Z + 0.4, radius: 1.1, r: 1, g: 0.78, b: 0.55, intensity: 0.9 });
    }
    // télégraphes menaçants : lumière colorée sur le couloir visé
    const casts = v.enemies.filter((e) => e.alive && e.cast && !e.cast.channel).slice(0, 3);
    for (const e of casts) {
      const c = e.cast!;
      const col = hexToRgb(teleColor(c));
      const k = clamp01(c.t / c.dur);
      for (const l of c.lanes.slice(0, 1)) out.push({ x: HERO_X[l], y: -1.3, z: HERO_Z + 0.9, radius: 1.3, r: col.r / 255, g: col.g / 255, b: col.b / 255, intensity: 0.4 + k * 1.6 });
    }
    // zones
    const zl = new Set<number>();
    for (const z of v.hazards) {
      if (zl.has(z.lane) || zl.size >= 1) continue;
      zl.add(z.lane);
      const col = hexToRgb(HAZ_COLOR[z.type]);
      out.push({ x: HERO_X[z.lane], y: -1.4, z: HERO_Z + 1.6, radius: 1.6, r: col.r / 255, g: col.g / 255, b: col.b / 255, intensity: 0.9 });
    }
    for (const f of this.flashes.slice(-2)) out.push({ x: f.x, y: f.y, z: f.z, radius: f.r, r: f.color.r / 255, g: f.color.g / 255, b: f.color.b / 255, intensity: f.i });
    return out.slice(0, 7);
  }

  // =========================================================================
  // Rendu
  // =========================================================================

  render(ctx: CanvasRenderingContext2D, time: number): void {
    const v = this.view;
    if (!v) return;
    const m = ctx.getTransform();
    this.drawLanes(ctx, v);
    this.drawCastShadows(ctx, v);
    this.drawHazards(ctx, v, time);
    this.drawTelegraphs(ctx, v, time);
    ctx.setTransform(m);
    // ennemis du fond vers l'avant
    const enemies = [...v.enemies].sort((a, b) => this.enemyPos(b).Z - this.enemyPos(a).Z);
    for (const e of enemies) this.drawEnemyActor(ctx, e, time);
    ctx.setTransform(m);
    this.drawProjectiles(ctx, v);
    ctx.setTransform(m);
    for (const e of enemies) if (e.alive) this.drawEnemyBar(ctx, e, v);
    this.drawCastLabels(ctx, v, time);
    // héros : les autres d'abord, le joueur local devant
    const heroes = [...v.heroes].sort((a, b) => (a.id === this.localId ? 1 : 0) - (b.id === this.localId ? 1 : 0));
    for (const h of heroes) this.drawHeroActor(ctx, h, v, time);
    ctx.setTransform(m);
    this.drawTexts(ctx);
    ctx.setTransform(m);
  }

  private quad(ctx: CanvasRenderingContext2D, X: number, w: number, z0: number, z1: number): void {
    const a = this.floor(X - w, z0);
    const b = this.floor(X + w, z0);
    const c = this.floor(X + w, z1);
    const d = this.floor(X - w, z1);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
  }

  private drawLanes(ctx: CanvasRenderingContext2D, v: CombatView): void {
    const local = v.heroes.find((h) => h.id === this.localId);
    ctx.save();
    for (let l = 0; l < 3; l++) {
      // repères de couloir : dalles runiques sous les héros
      const p = this.floor(HERO_X[l], HERO_Z);
      const active = local && local.lane === l;
      ctx.strokeStyle = active ? 'rgba(255,210,140,0.45)' : 'rgba(200,190,170,0.13)';
      ctx.lineWidth = active ? 2 : 1.2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.s * 0.42, p.s * 0.1, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (active) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s * 0.45);
        g.addColorStop(0, 'rgba(255,190,110,0.16)');
        g.addColorStop(1, 'rgba(255,190,110,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.s * 0.45, p.s * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // séparations discrètes
      if (l < 2) {
        const X = (HERO_X[l] + HERO_X[l + 1]) / 2;
        const a = this.floor(X, HERO_Z - 0.3);
        const b = this.floor(X * 1.08, 6.4);
        const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        g.addColorStop(0, 'rgba(200,180,150,0.10)');
        g.addColorStop(1, 'rgba(200,180,150,0)');
        ctx.strokeStyle = g;
        ctx.setLineDash([10, 14]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  /**
   * Lumière chaude des torches sur un combattant en (X, Z) : par flanc (gauche / droite de l'écran), décroissance en
   * 1 / (1 + d²/R²) et scintillement de la flamme. Les torches sont derrière les ennemis : elles éclairent le flanc
   * tourné vers elles, pas la face.
   */
  private torchWarm(X: number, Z: number): { l: number; r: number } | undefined {
    if (!this.casters.length) return undefined;
    let l = 0;
    let r = 0;
    for (const t of this.casters) {
      const dx = t.X - X;
      const dz = t.Z - Z;
      const a = (TORCH_WARM_MAX * t.i) / (1 + (dx * dx + dz * dz) / (TORCH_WARM_R * TORCH_WARM_R));
      if (dx < 0) l += a;
      else r += a;
    }
    return { l: Math.min(TORCH_WARM_MAX, l), r: Math.min(TORCH_WARM_MAX, r) };
  }

  /** Ombres portées par les torches : une par source, à l'opposé de la flamme, plus courte et fondue. */
  private drawCastShadows(ctx: CanvasRenderingContext2D, v: CombatView): void {
    if (!this.casters.length) return;
    const spr = shadowSprite();
    const one = (X: number, Z: number, size: number, alpha: number) => {
      if (alpha <= 0.02) return;
      for (const t of this.casters) {
        if (t.i <= 0.03) continue;
        const dx = X - t.X;
        const dz = Z - t.Z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.3) continue;
        const ux = dx / dist;
        const uz = dz / dist;
        const L = Math.min(1.9, Math.max(0.9, dist * 0.5)) * size;
        const w = 0.24 * size;
        const p0 = this.floor(X, Z);
        const p1 = this.floor(X + ux * L, Z + uz * L);
        const pn = this.floor(X - uz * w, Z + ux * w);
        const sx = p1.x - p0.x;
        const sy = p1.y - p0.y;
        const lu = Math.hypot(sx, sy);
        if (lu < 1) continue;
        // demi-largeur : composante du vecteur latéral perpendiculaire à l'axe de l'ombre à l'écran
        const hw = Math.max(3, Math.abs(((pn.x - p0.x) * -sy + (pn.y - p0.y) * sx) / lu));
        const a = 0.75 * t.i * alpha * Math.min(1, Math.max(0.35, 1.5 - dist / 5));
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(p0.x, p0.y);
        ctx.rotate(Math.atan2(sy, sx));
        ctx.drawImage(spr, 0, -hw, lu, hw * 2);
        ctx.restore();
      }
    };
    for (const e of v.enemies) {
      const def = ENEMIES[e.id];
      if (!def) continue;
      const spawn = e.spawnAge < 0 ? 0 : clamp01(e.spawnAge / 0.7);
      const dead = e.alive ? 0 : clamp01(e.deadAge / deathDuration(def.look));
      const alpha = Math.min(1, spawn * 1.5) * (deathDuration(def.look) > 1 ? 1 - clamp01((dead - 0.75) / 0.25) : 1 - dead);
      const fx = this.efx(e);
      one(fx.x, fx.z, def.size, alpha);
    }
    for (const h of v.heroes) {
      const fx = this.hfx(h);
      one(fx.x, this.heroPos(h, v).Z, 0.85, 1);
    }
  }

  private drawHazards(ctx: CanvasRenderingContext2D, v: CombatView, time: number): void {
    for (const z of v.hazards) {
      const fade = Math.min(1, z.left / 0.6) * Math.min(1, (z.dur - z.left) / 0.3);
      const col = hexToRgb(HAZ_COLOR[z.type]);
      ctx.save();
      this.quad(ctx, HERO_X[z.lane], 0.5, HERO_Z - 0.45, 6.2);
      const a = this.floor(0, HERO_Z - 0.45);
      const b = this.floor(0, 6.2);
      const g = ctx.createLinearGradient(0, a.y, 0, b.y);
      const pulse = 0.75 + Math.sin(time * 4 + z.lane) * 0.15;
      g.addColorStop(0, `rgba(${col.r},${col.g},${col.b},${0.45 * fade * pulse})`);
      g.addColorStop(1, `rgba(${col.r},${col.g},${col.b},${0.08 * fade})`);
      ctx.fillStyle = g;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = `rgba(${col.r},${col.g},${col.b},${0.6 * fade})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawTelegraphs(ctx: CanvasRenderingContext2D, v: CombatView, time: number): void {
    const local = v.heroes.find((h) => h.id === this.localId);
    for (const e of v.enemies) {
      const c = e.cast;
      if (!e.alive || !c) continue;
      const pos = this.enemyPos(e);
      if (c.channel) {
        this.drawChannel(ctx, e, pos);
        continue;
      }
      const k = clamp01(c.t / c.dur);
      const hex = teleColor(c);
      const col = hexToRgb(hex);
      const z0 = pos.Z - 0.2;
      const z1 = HERO_Z - 0.5;
      // halo au sol sous l'attaquant : la menace part de lui
      {
        const fp = this.floor(this.efx(e).x, pos.Z);
        const size = ENEMIES[e.id]?.size ?? 1;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(fp.x, fp.y);
        ctx.scale(fp.s * 0.62 * size, fp.s * 0.16 * size);
        const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        hg.addColorStop(0, `rgba(${col.r},${col.g},${col.b},${0.07 + k * 0.2})`);
        hg.addColorStop(1, `rgba(${col.r},${col.g},${col.b},0)`);
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (const l of c.lanes) {
        ctx.save();
        // couloir menacé
        this.quad(ctx, HERO_X[l] * 0.92 + ENEMY_X[l] * 0.08, 0.48, z1, z0);
        const a = this.floor(0, z1);
        const b = this.floor(0, z0);
        const g = ctx.createLinearGradient(0, b.y, 0, a.y);
        g.addColorStop(0, `rgba(${col.r},${col.g},${col.b},0.03)`);
        g.addColorStop(1, `rgba(${col.r},${col.g},${col.b},${0.08 + k * 0.17})`);
        ctx.fillStyle = g;
        ctx.globalCompositeOperation = 'lighter';
        ctx.fill();
        ctx.strokeStyle = `rgba(${col.r},${col.g},${col.b},${0.35 + k * 0.5})`;
        ctx.lineWidth = 1.5 + k * 1.5;
        ctx.stroke();
        // balayage : arrive sur le héros au moment de l'impact
        const zs = z0 + (z1 - z0) * outCubic(k) ;
        const p1 = this.floor(HERO_X[l] - 0.5, zs);
        const p2 = this.floor(HERO_X[l] + 0.5, zs);
        ctx.strokeStyle = `rgba(${Math.min(255, col.r + 80)},${Math.min(255, col.g + 80)},${Math.min(255, col.b + 80)},${0.6 + k * 0.4})`;
        ctx.lineWidth = 3 + k * 5;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        // zone de parade parfaite (bande au bout du couloir)
        if (c.parry && !c.punish) {
          this.quad(ctx, HERO_X[l], 0.5, z1, z1 + 0.32);
          ctx.fillStyle = `rgba(255,240,200,${0.1 + (k > 0.7 ? 0.25 : 0)})`;
          ctx.fill();
        }
        ctx.restore();
        // consigne
        const threatened = local && local.lane === l && local.alive;
        // à côté du héros, dans son couloir (côté bouclier), à hauteur d'épaule : ni sur lui ni sur l'ennemi
        const hp = this.floor(HERO_X[l], HERO_Z);
        const label = c.punish ? 'NE PAREZ PAS' : c.all ? 'PAREZ' : c.parry ? 'PAREZ' : 'ESQUIVEZ';
        this.badge(ctx, hp.x - hp.s * BADGE_DX, hp.y - hp.s * BADGE_DY, c, threatened ? 1 : 0.45, threatened ? label : '', k, time);
      }
    }
  }

  /**
   * Noms des attaques et consignes de canalisation au-dessus des ennemis. Dessinés après les acteurs : une
   * arme levée, un bâton ou une lanterne ne masque jamais le télégraphe (ART_DIRECTION §7).
   */
  private drawCastLabels(ctx: CanvasRenderingContext2D, v: CombatView, time: number): void {
    for (const e of v.enemies) {
      const c = e.cast;
      if (!e.alive || !c) continue;
      const def = ENEMIES[e.id];
      // boss : le nom de l'attaque est sous sa barre (DOM) ; la consigne de canalisation passe à hauteur de poitrine
      if (def?.boss && !c.channel) continue;
      const head = def?.boss ? this.enemyChest(e) : this.labelAnchor(e, v);
      ctx.save();
      ctx.textAlign = 'center';
      if (c.channel && (v as TurnView).apMax === undefined) {
        const col = def?.accent ?? '#9d7bff';
        const breakable = c.channel === 'shield' && def?.boss;
        const label = breakable ? 'BRISEZ LA COURONNE !' : `INTERROMPEZ (${this.skillKey})`;
        ctx.font = '700 15px Cinzel, serif';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 8;
        ctx.fillStyle = col;
        ctx.fillText(c.name.toUpperCase(), head.x, head.y - ATTACK_LABEL_DY - 18);
        ctx.fillStyle = `rgba(255,236,190,${0.75 + Math.sin(time * 10) * 0.25})`;
        ctx.fillText(label, head.x, head.y - ATTACK_LABEL_DY);
      } else {
        const col = hexToRgb(teleColor(c));
        ctx.font = '600 14px Cinzel, serif';
        ctx.fillStyle = `rgba(${col.r},${col.g},${col.b},0.95)`;
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 6;
        ctx.fillText(c.name.toUpperCase(), head.x, head.y - ATTACK_LABEL_DY);
      }
      ctx.restore();
    }
  }

  private badge(ctx: CanvasRenderingContext2D, x: number, y: number, c: NonNullable<EnemyView['cast']>, alpha: number, label: string, k: number, time: number): void {
    const hex = teleColor(c);
    const pulse = 1 + (k > 0.75 ? Math.sin(time * 30) * 0.08 : 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(pulse, pulse);
    // losange
    ctx.fillStyle = 'rgba(8,6,10,0.85)';
    ctx.strokeStyle = hex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(18, 0);
    ctx.lineTo(0, 18);
    ctx.lineTo(-18, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // pictogramme
    ctx.strokeStyle = hex;
    ctx.fillStyle = hex;
    ctx.lineWidth = 2.2;
    if (c.punish) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-9, 7);
      ctx.lineTo(9, -7);
      ctx.stroke();
    } else if (c.parry) {
      ctx.beginPath();
      ctx.moveTo(-7, -7);
      ctx.lineTo(7, -7);
      ctx.lineTo(7, 1);
      ctx.quadraticCurveTo(7, 7, 0, 10);
      ctx.quadraticCurveTo(-7, 7, -7, 1);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.moveTo(-6, -4);
      ctx.lineTo(-10, 0);
      ctx.lineTo(-6, 4);
      ctx.moveTo(6, -4);
      ctx.lineTo(10, 0);
      ctx.lineTo(6, 4);
      ctx.stroke();
    }
    if (label) {
      ctx.font = '700 15px Cinzel, serif';
      ctx.textAlign = 'center';
      // contour sombre : le texte se pose sur le sol teinté du couloir menacé (même couleur)
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(6,4,8,0.9)';
      ctx.strokeText(label, 0, -28);
      ctx.shadowColor = 'rgba(0,0,0,1)';
      ctx.shadowBlur = 8;
      ctx.fillText(label, 0, -28);
    }
    ctx.restore();
  }

  private drawChannel(ctx: CanvasRenderingContext2D, e: EnemyView, pos: { X: number; Z: number }): void {
    const c = e.cast!;
    const k = clamp01(c.t / c.dur);
    const p = this.floor(pos.X, pos.Z);
    const def = ENEMIES[e.id];
    const col = def?.accent ?? '#9d7bff';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 2;
    const rx = p.s * 0.6 * (def?.size ?? 1);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx, rx * 0.25, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx * 0.8, rx * 0.2, 0, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawEnemyActor(ctx: CanvasRenderingContext2D, e: EnemyView, time: number): void {
    const def = ENEMIES[e.id];
    if (!def) return;
    const fx = this.efx(e);
    const p = this.floor(fx.x, fx.z);
    const c = e.cast;
    const windup = c && !c.channel ? clamp01(c.t / c.dur) : 0;
    const shot = c && !c.channel && c.ranged ? c : null;
    const release = shot ? Math.max(0.05, shot.dur - ENEMY_FLIGHT) : 1;
    if (c && !c.channel && !c.ranged) fx.move = c.lanes.length > 1 ? 2 : c.parry ? 0 : 1;
    const pose: ActorPose = {
      t: time + e.uid * 1.7,
      windup: windup * windup,
      attack: fx.attack,
      hurt: fx.hurt,
      stun: e.stunned,
      dead: e.alive ? 0 : clamp01(e.deadAge / deathDuration(def.look)),
      spawn: e.spawnAge < 0 ? 0 : clamp01(e.spawnAge / 0.7),
      channel: !!c?.channel,
      accent: def.accent,
      tint: def.tint,
      phase: e.phase,
      draw: shot ? clamp01(shot.t / release) : undefined,
      loose: shot ? clamp01((shot.t - release) / ENEMY_FLIGHT) : undefined,
      shots: shot ? shot.lanes.length : undefined,
      face: fx.face,
      move: fx.move,
      // clair de lune : vient du haut, et du rai central pour les couloirs latéraux (coûteux : coupé en qualité basse)
      rim: this.r.quality === 'low' ? undefined : { a: 0.45 * (1 - this.r.room.darkness), x: clamp01((0.1 - fx.x) / 2.6 + 0.5) * 2 - 1 },
      warm: this.r.quality === 'low' ? undefined : this.torchWarm(fx.x, fx.z),
    };
    const shake = fx.shake * 4 * Math.sin(time * 70);
    drawEnemy(ctx, def.look, p.x + shake, p.y, p.s, def.size, pose);
    // halo d'élite
    if (e.elite && e.alive) {
      const col = { armored: '#c9d2dc', vampiric: '#ff4d6a', frenzied: '#ffb347', cursed: '#9dff5c' }[e.elite];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.35 + Math.sin(time * 3) * 0.1;
      const spr = glowSprite(hexToRgb(col));
      const r = p.s * 0.7 * def.size;
      ctx.drawImage(spr, p.x - r, p.y - r * 1.2, r * 2, r * 1.6);
      ctx.restore();
    }
    // bouclier
    if (e.shield > 0 && e.alive) {
      const k = e.shield / Math.max(1, e.shieldMax);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(160,230,255,${0.3 + k * 0.5})`;
      ctx.lineWidth = 3;
      const rx = p.s * 0.42 * def.size;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - p.s * 0.55 * def.size, rx, rx * 1.3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawEnemyBar(ctx: CanvasRenderingContext2D, e: EnemyView, v: CombatView): void {
    const def = ENEMIES[e.id];
    if (!def || def.boss) return;
    const head = this.labelAnchor(e, v);
    const w = 74;
    const x = head.x - w / 2;
    const y = head.y - 8;
    const k = Math.max(0, e.hp / e.hpMax);
    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, e.spawnAge) * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(x - 1, y - 1, w + 2, 7);
    ctx.fillStyle = e.elite ? '#e0702a' : '#b8322a';
    ctx.fillRect(x, y, w * k, 5);
    if (e.shield > 0) {
      ctx.fillStyle = 'rgba(170,235,255,0.9)';
      ctx.fillRect(x, y - 3, w * Math.min(1, e.shield / Math.max(1, e.shieldMax)), 2);
    }
    // cible du joueur local
    const local = v.heroes.find((h) => h.id === this.localId);
    if (local) {
      ctx.font = '600 11px Cinzel, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = e.elite ? '#ffb070' : 'rgba(230,220,200,0.75)';
      const name = e.elite ? `${def.name} — ${({ armored: e.armorBroken ? 'armure brisée' : 'Blindé', vampiric: 'Vampirique', frenzied: 'Frénétique', cursed: 'Maudit' } as Record<string, string>)[e.elite]}` : def.name;
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4;
      ctx.fillText(name, head.x, y - 6);
    }
    ctx.restore();
    if ((v as TurnView).apMax !== undefined) this.drawIntent(ctx, e as TurnEnemyView, v as TurnView, head.x, y);
  }

  /**
   * Tour par tour (D22) : intention annoncée au-dessus du nom (couleur réservée, dégâts estimés, conseil),
   * faiblesse connue sous la barre, cible du joueur au sol.
   */
  private drawIntent(ctx: CanvasRenderingContext2D, e: TurnEnemyView, v: TurnView, x: number, barY: number): void {
    const a = Math.min(1, Math.max(0, e.spawnAge) * 2);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 4;
    if (e.weak) {
      ctx.font = '600 12px Spectral, serif';
      ctx.fillStyle = '#9fdcff';
      ctx.fillText(`Faible : ${e.weak}`, x, barY + 19);
    }
    const it = e.intent;
    if (it && !e.cast && v.phase !== 'over') {
      const col = INTENT_COLOR[it.kind];
      const dmg = it.kind === 'channel' || it.kind === 'stunned' ? '' : `${it.dmg}${it.hits > 1 ? ` (×${it.hits})` : ''}`;
      const hint = INTENT_HINT[it.kind];
      ctx.font = '700 13px Cinzel, serif';
      const label = dmg ? `${dmg} · ${hint}` : hint;
      const w = Math.max(64, ctx.measureText(label).width + 30);
      const h = 22;
      const top = barY - 46;
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(8,6,10,0.86)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, top, w, h, 6);
      ctx.fill();
      ctx.stroke();
      // pictogramme : losange plein (coup), double (lourd), cercle (zone), œil (regard), étoile (canalisation)
      const ix = x - w / 2 + 12;
      const iy = top + h / 2;
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      if (it.kind === 'gaze') {
        ctx.ellipse(ix, iy, 6, 3.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ix, iy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (it.kind === 'zone') {
        ctx.arc(ix, iy, 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ix, iy, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (it.kind === 'channel') {
        for (let i = 0; i < 4; i++) {
          const r = (i * Math.PI) / 2;
          ctx.moveTo(ix, iy);
          ctx.lineTo(ix + Math.cos(r) * 6, iy + Math.sin(r) * 6);
        }
        ctx.stroke();
      } else {
        const s = it.kind === 'heavy' ? 6.5 : 5;
        ctx.moveTo(ix, iy - s);
        ctx.lineTo(ix + s, iy);
        ctx.lineTo(ix, iy + s);
        ctx.lineTo(ix - s, iy);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = it.kind === 'stunned' ? '#d8d2c6' : '#f4ead6';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + 7, iy + 1);
      if (it.interrupt && it.kind !== 'channel' && it.kind !== 'heavy') {
        ctx.fillStyle = '#ffe08a';
        ctx.font = '700 12px Cinzel, serif';
        ctx.fillText('◆ brisable', x, top - 9);
      }
    }
    ctx.restore();
    if (v.targetUid === e.uid && v.phase === 'player') {
      const p = this.floor(this.efx(e).x, this.efx(e).z);
      const def = ENEMIES[e.id];
      const rx = p.s * 0.32 * (def?.size ?? 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,214,120,0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, rx * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, v: CombatView): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // projectiles ennemis : arrivent sur le couloir au moment de l'impact
    for (const e of v.enemies) {
      const c = e.cast;
      if (!e.alive || !c || !c.ranged || c.channel) continue;
      const left = c.dur - c.t;
      if (left > ENEMY_FLIGHT) continue;
      const k = 1 - left / ENEMY_FLIGHT;
      const def = ENEMIES[e.id];
      const from = def?.look === 'archer' ? this.enemyMuzzle(e) : def?.look === 'caster' ? this.enemyPalm(e) : this.enemyChest(e);
      for (const l of c.lanes) {
        const to = this.floor(HERO_X[l], HERO_Z);
        const tx = to.x;
        const ty = to.y - to.s * 0.6;
        const x = from.x + (tx - from.x) * k;
        const y = from.y + (ty - from.y) * k - Math.sin(k * Math.PI) * 30;
        this.bolt(ctx, x, y, from.x + (tx - from.x) * Math.max(0, k - 0.25), from.y + (ty - from.y) * Math.max(0, k - 0.25), def?.accent ?? '#ff6a4a', 1 + k);
      }
    }
    for (const s of this.shots) {
      const k = outCubic(clamp01(s.t / s.dur));
      const x = s.x0 + (s.x1 - s.x0) * k;
      const y = s.y0 + (s.y1 - s.y0) * k;
      const kb = Math.max(0, k - 0.3);
      this.bolt(ctx, x, y, s.x0 + (s.x1 - s.x0) * kb, s.y0 + (s.y1 - s.y0) * kb, s.color, s.big ? 2 : 1);
    }
    ctx.restore();
  }

  private bolt(ctx: CanvasRenderingContext2D, x: number, y: number, tx: number, ty: number, color: string, size: number): void {
    const g = ctx.createLinearGradient(tx, ty, x, y);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, color);
    ctx.strokeStyle = g;
    ctx.lineWidth = 3 * size;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(x, y);
    ctx.stroke();
    const spr = glowSprite(hexToRgb(color));
    const r = 16 * size;
    ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
  }

  private drawHeroActor(ctx: CanvasRenderingContext2D, h: HeroView, v: CombatView, time: number): void {
    const fx = this.hfx(h);
    const pos = this.heroPos(h, v);
    const p = this.floor(fx.x, pos.Z);
    const look = this.looks.get(h.id) ?? { gear: NO_GEAR, trim: '#d6a44c' };
    drawHero(
      ctx,
      p.x,
      p.y,
      p.s * 0.78,
      {
        t: time,
        swing: swingPose(fx.swing),
        // armé : la lame monte derrière l'épaule pendant les HERO_WINDUP dernières secondes avant le coup
        windup: h.alive ? inOutQuad(clamp01((1 - h.atkIn / HERO_WINDUP) / 0.85)) : 0,
        parry: fx.parry,
        perfect: fx.perfect,
        hurt: fx.hurt,
        lean: Math.max(-1, Math.min(1, fx.lean)),
        down: fx.down,
        rooted: h.rooted,
        invuln: h.invuln,
        potion: fx.potion,
        skill: fx.skill,
        ranged: h.style !== 'melee',
      },
      look.gear,
      look.trim,
    );
    // allié : nom + barre de vie
    if (h.id !== this.localId) {
      const y = p.y - p.s * 0.95;
      ctx.save();
      ctx.font = '600 13px Cinzel, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = look.trim;
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 5;
      ctx.fillText(h.name, p.x, y - 10);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(p.x - 40, y - 4, 80, 6);
      ctx.fillStyle = '#3fbf5a';
      ctx.fillRect(p.x - 39, y - 3, 78 * Math.max(0, h.hp / h.hpMax), 4);
      ctx.restore();
    }
  }

  private drawTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = t.t / t.life;
      const pop = t.t < 0.12 ? outBack(2.2)(t.t / 0.12) : 1;
      const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      ctx.globalAlpha = Math.max(0, a);
      ctx.font = `700 ${Math.round(t.size * pop)}px Cinzel, serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }
}

export function teleColor(c: { parry: boolean; punish: boolean; all: boolean }): string {
  if (c.punish) return TELE.punish;
  if (c.all) return TELE.all;
  return c.parry ? TELE.parry : TELE.dodge;
}

function fmt(n: number): string {
  if (n >= 100000) return Math.round(n / 1000) + 'k';
  if (n >= 10000) return (n / 1000).toFixed(1).replace('.', ',') + 'k';
  return String(Math.round(n));
}
