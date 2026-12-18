/**
 * Vue de combat en pixel art (lot 4.1, D17) : vue de côté, le héros pirate à gauche, les morts-vivants de Marée Morte
 * à droite (`MOB_LOOKS`), sur le décor de la zone (`ZoneBackdrop`). Consomme les mêmes événements et la même vue que
 * l'ancien rendu (`ArenaRenderer`), produits par le combat au tour par tour (`TurnCombat`).
 *
 * Tout le dessin se fait sur un canevas d'art (≈ 320 × 180), agrandi d'un facteur entier sans lissage ; seuls les
 * textes d'interface (noms, intentions) sont écrits ensuite à la résolution de l'écran, pour rester lisibles.
 * Lumière : technique de `lighting.js` de Marée Morte (carte de lumière colorée multipliée, halos additifs).
 * Hasard des effets : générateur propre (jamais `Math.random`, leçon T3 : images de test stables).
 */
import { audio } from '../../audio/AudioManager';
import { ENEMIES } from '../../combat/content';
import type { CombatEvent, CombatView, EnemyView, HeroView } from '../../combat/CombatSim';
import type { IntentKind, TurnEnemyView, TurnView } from '../../combat/TurnCombat';
import type { Item } from '../../loot/LootEngine';
import type { Slot } from '../../loot/itemData';
import { mulberry32 } from '../mm/shared/rng.js';
import type { HeldWeapon } from '../mm/client/render/weapons.js';
import type { Renderer } from '../Renderer';
import { heroLook, heroWeapon, type HeroTraits } from './HeroFigure';
import { Dir, humanSheet, mobSheet, textCanvas, type CharSheet } from './pixel';
import { ART_H, ART_W } from './PixelStage';
import { buildBackdrop, envSprites, HORIZON, type Backdrop } from './ZoneBackdrop';

/** Apparence Marée Morte de chaque ennemi (GAME_DESIGN §8.2–8.3 ; identifiants de jeu inchangés). */
export const MM_LOOK: Record<string, string> = {
  a1_skel: 'legionnaire',
  a1_archer: 'skelgun',
  a1_brute: 'bourreau',
  a1_necro: 'sorciere',
  a2_ghoul: 'ghoul',
  a2_thorn: 'contrebandier',
  a2_sylvan: 'goule_alpha',
  a2_druid: 'sirene',
  a3_drowned: 'pendu',
  a3_xbow: 'arquebusier_damne',
  a3_colossus: 'molosse_damne',
  a3_priest: 'medecin_peste',
  a4_spawn: 'calcine',
  a4_eye: 'flibustier',
  a4_devourer: 'brasier',
  a4_voice: 'damne',
  a5_drowned: 'drowned',
  a5_guard: 'garde_maudit',
  a5_crab: 'crabe_corail',
  a5_bell: 'capitaine_noye',
  warden: 'roi_squelette',
  briarmother: 'reine_mangrove',
  drownedking: 'docteur_corbeau',
  velzhar: 'golem_lave',
  ysking: 'roi_ys',
  captain: 'boss',
};

/** Couleur des intentions (couleurs réservées des télégraphes, ART_DIRECTION §2). */
export const INTENT_COLOR: Record<IntentKind, string> = {
  strike: '#ffcf5a',
  heavy: '#ff3b30',
  zone: '#b06bff',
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

const EL_COLOR: Record<string, string> = { physical: '#f4ead6', fire: '#ff9a3a', frost: '#7fe8ff', poison: '#b6ff5a', void: '#c89bff' };

type Equipped = Partial<Record<Slot, Item | null>>;

interface ActorFx {
  /** Avancée vers la cible (0 → 1 → 0) pendant une attaque. */
  atk: number;
  atkDur: number;
  atkRanged: boolean;
  /** Recul d'élan avant l'attaque ennemie (télégraphe). */
  wind: number;
  flash: number;
  knock: number;
  shake: number;
  stun: number;
  guard: number;
  dead: number;
  spawn: number;
  castCol: string | null;
}

interface Pop {
  x: number;
  y: number;
  cv: HTMLCanvasElement;
  t: number;
  life: number;
  vy: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  col: string;
  g: number;
}

interface Shot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  col: string;
}

let mimicCache: CharSheet | null = null;

/**
 * Mimique : le coffre de Marée Morte, en feuille de personnage (4 lignes × 4 images). Images paires : fermé, deux yeux
 * jaunes dans la fente ; impaires : grand ouvert, dents et langue. Marcher = mâcher.
 */
function mimicSheet(): CharSheet {
  if (mimicCache) return mimicCache;
  const env = envSprites();
  const closed = env.chest[1], open = env.chestOpen[1];
  const fw = Math.max(closed.w, open.w) + 4, fh = Math.max(closed.h, open.h) + 6;
  const cv = document.createElement('canvas');
  cv.width = fw * 4;
  cv.height = fh * 4;
  const g = cv.getContext('2d')!;
  for (let row = 0; row < 4; row++)
    for (let f = 0; f < 4; f++) {
      const s = f % 2 ? open : closed;
      const ox = f * fw + ((fw - s.w) >> 1), oy = row * fh + fh - s.h - 1;
      g.drawImage(s.cv, ox, oy);
      if (f % 2) {
        // gueule : dents sous le couvercle, langue rouge
        const my = oy + Math.round(s.h * 0.45);
        g.fillStyle = '#f4ead6';
        for (let x = 2; x < s.w - 2; x += 2) g.fillRect(ox + x, my, 1, 2);
        g.fillStyle = '#c23a3a';
        g.fillRect(ox + (s.w >> 1) - 2, my + 2, 4, 2);
      } else {
        const ey = oy + Math.round(s.h * 0.42);
        g.fillStyle = '#ffd23a';
        g.fillRect(ox + (s.w >> 1) - 4, ey, 2, 1);
        g.fillRect(ox + (s.w >> 1) + 2, ey, 2, 1);
      }
    }
  const meta = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({ eyes: [fw >> 1, fh >> 1], hand: [fw >> 1, fh >> 1] })));
  mimicCache = { cv, meta, fw, fh, ax: fw >> 1, ay: fh - 1, white: null } as unknown as CharSheet;
  return mimicCache;
}

