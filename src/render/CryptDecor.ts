/**
 * CryptDecor — décor de crypte gothique de l'arène (Catacombes oubliées, P2.4 ; ART_DIRECTION §5).
 *
 * La salle WebGL (mur du fond et sol texturés, éclairés) reste le support ; ce module pose par-dessus,
 * en 2D et en perspective exacte (`Renderer.project`), l'architecture qui fait la crypte :
 *  - mur du fond : grande arche ogivale ouvrant sur un escalier qui descend dans le noir (derrière l'ennemi
 *    central : os clairs sur fond sombre, contraste maximal), piliers engagés, deux enfeus (niches ogivales)
 *    abritant chacun un sarcophage à gisant, pilastres portant les torches, ossuaire en niches aux bords ;
 *  - premier plan : deux colonnes fasciculées très sombres qui cadrent l'image (repoussoir) ;
 *  - au sol : ossements épars, brume basse qui dérive, rai de lune froid tombant sur le couloir central.
 * Le couloir de combat reste dégagé : rien n'est posé entre x = −2 m et x = +2 m devant le mur.
 *
 * Partie fixe pré-rendue une fois par taille d'écran (un seul `drawImage` par image) ; parties animées
 * (brume, rai de lune, lueur vacillante des torches) redessinées à chaque image, sans aléa (déterministes).
 * Lumière : torches chaudes sur les pilastres extérieurs (faces tournées vers elles éclairées), lune froide
 * venue du haut ; la pierre s'assombrit vers le haut et dans le lointain comme le mur WebGL.
 */
import type { Renderer } from './Renderer';

type P = { x: number; y: number };

/** Pierre : éclairée, moyenne, ombre, fond (déjà assombrie par la brume du lointain). */
const STONE = { hi: '#5e544a', mid: '#3b342e', lo: '#1d1916', deep: '#0b0908' };
const BONE = { hi: '#8d8270', mid: '#5f574b', lo: '#2b2620' };
const FLOOR = -1.7;
/** Imposte (naissance des arcs) de l'arcade du fond. */
const SPRING = -0.75;
/** Baies de l'arcade (centre et demi-ouverture, en mètres sur le mur du fond) : une par couloir d'ennemis. */
const BAYS = [
  { x: -1.87, w: 0.75 },
  { x: 0, w: 0.72 },
  { x: 1.87, w: 0.75 },
];
/** Torches de la crypte : sur les pilastres extérieurs de l'arcade. */
export const CRYPT_TORCH = { X: 2.82, Y: -0.2, Z: 7.38 };
const TORCH = CRYPT_TORCH;

/** Centre et rayon d'une arche ogivale (deux arcs) : demi-ouverture `w`, imposte `ys`, rayon `R` (> w). */
function archPts(w: number, ys: number, R: number, n = 16): P[] {
  const cx = R - w;
  const th1 = Math.acos(-cx / R);
  const left: P[] = [];
  for (let i = 0; i <= n; i++) {
    const th = Math.PI + (th1 - Math.PI) * (i / n);
    left.push({ x: cx + R * Math.cos(th), y: ys + R * Math.sin(th) });
  }
  const right = left
    .slice(0, -1)
    .reverse()
    .map((p) => ({ x: -p.x, y: p.y }));
  return [...left, ...right];
}

function poly(ctx: CanvasRenderingContext2D, pts: P[], close = true): void {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (close) ctx.closePath();
}

/** Contour complet d'une baie ogivale posée au sol (`floor` → imposte → arc → sol). */
function archOpening(ctx: CanvasRenderingContext2D, cxw: number, w: number, ys: number, R: number, floor: number): void {
  const a = archPts(w, ys, R).map((p) => ({ x: p.x + cxw, y: p.y }));
  poly(ctx, [{ x: cxw - w, y: floor }, ...a, { x: cxw + w, y: floor }]);
}

export class CryptDecor {
  private cache: HTMLCanvasElement | null = null;
  private key = '';
  private area = { x0: 0, y0: 0, w: 1, h: 1 };
  private puff: HTMLCanvasElement | null = null;

  constructor(private readonly r: Renderer) {}

  /** Repère « mur » à la profondeur Z : unités en mètres, Y vers le haut. */
  private wall(ctx: CanvasRenderingContext2D, Z: number): void {
    const { F, vy0 } = this.r.room;
    ctx.transform(F / Z, 0, 0, -F / Z, 0, vy0);
  }

