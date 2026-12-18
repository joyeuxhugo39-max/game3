/**
 * ChestAnimationController — séquence d'ouverture des coffres.
 *
 * Étapes : clic → réaction immédiate (squash + flash) → compression/rebond →
 * tremblement croissant → particules → fuite de lumière avec ESCALADE de
 * couleur (un palier par rang de rareté) → bris du cadenas → ouverture
 * progressive du couvercle (overshoot + rebonds) → explosion lumineuse (flash,
 * onde de choc, zoom, particules) → apparition de l'objet → interface.
 *
 * Légendaire : lévitation, runes, piliers de lumière, bandes cinéma, ralenti.
 * Mythique : faux pic doré, extinction totale, battements de cœur, implosion,
 * transformation de l'environnement (veines du Néant), explosion prismatique.
 *
 * Les animations déjà découvertes peuvent être accélérées (clic) ; les
 * coffres communs/inhabituels ont un mode rapide.
 */
import { audio } from '../audio/AudioManager';
import { ANIM, ChestId, RARITIES, Rarity } from '../config/gameConfig';
import { clamp01, dampedWave, inQuad, inOutSine, outBack, outCubic, outExpo, outQuad, seg, spring } from '../core/easing';
import { fbm1, hexToRgb, lerp, mixRgb, RGB, rgbToHex } from '../core/math';
import type { Item } from '../loot/LootEngine';
import { PixelChest } from './pixel/PixelChest';
import { ChestRenderer, CHEST_STYLES, ChestPose, ChestStyle, CHEST_W, defaultPose } from './ChestRenderer';
import { PKind, PLayer } from './ParticleSystem';
import type { Renderer } from './Renderer';

/** Échelle d'affichage du coffre : c'est le point focal de l'écran. */
const CHEST_SCALE = 1.3;
const CW = CHEST_W * CHEST_SCALE;

/*
 * Éclatement du coffre (P3.10, ART_DIRECTION §7) : la lumière vient de la rareté, jamais d'un blanc qui efface la
 * scène. Chaque palier reste plus fort que le précédent par le nombre d'effets (étoiles, orbites, ondes, ralenti),
 * pas par un écran blanchi.
 */
/** Intensité de l'éclat plein écran, par rareté (mélange du post-traitement, 0–1). */
const BURST_FLASH = [0.06, 0.1, 0.14, 0.19, 0.28, 0.34];
/** Décroissance de l'éclat plein écran (par seconde). */
const BURST_FLASH_DECAY = [6, 6, 5.5, 5, 4, 3.6];
/** Part de la couleur de rareté dans la teinte de l'éclat (le reste : blanc chaud). */
const BURST_FLASH_TINT = 0.5;
const WARM_WHITE: RGB = { r: 255, g: 246, b: 228 };
/** Voile lumineux sur la silhouette du coffre (le plafond est appliqué par ChestRenderer). */
const BURST_SILHOUETTE = [0.4, 0.55, 0.8, 0.9, 1, 1];
/** Gerbe de halos à la bouche du coffre : part du nombre d'étincelles et taille (évite la boule blanche sur l'objet). */
const BURST_GLOW_SHARE = 0.16;
const BURST_GLOW_SIZE = 20;
const BURST_STAR_SHARE = 0.22;
/**
 * Obscurité de la salle à l'éclatement du Mythique : la lumière qui jaillit éclaire le coffre et la crypte (sans elle,
 * le coffre restait sous un voile noir à 90 % et ne se lisait plus que comme une surface uniforme).
 */
const MYTHIC_BURST_DARKNESS = 0.3;
/** Battements de cœur dans le noir du Mythique : instant (s après l'extinction) et force. */
const HEARTBEATS: [number, number][] = [
  [0.45, 0.6],
  [1.0, 0.85],
  [1.45, 1],
];

export type ChestPhase = 'idle' | 'opening' | 'revealed' | 'leaving' | 'arriving' | 'empty';

interface Timing {
  quick: boolean;
  squashEnd: number;
  land: number;
  rumbleStart: number;
  steps: number;
  stepTimes: number[];
  levitate: [number, number] | null;
  blackout: [number, number] | null;
  implode: [number, number] | null;
  lockBreak: number;
  lidStart: number;
  lidDur: number;
  burst: number;
  riseStart: number;
  riseEnd: number;
  reveal: number;
}

interface Cue {
  t: number;
  fn: () => void;
  fired: boolean;
  /** Joué même en avance rapide. */
  important?: boolean;
}

export interface ChestCallbacks {
  onReveal: (item: Item) => void;
  onCinematic: (on: boolean, rarity: Rarity) => void;
  onTitle: (rarity: Rarity) => void;
  onEnvironment: (mode: 'normal' | 'blackout' | 'void') => void;
}

const WARM: RGB = { r: 255, g: 226, b: 170 };

export class ChestAnimationController {
  phase: ChestPhase = 'idle';
  chestId: ChestId = 'ordinary';
  style: ChestStyle = CHEST_STYLES.ordinary;
  readonly pose: ChestPose = defaultPose();
  private readonly chestRenderer = new ChestRenderer();
  /** Coffre en pixel art (lot 1.3) ; l'ancien rendu reste disponible (`pixel = false`). */
  private readonly pixelChest = new PixelChest(1);
  pixel = true;
  /** Unités virtuelles par pixel d'art (fourni par la scène à chaque image). */
  vpp = 5;
  /** Position de base (virtuel). */
  baseX = 0;
  baseY = 170;
  // transformations
  private hop = 0;
  private sx = 1;
  private sy = 1;
  private shakeX = 0;
  private shakeY = 0;
  private rot = 0;
  private lift = 0;
  private alpha = 1;
  private t = 0;
  private timeScale = 1;
  private timing!: Timing;
  private cues: Cue[] = [];
  rarity: Rarity = Rarity.Common;
  item: Item | null = null;
  private itemIcon: HTMLCanvasElement | null = null;
  /** État de l'objet affiché. */
  private disp = { x: 0, y: 0, scale: 0, spin: 0, alpha: 0, bob: 0 };
  /** Couleur courante de l'escalade. */
  private escColor: RGB = WARM;
  private escTarget: RGB = WARM;
  circleGlow = 0.25;
  circleColor: RGB = { r: 90, g: 140, b: 255 };
  private beam = 0;
  private sunburst = 0;
  private runeRing = 0;
  private pillars = 0;
  private squashImpulse = 0;
  private squashVel = 0;
  private hoverClickBoost = 0;
  private rattleTimer = 0;
  private sparkTimer = 0;
  private skipped = false;
  private skippable = false;
  private leaveT = 0;
  private arriveT = 0;
  private pendingChest: ChestId | null = null;
  private absorbTarget: { x: number; y: number } | null = null;
  torchesLit = 1;
  torchColor: RGB = { r: 255, g: 150, b: 60 };
  private envVoid = 0;
  private envVoidTarget = 0;
  private darkness = 0;
  private darknessTarget = 0;
  /** Intensité supplémentaire de la lumière du coffre (pour la salle). */
  lightBoost = 0;
  hovered = false;