const fx0 = (): ActorFx => ({ atk: 0, atkDur: 0, atkRanged: false, wind: 0, flash: 0, knock: 0, shake: 0, stun: 0, guard: 0, dead: -1, spawn: 1, castCol: null });

export class PixelArena {
  localId = 'local';
  skillKey = '4';
  view: CombatView | null = null;
  onCallout: (text: string, kind: 'phase' | 'info' | 'bad' | 'good') => void = () => undefined;

  private act = 1;
  private art = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private light = document.createElement('canvas');
  private lg: CanvasRenderingContext2D;
  private scale = 1;
  private bd: Backdrop | null = null;
  private bdKey = '';
  private heroSheet: CharSheet | null = null;
  private heroWpn: HeldWeapon | null = null;
  private heroFx = fx0();
  private efx = new Map<number, ActorFx>();
  private pops: Pop[] = [];
  private sparks: Spark[] = [];
  private shots: Shot[] = [];
  private weather: { x: number; y: number; p: number; v: number }[] = [];
  private crows: { x: number; y: number; v: number; p: number }[] = [];
  private rng = mulberry32(0x7a5e);
  private time = 0;
  private dark = 0;
  private camShake = 0;
  private tints = new Map<string, HTMLCanvasElement>();

  constructor(private readonly r: Renderer) {
    this.g = this.art.getContext('2d')!;
    this.lg = this.light.getContext('2d')!;
  }

  // ---------------------------------------------------------------- réglages

  setAct(act: number): void {
    if (act !== this.act) this.bdKey = '';
    this.act = act;
  }

  /** Habille le héros d'après son équipement (feuille de Marée Morte + arme tenue). */
  setEquipment(eq: Equipped, traits?: HeroTraits): void {
    this.heroSheet = humanSheet(heroLook(eq, traits));
    this.heroWpn = heroWeapon(eq);
  }

  reset(): void {
    this.heroFx = fx0();
    this.heroFx.spawn = 1;
    this.efx.clear();
    this.pops = [];
    this.sparks = [];
    this.shots = [];
    this.dark = 0;
    this.camShake = 0;
  }

  /** Cadre de l'art : (re)construit le décor si la taille ou la zone changent. */
  private ensure(): void {
    const dw = this.r.sceneCanvas.width, dh = this.r.sceneCanvas.height;
    const s = Math.max(1, Math.floor(Math.min(dw / ART_W, dh / ART_H)));
    const w = Math.ceil(dw / s), h = Math.ceil(dh / s);
    const key = `${this.act}|${w}|${h}`;
    this.scale = s;
    if (key === this.bdKey && this.bd) return;
    this.bdKey = key;
    for (const c of [this.art, this.light]) {
      c.width = w;
      c.height = h;
    }
    this.g.imageSmoothingEnabled = false;
    this.bd = buildBackdrop(this.act, w, h);
    // météo : particules réparties une fois (déterministes)
    const rand = mulberry32(0x3e7 + this.act);
    this.weather = Array.from({ length: this.bd.weather === 'rain' ? 120 : this.bd.weather === 'fog' ? 26 : this.bd.weather === 'embers' ? 60 : 40 }, () => ({ x: rand() * w, y: rand() * h, p: rand() * 6.28, v: 0.5 + rand() }));
    this.crows = this.bd.weather === 'rain' ? Array.from({ length: 3 }, (_, i) => ({ x: rand() * w, y: 14 + i * 9 + rand() * 6, v: 9 + rand() * 6, p: rand() * 6 })) : [];
  }

  private get W(): number {
    return this.art.width;
  }

  private get H(): number {
    return this.art.height;
  }

  /** Pieds du héros (pixels d'art). */
  private heroHome(): { x: number; y: number } {
    return { x: (this.W >> 1) - 74, y: (this.H >> 1) + HORIZON + 46 };
  }

  /** Pieds d'un ennemi : en formation (couloir = profondeur, rang = distance), le gardien au centre. */
  private enemyHome(e: EnemyView): { x: number; y: number } {
    const cx = this.W >> 1, gy = (this.H >> 1) + HORIZON + 46;
    if (ENEMIES[e.id]?.boss) return { x: cx + 62, y: gy + 2 };
    return { x: cx + 14 + e.lane * 30 + e.row * 34, y: gy + (e.lane - 1) * 9 - e.row * 4 };
  }

  private fxOf(uid: number): ActorFx {
    let f = this.efx.get(uid);
    if (!f) {
      f = fx0();
      this.efx.set(uid, f);
    }
    return f;
  }

  private sheetOf(e: EnemyView): CharSheet {
    if (e.id === 'mimic') return mimicSheet();
    return mobSheet(MM_LOOK[e.id] ?? 'zsailor');
  }

  /** Position courante d'un ennemi (avec attaque, recul, secousse). */
  private enemyPos(e: EnemyView): { x: number; y: number } {
    const home = this.enemyHome(e);
    const f = this.fxOf(e.uid);
    const hero = this.heroHome();
    let x = home.x;
    if (f.atk > 0 && !f.atkRanged) x += (hero.x + 26 - home.x) * Math.sin(Math.min(1, f.atk) * Math.PI) * 0.85;
    x += f.wind * 5 + f.knock * 4 + (f.shake > 0 ? Math.round(Math.sin(this.time * 60) * f.shake * 2) : 0);
    return { x: Math.round(x), y: home.y };
  }

  private heroPos(): { x: number; y: number; target: { x: number; y: number } | null } {
    const home = this.heroHome();
    const f = this.heroFx;
    let x = home.x;
    let target: { x: number; y: number } | null = null;
    const v = this.view as TurnView | null;
    const tuid = v?.targetUid;
    const te = v?.enemies.find((e) => e.uid === tuid && e.alive);
    if (te) target = this.enemyHome(te);
    if (f.atk > 0 && !f.atkRanged && target) x += (target.x - 24 - home.x) * Math.sin(Math.min(1, f.atk) * Math.PI) * 0.9;
    x -= f.knock * 4;
    return { x: Math.round(x), y: home.y, target };
  }

  private chestOf(e: EnemyView): { x: number; y: number } {
    const p = this.enemyPos(e);
    const s = this.sheetOf(e);
    return { x: p.x, y: p.y - Math.round(s.fh * 0.5) };
  }

