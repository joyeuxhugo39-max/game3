/**
 * HallScene — la salle des coffres : torches, estrade, cercle runique,
 * poussière en suspension, lumières dynamiques et coffre.
 */
import { hexToRgb, RGB } from '../core/math';
import type { ArenaRenderer, ShadowCaster } from './ArenaRenderer';
import type { PixelArena } from './pixel/PixelArena';
import type { ChestAnimationController } from './ChestAnimationController';
import { CRYPT_TORCH, CryptDecor } from './CryptDecor';
import type { Light } from './Compositor';
import { PKind, PLayer } from './ParticleSystem';
import { CellarScene } from './pixel/CellarScene';
import type { HallProgress, HallSpot } from './pixel/CellarFolk';
import { ChestCarousel, type CarouselTrio } from './pixel/ChestCarousel';
import { PixelPedestal } from './pixel/PixelPedestal';
import type { Renderer } from './Renderer';
import { glowSprite } from './sprites';

export class HallScene {
  private flameT = 0;
  private moteT = 0;
  private flicker = [1, 1];
  private dais: HTMLCanvasElement | null = null;
  private envTint: RGB = hexToRgb('#1a2233');
  /** Mode arène : la salle sert de champ de bataille (pas d'estrade ni de coffre). */
  arena: ArenaRenderer | null = null;
  /** Combat en pixel art (lot 4.1) : la scène entière est dessinée par la vue de combat. */
  pixel: PixelArena | null = null;
  private arenaDark = 0;
  /** Décor de l'arène (Catacombes : crypte gothique) ; null = salle nue. */
  private decor: CryptDecor | null = null;
  /** Salle des coffres en pixel art : la cave de La Sirène Borgne (lot 1.1). */
  private cellar: CellarScene;
  private pedestal = new PixelPedestal(1);
  /** Carrousel des coffres à trois socles (lot 1.2). */
  readonly carousel = new ChestCarousel();
  /** Disposition courante du carrousel (fournie par le jeu) ; null = socle seul. */
  trio: (() => CarouselTrio) | null = null;
  /** Réglages de post-traitement de l'arène, rétablis en quittant la cave (la cave n'a ni grain ni aberration). */
  private readonly arenaPost: { chroma: number; grain: number };

  constructor(
    private readonly r: Renderer,
    readonly chest: ChestAnimationController,
  ) {
    this.cellar = new CellarScene(r);
    this.arenaPost = { chroma: r.post.chroma, grain: r.post.grain };
    this.pixelPost(true);
  }

  /** Pixel art net : pas d'aberration chromatique ni de grain dans la cave. */
  private pixelPost(on: boolean): void {
    this.r.post.chroma = on ? 0 : this.arenaPost.chroma;
    this.r.post.grain = on ? 0 : this.arenaPost.grain;
  }

  /** Torche murale : sur les pilastres de la crypte dans l'arène décorée, sinon celles de la salle des coffres. */
  private torchPos(side: number): { x: number; y: number; s: number } {
    if (this.arena && this.decor) return this.r.project(side * CRYPT_TORCH.X, CRYPT_TORCH.Y, CRYPT_TORCH.Z);
    return this.chest.torchPos(side);
  }

  setAmbient(hex: string): void {
    this.envTint = hexToRgb(hex);
  }

  /** Décor architectural de l'arène, selon la zone (seules les Catacombes en ont un pour l'instant). */
  setDecor(theme: 'crypt' | null): void {
    this.decor = theme === 'crypt' ? (this.decor ?? new CryptDecor(this.r)) : null;
  }

  /** Combat en pixel art : remplace la cave et l'ancienne arène ; null = retour à la cave. */
  /** Élément de la cave sous un point virtuel (lot 5). */
  hallSpotAt(vx: number, vy: number): HallSpot | null {
    return this.pixel || this.arena ? null : this.cellar.spotAt(vx, vy);
  }

  /** Ancre (virtuelle) d'un élément de la cave, pour sa bulle. */
  hallAnchor(spot: HallSpot): { x: number; y: number } | null {
    const a = spot.kind === 'npc' ? this.cellar.folk.bartTop : this.cellar.folk.anchor(spot);
    return a ? this.cellar.fromArt(a.x, a.y) : null;
  }