  constructor(
    private readonly r: Renderer,
    private readonly cb: ChestCallbacks,
  ) {}

  setChest(id: ChestId): void {
    this.chestId = id;
    this.style = CHEST_STYLES[id];
  }

  get chestTopY(): number {
    return this.baseY + ChestRenderer.topY * CHEST_SCALE - this.hop - this.lift;
  }

  get chestCenterY(): number {
    return this.baseY + (ChestRenderer.topY * CHEST_SCALE) / 2 - this.hop - this.lift;
  }

  get mouthY(): number {
    return this.baseY + ChestRenderer.mouthY * CHEST_SCALE - this.hop - this.lift;
  }

  get seamY(): number {
    return this.baseY + ChestRenderer.seamY * CHEST_SCALE - this.hop - this.lift;
  }

  /** Position de l'objet affiché (virtuel). */
  get itemPos(): { x: number; y: number; scale: number } {
    return { x: this.disp.x, y: this.disp.y + this.disp.bob, scale: this.disp.scale };
  }

  hitTest(vx: number, vy: number): boolean {
    const hw = (CW / 2) * 1.05;
    return vx > this.baseX - hw && vx < this.baseX + hw && vy > this.chestTopY - 20 && vy < this.baseY + 15;
  }

  /** Petit retour quand le curseur survole le coffre. */
  pokeHover(): void {
    if (this.phase !== 'idle') return;
    this.hoverClickBoost = 1;
  }

  private buildTiming(rarity: Rarity, quick: boolean): Timing {
    const S = ANIM.escalationStep;
    if (quick) {
      return {
        quick: true,
        squashEnd: 0.08,
        land: 0.08,
        rumbleStart: 0.08,
        steps: rarity,
        stepTimes: rarity >= 1 ? [0.3] : [],
        levitate: null,
        blackout: null,
        implode: null,
        lockBreak: 0.5,
        lidStart: 0.52,
        lidDur: 0.35,
        burst: 0.62,
        riseStart: 0.62,
        riseEnd: 1.05,
        reveal: 0.85,
      };
    }
    const land = 0.44;
    const steps = Math.min(rarity, 4);
    const stepTimes: number[] = [];
    for (let k = 0; k < steps; k++) stepTimes.push(land + 0.5 + k * S);
    let tEnd = land + 0.55 + steps * S;
    let levitate: [number, number] | null = null;
    let blackout: [number, number] | null = null;
    let implode: [number, number] | null = null;
    if (rarity === Rarity.Legendary) {
      levitate = [tEnd, tEnd + 1.15];
      tEnd += 1.15;
    } else if (rarity === Rarity.Mythic) {
      levitate = [tEnd, tEnd + 0.7];
      tEnd += 0.7;
      blackout = [tEnd, tEnd + 1.7];
      tEnd += 1.7;
      implode = [tEnd, tEnd + 1.75];
      tEnd += 1.75 + 0.18;
    }
    const lockBreak = tEnd;
    const lidStart = lockBreak + 0.07;
    const burst = lidStart + 0.2;
    const riseDur = rarity >= Rarity.Mythic ? 1.5 : rarity >= Rarity.Legendary ? 1.0 : rarity >= Rarity.Epic ? 0.85 : 0.7;
    return {
      quick: false,
      squashEnd: 0.12,
      land,
      rumbleStart: land,
      steps,
      stepTimes,
      levitate,
      blackout,
      implode,
      lockBreak,
      lidStart,
      lidDur: rarity >= Rarity.Legendary ? 0.6 : 0.5,
      burst,
      riseStart: burst + 0.02,
      riseEnd: burst + 0.02 + riseDur,
      reveal: burst + riseDur * 0.75,
    };
  }

  /** Lance l'ouverture. L'objet est déjà attribué au joueur (sauvegardé). */
  open(item: Item, icon: HTMLCanvasElement, opts: { quick: boolean; skippable: boolean }): void {
    this.item = item;
    this.itemIcon = icon;
    this.rarity = item.rarity;
    this.phase = 'opening';
    this.t = 0;
    this.timeScale = 1;
    this.skipped = false;
    this.skippable = opts.skippable;
    audio.quiet = false;
    this.timing = this.buildTiming(item.rarity, opts.quick);
    this.escColor = WARM;
    this.escTarget = WARM;
    this.pose.glowColor = WARM;
    this.disp = { x: this.baseX, y: this.mouthY, scale: 0, spin: 0, alpha: 0, bob: 0 };
    this.buildCues();
  }

  /** Accélère l'animation (si déjà découverte). */
  skip(): boolean {
    if (this.phase !== 'opening' || !this.skippable || this.skipped) return false;
    if (this.t >= this.timing.reveal) return false;
    this.skipped = true;
    this.timeScale = ANIM.skipTimeScale;
    audio.quiet = true;
    return true;
  }

  private cue(t: number, fn: () => void, important = false): void {
    this.cues.push({ t, fn, fired: false, important });
  }

  private rarityColor(r: Rarity): RGB {
    return hexToRgb(RARITIES[r].color);
  }