  /** Ennemi sous un point de l'espace virtuel (clic), ou null. */
  enemyAt(vx: number, vy: number): number | null {
    const v = this.view;
    if (!v) return null;
    const d = this.r.baseMatrix().transformPoint(new DOMPoint(vx, vy));
    const s = this.scale;
    const ox = Math.round((this.r.sceneCanvas.width - this.W * s) / 2), oy = Math.round((this.r.sceneCanvas.height - this.H * s) / 2);
    const ax = (d.x - ox) / s, ay = (d.y - oy) / s;
    let best: number | null = null;
    let bestD = Infinity;
    for (const e of v.enemies) {
      if (!e.alive) continue;
      const p = this.enemyPos(e);
      const sh = this.sheetOf(e);
      const w = sh.fw * 0.7, h = sh.fh;
      if (ax > p.x - w / 2 - 3 && ax < p.x + w / 2 + 3 && ay > p.y - h - 3 && ay < p.y + 3) {
        const dd = Math.abs(ax - p.x);
        if (dd < bestD) {
          bestD = dd;
          best = e.uid;
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- événements

  private pop(x: number, y: number, text: string, col: string, big = false): void {
    this.pops.push({ x, y, cv: textCanvas(text, col, '#120c16', big ? 2 : 1), t: 0, life: big ? 1.1 : 0.85, vy: big ? -14 : -22 });
    if (this.pops.length > 24) this.pops.shift();
  }

  private burst(x: number, y: number, col: string, n: number, speed = 40, grav = 80): void {
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2, v = speed * (0.4 + this.rng() * 0.8);
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.4, t: 0, life: 0.35 + this.rng() * 0.35, col, g: grav });
    }
    if (this.sparks.length > 220) this.sparks.splice(0, this.sparks.length - 220);
  }

  consume(events: CombatEvent[], view: CombatView): void {
    this.view = view;
    this.ensure();
    const enemy = (uid: number) => view.enemies.find((e) => e.uid === uid);
    const hp = this.heroHome();
    for (const ev of events) {
      switch (ev.k) {
        case 'swing': {
          const f = this.heroFx;
          f.atk = 0.0001;
          f.atkDur = ev.ranged ? 0.25 : 0.34;
          f.atkRanged = ev.ranged;
          if (ev.hero === this.localId) audio.swing();
          const e = enemy(ev.to);
          if (e && ev.ranged) {
            const c = this.chestOf(e);
            this.shots.push({ x0: hp.x + 12, y0: hp.y - 15, x1: c.x, y1: c.y, t: 0, dur: 0.12, col: '#ffe2a8' });
            this.burst(hp.x + 13, hp.y - 15, '#ffd27a', 4, 30, 0);
          }
          break;
        }
        case 'hit': {
          const e = enemy(ev.to);
          if (!e) break;
          const f = this.fxOf(e.uid);
          f.flash = 0.14;
          f.knock = ev.kind === 'dot' ? 0 : ev.crit ? 1.6 : 1;
          const c = this.chestOf(e);
          const col = ev.crit ? '#ffd23a' : ev.kind === 'dot' ? (EL_COLOR[ev.el] ?? '#ddd') : (EL_COLOR[ev.el] ?? '#f4ead6');
          this.pop(c.x + Math.round((this.rng() - 0.5) * 8), c.y - 10, `${ev.amount}${ev.crit ? '!' : ''}`, col, ev.crit);
          if (ev.kind !== 'dot') this.burst(c.x - 3, c.y, EL_COLOR[ev.el] ?? '#fff', ev.crit ? 12 : 6);
          if (ev.kind === 'skill') this.shots.push({ x0: c.x - 10, y0: c.y - 8, x1: c.x + 10, y1: c.y + 6, t: 0, dur: 0.18, col: '#f6e2a8' });
          if (ev.crit) {
            this.r.hitStop(0.06);
            this.camShake = Math.max(this.camShake, 0.18);
          }
          if (ev.from === this.localId || ev.crit) audio.hit(ev.crit, ev.el);
          break;
        }
        case 'hurt': {
          const f = this.heroFx;
          const top = hp.y - 30;
          if (ev.parried) break;
          f.flash = 0.16;
          f.knock = ev.amount > 0 ? 1 : 0;
          if (ev.amount > 0) this.pop(hp.x, top, `-${ev.amount}`, '#ff6a5a', ev.punished);
          if (ev.blocked) this.pop(hp.x, top - 9, 'GARDE', '#ffcf5a');
          if (ev.punished) this.pop(hp.x, top - 18, 'PUNI', '#6f9bff');
          if (ev.amount > 0 && !ev.dot) {
            this.camShake = Math.max(this.camShake, ev.punished ? 0.35 : 0.2);
            this.burst(hp.x + 4, hp.y - 14, '#ff4a3a', 6);
            if (ev.to === this.localId) audio.playerHurt();
          }
          break;
        }
        case 'parry': {
          this.heroFx.guard = 0.5;
          this.pop(hp.x + 6, hp.y - 40, 'PARFAIT', '#ffd23a', true);
          this.burst(hp.x + 12, hp.y - 16, '#ffe08a', 14, 60, 40);
          audio.parry(ev.perfect);
          break;
        }
        case 'guard':
          this.heroFx.guard = 0.6;
          audio.whoosh(0.18, 0.06);
          break;
        case 'telegraph': {
          const e = enemy(ev.uid);
          if (!e) break;
          const f = this.fxOf(e.uid);
          f.wind = 1;
          f.castCol = ev.channel ? '#7fe8ff' : ev.punish ? '#6f9bff' : ev.all ? '#b06bff' : ev.parry ? '#ffcf5a' : '#ff3b30';
          f.atkDur = Math.max(0.2, ev.dur);
          f.atkRanged = ev.ranged || !!ev.channel;
          audio.telegraph();
          break;
        }
        case 'impact': {
          const e = enemy(ev.uid);
          if (!e) break;
          const f = this.fxOf(e.uid);
          f.wind = 0;
          f.atk = 0.0001;
          f.atkDur = 0.3;
          f.atkRanged = ev.ranged;
          if (ev.ranged) {
            const c = this.chestOf(e);
            this.shots.push({ x0: c.x - 8, y0: c.y - 3, x1: hp.x + 4, y1: hp.y - 16, t: 0, dur: 0.14, col: ev.type === 'physical' ? '#ffe2a8' : (EL_COLOR[ev.type] ?? '#fff') });
            this.burst(c.x - 9, c.y - 3, '#ffd27a', 4, 30, 0);
          }
          break;
        }
        case 'death': {
          const e = enemy(ev.uid);
          const f = this.fxOf(ev.uid);
          f.dead = 0;
          f.castCol = null;
          if (e) {
            const c = this.chestOf(e);
            this.burst(c.x, c.y, '#e8e0cc', ev.boss ? 40 : 16, 50, 120);
          }
          audio.enemyDie(ev.boss || ev.elite);
          if (ev.boss) {
            this.r.flash('#fff2d8', 0.5, 2.5);
            this.camShake = 0.6;
          }
          break;
        }
        case 'spawn':
          this.fxOf(ev.uid).spawn = 0;
          break;
        case 'heroDown':
          this.heroFx.dead = 0;
          if (ev.hero === this.localId) {
            this.r.flash('#400000', 0.6, 1.2);
            audio.defeat();
          }
          this.onCallout('Vous êtes à terre', 'bad');
          break;
        case 'potion':
        case 'heal': {
          const amount = ev.amount;
          if (amount > 0) this.pop(hp.x, hp.y - 34, `+${Math.round(amount)}`, '#7dff8a');
          this.burst(hp.x, hp.y - 10, '#7dff8a', 10, 24, -30);
          if (ev.k === 'potion') audio.heal();
          break;
        }
        case 'skill': {
          this.heroFx.atk = 0.0001;
          this.heroFx.atkDur = 0.4;
          this.heroFx.atkRanged = true;
          audio.skill();
          this.camShake = Math.max(this.camShake, 0.15);
          break;
        }
        case 'phase':
          this.r.flash(ev.darken ? '#30001a' : '#ffffff', ev.darken ? 0.5 : 0.25, 2);
          this.camShake = 0.4;
          audio.thud(1.4);
          this.onCallout(ev.text, 'phase');
          break;
        case 'shieldBreak': {
          const e = enemy(ev.uid);
          if (e) {
            const c = this.chestOf(e);
            this.burst(c.x, c.y, '#aaeaff', 18, 60, 60);
            this.pop(c.x, c.y - 22, 'BRISÉ', '#aaeaff');
          }
          audio.lockBreak();
          break;
        }
        case 'armorBreak': {
          const e = enemy(ev.uid);
          if (e) this.pop(this.chestOf(e).x, this.chestOf(e).y - 22, 'ARMURE BRISÉE', '#ffb070');
          audio.lockBreak();
          break;
        }
        case 'interrupt': {
          const e = enemy(ev.uid);
          if (e) {
            const c = this.chestOf(e);
            this.pop(c.x, c.y - 24, 'INTERROMPU', '#7fe8ff', true);
            this.burst(c.x, c.y - 6, '#7fe8ff', 12, 50, 20);
            this.fxOf(e.uid).castCol = null;
          }
          break;
        }
        case 'stun':
          this.fxOf(ev.uid).stun = 1;
          break;
        case 'enemyHeal': {
          const e = enemy(ev.uid);
          if (e) this.pop(this.chestOf(e).x, this.chestOf(e).y - 14, `+${ev.amount}`, '#7dff8a');
          break;
        }
        case 'weakness': {
          const e = enemy(ev.uid);
          if (e) this.pop(this.chestOf(e).x, this.chestOf(e).y - 30, 'FAIBLE !', '#9fdcff', true);
          break;
        }
        case 'rooted':
          this.pop(hp.x, hp.y - 44, 'ENRACINÉ', '#c9ff6a');
          break;
        default:
          break;
      }
    }
  }

  /** Vitesse des combats (×1 / ×2, D15) : les animations suivent la simulation. */
  speed = 1;

  update(dt: number): void {
    dt *= this.speed;
    this.time += dt;
    const step = (f: ActorFx) => {
      if (f.atk > 0) {
        f.atk += dt / Math.max(0.05, f.atkDur);
        if (f.atk >= 1) f.atk = 0;
      }
      f.wind = Math.max(0, f.wind - dt * 0.5);
      f.flash = Math.max(0, f.flash - dt);
      f.knock = Math.max(0, f.knock - dt * 5);
      f.shake = Math.max(0, f.shake - dt * 3);
      f.stun = Math.max(0, f.stun - dt * 0.4);
      f.guard = Math.max(0, f.guard - dt);
      if (f.dead >= 0) f.dead += dt;
      f.spawn = Math.min(1, f.spawn + dt * 2.2);
    };
    step(this.heroFx);
    for (const f of this.efx.values()) step(f);
    for (const p of this.pops) {
      p.t += dt;
      p.y += p.vy * dt;
      p.vy *= 1 - dt * 3;
    }
    this.pops = this.pops.filter((p) => p.t < p.life);
    for (const s of this.sparks) {
      s.t += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += s.g * dt;
    }
    this.sparks = this.sparks.filter((s) => s.t < s.life);
    for (const s of this.shots) s.t += dt;
    this.shots = this.shots.filter((s) => s.t < s.dur + 0.06);
    this.camShake = Math.max(0, this.camShake - dt * 1.5);
    const target = this.view?.darken ? 0.55 : 0;
    this.dark += (target - this.dark) * Math.min(1, dt * 1.5);
    // météo
    const bd = this.bd;
    if (bd) {
      const W = this.W, H = this.H;
      for (const w of this.weather) {
        if (bd.weather === 'rain') {
          w.x -= 30 * dt * w.v;
          w.y += 150 * dt * w.v;
        } else if (bd.weather === 'fog') w.x += 4 * dt * w.v;
        else if (bd.weather === 'embers') {
          // une particule sur trois est de la cendre grise qui retombe
          if (w.p > 4.2) {
            w.y += 7 * dt * w.v;
            w.x += Math.sin(this.time * 0.8 + w.p) * 5 * dt - 3 * dt;
          } else {
            w.y -= 14 * dt * w.v;
            w.x += Math.sin(this.time + w.p) * 6 * dt;
          }
        } else if (bd.weather === 'bubbles') {
          w.y -= (8 + w.v * 10) * dt;
          w.x += Math.sin(this.time * 2 + w.p * 3) * 4 * dt;
        } else {
          w.x += Math.sin(this.time * 0.7 + w.p) * 8 * dt;
          w.y += Math.cos(this.time * 0.9 + w.p * 1.3) * 5 * dt;
        }
        if (w.y > H) w.y -= H;
        if (w.y < 0) w.y += H;
        if (w.x < -40) w.x += W + 80;
        if (w.x > W + 40) w.x -= W + 80;
      }
      for (const c of this.crows) {
        c.x += c.v * dt;
        if (c.x > W + 10) c.x = -10;
      }
    }
  }

  // ---------------------------------------------------------------- dessin

  /** Silhouette teintée d'une image de feuille (contour d'intention, éclair de coup). */
  private tinted(sheet: CharSheet, dir: number, frame: number, col: string): HTMLCanvasElement {
    const key = `${sheet.cv.width}|${sheet.fw}|${dir}|${frame}|${col}|${(sheet as unknown as { _id?: number })._id ?? this.idOf(sheet)}`;
    let c = this.tints.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = sheet.fw;
    c.height = sheet.fh;
    const g = c.getContext('2d')!;
    g.drawImage(sheet.cv, frame * sheet.fw, dir * sheet.fh, sheet.fw, sheet.fh, 0, 0, sheet.fw, sheet.fh);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = col;
    g.fillRect(0, 0, c.width, c.height);
    if (this.tints.size > 400) this.tints.clear();
    this.tints.set(key, c);
    return c;
  }

  private ids = new WeakMap<CharSheet, number>();
  private nextId = 1;
  private idOf(s: CharSheet): number {
    let i = this.ids.get(s);
    if (!i) {
      i = this.nextId++;
      this.ids.set(s, i);
    }
    return i;
  }

  private drawSheet(sheet: CharSheet, dir: number, frame: number, x: number, y: number, alpha = 1, clipFromBottom = 1): void {
    const g = this.g;
    const h = Math.round(sheet.fh * clipFromBottom);
    if (h <= 0) return;
    g.globalAlpha = alpha;
    g.drawImage(sheet.cv, frame * sheet.fw, dir * sheet.fh, sheet.fw, h, Math.round(x - sheet.ax), Math.round(y - sheet.ay + (sheet.fh - h)), sheet.fw, h);
    g.globalAlpha = 1;
  }

  private shadow(x: number, y: number, rx: number): void {
    const g = this.g;
    g.fillStyle = 'rgba(0,0,0,0.38)';
    for (let i = -rx; i <= rx; i++) {
      const hh = Math.round(Math.sqrt(1 - (i * i) / (rx * rx)) * 2);
      g.fillRect(x + i, y - hh + 1, 1, hh * 2);
    }
  }

  private drawEnemy(e: EnemyView): void {
    const f = this.fxOf(e.uid);
    if (!e.alive && (f.dead < 0 ? e.deadAge > 0.9 : f.dead > 0.9)) return;
    const sh = this.sheetOf(e);
    const p = this.enemyPos(e);
    const big = sh.fw > 20;
    const walking = f.atk > 0 && !f.atkRanged;
    const frame = walking ? Math.floor(this.time * 10) % 4 : 0;
    const bob = !walking && e.alive && Math.floor(this.time * 2 + e.uid * 0.7) % 2 === 0 ? 1 : 0;
    const dying = !e.alive ? Math.min(1, Math.max(f.dead, 0) / 0.8) : 0;
    this.shadow(p.x, p.y, big ? 14 : 7);
    const y = p.y + bob;
    // contour à la couleur de l'action en cours (pendant le tour ennemi)
    if (f.castCol && e.alive && (f.wind > 0 || f.atk > 0)) {
      const pulse = 0.55 + Math.sin(this.time * 18) * 0.35;
      const t = this.tinted(sh, Dir.Left, frame, f.castCol);
      this.g.globalAlpha = pulse;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) this.g.drawImage(t, Math.round(p.x - sh.ax + dx), Math.round(y - sh.ay + dy));
      this.g.globalAlpha = 1;
    }
    const clip = e.alive ? (f.spawn < 1 ? f.spawn : 1) : 1;
    this.drawSheet(sh, Dir.Left, frame, p.x, y + (dying ? Math.round(dying * 6) : 0), 1 - dying, clip);
    if (f.flash > 0) {
      this.g.globalAlpha = Math.min(1, f.flash / 0.08);
      this.g.drawImage(this.tinted(sh, Dir.Left, frame, '#ffffff'), Math.round(p.x - sh.ax), Math.round(y - sh.ay));
      this.g.globalAlpha = 1;
    }
    // bouclier : bulle tramée
    if (e.alive && e.shield > 0) {
      const g = this.g;
      g.fillStyle = 'rgba(150,225,255,0.55)';
      const cx = p.x, cy = y - sh.fh / 2, rx = sh.fw * 0.6, ry = sh.fh * 0.6;
      for (let a = 0; a < 64; a++) {
        const t = (a / 64) * Math.PI * 2 + this.time * 0.6;
        g.fillRect(Math.round(cx + Math.cos(t) * rx), Math.round(cy + Math.sin(t) * ry), 1, 1);
      }
    }
    // étourdi : étoiles qui tournent au-dessus de la tête
    if (e.alive && (e.stunned || f.stun > 0.3)) {
      const g = this.g;
      g.fillStyle = '#ffe08a';
      for (let i = 0; i < 3; i++) {
        const t = this.time * 4 + (i * Math.PI * 2) / 3;
        g.fillRect(Math.round(p.x + Math.cos(t) * 6), Math.round(y - sh.fh + 1 + Math.sin(t) * 2), 1, 1);
      }
    }
  }