  /** Arrière-plan : architecture (cache), rai de lune, brume, lueur des torches. À dessiner avant les acteurs. */
  drawBack(ctx: CanvasRenderingContext2D, time: number, flicker: readonly number[], lit: number): void {
    this.ensureCache();
    const c = this.cache!;
    const a = this.area;
    const m = ctx.getTransform();
    ctx.drawImage(c, a.x0, a.y0, a.w, a.h);
    ctx.setTransform(m);
    this.drawTorchWash(ctx, flicker, lit);
    // la suie absorbe la lueur : posée après elle, avant la flamme (dessinée par HallScene)
    ctx.save();
    this.wall(ctx, this.r.room.D);
    this.soot(ctx, -TORCH.X);
    this.soot(ctx, TORCH.X);
    ctx.restore();
    this.drawMoonShaft(ctx, time);
    this.drawFog(ctx, time);
    const dark = this.r.room.darkness;
    if (dark > 0.01) {
      ctx.fillStyle = `rgba(2,1,4,${Math.min(0.95, dark * 0.95)})`;
      ctx.fillRect(a.x0, a.y0, a.w, a.h);
    }
    ctx.setTransform(m);
  }

  // -------------------------------------------------------------------------
  // Partie fixe (pré-rendue)
  // -------------------------------------------------------------------------

  private ensureCache(): void {
    const r = this.r;
    const key = `${r.sceneCanvas.width}x${r.sceneCanvas.height}@${r.vScale.toFixed(4)}:${r.dpr}`;
    if (this.cache && key === this.key) return;
    this.key = key;
    // zone virtuelle visible + marge (secousses de caméra)
    const hw = r.cssW / (2 * r.vScale) + 60;
    const hh = r.cssH / (2 * r.vScale) + 60;
    const dens = Math.min(2, r.vScale * r.dpr);
    const c = this.cache ?? document.createElement('canvas');
    c.width = Math.ceil(hw * 2 * dens);
    c.height = Math.ceil(hh * 2 * dens);
    this.area = { x0: -hw, y0: -hh, w: hw * 2, h: hh * 2 };
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(dens, 0, 0, dens, hw * dens, hh * dens);
    this.paintStatic(g);
    this.cache = c;
  }

  private paintStatic(g: CanvasRenderingContext2D): void {
    const D = this.r.room.D;
    const base = g.getTransform();
    // ---- mur du fond (Z = D) ----
    g.setTransform(base);
    this.wall(g, D);
    this.ossuary(g, -1);
    this.ossuary(g, 1);
    for (const s of [-1, 1]) this.enfeu(g, s * 4.1, s);
    // arcade de la nef : trois baies ogivales, une derrière chaque couloir d'ennemis
    for (const b of BAYS) this.bay(g, b.x, b.w, b.x === 0);
    for (const s of [-1, 1]) {
      this.pier(g, s * 0.92, 0.4, s, false);
      this.pilaster(g, s * TORCH.X, 0.4, s);
    }
    // ---- sol : ossements épars au pied des enfeus ----
    g.setTransform(base);
    this.scatteredBones(g);
    g.setTransform(base);
  }

  /** Dégradé horizontal d'un volume vertical : face tournée vers la torche (côté `s`) éclairée. */
  private vGrad(g: CanvasRenderingContext2D, x0: number, x1: number, s: number, k = 1): CanvasGradient {
    const gr = g.createLinearGradient(s < 0 ? x0 : x1, 0, s < 0 ? x1 : x0, 0);
    gr.addColorStop(0, k >= 1 ? STONE.hi : STONE.mid);
    gr.addColorStop(0.35, STONE.mid);
    gr.addColorStop(1, STONE.lo);
    return gr;
  }

  /** Assombrissement vers le haut (la lumière vient du sol et des torches), comme le mur WebGL. */
  private topShade(g: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number): void {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(3,2,4,0.62)');
    g.fillStyle = gr;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
  }