  private buildCues(): void {
    const T = this.timing;
    const r = this.r;
    const R = this.rarity;
    const P = r.particles;
    const cam = r.camera;
    this.cues = [];

    // 1. Réaction immédiate
    this.cue(0, () => {
      audio.chestTap();
      this.squashVel = -9;
      this.pose.flash = 0.55;
      this.pose.gem = 1.6;
      cam.punch(0.012);
      cam.addTrauma(0.18);
      this.dust(10, 0.6);
    }, true);
    if (!T.quick) {
      // 2. saut
      this.cue(T.squashEnd, () => {
        this.squashVel = 7;
        audio.whoosh(0.25, 0.05);
      });
      this.cue(T.land, () => {
        audio.thud(0.8);
        cam.addTrauma(0.32);
        this.squashVel = -6;
        this.dust(22, 1);
        r.shockwave(this.baseX, this.baseY, 260, 0.25, 0.5, 26);
      }, true);
    }
    // 3. Tension
    const rumbleLen = T.lockBreak - T.rumbleStart;
    this.cue(T.rumbleStart + 0.05, () => audio.riser(Math.max(0.4, rumbleLen - 0.05), 0.6 + R * 0.12));

    // 4. Escalade de couleur
    T.stepTimes.forEach((st, k) => {
      const target = k + 1;
      this.cue(st, () => {
        this.escTarget = this.rarityColor(target as Rarity);
        this.pose.flash = 0.5;
        this.pose.seam += 0.35;
        cam.punch(0.018 + k * 0.006);
        cam.addTrauma(0.22 + k * 0.05);
        audio.escalate(target);
        const c = RARITIES[target].color;
        P.burst(18 + k * 8, { x: this.baseX, y: this.seamY, kind: PKind.Spark, color: c, gravity: 380, drag: 1.2, size: 3, life: 0.7, layer: PLayer.Front, stretch: 1.2 }, [180, 520], [-Math.PI * 0.95, -Math.PI * 0.05], [0.4, 0.9], [2, 4]);
        P.burst(8, { x: this.baseX, y: this.seamY, kind: PKind.Glow, color: c, drag: 3, size: 46, sizeEnd: 10, life: 0.6, layer: PLayer.Front }, [40, 160], [-Math.PI, 0]);
        this.circlePulse(c);
      });
    });

    // Légendaire / Mythique : lévitation + runes + piliers
    if (T.levitate) {
      const [a, b] = T.levitate;
      this.cue(a, () => {
        this.cb.onCinematic(true, R);
        audio.riser(b - a + (T.blackout ? 0 : 0.2), 1.2);
        cam.targetZoom = 1.07;
        cam.targetY = -30;
        audio.duckMusic(0.6, 3);
      }, true);
    }
    if (T.blackout && T.implode) {
      const [a] = T.blackout;
      this.cue(a, () => {
        // Extinction totale
        this.darknessTarget = 0.93;
        this.torchesLit = 0;
        this.escTarget = { r: 0, g: 0, b: 0 };
        this.pose.seam = 0;
        this.pose.glow = 0;
        this.runeRing = 0;
        this.pillars = 0;
        audio.extinguish();
        audio.duckMusic(1, 9);
        this.cb.onEnvironment('blackout');
        cam.addTrauma(0.2);
        for (const sx of [-1, 1]) {
          const tp = this.torchPos(sx);
          P.burst(14, { x: tp.x, y: tp.y - 10, kind: PKind.Smoke, color: '#2a2630', size: 30, sizeEnd: 70, life: 1.6, drag: 1.5, gravity: -40, alpha: 0.5, layer: PLayer.Back }, [10, 50], [-Math.PI * 0.8, -Math.PI * 0.2]);
        }
      }, true);
      for (const [dt, k] of HEARTBEATS) this.cue(a + dt, () => this.heartbeat(k), true);
      const [i0, i1] = T.implode;
      this.cue(i0, () => {
        audio.reverseSwell(i1 - i0 + 0.05);
        this.envVoidTarget = 1;
        this.cb.onEnvironment('void');
        cam.targetZoom = 1.16;
        this.escTarget = this.rarityColor(Rarity.Mythic);
      }, true);
      this.cue(i1, () => {
        // silence absolu
        this.pose.seam = 0.2;
        cam.addTrauma(0.1);
      }, true);
    }

    // 5. Bris du cadenas
    this.cue(T.lockBreak, () => {
      this.pose.lockBroken = true;
      audio.lockBreak();
      cam.addTrauma(0.35);
      const hx = this.baseX, hy = this.seamY + 34;
      P.burst(9, { x: hx, y: hy, kind: PKind.Debris, color: this.style.metal[1], gravity: 1500, size: 5, life: 1.6, floor: this.baseY + 6, vrot: 14, layer: PLayer.Front }, [180, 420], [-Math.PI * 0.95, -Math.PI * 0.05], [1.2, 1.8], [3, 7]);
      P.burst(22, { x: hx, y: hy, kind: PKind.Spark, color: '#ffd9a0', gravity: 700, drag: 1, size: 2.5, life: 0.5, stretch: 1.4 }, [200, 640], [-Math.PI, 0]);
      this.pose.lidJitter = 0.09;
    }, true);

    // 6. Couvercle
    this.cue(T.lidStart, () => {
      audio.creak(T.lidDur + 0.15);
    });

    // 7. Explosion
    this.cue(T.burst, () => this.explode(), true);

    // 8. Révélation
    this.cue(T.reveal, () => {
      audio.quiet = false;
      this.timeScale = 1;
      this.phase = 'revealed';
      if (R >= Rarity.Legendary) this.cb.onTitle(R);
      if (this.item) this.cb.onReveal(this.item);
      if (R === Rarity.Epic) {
        cam.targetZoom = 1.1;
        cam.targetY = -70;
      } else if (R >= Rarity.Legendary) {
        cam.targetZoom = 1.12;
        cam.targetY = -90;
      } else {
        cam.targetZoom = 1;
        cam.targetY = 0;
      }
    }, true);
  }

  private heartbeat(k: number): void {
    audio.heartbeat();
    this.r.camera.punch(0.03 * k);
    this.r.camera.addTrauma(0.25 * k);
    this.r.post.vignette = 1.4;
    this.pose.seam = 0.6 * k;
    // le battement reste visible : la fente garde la couleur mythique (sinon elle revenait au noir en 0,1 s)
    this.escColor = this.rarityColor(Rarity.Mythic);
    this.escTarget = this.escColor;
    this.r.chromaBoost = 0.004 * k;
  }

  private circlePulse(color: string): void {
    const c = hexToRgb(color);
    this.circleColor = c;
    this.circleGlow = Math.min(2, this.circleGlow + 0.6);
  }

  private dust(n: number, strength: number): void {
    const P = this.r.particles;
    for (const side of [-1, 1]) {
      P.burst(n / 2, { x: this.baseX + side * CW * 0.42, y: this.baseY + 2, kind: PKind.Smoke, color: '#6a6258', size: 26 * strength, sizeEnd: 70 * strength, life: 1.2, drag: 3.5, gravity: -30, alpha: 0.42, layer: PLayer.Front }, [60 * strength, 260 * strength], side < 0 ? [Math.PI * 0.85, Math.PI * 1.1] : [-Math.PI * 0.1, Math.PI * 0.15]);
    }
  }