  private drawHero(h: HeroView | undefined): void {
    const sh = this.heroSheet ?? humanSheet(heroLook({}));
    const f = this.heroFx;
    const p = this.heroPos();
    const walking = f.atk > 0 && !f.atkRanged;
    const frame = walking ? Math.floor(this.time * 10) % 4 : 0;
    const down = h ? !h.alive : false;
    const bob = !walking && !down && Math.floor(this.time * 2) % 2 === 0 ? 1 : 0;
    this.shadow(p.x, p.y, 7);
    const g = this.g;
    const y = p.y + bob;
    if (down) {
      // à terre : couché (rotation d'un quart de tour exacte)
      g.save();
      g.translate(p.x, p.y - 4);
      g.rotate(-Math.PI / 2);
      g.globalAlpha = 0.85;
      g.drawImage(sh.cv, 0, Dir.Right * sh.fh, sh.fw, sh.fh, -sh.ay + 2, -sh.ax, sh.fw, sh.fh);
      g.restore();
      g.globalAlpha = 1;
      return;
    }
    this.drawSheet(sh, Dir.Right, frame, p.x, y);
    // arme tenue : au repos levée vers l'avant ; pendant la frappe, arc de haut en bas
    const w = this.heroWpn;
    const meta = sh.meta[Dir.Right]?.[frame];
    if (w && meta) {
      const hx = Math.round(p.x - sh.ax + meta.hand[0]), hy = Math.round(y - sh.ay + meta.hand[1]);
      let ang = w.thrust || f.atkRanged ? -0.15 : -0.95;
      if (f.atk > 0) {
        const k = Math.min(1, f.atk);
        ang = f.atkRanged ? -0.15 - Math.sin(k * Math.PI) * 0.35 : -1.9 + Math.min(1, k * 1.6) * 2.5;
      }
      g.save();
      g.translate(hx, hy);
      g.rotate(ang);
      g.drawImage(w.cv, -w.gx, -w.gy);
      g.restore();
      // traînée de la lame
      if (f.atk > 0.25 && f.atk < 0.75 && !f.atkRanged) {
        g.fillStyle = 'rgba(255,240,200,0.55)';
        for (let i = 0; i < 9; i++) {
          const a = ang - i * 0.12;
          const rr = w.cv.width - w.gx;
          g.fillRect(Math.round(hx + Math.cos(a) * rr), Math.round(hy + Math.sin(a) * rr), 1, 1);
        }
      }
    }
    if (f.flash > 0) {
      g.globalAlpha = Math.min(1, f.flash / 0.08) * 0.85;
      g.drawImage(this.tinted(sh, Dir.Right, frame, '#ff5040'), Math.round(p.x - sh.ax), Math.round(y - sh.ay));
      g.globalAlpha = 1;
    }
    // garde : bouclier doré devant le héros, une encoche par charge
    const v = this.view as TurnView | null;
    const charges = v?.guard ?? 0;
    if (charges > 0 || f.guard > 0) {
      const gx = p.x + 11, gy = y - 20;
      const a = Math.min(1, 0.6 + f.guard);
      g.globalAlpha = a;
      g.fillStyle = '#ffcf5a';
      for (let yy = 0; yy < 12; yy++) {
        const half = yy < 8 ? 3 : 3 - (yy - 7);
        g.fillRect(gx - half, gy + yy, 1, 1);
        g.fillRect(gx + half, gy + yy, 1, 1);
      }
      g.fillRect(gx - 3, gy, 7, 1);
      g.fillStyle = '#fff2c0';
      for (let i = 0; i < charges; i++) g.fillRect(gx - 1 + 0, gy + 2 + i * 3, 2, 2);
      g.globalAlpha = 1;
    }
  }

