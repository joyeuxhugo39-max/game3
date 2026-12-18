/**
 * Carrousel des coffres à trois socles (lot 1.2, croquis du propriétaire) : au centre, le coffre choisi, grand ;
 * à gauche la rareté inférieure, à droite la supérieure, plus petits, en retrait, plus sombres. Au bout de la
 * rangée, un socle nu. Un clic sur un voisin (ou ←/→) fait tourner la rangée en arc, sans bloquer le jeu.
 * Sous chaque voisin, le nombre de coffres disponibles (police de Marée Morte) ; à 0, il est grisé.
 *
 * Pixels nets : chaque taille intermédiaire a son coffre et son socle dessinés à leur taille, à un pas de 0,05.
 */
import type { ChestId } from '../../config/gameConfig';
import { CHEST_STYLES, defaultPose } from '../ChestRenderer';
import { textCanvas } from '../mm/client/render/font.js';
import { PixelChest } from './PixelChest';
import { PixelPedestal } from './PixelPedestal';

export interface CarouselSlot {
  id: ChestId;
  /** Coffres disponibles (null = gratuit, sans limite). */
  count: number | null;
  /** Aperçu d'un coffre pas encore débloqué (U18) : sombre, cadenassé, ne tourne pas au clic. */
  locked?: boolean;
}

export interface CarouselTrio {
  l: CarouselSlot | null;
  c: CarouselSlot;
  r: CarouselSlot | null;
}

/** Durée de la rotation (ms) : 250–400 ms (plan du lot 1). */
export const CAROUSEL_MS = 320;
const SIDE_X = 370;
const SIDE_RISE = 44;
const SIDE_K = 0.6;
const OFF_X = 640;

const outCubic = (t: number) => 1 - (1 - t) ** 3;

interface Entry {
  slot: CarouselSlot | null;
  s: number;
}

export class ChestCarousel {
  private chests = new Map<number, PixelChest>();
  private pedestals = new Map<number, PixelPedestal>();
  private pose = defaultPose();
  private t = 1;
  private dir = 0;
  private prev: CarouselTrio | null = null;
  /** Voisin survolé (-1 gauche, 1 droite, 0 aucun). */
  hover: -1 | 0 | 1 = 0;
  /** Visibilité des voisins (0..1) : ils s'effacent pendant une ouverture. */
  sideVis = 1;
  /** Dernière disposition dessinée (pour le survol et les clics). */
  private last: CarouselTrio | null = null;
  private centerY = 170;
  private vpp = 5;

  get animating(): boolean {
    return this.t < 1;
  }

  /** Lance la rotation : `dir` = 1 si le voisin de droite devient le centre ; `prev` = disposition d'avant. */
  start(dir: 1 | -1, prev: CarouselTrio): void {
    this.dir = dir;
    this.prev = prev;
    this.t = 0;
  }

  update(dt: number): void {
    if (this.t < 1) this.t = Math.min(1, this.t + (dt * 1000) / CAROUSEL_MS);
  }

  /** Position d'un emplacement continu `s` (0 centre, ±1 voisins, ±2 hors champ) en unités virtuelles. */
  place(s: number): { x: number; y: number; k: number; dark: number; alpha: number } {
    const a = Math.min(1, Math.abs(s));
    const sign = Math.sign(s);
    const x = Math.abs(s) <= 1 ? (SIDE_X * Math.sin(s * 0.9)) / Math.sin(0.9) : sign * (SIDE_X + (Math.abs(s) - 1) * (OFF_X - SIDE_X));
    // en arc : les voisins sont en retrait (plus haut à l'écran)
    const y = this.centerY - SIDE_RISE * Math.sin((a * Math.PI) / 2);
    const k = 1 - (1 - SIDE_K) * a;
    return { x, y, k, dark: 0.5 * a, alpha: Math.abs(s) <= 1 ? 1 : Math.max(0, 2 - Math.abs(s)) };
  }

  private chestAt(k: number): PixelChest {
    const q = Math.round(k * 20);
    let c = this.chests.get(q);
    if (!c) this.chests.set(q, (c = new PixelChest(q / 20)));
    return c;
  }

  private pedestalAt(k: number): PixelPedestal {
    const q = Math.round(k * 20);
    let p = this.pedestals.get(q);
    if (!p) this.pedestals.set(q, (p = new PixelPedestal(q / 20)));
    return p;
  }

  private entries(cur: CarouselTrio): Entry[] {
    if (!this.animating || !this.prev) {
      return [
        { slot: cur.l, s: -1 },
        { slot: cur.r, s: 1 },
        { slot: cur.c, s: 0 },
      ];
    }
    const e = outCubic(this.t);
    const P = this.prev;
    const mv = (slot: CarouselSlot | null, a: number, b: number): Entry => ({ slot, s: a + (b - a) * e });
    return this.dir > 0
      ? [mv(P.l, -1, -2), mv(cur.r, 2, 1), mv(cur.l, 0, -1), mv(cur.c, 1, 0)]
      : [mv(P.r, 1, 2), mv(cur.l, -2, -1), mv(cur.r, 0, 1), mv(cur.c, -1, 0)];
  }