  private explode(): void {
    const R = this.rarity;
    const r = this.r;
    const P = r.particles;
    const cam = r.camera;
    const col = RARITIES[R].color;
    const col2 = RARITIES[R].color2;
    const x = this.baseX;
    const y = this.mouthY;
    const trauma = [0.28, 0.34, 0.45, 0.6, 0.8, 1][R];
    const punch = [0.02, 0.028, 0.045, 0.075, 0.11, 0.15][R];
    const count = [26, 50, 90, 160, 280, 420][R];

    audio.burst(R);
    audio.reveal(R);
    this.pose.flash = BURST_SILHOUETTE[R];
    this.beam = [0.8, 1.2, 2.2, 2.6, 3, 3.4][R];
    this.pose.glow = [0.85, 1.15, 1.8, 2, 2.2, 2.4][R];
    this.lift = 0;
    cam.punch(punch);
    cam.addTrauma(trauma);
    r.flash(rgbToHex(mixRgb(WARM_WHITE, hexToRgb(col), BURST_FLASH_TINT)), BURST_FLASH[R], BURST_FLASH_DECAY[R]);
    r.shockwave(x, y, 380 + R * 170, 0.45 + R * 0.25, 0.7 + R * 0.12, 30 + R * 8);
    if (R >= Rarity.Mythic) {
      // saut masqué par l'éclat : la lumière rallume la salle d'un coup
      this.darkness = Math.min(this.darkness, MYTHIC_BURST_DARKNESS);
      this.darknessTarget = MYTHIC_BURST_DARKNESS;
      r.after(0.15, () => r.shockwave(x, y, 1300, 1.2, 1.3, 70));
      r.after(0.32, () => r.shockwave(x, y, 1700, 0.9, 1.6, 90));
      r.chromaBoost = 0.012;
      r.slowMotion(0.18, 1.3);
    } else if (R >= Rarity.Legendary) {
      r.after(0.09, () => r.shockwave(x, this.baseY, 900, 0.8, 1.1, 50));
      r.slowMotion(0.25, 0.75);
      r.chromaBoost = 0.005;
    } else if (R >= Rarity.Epic) {
      r.chromaBoost = 0.0025;
    }
    if (R >= Rarity.Legendary) {
      this.lift = 0;
      audio.thud(1.2);
      this.dust(30, 1.4);
    }

    // gerbe principale
    P.burst(count, { x, y, kind: PKind.Spark, color: col, gravity: 520, drag: 1.1, size: 3.2, life: 1.2, layer: PLayer.Front, stretch: 1.3 }, [300, 900 + R * 120], [-Math.PI, 0], [0.6, 1.4], [2, 4.5]);
    P.burst(count * BURST_GLOW_SHARE, { x, y, kind: PKind.Glow, color: col, drag: 2.4, size: BURST_GLOW_SIZE, sizeEnd: 4, life: 1.1, gravity: -60 }, [220, 520 + R * 60], [-Math.PI, 0], [0.6, 1.5], [12, 30]);
    if (R >= Rarity.Rare) {
      P.burst(count * BURST_STAR_SHARE, { x, y, kind: PKind.Star, color: R >= Rarity.Mythic ? '#ffd0dc' : col, drag: 1.6, size: 22, sizeEnd: 6, life: 1.6, gravity: 60 }, [220, 560], [-Math.PI, 0], [1, 2], [14, 28]);
    }
    if (R >= Rarity.Epic) {
      P.burst(count * 0.35, { x, y, kind: PKind.Glow, color: col2, drag: 0.8, size: 22, sizeEnd: 0, life: 2, orbit: 260, orbitX: x, orbitY: y - 120 }, [60, 240], [0, Math.PI * 2], [1.4, 2.4]);
    }
    if (R === Rarity.Legendary) {
      // pièces d'or qui retombent
      P.burst(46, { x, y, kind: PKind.Debris, color: '#ffcc4a', gravity: 1300, size: 6, life: 2.6, floor: this.baseY + 40, vrot: 18 }, [380, 980], [-Math.PI * 0.85, -Math.PI * 0.15], [2.2, 3], [4, 8]);
      audio.coins(10);
    }
    if (R === Rarity.Mythic) {
      const prism = ['#ff2d55', '#ff8a2a', '#ffe14a', '#4affa0', '#3ad0ff', '#b552ff', '#ffffff'];
      for (const c of prism) {
        P.burst(40, { x, y, kind: PKind.Spark, color: c, gravity: 140, drag: 0.7, size: 3, life: 2.2, stretch: 1.6 }, [400, 1400], [0, Math.PI * 2], [1.4, 2.6], [2, 5]);
      }
      P.burst(160, { x, y: y - 100, kind: PKind.Star, color: '#ffd0dc', drag: 0.4, size: 22, sizeEnd: 4, life: 3.4, orbit: 420, orbitX: x, orbitY: y - 160 }, [100, 380], [0, Math.PI * 2], [2.4, 3.6]);
    }
  }

  torchPos(side: number): { x: number; y: number; s: number } {
    return this.r.project(side * 4.2, 0.05, 7.42);
  }

  /** Fait partir le coffre (après révélation) puis arriver le suivant. */
  dismiss(next: ChestId, absorbTo: { x: number; y: number } | null): void {
    if (this.phase !== 'revealed' && this.phase !== 'empty') return;
    this.pendingChest = next;
    this.absorbTarget = absorbTo;
    this.phase = 'leaving';
    this.leaveT = 0;
    this.cb.onCinematic(false, this.rarity);
    const cam = this.r.camera;
    cam.targetZoom = 1;
    cam.targetY = 0;
    if (absorbTo) audio.absorb();
  }

  /** Fait apparaître un coffre directement (au chargement). */
  /** Change de coffre sur place (carrousel : la rangée de socles fait le mouvement). */
  swap(id: ChestId): void {
    this.setChest(id);
    this.resetPose();
    this.phase = 'idle';
  }

  arrive(id: ChestId): void {
    this.setChest(id);
    this.phase = 'arriving';
    this.arriveT = 0;
    this.resetPose();
  }

  private resetPose(): void {
    Object.assign(this.pose, defaultPose());
    this.hop = 0;
    this.lift = 0;
    this.sx = this.sy = 1;
    this.alpha = 1;
    this.beam = 0;
    this.sunburst = 0;
    this.runeRing = 0;
    this.pillars = 0;
    this.item = null;
    this.disp.alpha = 0;
    this.escColor = WARM;
    this.escTarget = WARM;
    this.circleColor = { r: 90, g: 140, b: 255 };
  }

  /** Retour progressif de l'environnement à la normale. */
  restoreEnvironment(): void {
    this.envVoidTarget = 0;
    this.darknessTarget = 0;
    this.torchesLit = 1;
    this.torchColor = { r: 255, g: 150, b: 60 };
    this.r.post.vignette = 0.85;
    this.cb.onEnvironment('normal');
  }