  private drawWeather(front: boolean): void {
    const bd = this.bd;
    if (!bd) return;
    const g = this.g;
    const t = this.time;
    if (bd.weather === 'fog' && front) {
      // brouillard bas : bandes tramées qui glissent au ras du sol
      const base = (this.H >> 1) + HORIZON;
      for (const w of this.weather) {
        const y = base + 4 + Math.round((w.p / 6.28) * 54);
        const len = 26 + Math.round(w.v * 30);
        g.fillStyle = `rgba(180,196,220,${0.07 + 0.05 * Math.sin(t * 0.5 + w.p)})`;
        for (let i = 0; i < len; i++) if (((i + y) & 1) === 0) g.fillRect(Math.round(w.x + i), y, 1, 1 + (i % 5 === 0 ? 1 : 0));
      }
    } else if (bd.weather === 'fireflies' && !front) {
      for (const w of this.weather) {
        const on = Math.sin(t * 2.2 + w.p * 3) > 0.1;
        if (!on) continue;
        g.fillStyle = '#e8ff8a';
        g.fillRect(Math.round(w.x), Math.round((w.y * 0.55) + (this.H >> 1) - 30), 1, 1);
      }
    } else if (bd.weather === 'rain' && front) {
      g.fillStyle = 'rgba(190,210,220,0.35)';
      for (const w of this.weather) {
        g.fillRect(Math.round(w.x), Math.round(w.y), 1, 1);
        g.fillRect(Math.round(w.x - 1), Math.round(w.y + 2), 1, 2);
      }
    } else if (bd.weather === 'embers' && front) {
      for (const w of this.weather) {
        if (w.p > 4.2) {
          g.fillStyle = w.v > 1 ? '#6a5a56' : '#4a3e3a';
          g.fillRect(Math.round(w.x), Math.round(w.y), w.v > 1.2 ? 2 : 1, 1);
          continue;
        }
        g.fillStyle = Math.sin(t * 5 + w.p) > 0 ? '#ffb040' : '#ff6a20';
        g.fillRect(Math.round(w.x), Math.round(w.y), 1, 1);
      }
    } else if (bd.weather === 'bubbles' && front) {
      for (const w of this.weather) {
        const x = Math.round(w.x), y = Math.round(w.y);
        if (w.v > 1.25) {
          // grosse bulle : anneau clair de 3 px, reflet
          g.fillStyle = 'rgba(190,240,250,0.55)';
          g.fillRect(x, y - 1, 1, 1);
          g.fillRect(x - 1, y, 1, 1);
          g.fillRect(x + 1, y, 1, 1);
          g.fillRect(x, y + 1, 1, 1);
          g.fillStyle = 'rgba(255,255,255,0.8)';
          g.fillRect(x, y - 1, 1, 1);
        } else {
          g.fillStyle = 'rgba(190,240,250,0.6)';
          g.fillRect(x, y, 1, 1);
        }
      }
    } else if (bd.rays && !front) {
      // rayons de la surface : bandes obliques qui respirent, en addition douce
      g.globalCompositeOperation = 'lighter';
      const base = (this.H >> 1) + HORIZON + 30;
      for (let i = 0; i < bd.rays.length; i++) {
        const a = 0.05 + 0.03 * Math.sin(t * 0.6 + i * 1.7);
        g.fillStyle = `rgba(120,220,240,${a.toFixed(3)})`;
        const x0 = bd.rays[i] + Math.sin(t * 0.3 + i) * 6;
        for (let y = 0; y < base; y += 2) g.fillRect(Math.round(x0 + y * 0.45), y, 8 + Math.round(y * 0.08), 2);
      }
      g.globalCompositeOperation = 'source-over';
    }
    if (!front && this.crows.length) {
      g.fillStyle = '#0e100e';
      for (const c of this.crows) {
        const flap = Math.sin(t * 9 + c.p) > 0 ? -1 : 1;
        const x = Math.round(c.x), y = Math.round(c.y + Math.sin(t + c.p) * 2);
        g.fillRect(x, y, 2, 1);
        g.fillRect(x - 2, y + flap, 2, 1);
        g.fillRect(x + 2, y + flap, 2, 1);
      }
    }
  }