  /**
   * Dessine les socles et les coffres voisins. Le coffre du centre est dessiné par le contrôleur d'animation,
   * sauf pendant la rotation (`centerDrawn` faux) ; le socle du centre est toujours dessiné ici.
   */
  draw(ctx: CanvasRenderingContext2D, cur: CarouselTrio, centerY: number, vpp: number, time: number, rune: { c: { r: number; g: number; b: number }; glow: number }): { centerDrawn: boolean } {
    this.centerY = centerY;
    this.vpp = vpp;
    this.last = cur;
    const list = this.entries(cur).sort((a, b) => Math.abs(b.s) - Math.abs(a.s));
    const anim = this.animating;
    for (const en of list) {
      const p = this.place(en.s);
      const center = Math.abs(en.s) < 0.01;
      if (!center && !anim) p.alpha *= this.sideVis;
      if (p.alpha <= 0.01) continue;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      const ped = this.pedestalAt(p.k);
      const glow = center ? rune.glow : 0.08;
      ped.draw(ctx, p.x, p.y, vpp, center ? rune.c : { r: 120, g: 110, b: 150 }, glow, p.dark * 1.3);
      if (en.slot && (!center || anim)) {
        const pc = this.chestAt(p.k);
        const dir = en.s < 0 ? -1 : 1;
        const hov = !anim && !center && this.hover === dir;
        const owned = en.slot.count === null || en.slot.count > 0;
        const locked = !!en.slot.locked;
        this.pose.dark = center ? 0 : locked ? Math.min(0.85, 0.55 + p.dark * 0.6) : p.dark * (hov ? 0.4 : 1);
        this.pose.gem = center ? 0.55 : 0.3;
        const cv = pc.render(CHEST_STYLES[en.slot.id], this.pose, time, hov, !owned);
        ctx.imageSmoothingEnabled = false;
        const x = Math.round(p.x / vpp - pc.ax) * vpp, y = Math.round(p.y / vpp - pc.ay) * vpp;
        ctx.drawImage(cv, x, y, pc.PW * vpp, pc.PH * vpp);
        if (locked && !center) {
          if (!anim) this.drawPadlock(ctx, p.x, p.y - (pc.ay * 0.45) * vpp, vpp, hov);
        } else if (!center && !anim && en.slot.count !== null) {
          const n = en.slot.count;
          const tc = textCanvas('x' + Math.min(999, n), n > 0 ? '#f2c14a' : '#8a8494', '#140c08', 1);
          const tx = Math.round(p.x / vpp - tc.width / 2) * vpp;
          const ty = Math.round(p.y / vpp + ped.footY + 2) * vpp;
          ctx.drawImage(tc, tx, ty, tc.width * vpp, tc.height * vpp);
        }
      }
      ctx.restore();
    }
    return { centerDrawn: !anim };
  }

  /** Cadenas en pixels (7 × 9) devant un coffre verrouillé ; plus clair au survol. */
  private drawPadlock(ctx: CanvasRenderingContext2D, cx: number, cy: number, vpp: number, hov: boolean): void {
    const ox = Math.round(cx / vpp) - 3, oy = Math.round(cy / vpp) - 4;
    const px = (x: number, y: number, w: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect((ox + x) * vpp, (oy + y) * vpp, w * vpp, h * vpp);
    };
    const metal = hov ? '#e8c060' : '#b08a3c', dark = '#3a2a14', hi = hov ? '#fff0b0' : '#d8b860';
    // anse
    px(1, 0, 5, 1, dark);
    px(1, 0, 1, 4, dark);
    px(5, 0, 1, 4, dark);
    px(2, 1, 3, 1, metal);
    px(2, 1, 1, 3, metal);
    px(4, 1, 1, 3, metal);
    // corps
    px(0, 4, 7, 5, dark);
    px(1, 4, 5, 4, metal);
    px(1, 4, 5, 1, hi);
    px(3, 5, 1, 2, dark);
  }

  /** Voisin sous le point virtuel (vx, vy) : -1, 1, ou 0. */
  hit(vx: number, vy: number): -1 | 0 | 1 {
    if (this.animating || !this.last || this.sideVis < 0.6) return 0;
    for (const dir of [-1, 1] as const) {
      const slot = dir < 0 ? this.last.l : this.last.r;
      if (!slot) continue;
      const p = this.place(dir);
      const pc = this.chestAt(p.k);
      const hw = (pc.geo.W / 2 + 4) * this.vpp;
      if (vx > p.x - hw && vx < p.x + hw && vy > p.y - (pc.ay - 2) * this.vpp && vy < p.y + 14 * this.vpp) return dir;
    }
    return 0;
  }

  /** Haut du coffre voisin (virtuel), pour poser une bulle d'aide au-dessus. */
  anchor(dir: -1 | 1): { x: number; y: number } {
    const p = this.place(dir);
    const pc = this.chestAt(p.k);
    return { x: p.x, y: p.y - (pc.ay - 4) * this.vpp };
  }
}