  update(dtRaw: number): void {
    const dt = dtRaw * this.timeScale;
    const r = this.r;
    const cam = r.camera;
    const time = r.time;

    // environnement
    this.darkness += (this.darknessTarget - this.darkness) * Math.min(1, dtRaw * (this.darknessTarget > this.darkness ? 14 : 1.2));
    this.envVoid += (this.envVoidTarget - this.envVoid) * Math.min(1, dtRaw * (this.envVoidTarget > this.envVoid ? 1.6 : 0.4));
    r.room.darkness = this.darkness;
    r.room.voidAmount = this.envVoid;
    this.pose.dark = this.darkness * 0.82 + this.envVoid * 0.35;
    r.post.vignette += (0.85 + this.darkness * 0.4 - r.post.vignette) * Math.min(1, dtRaw * 3);

    // ressort de squash
    this.squashVel += (-260 * this.squashImpulse - 13 * this.squashVel) * dtRaw;
    this.squashImpulse += this.squashVel * dtRaw;
    this.hoverClickBoost = Math.max(0, this.hoverClickBoost - dtRaw * 3);

    this.pose.flash = Math.max(0, this.pose.flash - dtRaw * 3.2);
    this.pose.gem += ((this.phase === 'idle' ? 0.55 + (this.hovered ? 0.5 : 0) : 1.2) - this.pose.gem) * Math.min(1, dtRaw * 4);
    this.circleGlow += ((this.phase === 'idle' ? (this.hovered ? 0.6 : 0.32) : this.phase === 'revealed' ? 0.9 + this.rarity * 0.15 : this.circleGlow) - this.circleGlow) * Math.min(1, dtRaw * 2);
    this.escColor = mixRgb(this.escColor, this.escTarget, Math.min(1, dtRaw * 10));
    this.pose.glowColor = this.escColor;

    if (this.phase === 'idle') {
      // respiration
      const br = Math.sin(time * 2.1);
      this.sx = 1 + br * 0.006 + this.squashImpulse * 0.01;
      this.sy = 1 - br * 0.006 - this.squashImpulse * 0.012;
      this.hop = 0;
      this.shakeX = this.shakeY = this.rot = 0;
      if (this.hovered) this.rot = Math.sin(time * 9) * 0.004;
      // particules d'ambiance de la gemme
      if (Math.random() < dtRaw * 3) {
        r.particles.spawn({ x: this.baseX + (Math.random() - 0.5) * 30, y: this.seamY + 26, vx: (Math.random() - 0.5) * 20, vy: -20 - Math.random() * 30, kind: PKind.Mote, color: this.style.gem, size: 6, sizeEnd: 2, life: 1.4 });
      }
      this.circleColor = mixRgb(this.circleColor, { r: 90, g: 140, b: 255 }, Math.min(1, dtRaw * 2));
    } else if (this.phase === 'opening' || this.phase === 'revealed') {
      this.t += dt;
      for (const c of this.cues) {
        if (!c.fired && this.t >= c.t) {
          c.fired = true;
          if (this.skipped && !c.important) {
            audio.quiet = true;
          }
          c.fn();
        }
      }
      this.animateOpening(dt, time);
    } else if (this.phase === 'leaving') {
      this.leaveT += dtRaw;
      const p = clamp01(this.leaveT / 0.55);
      this.alpha = 1 - outQuad(p);
      this.sy = 1 - 0.15 * outQuad(p);
      this.beam *= Math.exp(-dtRaw * 6);
      this.sunburst *= Math.exp(-dtRaw * 6);
      this.pose.glow *= Math.exp(-dtRaw * 5);
      // l'objet s'envole vers l'inventaire
      if (this.absorbTarget) {
        const tp = this.absorbTarget;
        const e = inQuad(p);
        this.disp.x = lerp(this.disp.x, tp.x, e);
        this.disp.y = lerp(this.disp.y, tp.y, e);
        this.disp.scale *= Math.exp(-dtRaw * 4.5);
        if (Math.random() < 0.8) {
          r.particles.spawn({ x: this.disp.x, y: this.disp.y, kind: PKind.Glow, color: RARITIES[this.rarity].color, size: 22, sizeEnd: 2, life: 0.45 });
        }
      }
      this.disp.alpha = 1 - p;
      if (p >= 1) {
        if (this.envVoidTarget > 0) this.restoreEnvironment();
        if (this.pendingChest) this.arrive(this.pendingChest);
        else this.phase = 'empty';
      }
    } else if (this.phase === 'arriving') {
      this.arriveT += dtRaw;
      const fallDur = 0.42;
      if (this.arriveT < fallDur) {
        const p = this.arriveT / fallDur;
        this.hop = (1 - inQuad(p)) * 760;
        this.alpha = Math.min(1, p * 3);
        this.sx = 0.94;
        this.sy = 1.08;
      } else {
        if (this.hop > 0) {
          this.hop = 0;
          this.squashVel = -11;
          audio.thud(1);
          cam.addTrauma(0.38);
          cam.punch(0.012);
          this.dust(26, 1.1);
          r.shockwave(this.baseX, this.baseY, 300, 0.3, 0.55, 26);
        }
        this.sx = 1 + this.squashImpulse * 0.05;
        this.sy = 1 - this.squashImpulse * 0.07;
        if (this.arriveT > fallDur + 0.45) {
          this.phase = 'idle';
          this.sx = this.sy = 1;
        }
      }
    }

    // lumière du coffre pour la salle
    this.lightBoost = this.pose.glow * 1.6 + this.pose.seam * 1.1 + this.beam * 0.6;
  }

  private animateOpening(dt: number, time: number): void {
    const T = this.timing;
    const t = this.t;
    const R = this.rarity;
    const r = this.r;
    const P = r.particles;
    const cam = r.camera;

    // --- squash / saut ---
    if (!T.quick) {
      const hopP = seg(t, T.squashEnd, T.land);
      this.hop = Math.sin(hopP * Math.PI) * 34;
    } else {
      this.hop = 0;
    }
    const stretch = this.hop > 1 ? 0.06 * Math.sin(seg(t, T.squashEnd, T.land) * Math.PI) : 0;
    this.sx = 1 + this.squashImpulse * 0.045 - stretch * 0.6;
    this.sy = 1 - this.squashImpulse * 0.065 + stretch;

    // --- tremblement croissant ---
    const rumbleP = seg(t, T.rumbleStart, T.lockBreak);
    const rumbling = t >= T.rumbleStart && t < T.lidStart + 0.1;
    let intensity = 0;
    if (rumbling) {
      intensity = 0.15 + rumbleP * 0.85;
      if (T.levitate && t >= T.levitate[0]) intensity *= 0.55;
      if (T.blackout && t >= T.blackout[0] && t < T.blackout[1]) intensity = 0.06;
      if (T.implode && t >= T.implode[0] && t < T.implode[1]) intensity = 0.4 + seg(t, T.implode[0], T.implode[1]) * 1.4;
      const amp = (1.4 + intensity * (4 + R * 1.2));
      this.shakeX = fbm1(time * 38, 3) * amp;
      this.shakeY = fbm1(time * 41, 9) * amp * 0.5;
      this.rot = fbm1(time * 30, 17) * 0.012 * intensity;
      cam.sustain(0.1 + intensity * 0.22);
      this.rattleTimer -= dt;
      if (this.rattleTimer <= 0 && !(T.blackout && t >= T.blackout[0] && t < T.blackout[1])) {
        audio.rattle(intensity);
        this.rattleTimer = 0.11 - intensity * 0.06 + Math.random() * 0.04;
      }
      // particules : étincelles des interstices, poussière
      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0 && t > T.rumbleStart + 0.2 && !(T.blackout && t >= T.blackout[0] && t < T.blackout[1])) {
        this.sparkTimer = 0.07 - intensity * 0.045;
        const c = this.escColor;
        P.spawn({ x: this.baseX + (Math.random() - 0.5) * CW * 0.95, y: this.seamY, vx: (Math.random() - 0.5) * 120, vy: -120 - Math.random() * 200 * intensity, kind: PKind.Spark, color: c, gravity: 420, drag: 1, size: 2 + Math.random() * 1.5, life: 0.5 + Math.random() * 0.4 });
        if (Math.random() < 0.4) P.spawn({ x: this.baseX + (Math.random() - 0.5) * CW, y: this.baseY - 4, vx: (Math.random() - 0.5) * 40, vy: 10, kind: PKind.Smoke, color: '#5a5048', size: 12, sizeEnd: 30, life: 0.9, alpha: 0.25, drag: 2 });
      }
    } else if (t >= T.lidStart + 0.1) {
      this.shakeX *= Math.exp(-dt * 12);
      this.shakeY *= Math.exp(-dt * 12);
      this.rot *= Math.exp(-dt * 12);
    }