  set hallHover(s: HallSpot | null) {
    this.cellar.folk.hover = s;
  }

  setHallProgress(fn: () => HallProgress): void {
    this.cellar.progress = fn;
  }

  setPixelArena(a: PixelArena | null): void {
    this.pixel = a;
    this.arena = null;
    this.decor = null;
    this.pixelPost(true);
    this.r.room.darkness = 0;
    this.r.room.voidAmount = 0;
    this.r.particles.clear();
  }

  setArena(a: ArenaRenderer | null): void {
    this.arena = a;
    if (!a) this.decor = null;
    this.pixelPost(!a);
    this.arenaDark = 0;
    this.r.room.darkness = 0;
    this.r.room.voidAmount = 0;
    this.r.particles.clear();
  }

  update(dt: number, time: number): void {
    const r = this.r;
    const ch = this.chest;
    if (this.pixel) {
      this.pixel.update(dt);
      r.lights = [];
      r.room.ambient = [0, 0, 0];
      r.particles.update(dt);
      return;
    }
    if (this.arena) {
      this.arena.update(dt);
      const target = this.arena.view?.darken ? 0.6 : 0;
      this.arenaDark += (target - this.arenaDark) * Math.min(1, dt * 1.5);
      r.room.darkness = this.arenaDark;
      r.room.voidAmount = this.arenaDark * 0.5;
    } else {
      ch.update(dt);
      this.carousel.update(dt);
      // les voisins s'effacent pendant l'ouverture : toute l'attention sur le coffre du centre
      const sideTarget = ch.phase === 'idle' || ch.phase === 'arriving' || ch.phase === 'empty' ? 1 : 0;
      this.carousel.sideVis += (sideTarget - this.carousel.sideVis) * Math.min(1, dt * 6);
    }
    // flammes des torches
    this.flameT -= dt;
    const lit = ch.torchesLit;
    for (let i = 0; i < 2; i++) {
      const target = 0.85 + Math.sin(time * (9 + i * 3.1)) * 0.06 + Math.sin(time * (23 + i * 5)) * 0.05 + (Math.random() - 0.5) * 0.08;
      this.flicker[i] += (target - this.flicker[i]) * Math.min(1, dt * 20);
    }
    if (this.arena && lit > 0.5 && this.flameT <= 0) {
      this.flameT = 0.03;
      const tc = ch.torchColor;
      for (const side of [-1, 1]) {
        const tp = this.torchPos(side);
        const fy = tp.y - 16;
        r.particles.spawn({ x: tp.x + (Math.random() - 0.5) * 8, y: fy, vx: (Math.random() - 0.5) * 12, vy: -55 - Math.random() * 40, kind: PKind.Glow, color: tc, size: 22, sizeEnd: 3, life: 0.45 + Math.random() * 0.2, layer: PLayer.Back });
        if (Math.random() < 0.3) r.particles.spawn({ x: tp.x, y: fy - 8, vx: (Math.random() - 0.5) * 30, vy: -60 - Math.random() * 50, kind: PKind.Ember, color: '#ffb060', size: 4, sizeEnd: 1, life: 1 + Math.random(), layer: PLayer.Back });
        if (Math.random() < 0.15) r.particles.spawn({ x: tp.x, y: fy - 20, vx: (Math.random() - 0.5) * 10, vy: -30, kind: PKind.Smoke, color: '#1a1614', size: 10, sizeEnd: 30, life: 1.6, alpha: 0.3, layer: PLayer.Back });
      }
    }
    // poussière en suspension dans la lumière
    this.moteT -= dt;
    if (this.arena && this.moteT <= 0) {
      this.moteT = 0.12;
      r.particles.spawn({ x: (Math.random() - 0.5) * 1500, y: -300 + Math.random() * 600, vx: (Math.random() - 0.5) * 10, vy: -4 + Math.random() * 8, kind: PKind.Mote, color: '#c8b8a0', size: 3 + Math.random() * 3, sizeEnd: 2, life: 5 + Math.random() * 4, alpha: 0.35, layer: PLayer.Back });
    }
    r.particles.update(dt);
    this.updateLights(time);
  }