  /** Reflets de l'eau (mangrove) : lignes claires qui ondulent. */
  private drawWater(): void {
    const bd = this.bd;
    if (!bd || bd.waterY < 0) return;
    const g = this.g;
    g.fillStyle = 'rgba(200,230,200,0.22)';
    for (let i = 0; i < 18; i++) {
      const y = bd.waterY + 2 + ((i * 7) % 18);
      const x = Math.round(((i * 53 + this.time * (6 + (i % 3) * 3)) % (this.W + 30)) - 15);
      const len = 4 + (i % 4) * 2;
      g.fillRect(x, y, len, 1);
    }
  }

  /** Passe de lumière (technique de `lighting.js`) : ambiance colorée multipliée, sources additives. */
  private applyLight(): void {
    const bd = this.bd;
    if (!bd) return;
    const lg = this.lg;
    const W = this.W, H = this.H;
    const amb = bd.ambient;
    const dk = 1 - this.dark;
    lg.globalCompositeOperation = 'source-over';
    lg.fillStyle = `rgb(${Math.round(amb[0] * dk)},${Math.round(amb[1] * dk)},${Math.round(amb[2] * (1 - this.dark * 0.6))})`;
    lg.fillRect(0, 0, W, H);
    lg.globalCompositeOperation = 'lighter';
    const add = (x: number, y: number, rr: number, col: readonly number[], a: number) => {
      const gr = lg.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${a})`);
      gr.addColorStop(0.4, `rgba(${col[0]},${col[1]},${col[2]},${a * 0.45})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      lg.fillStyle = gr;
      lg.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    };
    for (const l of bd.lights) {
      const k = l.flicker ? 0.85 + Math.sin(this.time * 8 + l.x) * 0.08 * l.flicker + Math.sin(this.time * 21 + l.y) * 0.05 * l.flicker : 1;
      add(l.x, l.y, l.r * k, l.col, 0.75 * k);
    }
    // les combattants restent lisibles : douce lumière de scène sur la zone de combat
    add(W >> 1, (H >> 1) + HORIZON + 34, 170, [170, 160, 150], 0.7 * dk);
    // lucioles et braises éclairent un peu
    if (bd.weather === 'fireflies')
      for (const w of this.weather.slice(0, 12)) add(w.x, w.y * 0.55 + (H >> 1) - 30, 8, [200, 255, 120], 0.3);
    this.g.globalCompositeOperation = 'multiply';
    this.g.drawImage(this.light, 0, 0);
    this.g.globalCompositeOperation = 'source-over';
  }

  render(ctx: CanvasRenderingContext2D, time: number): void {
    void time;
    this.ensure();
    const bd = this.bd;
    const v = this.view;
    if (!bd) return;
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = '#000';
    g.fillRect(0, 0, this.W, this.H);
    g.drawImage(bd.cv, 0, 0);
    if (bd.shimmer) {
      // chaleur : les lignes au-dessus de la lave glissent d'un pixel, en vague (≈ 60 appels, aucun tampon lu)
      const { y0, y1, amp } = bd.shimmer;
      for (let y = Math.max(0, y0); y < y1; y++) {
        const off = Math.round(Math.sin(this.time * 7 + y * 0.8) * amp * Math.min(1, (y - y0) / 12));
        if (off) g.drawImage(bd.cv, 0, y, this.W, 1, off, y, this.W, 1);
      }
    }
    this.drawWater();
    this.drawWeather(false);
    if (v) {
      const enemies = [...v.enemies].sort((a, b) => this.enemyHome(a).y - this.enemyHome(b).y);
      const hero = v.heroes.find((h) => h.id === this.localId) ?? v.heroes[0];
      // cible : chevrons au sol
      const tv = v as TurnView;
      const te = tv.targetUid != null && tv.phase === 'player' ? v.enemies.find((e) => e.uid === tv.targetUid && e.alive) : undefined;
      if (te) {
        const p = this.enemyPos(te);
        const w = this.sheetOf(te).fw > 20 ? 15 : 8;
        g.fillStyle = Math.floor(this.time * 3) % 2 ? '#ffd678' : '#c89a3a';
        for (let i = 0; i < 3; i++) {
          g.fillRect(p.x - w - 2 + i, p.y - 1 + i, 1, 1);
          g.fillRect(p.x + w + 2 - i, p.y - 1 + i, 1, 1);
        }
      }
      const heroY = this.heroHome().y;
      let heroDrawn = false;
      for (const e of enemies) {
        if (!heroDrawn && this.enemyHome(e).y > heroY) {
          this.drawHero(hero);
          heroDrawn = true;
        }
        this.drawEnemy(e);
      }
      if (!heroDrawn) this.drawHero(hero);
    } else this.drawHero(undefined);
    // tirs et traînées
    for (const s of this.shots) {
      const k = Math.min(1, s.t / s.dur);
      g.fillStyle = s.col;
      const x = s.x0 + (s.x1 - s.x0) * k, y = s.y0 + (s.y1 - s.y0) * k;
      for (let i = 0; i < 5; i++) {
        const kk = Math.max(0, k - i * 0.05);
        g.globalAlpha = 1 - i * 0.18;
        g.fillRect(Math.round(s.x0 + (s.x1 - s.x0) * kk), Math.round(s.y0 + (s.y1 - s.y0) * kk), 1, 1);
      }
      g.globalAlpha = 1;
      g.fillRect(Math.round(x), Math.round(y), 2, 1);
    }
    for (const s of this.sparks) {
      g.globalAlpha = Math.max(0, 1 - s.t / s.life);
      g.fillStyle = s.col;
      g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1);
    }
    g.globalAlpha = 1;
    this.drawWeather(true);
    this.applyLight();
    // présentation à l'échelle entière, secousse au pixel d'art près
    const s = this.scale;
    const shake = this.camShake > 0 ? Math.round(Math.sin(this.time * 70) * this.camShake * 3) : 0;
    const ox = Math.round((this.r.sceneCanvas.width - this.W * s) / 2), oy = Math.round((this.r.sceneCanvas.height - this.H * s) / 2);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, this.r.sceneCanvas.width, this.r.sceneCanvas.height);
    ctx.drawImage(this.art, ox + shake * s, oy, this.W * s, this.H * s);
    if (v) this.drawLabels(ctx, v, ox + shake * s, oy, s);
    // les chiffres et mots passent après la lumière et les étiquettes : toujours lisibles
    for (const p of this.pops) {
      const a = p.t < p.life * 0.7 ? 1 : 1 - (p.t - p.life * 0.7) / (p.life * 0.3);
      ctx.globalAlpha = Math.max(0, a);
      ctx.drawImage(p.cv, ox + shake * s + Math.round(p.x - p.cv.width / 2) * s, oy + Math.round(p.y - p.cv.height) * s, p.cv.width * s, p.cv.height * s);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // ---------------------------------------------------------------- étiquettes (résolution de l'écran)

  private drawLabels(ctx: CanvasRenderingContext2D, v: CombatView, ox: number, oy: number, s: number): void {
    const tv = v as TurnView;
    const dpr = this.r.dpr;
    for (const e of v.enemies) {
      if (!e.alive) continue;
      const def = ENEMIES[e.id];
      if (!def || def.boss) continue;
      const sh = this.sheetOf(e);
      const p = this.enemyPos(e);
      const x = ox + p.x * s;
      const top = oy + (p.y - sh.fh + 1) * s;
      const w = Math.round(64 * dpr);
      const barY = top - Math.round(10 * dpr);
      const k = Math.max(0, e.hp / e.hpMax);
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(x - w / 2 - 1, barY - 1, w + 2, Math.round(6 * dpr) + 2);
      ctx.fillStyle = e.elite ? '#e0702a' : '#c4382c';
      ctx.fillRect(x - w / 2, barY, Math.round(w * k), Math.round(6 * dpr));
      if (e.shield > 0) {
        ctx.fillStyle = 'rgba(170,235,255,0.95)';
        ctx.fillRect(x - w / 2, barY - Math.round(3 * dpr), Math.round(w * Math.min(1, e.shield / Math.max(1, e.shieldMax))), Math.round(2 * dpr));
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4 * dpr;
      ctx.font = `600 ${Math.round(12 * dpr)}px Cinzel, serif`;
      ctx.fillStyle = e.elite ? '#ffb070' : '#e6dcc8';
      const name = e.elite ? `${def.name} — ${({ armored: e.armorBroken ? 'armure brisée' : 'Blindé', vampiric: 'Vampirique', frenzied: 'Frénétique', cursed: 'Maudit' } as Record<string, string>)[e.elite]}` : def.name;
      ctx.fillText(name, x, barY - Math.round(5 * dpr));
      ctx.shadowBlur = 0;
      if (tv.apMax !== undefined) this.drawIntent(ctx, e as TurnEnemyView, tv, x, barY, dpr);
    }
  }

  private drawIntent(ctx: CanvasRenderingContext2D, e: TurnEnemyView, v: TurnView, x: number, barY: number, dpr: number): void {
    ctx.save();
    ctx.textAlign = 'center';
    if (e.weak) {
      ctx.font = `600 ${Math.round(12 * dpr)}px Spectral, serif`;
      ctx.fillStyle = '#9fdcff';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4 * dpr;
      ctx.fillText(`Faible : ${e.weak}`, x, barY + Math.round(20 * dpr));
      ctx.shadowBlur = 0;
    }
    const it = e.intent;
    if (it && !e.cast && v.phase !== 'over') {
      const col = INTENT_COLOR[it.kind];
      const dmg = it.kind === 'channel' || it.kind === 'stunned' ? '' : it.hits > 1 ? `${it.hits} × ${Math.round(it.dmg / it.hits)}` : `${it.dmg}`;
      const hint = INTENT_HINT[it.kind];
      ctx.font = `700 ${Math.round(13 * dpr)}px Cinzel, serif`;
      const label = dmg ? `${dmg} · ${hint}` : hint;
      const w = Math.max(64 * dpr, ctx.measureText(label).width + 30 * dpr);
      const h = Math.round(22 * dpr);
      const top = barY - Math.round(44 * dpr);
      ctx.fillStyle = 'rgba(8,6,10,0.88)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, top, w, h, 4 * dpr);
      ctx.fill();
      ctx.stroke();
      const ix = x - w / 2 + 12 * dpr, iy = top + h / 2;
      ctx.fillStyle = col;
      const sz = (it.kind === 'heavy' ? 6.5 : 5) * dpr;
      ctx.beginPath();
      ctx.moveTo(ix, iy - sz);
      ctx.lineTo(ix + sz, iy);
      ctx.lineTo(ix, iy + sz);
      ctx.lineTo(ix - sz, iy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = it.kind === 'stunned' ? '#d8d2c6' : '#f4ead6';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + 7 * dpr, iy + dpr);
      if (it.interrupt && it.kind !== 'channel' && it.kind !== 'heavy') {
        ctx.fillStyle = '#ffe08a';
        ctx.font = `700 ${Math.round(12 * dpr)}px Cinzel, serif`;
        ctx.textBaseline = 'alphabetic';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 4 * dpr;
        ctx.fillText('◆ brisable', x, top - 4 * dpr);
      }
    }
    ctx.restore();
  }
}