    // --- lumière qui fuit ---
    const seamStart = T.rumbleStart + (T.quick ? 0.05 : 0.3);
    if (t > seamStart && t < T.lidStart) {
      let target = 0.15 + rumbleP * 0.65;
      if (T.blackout && t >= T.blackout[0] && t < T.blackout[1]) target = 0;
      if (T.implode && t >= T.implode[0]) target = 0.3 + seg(t, T.implode[0], T.implode[1]) * 1.2;
      this.pose.seam += (target - this.pose.seam) * Math.min(1, dt * 6);
      this.pose.heat = rumbleP * 0.3 * (R / 5);
    } else if (t >= T.lidStart) {
      this.pose.seam *= Math.exp(-dt * 8);
    }

    // --- lévitation (Légendaire / Mythique) ---
    if (T.levitate) {
      const [a, b] = T.levitate;
      const end = T.blackout ? T.implode![1] : b;
      if (t >= a && t < T.burst) {
        const p = seg(t, a, a + 0.6, outCubic);
        const hoverWave = Math.sin((t - a) * 5) * 4;
        this.lift = p * 46 + hoverWave * p;
        this.runeRing = Math.min(1, seg(t, a, a + 0.5));
        this.pillars = seg(t, a + 0.15, b, inOutSine);
        if (T.blackout && t >= T.blackout[0]) {
          this.runeRing = 0;
          this.pillars = 0;
        }
        if (Math.random() < dt * 40 && !(T.blackout && t >= T.blackout[0] && t < T.blackout[1])) {
          const ang = Math.random() * Math.PI * 2;
          const rad = 260 + Math.random() * 60;
          P.spawn({ x: this.baseX + Math.cos(ang) * rad, y: this.baseY + Math.sin(ang) * rad * 0.35, vx: 0, vy: -60 - Math.random() * 80, kind: PKind.Ember, color: this.escColor, size: 10, sizeEnd: 2, life: 1.2 });
        }
      }
      if (t >= T.burst) {
        this.lift *= Math.exp(-dt * 20);
        this.runeRing *= Math.exp(-dt * 2);
        this.pillars *= Math.exp(-dt * 2);
      }
      void end;
    }