  private updateLights(time: number): void {
    const r = this.r;
    const ch = this.chest;
    const lights: Light[] = [];
    const casters: ShadowCaster[] = [];
    const tc = ch.torchColor;
    const lit = ch.torchesLit;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const crypt = !!(this.arena && this.decor);
      const lx = crypt ? side * CRYPT_TORCH.X : side * 4.2;
      const ly = crypt ? CRYPT_TORCH.Y + 0.25 : 0.3;
      lights.push({ x: lx, y: ly, z: 7.1, radius: 0.7, r: tc.r / 255, g: tc.g / 255, b: tc.b / 255, intensity: 8 * this.flicker[i] * lit });
      if (this.arena) casters.push({ X: lx, Y: ly, Z: crypt ? CRYPT_TORCH.Z : 7.1, i: this.flicker[i] * lit });
    }
    if (this.arena) this.arena.casters = casters;
    if (this.arena) {
      const key = 1 - r.room.darkness;
      lights.push({ x: 0, y: 3.4, z: 4.2, radius: 3.6, r: 0.6, g: 0.64, b: 0.8, intensity: 1.25 * key, spot: 0.86 });
      lights.push(...this.arena.lights());
      r.lights = lights.slice(0, 10);
      const t = this.envTint;
      const dark = r.room.darkness;
      r.room.ambient = [(t.r / 255) * 0.24 * (1 - dark), (t.g / 255) * 0.24 * (1 - dark), (t.b / 255) * 0.28 * (1 - dark)];
      return;
    }
    // lumière du coffre
    const gc = ch.pose.glowColor;
    const chestI = 0.18 * ch.pose.gem + ch.lightBoost;
    lights.push({ x: 0, y: -0.85, z: 3.25, radius: 1.5 + Math.min(2, ch.lightBoost * 0.5), r: gc.r / 255, g: gc.g / 255, b: gc.b / 255, intensity: chestI });
    // halo au-dessus (faisceau qui éclaire le mur)
    if (ch.lightBoost > 0.2) {
      lights.push({ x: 0, y: 0.6, z: 5.5, radius: 2.4, r: gc.r / 255, g: gc.g / 255, b: gc.b / 255, intensity: ch.lightBoost * 0.7 });
    }
    // cercle runique
    const cc = ch.circleColor;
    lights.push({ x: 0, y: -1.55, z: 3.4, radius: 1.1, r: cc.r / 255, g: cc.g / 255, b: cc.b / 255, intensity: ch.circleGlow * 0.6 });
    // lumière clé zénithale : un puits de lumière froide qui isole l'estrade
    const key = (1 - r.room.darkness) * ch.torchesLit;
    lights.push({ x: 0.15, y: 3.2, z: 3.5, radius: 3.2, r: 0.62, g: 0.66, b: 0.82, intensity: 1.6 * key, spot: 0.92 });
    r.lights = lights;
    const t = this.envTint;
    const dark = r.room.darkness;
    r.room.ambient = [(t.r / 255) * 0.2 * (1 - dark), (t.g / 255) * 0.2 * (1 - dark), (t.b / 255) * 0.24 * (1 - dark)];
    void time;
  }

  private daisCanvas(): HTMLCanvasElement {
    if (this.dais) return this.dais;
    // pré-rendu de la texture de l'estrade (pierre sombre)
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#34333a');
    grd.addColorStop(1, '#45434a');
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 1800; i++) {
      const v = Math.random();
      g.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${Math.random() * 0.05})`;
      g.fillRect(Math.random() * 512, Math.random() * 256, 2, 2);
    }
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      let x = Math.random() * 512, y = Math.random() * 256;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (Math.random() - 0.5) * 60;
        y += (Math.random() - 0.5) * 30;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    this.dais = c;
    return c;
  }

  private drawDais(ctx: CanvasRenderingContext2D): void {
    const r = this.r;
    const Z = 3.4;
    const R = 1.18;
    const H = 0.2;
    const ring = (rad: number, y: number) => {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        pts.push(r.project(Math.cos(a) * rad, y, Z + Math.sin(a) * rad));
      }
      return pts;
    };
    const floorY = -r.room.Hc;
    const top = ring(R, floorY + H);
    const bottom = ring(R + 0.03, floorY);
    const inner = ring(R * 0.9, floorY + H);
    const path = (pts: { x: number; y: number }[]) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
    };
    // ombre de contact sur le sol
    ctx.save();
    const c0 = r.project(0, floorY, Z);
    const sh = ctx.createRadialGradient(c0.x, c0.y, 10, c0.x, c0.y, 520);
    sh.addColorStop(0, 'rgba(0,0,0,0.55)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(c0.x, c0.y + 6, 520, 120, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // flanc (moitié avant)
    ctx.beginPath();
    for (let i = 48; i <= 96; i++) {
      const p = bottom[i];
      if (i === 48) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = 96; i >= 48; i--) ctx.lineTo(top[i].x, top[i].y);
    ctx.closePath();
    const sg = ctx.createLinearGradient(-460, 0, 460, 0);
    sg.addColorStop(0, '#040405');
    sg.addColorStop(0.3, '#16151a');
    sg.addColorStop(0.5, '#1c1b20');
    sg.addColorStop(0.72, '#101013');
    sg.addColorStop(1, '#040405');
    ctx.fillStyle = sg;
    ctx.fill();
    // blocs du flanc
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.5;
    for (let i = 51; i < 96; i += 6) {
      const a = top[i], b = bottom[i];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    const vs = ctx.createLinearGradient(0, top[72].y, 0, bottom[72].y);
    vs.addColorStop(0, 'rgba(0,0,0,0)');
    vs.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = vs;
    ctx.beginPath();
    for (let i = 48; i <= 96; i++) ctx.lineTo(bottom[i].x, bottom[i].y);
    for (let i = 96; i >= 48; i--) ctx.lineTo(top[i].x, top[i].y);
    ctx.closePath();
    ctx.fill();
    // dessus
    ctx.save();
    path(top);
    ctx.clip();
    const minY = Math.min(...top.map((p) => p.y));
    const maxY = Math.max(...top.map((p) => p.y));
    const minX = Math.min(...top.map((p) => p.x));
    const maxX = Math.max(...top.map((p) => p.x));
    ctx.drawImage(this.daisCanvas(), minX, minY, maxX - minX, maxY - minY);
    const cy = (minY + maxY) / 2;
    const lg = ctx.createRadialGradient(0, cy, 10, 0, cy, (maxX - minX) / 2);
    lg.addColorStop(0, 'rgba(170,180,215,0.14)');
    lg.addColorStop(0.55, 'rgba(110,120,150,0.04)');
    lg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = lg;
    ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
    // anneau intérieur gravé
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 3;
    path(inner);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(200,205,225,0.08)';
    ctx.lineWidth = 1;
    ctx.translate(0, 2);
    path(inner);
    ctx.stroke();
    ctx.restore();
    // arête avant éclairée
    ctx.strokeStyle = 'rgba(210,214,235,0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 50; i <= 94; i++) {
      const p = top[i];
      if (i === 50) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  /** Assombrit l'estrade (dessinée en 2D) avec l'environnement : extinction, Néant. */
  private shadeDais(ctx: CanvasRenderingContext2D): void {
    const r = this.r;
    const k = Math.min(0.93, r.room.darkness * 0.95 + r.room.voidAmount * 0.55);
    if (k < 0.01) return;
    const Z = 3.4;
    const R = 1.22;
    ctx.save();
    ctx.fillStyle = `rgba(2,1,4,${k})`;
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const top = r.project(Math.cos(a) * R, -r.room.Hc + 0.2, Z + Math.sin(a) * R);
      if (i === 0) ctx.moveTo(top.x, top.y);
      else ctx.lineTo(top.x, top.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI;
      const p = r.project(Math.cos(a) * R, -r.room.Hc, Z + Math.sin(a) * R * -1);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = 32; i >= 0; i--) {
      const a = (i / 32) * Math.PI;
      const p = r.project(Math.cos(a) * R, -r.room.Hc + 0.21, Z - Math.sin(a) * R);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawTorch(ctx: CanvasRenderingContext2D, side: number, time: number): void {
    const ch = this.chest;
    const tp = this.torchPos(side);
    const s = tp.s / 133;
    ctx.save();
    ctx.translate(tp.x, tp.y);
    ctx.scale(s, s);
    // applique murale
    ctx.fillStyle = '#121014';
    ctx.beginPath();
    ctx.moveTo(-10, 30);
    ctx.lineTo(10, 30);
    ctx.lineTo(6, 60);
    ctx.lineTo(-6, 60);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a2420';
    ctx.fillRect(-3, -2, 6, 40);
    ctx.fillStyle = '#3a3230';
    ctx.beginPath();
    ctx.moveTo(-14, -6);
    ctx.lineTo(14, -6);
    ctx.lineTo(9, 6);
    ctx.lineTo(-9, 6);
    ctx.closePath();
    ctx.fill();
    // flamme
    const lit = ch.torchesLit;
    if (lit > 0.05) {
      const c = ch.torchColor;
      ctx.globalCompositeOperation = 'lighter';
      const fl = this.flicker[side < 0 ? 0 : 1];
      ctx.globalAlpha = lit;
      const spr = glowSprite(c);
      ctx.drawImage(spr, -60 * fl, -90 * fl, 120 * fl, 120 * fl);
      ctx.globalAlpha = lit * 0.9;
      for (let i = 0; i < 3; i++) {
        const w = 14 - i * 4;
        const h = (34 - i * 8) * fl;
        const sway = Math.sin(time * 11 + i * 2 + side) * 3;
        const g = ctx.createRadialGradient(sway, -h * 0.45, 1, 0, -h * 0.3, h);
        g.addColorStop(0, i === 2 ? 'rgba(255,255,230,1)' : `rgba(${c.r},${Math.min(255, c.g + 60)},${c.b},0.9)`);
        g.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-w, -4);
        ctx.quadraticCurveTo(-w, -h * 0.6, sway, -h);
        ctx.quadraticCurveTo(w, -h * 0.6, w, -4);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  render(time: number): void {
    const r = this.r;
    const ctx = r.beginScene();
    const m = ctx.getTransform();
    if (this.pixel) {
      this.pixel.render(ctx, time);
      ctx.setTransform(m);
      return;
    }
    // arrière-plan : architecture de l'arène, puis torches
    if (this.arena && this.decor) {
      this.decor.drawBack(ctx, time, this.flicker, this.chest.torchesLit);
      ctx.setTransform(m);
    }
    if (this.arena) for (const side of [-1, 1]) this.drawTorch(ctx, side, time);
    else {
      const ch = this.chest;
      const gc = ch.pose.glowColor;
      this.cellar.draw(ctx, time, ch.torchesLit * (1 - r.room.darkness), ch.torchColor, { x: ch.baseX, y: ch.baseY - 60, i: 0.18 * ch.pose.gem + ch.lightBoost, c: gc });
      ctx.setTransform(m);
      ch.vpp = this.cellar.vpp;
    }
    r.particles.render(ctx, m, PLayer.Back, time);
    ctx.setTransform(m);
    if (this.arena) {
      this.arena.render(ctx, time);
      ctx.setTransform(m);
      r.particles.render(ctx, m, PLayer.Front, time);
      ctx.setTransform(m);
      return;
    }
    let centerDrawn = true;
    const trio = this.chest.pixel && this.trio ? this.trio() : null;
    if (trio) centerDrawn = this.carousel.draw(ctx, trio, this.chest.baseY, this.chest.vpp, time, { c: this.chest.circleColor, glow: this.chest.circleGlow }).centerDrawn;
    else if (this.chest.pixel) this.pedestal.draw(ctx, this.chest.baseX, this.chest.baseY, this.chest.vpp, this.chest.circleColor, this.chest.circleGlow);
    else {
      this.drawDais(ctx);
      this.shadeDais(ctx);
      this.chest.drawFloorCircle(ctx, time);
    }
    this.chest.drawBack(ctx, time);
    ctx.setTransform(m);
    if (centerDrawn) this.chest.drawChest(ctx, time);
    ctx.setTransform(m);
    this.chest.drawFront(ctx, time);
    ctx.setTransform(m);
    r.particles.render(ctx, m, PLayer.Front, time);
    ctx.setTransform(m);
  }
}