  /** Suie de la torche : traînée noire qui monte et s'élargit au-dessus de la flamme (usure du lieu). */
  private soot(g: CanvasRenderingContext2D, x: number): void {
    g.save();
    g.translate(x, TORCH.Y + 0.42);
    g.scale(1, 3.2);
    const gr = g.createRadialGradient(0, -0.04, 0, 0, 0.04, 0.24);
    gr.addColorStop(0, 'rgba(5,3,3,0.85)');
    gr.addColorStop(0.5, 'rgba(6,4,4,0.5)');
    gr.addColorStop(1, 'rgba(6,4,4,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0.04, 0.24, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  /** Pilastre (colonne engagée) : socle, tore, fût cylindrique, joints d'assise. */
  private pilaster(g: CanvasRenderingContext2D, x: number, w: number, s: number): void {
    const top = 1.6;
    // socle
    g.fillStyle = STONE.lo;
    g.fillRect(x - w * 0.72, FLOOR, w * 1.44, 0.3);
    g.fillStyle = this.vGrad(g, x - w * 0.72, x + w * 0.72, s, 0);
    g.fillRect(x - w * 0.68, FLOOR, w * 1.36, 0.26);
    g.fillStyle = 'rgba(150,135,115,0.16)';
    g.fillRect(x - w * 0.68, FLOOR + 0.24, w * 1.36, 0.02);
    // tore
    g.beginPath();
    g.ellipse(x, FLOOR + 0.33, w * 0.62, 0.07, 0, 0, Math.PI * 2);
    g.fillStyle = this.vGrad(g, x - w * 0.62, x + w * 0.62, s);
    g.fill();
    // fût
    g.fillStyle = this.vGrad(g, x - w / 2, x + w / 2, s);
    g.fillRect(x - w / 2, FLOOR + 0.38, w, top - FLOOR);
    // joints d'assise
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 0.012;
    for (let y = FLOOR + 0.78; y < top; y += 0.42) {
      g.beginPath();
      g.moveTo(x - w / 2, y);
      g.quadraticCurveTo(x, y - 0.025, x + w / 2, y);
      g.stroke();
    }
    // arête vive éclairée, ombre propre du côté opposé
    g.fillStyle = 'rgba(190,170,140,0.14)';
    g.fillRect(s < 0 ? x - w / 2 : x + w / 2 - 0.035, FLOOR + 0.38, 0.035, top - FLOOR);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(s < 0 ? x + w / 2 : x - w / 2 - 0.06, FLOOR + 0.3, 0.06, top - FLOOR);
    this.topShade(g, x - w * 0.75, x + w * 0.75, -0.2, top);
  }

  /**
   * Baie ogivale de l'arcade, ouverte sur l'obscurité : escalier descendant (baie centrale) ou bas-côté
   * plongé dans le noir (baies latérales). Seule l'archivolte est dessinée ici ; les piliers à part.
   */
  private bay(g: CanvasRenderingContext2D, cx: number, w: number, stairs: boolean): void {
    const ys = SPRING;
    const R = w * 1.3;
    const t = 0.2;
    g.save();
    archOpening(g, cx, w, ys, R, FLOOR);
    g.clip();
    const dg = g.createLinearGradient(0, FLOOR, 0, 0.5);
    dg.addColorStop(0, '#0d0e13');
    dg.addColorStop(0.35, '#050508');
    dg.addColorStop(1, '#020203');
    g.fillStyle = dg;
    g.fillRect(cx - w, FLOOR, w * 2, 2.4);
    if (stairs) {
      for (let i = 0; i < 5; i++) {
        // nez de marche : de plus en plus étroit, sombre et haut (escalier qui descend, vu de face)
        const y = FLOOR + 0.05 + i * 0.12;
        const ww = w * (0.98 - i * 0.07);
        const a = 0.2 * (1 - i / 5);
        g.fillStyle = `rgba(120,128,150,${a})`;
        g.fillRect(cx - ww, y, ww * 2, 0.016);
        g.fillStyle = `rgba(0,0,0,${0.5 + i * 0.08})`;
        g.fillRect(cx - ww, y + 0.016, ww * 2, 0.1);
      }
    } else {
      // bas-côté : silhouette d'un pilier lointain à peine éclairé
      const px = cx + (cx > 0 ? 0.28 : -0.28);
      g.fillStyle = 'rgba(40,40,48,0.5)';
      g.fillRect(px - 0.09, FLOOR, 0.18, 2.4);
      g.fillStyle = 'rgba(110,118,140,0.12)';
      g.fillRect(px + (cx > 0 ? -0.09 : 0.07), FLOOR, 0.02, 2.4);
    }
    const fg = g.createRadialGradient(cx, FLOOR + 0.08, 0.04, cx, FLOOR + 0.08, w * 1.1);
    fg.addColorStop(0, 'rgba(95,110,140,0.15)');
    fg.addColorStop(1, 'rgba(95,110,140,0)');
    g.fillStyle = fg;
    g.fillRect(cx - w, FLOOR, w * 2, 1.2);
    g.restore();
    // archivolte : anneau de claveaux
    const inner = archPts(w, ys, R, 22).map((p) => ({ x: p.x + cx, y: p.y }));
    const outer = archPts(w + t, ys, R + t, 22).map((p) => ({ x: p.x + cx, y: p.y }));
    g.beginPath();
    outer.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    for (let i = inner.length - 1; i >= 0; i--) g.lineTo(inner[i].x, inner[i].y);
    g.closePath();
    const ag = g.createLinearGradient(cx - w - t, 0, cx + w + t, 0);
    ag.addColorStop(0, STONE.mid);
    ag.addColorStop(0.5, '#2c2723');
    ag.addColorStop(1, STONE.mid);
    g.fillStyle = ag;
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 0.013;
    g.stroke();
    const c0 = R - w;
    const th1 = Math.acos(-c0 / R);
    for (const sd of [-1, 1]) {
      for (let i = 1; i < 6; i++) {
        const th = Math.PI + (th1 - Math.PI) * (i / 6);
        g.beginPath();
        g.moveTo(cx + sd * (c0 + R * Math.cos(th)), ys + R * Math.sin(th));
        g.lineTo(cx + sd * (c0 + (R + t) * Math.cos(th)), ys + (R + t) * Math.sin(th));
        g.stroke();
      }
    }
    // clé de voûte
    const apex = inner[Math.floor(inner.length / 2)];
    g.beginPath();
    g.moveTo(cx - 0.09, apex.y - 0.02);
    g.lineTo(cx + 0.09, apex.y - 0.02);
    g.lineTo(cx + 0.12, apex.y + t + 0.06);
    g.lineTo(cx - 0.12, apex.y + t + 0.06);
    g.closePath();
    g.fillStyle = STONE.mid;
    g.fill();
    g.stroke();
    // intrados éclairé
    poly(g, inner, false);
    g.strokeStyle = 'rgba(175,160,140,0.2)';
    g.lineWidth = 0.018;
    g.stroke();
    if (stairs) this.cobweb(g, cx - w, ys + 0.04, 1);
    this.topShade(g, cx - w - t, cx + w + t, -0.3, 1.2);
  }

  /** Colonne de l'arcade : base, fût, chapiteau à crochets d'où naissent les arcs. */
  private pier(g: CanvasRenderingContext2D, x: number, w: number, s: number, full: boolean): void {
    const top = full ? 1.6 : SPRING;
    g.fillStyle = STONE.lo;
    g.fillRect(x - w * 0.62, FLOOR, w * 1.24, 0.24);
    g.fillStyle = 'rgba(150,135,115,0.16)';
    g.fillRect(x - w * 0.62, FLOOR + 0.22, w * 1.24, 0.02);
    g.beginPath();
    g.ellipse(x, FLOOR + 0.28, w * 0.55, 0.06, 0, 0, Math.PI * 2);
    g.fillStyle = this.vGrad(g, x - w * 0.55, x + w * 0.55, s);
    g.fill();
    // fût fasciculé : colonnette centrale et deux engagées
    for (const [dx, ww] of [
      [-w * 0.28, w * 0.42],
      [w * 0.28, w * 0.42],
      [0, w * 0.56],
    ] as const) {
      g.fillStyle = this.vGrad(g, x + dx - ww / 2, x + dx + ww / 2, s);
      g.fillRect(x + dx - ww / 2, FLOOR + 0.32, ww, top - FLOOR - 0.32);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(s < 0 ? x + dx + ww / 2 - 0.02 : x + dx - ww / 2, FLOOR + 0.32, 0.02, top - FLOOR - 0.32);
    }
    // chapiteau : corbeille évasée et tailloir
    g.beginPath();
    g.moveTo(x - w * 0.5, top - 0.2);
    g.quadraticCurveTo(x - w * 0.55, top - 0.04, x - w * 0.78, top);
    g.lineTo(x + w * 0.78, top);
    g.quadraticCurveTo(x + w * 0.55, top - 0.04, x + w * 0.5, top - 0.2);
    g.closePath();
    g.fillStyle = this.vGrad(g, x - w * 0.78, x + w * 0.78, s);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 0.012;
    g.stroke();
    g.fillStyle = STONE.lo;
    g.fillRect(x - w * 0.82, top, w * 1.64, 0.07);
    g.fillStyle = 'rgba(175,155,130,0.22)';
    g.fillRect(x - w * 0.82, top + 0.055, w * 1.64, 0.015);
    // crochets (feuillages stylisés) sous le tailloir
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (const dx of [-0.3, 0, 0.3]) {
      g.beginPath();
      g.arc(x + dx * w, top - 0.07, 0.035, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** Enfeu : niche ogivale peu profonde abritant un sarcophage à gisant. */
  private enfeu(g: CanvasRenderingContext2D, x: number, s: number): void {
    const w = 0.72;
    const ys = -1.0;
    const R = 0.95;
    const t = 0.15;
    // fond de niche
    g.save();
    archOpening(g, x, w, ys, R, FLOOR);
    g.clip();
    const ng = g.createLinearGradient(0, FLOOR, 0, 0.3);
    ng.addColorStop(0, '#16130f');
    ng.addColorStop(1, '#070606');
    g.fillStyle = ng;
    g.fillRect(x - w, FLOOR, w * 2, 2.2);
    // ombre de l'arc sur le fond de niche
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(s < 0 ? x + w - 0.16 : x - w, FLOOR, 0.16, 2.2);
    g.restore();
    // encadrement mouluré
    const inner = archPts(w, ys, R, 20).map((p) => ({ x: p.x + x, y: p.y }));
    const outer = archPts(w + t, ys, R + t, 20).map((p) => ({ x: p.x + x, y: p.y }));
    g.beginPath();
    g.moveTo(x - w - t, FLOOR);
    outer.forEach((p) => g.lineTo(p.x, p.y));
    g.lineTo(x + w + t, FLOOR);
    g.lineTo(x + w, FLOOR);
    for (let i = inner.length - 1; i >= 0; i--) g.lineTo(inner[i].x, inner[i].y);
    g.lineTo(x - w, FLOOR);
    g.closePath();
    g.fillStyle = this.vGrad(g, x - w - t, x + w + t, s, 0);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 0.012;
    g.stroke();
    poly(g, inner, false);
    g.strokeStyle = 'rgba(170,150,125,0.16)';
    g.lineWidth = 0.018;
    g.stroke();
    this.sarcophagus(g, x, s);
    this.cobweb(g, x + s * w, ys + 0.1, -s);
    this.topShade(g, x - w - t, x + w + t, -0.4, 0.6);
  }

  /** Sarcophage vu de face : cuve à arcatures, couvercle débordant, gisant mains jointes. */
  private sarcophagus(g: CanvasRenderingContext2D, x: number, s: number): void {
    const hw = 0.58;
    const y1 = FLOOR + 0.56;
    // cuve
    g.fillStyle = this.vGrad(g, x - hw, x + hw, s, 0);
    g.fillRect(x - hw, FLOOR, hw * 2, y1 - FLOOR);
    // arcatures aveugles sur la face
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 0.014;
    for (let i = 0; i < 3; i++) {
      const cx = x - hw + 0.193 + i * 0.387;
      g.beginPath();
      g.moveTo(cx - 0.12, FLOOR + 0.08);
      g.lineTo(cx - 0.12, FLOOR + 0.36);
      g.quadraticCurveTo(cx - 0.11, FLOOR + 0.5, cx, FLOOR + 0.53);
      g.quadraticCurveTo(cx + 0.11, FLOOR + 0.5, cx + 0.12, FLOOR + 0.36);
      g.lineTo(cx + 0.12, FLOOR + 0.08);
      g.stroke();
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fill();
    }
    // fissure et coin brisé
    g.beginPath();
    g.moveTo(x + s * 0.28, y1);
    g.lineTo(x + s * 0.33, y1 - 0.14);
    g.lineTo(x + s * 0.29, y1 - 0.24);
    g.lineTo(x + s * 0.36, y1 - 0.38);
    g.stroke();
    // couvercle
    g.fillStyle = STONE.lo;
    g.fillRect(x - hw - 0.06, y1, hw * 2 + 0.12, 0.1);
    g.fillStyle = 'rgba(175,155,130,0.28)';
    g.fillRect(x - hw - 0.06, y1 + 0.085, hw * 2 + 0.12, 0.018);
    // gisant : coussin, tête, buste, mains jointes, pieds sur un lion couché (silhouette)
    const yb = y1 + 0.1;
    const d = -s; // la tête est du côté du couloir
    const at = (u: number) => x + d * (hw - 0.12) - d * u * (hw * 2 - 0.24);
    g.beginPath();
    g.moveTo(at(0), yb);
    g.lineTo(at(0), yb + 0.07);
    g.quadraticCurveTo(at(0.02), yb + 0.2, at(0.1), yb + 0.19); // tête
    g.quadraticCurveTo(at(0.16), yb + 0.18, at(0.18), yb + 0.13); // cou
    g.quadraticCurveTo(at(0.3), yb + 0.17, at(0.42), yb + 0.21); // poitrine, mains jointes
    g.lineTo(at(0.45), yb + 0.27);
    g.lineTo(at(0.48), yb + 0.2);
    g.quadraticCurveTo(at(0.7), yb + 0.13, at(0.86), yb + 0.1); // jambes sous le drapé
    g.quadraticCurveTo(at(0.9), yb + 0.2, at(0.95), yb + 0.16); // pieds
    g.quadraticCurveTo(at(1), yb + 0.12, at(1), yb);
    g.closePath();
    const gg = g.createLinearGradient(0, yb, 0, yb + 0.27);
    gg.addColorStop(0, STONE.mid);
    gg.addColorStop(1, '#4d453d');
    g.fillStyle = gg;
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.stroke();
    // reflet de la lune sur le profil du gisant
    g.beginPath();
    g.moveTo(at(0.02), yb + 0.16);
    g.quadraticCurveTo(at(0.3), yb + 0.19, at(0.44), yb + 0.26);
    g.strokeStyle = 'rgba(150,160,185,0.2)';
    g.lineWidth = 0.014;
    g.stroke();
    // coussin
    g.beginPath();
    g.ellipse(at(0.04), yb + 0.05, 0.09, 0.05, 0, 0, Math.PI * 2);
    g.fillStyle = STONE.lo;
    g.fill();
  }

  /** Ossuaire : niches rectangulaires remplies de crânes et d'os longs empilés (aux bords de l'image). */
  private ossuary(g: CanvasRenderingContext2D, s: number): void {
    const xa = s * 5.12;
    const xb = s * 6.8;
    const x0 = Math.min(xa, xb);
    const x1 = Math.max(xa, xb);
    for (const [y0, y1] of [
      [-1.35, -0.78],
      [-0.55, 0.05],
    ]) {
      g.fillStyle = '#0a0908';
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
      // rangée d'os longs vus par le bout (épiphyses), puis crânes
      for (let x = x0 + 0.08; x < x1 - 0.04; x += 0.085) {
        const k = (0.55 + 0.45 * Math.abs(Math.sin(x * 37.1))) * 0.62;
        g.fillStyle = `rgba(${(95 * k) | 0},${(87 * k) | 0},${(74 * k) | 0},1)`;
        g.beginPath();
        g.ellipse(x, y0 + 0.07, 0.04, 0.035, 0, 0, Math.PI * 2);
        g.ellipse(x + 0.04, y0 + 0.15, 0.04, 0.035, 0, 0, Math.PI * 2);
        g.fill();
      }
      for (let x = x0 + 0.14; x < x1 - 0.1; x += 0.24) {
        const k = (0.6 + 0.4 * Math.abs(Math.sin(x * 13.7 + y0))) * 0.6;
        this.skull(g, x, y0 + 0.31, 0.105, k);
      }
      // linteau et ombre du haut de niche
      g.fillStyle = STONE.lo;
      g.fillRect(x0 - 0.05, y1, x1 - x0 + 0.1, 0.09);
      const sg = g.createLinearGradient(0, y1, 0, y1 - 0.25);
      sg.addColorStop(0, 'rgba(0,0,0,0.75)');
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sg;
      g.fillRect(x0, y1 - 0.25, x1 - x0, 0.25);
    }
    this.topShade(g, x0 - 0.1, x1 + 0.1, -0.6, 1.4);
    // pénombre vers le bord de l'image
    const eg = g.createLinearGradient(xa, 0, xb, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = eg;
    g.fillRect(x0, FLOOR, x1 - x0, 3.4);
  }

  /** Petit crâne d'ossuaire (repère Y vers le haut). */
  private skull(g: CanvasRenderingContext2D, x: number, y: number, r: number, k: number): void {
    const c = (h: string, f: number) => {
      const n = parseInt(h.slice(1), 16);
      return `rgb(${(((n >> 16) & 255) * f) | 0},${(((n >> 8) & 255) * f) | 0},${((n & 255) * f) | 0})`;
    };
    g.beginPath();
    g.ellipse(x, y + r * 0.15, r, r * 0.92, 0, 0, Math.PI * 2);
    g.fillStyle = c(BONE.mid, k);
    g.fill();
    g.beginPath();
    g.ellipse(x - r * 0.25, y + r * 0.5, r * 0.45, r * 0.3, -0.4, 0, Math.PI * 2);
    g.fillStyle = c(BONE.hi, k * 0.85);
    g.fill();
    g.fillRect(x - r * 0.5, y - r * 0.75, r, r * 0.4);
    g.fillStyle = c(BONE.lo, 0.6);
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.ellipse(x + sx * r * 0.38, y - r * 0.05, r * 0.26, r * 0.22, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.moveTo(x, y - r * 0.25);
    g.lineTo(x - r * 0.1, y - r * 0.45);
    g.lineTo(x + r * 0.1, y - r * 0.45);
    g.fill();
  }

  /** Toile d'araignée dans un angle (`s` : côté vers lequel elle s'ouvre). */
  private cobweb(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    g.strokeStyle = 'rgba(170,175,190,0.16)';
    g.lineWidth = 0.006;
    const L = 0.36;
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + s * Math.cos(a) * L, y + Math.sin(a) * L * 0.9);
      g.stroke();
    }
    for (let j = 1; j <= 3; j++) {
      const rr = (L * j) / 3.4;
      g.beginPath();
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * (Math.PI / 2);
        const px = x + s * Math.cos(a) * rr;
        const py = y + Math.sin(a) * rr * 0.9;
        if (i === 0) g.moveTo(px, py);
        else {
          const am = ((i - 0.5) / 4) * (Math.PI / 2);
          g.quadraticCurveTo(x + s * Math.cos(am) * rr * 0.8, y + Math.sin(am) * rr * 0.72, px, py);
        }
      }
      g.stroke();
    }
  }

  /** Ossements au sol, au pied des enfeus (hors des couloirs). */
  private scatteredBones(g: CanvasRenderingContext2D): void {
    const r = this.r;
    const bone = (X1: number, Z1: number, X2: number, Z2: number, w: number, k: number) => {
      const a = r.floorPoint(X1, Z1);
      const b = r.floorPoint(X2, Z2);
      const s = (a.s + b.s) / 2 / 100;
      g.lineCap = 'round';
      g.strokeStyle = `rgba(0,0,0,0.5)`;
      g.lineWidth = (w + 2) * s;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
      const col = `rgba(${(120 * k) | 0},${(110 * k) | 0},${(94 * k) | 0},1)`;
      g.strokeStyle = col;
      g.fillStyle = col;
      g.lineWidth = w * s;
      g.stroke();
      for (const p of [a, b]) {
        g.beginPath();
        g.arc(p.x, p.y, w * 0.85 * s, 0, Math.PI * 2);
        g.fill();
      }
    };
    const skullAt = (X: number, Z: number, k: number, tilt: number) => {
      const p = r.floorPoint(X, Z);
      g.save();
      g.translate(p.x, p.y);
      const sc = p.s / 100;
      g.scale(sc, -sc);
      g.rotate(tilt);
      // ombre de contact
      g.beginPath();
      g.ellipse(0, -1, 14, 3.5, 0, 0, Math.PI * 2);
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fill();
      this.skull(g, 0, 9, 10, k);
      g.restore();
    };
    // gauche : crâne couché sur le côté, fémur et côtes ; droite : fémur et tibia épars (pas de symétrie)
    bone(-4.55, 6.85, -3.95, 6.95, 3.8, 0.6);
    bone(-3.7, 6.55, -3.45, 6.62, 2.2, 0.45);
    bone(-3.55, 6.45, -3.35, 6.5, 2, 0.42);
    skullAt(-3.85, 6.6, 0.62, 0.5);
    bone(3.55, 6.7, 4.15, 6.55, 3.8, 0.55);
    bone(4.3, 6.85, 4.6, 6.45, 3.2, 0.48);
    bone(3.7, 6.95, 3.9, 7.0, 2, 0.42);
  }

  // -------------------------------------------------------------------------
  // Parties animées
  // -------------------------------------------------------------------------

  /** Lueur chaude des torches sur la pierre (le décor 2D masque l'éclairage WebGL du mur). */
  private drawTorchWash(ctx: CanvasRenderingContext2D, flicker: readonly number[], lit: number): void {
    if (lit < 0.02) return;
    const r = this.r;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1;
      const p = r.project(s * TORCH.X, TORCH.Y - 0.1, r.room.D - 0.05);
      const rad = 230 * (0.92 + 0.08 * (flicker[i] ?? 1));
      const gr = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, rad);
      const a = 0.16 * lit * (flicker[i] ?? 1);
      gr.addColorStop(0, `rgba(255,150,70,${a})`);
      gr.addColorStop(0.45, `rgba(200,95,40,${a * 0.35})`);
      gr.addColorStop(1, 'rgba(120,50,20,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
    }
    ctx.restore();
  }

  /** Rai de lune froid tombant d'un oculus invisible sur le couloir central, avec une lente respiration. */
  private drawMoonShaft(ctx: CanvasRenderingContext2D, time: number): void {
    const r = this.r;
    const land = r.floorPoint(0.1, 4.4);
    const topY = this.area.y0;
    const breathe = 0.85 + 0.15 * Math.sin(time * 0.7);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.moveTo(land.x - 330, topY);
    ctx.lineTo(land.x - 140, topY);
    ctx.lineTo(land.x + 150, land.y + 10);
    ctx.lineTo(land.x - 150, land.y + 10);
    ctx.closePath();
    const gr = ctx.createLinearGradient(0, topY, 0, land.y + 10);
    gr.addColorStop(0, `rgba(120,140,180,${0.12 * breathe})`);
    gr.addColorStop(0.7, `rgba(110,130,170,${0.07 * breathe})`);
    gr.addColorStop(1, 'rgba(110,130,170,0)');
    ctx.fillStyle = gr;
    ctx.fill();
    // flaque de lune au sol
    const pg = ctx.createRadialGradient(land.x, land.y, 5, land.x, land.y, 190);
    pg.addColorStop(0, `rgba(120,140,180,${0.1 * breathe})`);
    pg.addColorStop(1, 'rgba(120,140,180,0)');
    ctx.fillStyle = pg;
    ctx.save();
    ctx.translate(land.x, land.y);
    ctx.scale(1, 0.28);
    ctx.translate(-land.x, -land.y);
    ctx.fillRect(land.x - 190, land.y - 190, 380, 380);
    ctx.restore();
    ctx.restore();
  }

  private puffSprite(): HTMLCanvasElement {
    if (this.puff) return this.puff;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(150,158,178,1)');
    gr.addColorStop(0.5, 'rgba(150,158,178,0.45)');
    gr.addColorStop(1, 'rgba(150,158,178,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    this.puff = c;
    return c;
  }

  /** Brume basse : nappes qui dérivent lentement au ras du sol, plus denses au fond. */
  private drawFog(ctx: CanvasRenderingContext2D, time: number): void {
    const r = this.r;
    const spr = this.puffSprite();
    ctx.save();
    const layers = [
      { Z: 7.2, n: 10, a: 0.3, w: 3.4, h: 0.5, v: 0.05 },
      { Z: 6.2, n: 9, a: 0.18, w: 2.8, h: 0.38, v: -0.07 },
      { Z: 4.4, n: 6, a: 0.08, w: 2.4, h: 0.3, v: 0.09 },
    ];
    for (const L of layers) {
      const span = 14;
      for (let i = 0; i < L.n; i++) {
        let X = -7 + ((i * 14) / L.n + i * 0.37 + time * L.v) % span;
        if (X < -7) X += span;
        const p = r.project(X, FLOOR + 0.12 + Math.sin(time * 0.3 + i) * 0.03, L.Z);
        const w = L.w * p.s;
        const h = L.h * p.s;
        ctx.globalAlpha = L.a * (0.7 + 0.3 * Math.sin(time * 0.4 + i * 1.7));
        ctx.drawImage(spr, p.x - w / 2, p.y - h / 2, w, h);
      }
    }
    ctx.restore();
  }
}