    // --- implosion mythique ---
    if (T.implode && t >= T.implode[0] && t < T.implode[1]) {
      const p = seg(t, T.implode[0], T.implode[1]);
      const n = Math.floor(dt * (60 + p * 260));
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 600 + Math.random() * 500;
        const cx = this.baseX, cy = this.seamY;
        const c = Math.random() < 0.5 ? '#ff2d55' : Math.random() < 0.5 ? '#8a2aff' : '#ffffff';
        P.spawn({ x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad * 0.7, vx: -Math.cos(ang) * 60, vy: -Math.sin(ang) * 60, kind: Math.random() < 0.3 ? PKind.Star : PKind.Glow, color: c, size: 10 + Math.random() * 14, sizeEnd: 3, life: 2.2, attract: 900 + p * 1400, orbit: 300, orbitX: cx, orbitY: cy });
      }
      r.chromaBoost = Math.max(r.chromaBoost, p * 0.008);
    }

    // --- couvercle ---
    if (t >= T.lidStart) {
      const p = seg(t, T.lidStart, T.lidStart + T.lidDur);
      this.pose.lid = outBack(R >= Rarity.Epic ? 1.9 : 1.5)(p);
      if (p >= 1) {
        const after = t - (T.lidStart + T.lidDur);
        this.pose.lidJitter = -0.1 * dampedWave(2.2, 5)(Math.min(1, after / 1.2)) * (1 - Math.min(1, after / 1.2));
      }
      const glowTarget = this.phase === 'revealed' ? 0.75 + R * 0.12 : [0.8, 1.05, 1.7, 1.95, 2.2, 2.45][R];
      this.pose.glow += (glowTarget - this.pose.glow) * Math.min(1, dt * 3);
      if (t < T.lidStart + 0.2) this.pose.glow = Math.max(this.pose.glow, seg(t, T.lidStart, T.lidStart + 0.2) * (R <= Rarity.Uncommon ? 1 : 1.5));
    } else {
      this.pose.lidJitter *= Math.exp(-dt * 10);
      this.pose.lid = 0;
    }

    // --- faisceau & sunburst ---
    this.beam += ((this.phase === 'revealed' ? 0.35 + R * 0.08 : this.beam) - this.beam) * Math.min(1, dt * 2.2);
    if (t >= T.burst) this.sunburst += ((0.45 + R * 0.18) - this.sunburst) * Math.min(1, dt * 3);

    // --- objet ---
    if (t >= T.riseStart) {
      const p = seg(t, T.riseStart, T.riseEnd);
      const targetY = this.chestTopY - (R >= Rarity.Legendary ? 150 : 125);
      const e = R >= Rarity.Mythic ? inOutSine(p) : outBack(1.3)(p);
      this.disp.x = this.baseX;
      this.disp.y = lerp(this.mouthY, targetY, e);
      const sizeTarget = R >= Rarity.Legendary ? 1.3 : R >= Rarity.Epic ? 1.15 : 1;
      this.disp.scale = sizeTarget * (R >= Rarity.Rare ? spring(16, 0.42)(p) : outExpo(p));
      const turns = [0, 1, 1, 2, 2, 3][R];
      this.disp.spin = outCubic(p) * turns * Math.PI * 2;
      this.disp.alpha = Math.min(1, p * 4);
      this.disp.bob = this.phase === 'revealed' ? Math.sin(time * 1.6) * 7 : 0;
      // traînée
      if (p < 1 && Math.random() < 0.9) {
        P.spawn({ x: this.disp.x + (Math.random() - 0.5) * 30, y: this.disp.y + 30, vx: 0, vy: 40, kind: PKind.Glow, color: RARITIES[R].color, size: 26, sizeEnd: 2, life: 0.5 });
      }
    }
    // aura permanente une fois révélé
    if (this.phase === 'revealed') {
      this.disp.bob = Math.sin(time * 1.6) * 7;
      const rate = [3, 8, 14, 24, 40, 60][R];
      if (Math.random() < dt * rate) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 60 + Math.random() * 60;
        const kind = R >= Rarity.Rare && Math.random() < 0.3 ? PKind.Star : PKind.Glow;
        P.spawn({ x: this.disp.x + Math.cos(ang) * rad, y: this.disp.y + Math.sin(ang) * rad, vx: 0, vy: -30 - Math.random() * 30, kind, color: RARITIES[R].color, size: kind === PKind.Star ? 18 : 12, sizeEnd: 1, life: 1.4, orbit: R >= Rarity.Epic ? 120 : 0, orbitX: this.disp.x, orbitY: this.disp.y });
      }
      if (R === Rarity.Mythic && Math.random() < dt * 30) {
        const prism = ['#ff2d55', '#ffe14a', '#3ad0ff', '#b552ff'];
        P.spawn({ x: this.disp.x + (Math.random() - 0.5) * 500, y: this.baseY + 40, vx: 0, vy: -90 - Math.random() * 120, kind: PKind.Ember, color: prism[Math.floor(Math.random() * prism.length)], size: 9, sizeEnd: 2, life: 2.6, layer: PLayer.Back });
      }
    }
  }

  // =========================================================================
  // RENDU
  // =========================================================================

  /** Effets derrière le coffre (faisceaux, piliers, sunburst). */
  drawBack(ctx: CanvasRenderingContext2D, time: number): void {
    const R = this.rarity;
    const col = this.phase === 'opening' || this.phase === 'revealed' || this.phase === 'leaving' ? this.escColor : WARM;
    // Piliers de lumière (légendaire)
    if (this.pillars > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + time * 0.6;
        const px = this.baseX + Math.cos(ang) * 270;
        const py = this.baseY + Math.sin(ang) * 80;
        const h = 900 * this.pillars;
        const g = ctx.createLinearGradient(0, py - h, 0, py);
        g.addColorStop(0, `rgba(${col.r},${col.g},${col.b},0)`);
        g.addColorStop(1, `rgba(${col.r},${col.g},${col.b},${0.35 * this.pillars})`);
        ctx.fillStyle = g;
        ctx.fillRect(px - 18, py - h, 36, h);
      }
      ctx.restore();
    }
    // Sunburst derrière l'objet
    if (this.sunburst > 0.01 && this.disp.alpha > 0.01) {
      const c = hexToRgb(RARITIES[R].color);
      const { x, y } = this.itemPos;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x, y);
      const rays = R >= Rarity.Legendary ? 18 : R >= Rarity.Rare ? 12 : 8;
      const len = 260 + R * 80;
      for (let layer = 0; layer < 2; layer++) {
        ctx.rotate(time * (layer ? -0.18 : 0.28) + layer);
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2;
          const w = 0.07 + (i % 3) * 0.025;
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, len);
          const al = this.sunburst * this.disp.alpha * (layer ? 0.18 : 0.28);
          g.addColorStop(0, `rgba(${c.r},${c.g},${c.b},${al})`);
          g.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, len, a - w, a + w);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }
    // Faisceau vertical issu du coffre
    if (this.beam > 0.01) {
      const x = this.baseX;
      const y = this.mouthY;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const b = Math.min(2.5, this.beam);
      const h = 1100;
      const wTop = CW * (1.1 + b * 0.25);
      const wBot = CW * 0.86;
      const g = ctx.createLinearGradient(0, y - h, 0, y);
      g.addColorStop(0, `rgba(${col.r},${col.g},${col.b},0)`);
      g.addColorStop(0.75, `rgba(${col.r},${col.g},${col.b},${0.18 * b})`);
      g.addColorStop(1, `rgba(255,255,255,${Math.min(0.85, 0.35 * b)})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - wBot / 2, y);
      ctx.lineTo(x - wTop / 2, y - h);
      ctx.lineTo(x + wTop / 2, y - h);
      ctx.lineTo(x + wBot / 2, y);
      ctx.closePath();
      ctx.fill();
      // rais de lumière internes
      for (let i = 0; i < 7; i++) {
        const f = 0.5 + 0.5 * Math.sin(time * (2.3 + i * 0.7) + i * 1.7);
        const xo = (i / 6 - 0.5) * wBot * 0.9;
        const spread = (i / 6 - 0.5) * wTop * 1.2;
        const gg = ctx.createLinearGradient(0, y - h * 0.8, 0, y);
        gg.addColorStop(0, `rgba(${col.r},${col.g},${col.b},0)`);
        gg.addColorStop(1, `rgba(255,255,255,${0.12 * b * f})`);
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.moveTo(x + xo - 5, y);
        ctx.lineTo(x + spread - 18, y - h * 0.8);
        ctx.lineTo(x + spread + 18, y - h * 0.8);
        ctx.lineTo(x + xo + 5, y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /** Le coffre lui-même. */
  drawChest(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.phase === 'empty' || this.alpha <= 0.01) return;
    const m = ctx.getTransform();
    const x = this.baseX + this.shakeX;
    const y = this.baseY - this.hop - this.lift + this.shakeY;
    if (this.pixel) {
      this.drawPixelChest(ctx, time, x, y);
      ctx.setTransform(m);
      return;
    }
    // ombre portée
    ctx.save();
    const lift = this.hop + this.lift;
    const sh = Math.max(0.25, 1 - lift / 400);
    ctx.globalAlpha = 0.7 * this.alpha * sh;
    const g = ctx.createRadialGradient(this.baseX, this.baseY + 4, 10, this.baseX, this.baseY + 4, CW * 0.62 * sh);
    g.addColorStop(0, 'rgba(0,0,0,0.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(this.baseX, this.baseY + 4, CW * 0.62 * sh, 30 * sh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(x, y);
    ctx.rotate(this.rot);
    const hoverScale = 1 + this.hoverClickBoost * 0.01 + (this.hovered && this.phase === 'idle' ? 0.012 : 0);
    ctx.scale(this.sx * hoverScale * CHEST_SCALE, this.sy * hoverScale * CHEST_SCALE);
    this.chestRenderer.draw(ctx, this.style, this.pose, time);
    ctx.restore();
    ctx.setTransform(m);
  }

  /**
   * Coffre pixel : position calée sur la grille des pixels d'art ; écrasement et étirement en pixels entiers
   * (les variations infimes du repos sont ignorées : pas de scintillement) ; liseré clair au survol.
   */
  private drawPixelChest(ctx: CanvasRenderingContext2D, time: number, x: number, y: number): void {
    const vpp = this.vpp;
    const pc = this.pixelChest;
    const cv = pc.render(this.style, this.pose, time, this.hovered && this.phase === 'idle');
    const lift = this.hop + this.lift;
    const shK = Math.max(0.25, 1 - lift / 400);
    ctx.save();
    ctx.fillStyle = '#000';
    ctx.globalAlpha = 0.5 * this.alpha * shK;
    const gx = Math.round(this.baseX / vpp), gy = Math.round(this.baseY / vpp);
    const rw = Math.round(pc.geo.W * 0.56 * shK);
    for (let i = -2; i <= 1; i++) {
      const w = Math.round(rw * Math.sqrt(1 - (i / 2.6) ** 2));
      ctx.fillRect((gx - w) * vpp, (gy + i) * vpp, 2 * w * vpp, vpp);
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x / vpp) * vpp, Math.round(y / vpp) * vpp);
    if (Math.abs(this.rot) > 0.01) ctx.rotate(this.rot);
    const qx = Math.abs(this.sx - 1) < 0.02 ? 1 : this.sx;
    const qy = Math.abs(this.sy - 1) < 0.02 ? 1 : this.sy;
    const dw = Math.max(1, Math.round(pc.PW * qx)), dh = Math.max(1, Math.round(pc.PH * qy));
    const dax = Math.round(pc.ax * qx), day = Math.round(pc.ay * qy);
    ctx.drawImage(cv, -dax * vpp, -day * vpp, dw * vpp, dh * vpp);
    ctx.restore();
  }

  /** Objet révélé et effets de premier plan. */
  drawFront(ctx: CanvasRenderingContext2D, time: number): void {
    // anneau de runes (lévitation)
    if (this.runeRing > 0.01) {
      const c = this.escColor;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.font = '600 26px Cinzel, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜ';
      const n = 18;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + time * 1.4;
        const px = this.baseX + Math.cos(a) * 250;
        const py = this.chestCenterY + 20 + Math.sin(a) * 70;
        const front = Math.sin(a) > 0;
        ctx.globalAlpha = this.runeRing * (front ? 0.95 : 0.35);
        ctx.fillStyle = `rgb(${c.r},${c.g},${c.b})`;
        ctx.fillText(glyphs[i % glyphs.length], px, py);
      }
      ctx.restore();
    }
    if (!this.itemIcon || this.disp.alpha <= 0.01 || this.disp.scale <= 0.01) return;
    const R = this.rarity;
    const { x, y, scale } = this.itemPos;
    // icône pixel 16×16 : 2 pixels d'art par pixel d'icône (même grille que la scène)
    const size = (this.pixel ? 32 * this.vpp : 215) * scale;
    const c = hexToRgb(RARITIES[R].color);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = this.disp.alpha * (0.55 + R * 0.08);
    const halo = size * (1.6 + R * 0.15);
    const hg = ctx.createRadialGradient(x, y, 0, x, y, halo / 2);
    hg.addColorStop(0, `rgba(${c.r},${c.g},${c.b},0.8)`);
    hg.addColorStop(0.4, `rgba(${c.r},${c.g},${c.b},0.25)`);
    hg.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
    ctx.fillStyle = hg;
    ctx.fillRect(x - halo / 2, y - halo / 2, halo, halo);
    ctx.restore();
    // voile sombre derrière l'objet : une icône claire (or, argent) reste lisible dans la lumière de sa rareté
    ctx.save();
    ctx.globalAlpha = this.disp.alpha * 0.7;
    const vg = ctx.createRadialGradient(x, y, 0, x, y, size * 0.62);
    vg.addColorStop(0, 'rgba(10,6,4,0.85)');
    vg.addColorStop(0.6, 'rgba(10,6,4,0.55)');
    vg.addColorStop(1, 'rgba(10,6,4,0)');
    ctx.fillStyle = vg;
    ctx.fillRect(x - size * 0.62, y - size * 0.62, size * 1.24, size * 1.24);
    ctx.restore();
    // l'objet tourne sur lui-même (rotation Y simulée)
    ctx.save();
    ctx.globalAlpha = this.disp.alpha;
    ctx.translate(x, y);
    const spinX = Math.cos(this.disp.spin);
    const flat = Math.abs(spinX) < 0.08 ? 0.08 * Math.sign(spinX || 1) : spinX;
    ctx.scale(flat, 1);
    ctx.rotate(Math.sin(time * 1.3) * 0.04);
    ctx.imageSmoothingEnabled = false; // icône en pixels (lot 2.1)
    ctx.drawImage(this.itemIcon, -size / 2, -size / 2, size, size);
    // reflet balayant
    if (R >= Rarity.Rare) {
      ctx.globalCompositeOperation = 'lighter';
      const sweep = ((time * 0.45) % 1.6) - 0.3;
      ctx.globalAlpha = this.disp.alpha;
      // reflet limité à la silhouette : l'icône sert de masque
      const tmp = getSweepLayer(this.itemIcon, sweep, R);
      ctx.drawImage(tmp, -size / 2, -size / 2, size, size);
    }
    ctx.restore();
  }

  /** Cercle magique au sol (sous le coffre). */
  drawFloorCircle(ctx: CanvasRenderingContext2D, time: number): void {
    const r = this.r;
    const Z = 3.38;
    const c = this.circleColor;
    const glow = Math.min(2, this.circleGlow);
    if (glow < 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const ring = (radius: number, width: number, alpha: number) => {
      ctx.strokeStyle = `rgba(${c.r},${c.g},${c.b},${alpha})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const p = r.floorPoint(Math.cos(a) * radius, Z + Math.sin(a) * radius);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    };
    ring(1.05, 3, 0.35 * glow);
    ring(0.98, 1.2, 0.5 * glow);
    ring(0.72, 1.5, 0.25 * glow);
    // runes au sol
    ctx.font = '600 22px Cinzel, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
    const n = 24;
    const spin = time * 0.12 * (1 + glow);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + spin;
      const p = r.floorPoint(Math.cos(a) * 0.86, Z + Math.sin(a) * 0.86);
      const s = p.s / 300;
      ctx.globalAlpha = Math.min(1, 0.55 * glow * (0.7 + 0.3 * Math.sin(time * 3 + i)));
      ctx.fillStyle = `rgb(${c.r},${c.g},${c.b})`;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(s, s * 0.55);
      ctx.fillText(glyphs[i % glyphs.length], 0, 0);
      ctx.restore();
    }
    // lueur centrale
    ctx.globalAlpha = Math.min(1, glow * 0.6);
    const center = r.floorPoint(0, Z);
    const gg = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, 380);
    gg.addColorStop(0, `rgba(${c.r},${c.g},${c.b},0.22)`);
    gg.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, 380, 150, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Calque de reflet masqué par la silhouette de l'icône (réutilisé).
const sweepCanvas = document.createElement('canvas');
sweepCanvas.width = sweepCanvas.height = 256;
function getSweepLayer(icon: HTMLCanvasElement, sweep: number, rarity: Rarity): HTMLCanvasElement {
  const g = sweepCanvas.getContext('2d')!;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, 256, 256);
  g.imageSmoothingEnabled = false;
  g.drawImage(icon, 0, 0, 256, 256);
  g.globalCompositeOperation = 'source-in';
  const x = sweep * 256;
  const grd = g.createLinearGradient(x - 60, 0, x + 60, 256);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.5, `rgba(255,255,255,${0.16 + rarity * 0.03})`);
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return sweepCanvas;
}
