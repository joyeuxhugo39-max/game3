/**
 * Renderer — boucle d'animation, gestion de la résolution, caméra,
 * projection de la salle 3D vers l'espace virtuel et post-traitement.
 *
 * Espace « virtuel » : origine au centre de l'écran, y vers le bas ; une zone
 * de sécurité de 1000×900 unités est toujours visible.
 */
import { clamp, hexToRgb } from '../core/math';
import { Camera } from './Camera';
import { Compositor, Light, PostParams, RoomParams, Shockwave } from './Compositor';
import { paintFloor } from './FloorTexture';
import { ParticleSystem } from './ParticleSystem';

export type Quality = 'high' | 'medium' | 'low';

export interface WaveFx {
  x: number;
  y: number;
  t: number;
  duration: number;
  maxRadius: number;
  width: number;
  strength: number;
}

const SAFE_W = 1000;
const SAFE_H = 900;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image introuvable : ' + src));
    img.src = src;
  });
}

export class Renderer {
  readonly root: HTMLElement;
  readonly glCanvas: HTMLCanvasElement;
  readonly sceneCanvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  compositor: Compositor | null = null;
  quality: Quality = 'high';
  cssW = 1;
  cssH = 1;
  dpr = 1;
  /** Pixels CSS par unité virtuelle. */
  vScale = 1;
  readonly camera = new Camera();
  readonly particles = new ParticleSystem();
  lights: Light[] = [];
  waves: WaveFx[] = [];
  time = 0;
  /** Échelle de temps globale (ralentis). */
  timeScale = 1;
  private slowmo: { scale: number; t: number; dur: number } | null = null;
  room: RoomParams = {
    F: 1000,
    Hc: 1.7,
    vy0: -330,
    D: 7.5,
    ambient: [0.05, 0.06, 0.09],
    fog: [0.012, 0.012, 0.02],
    darkness: 0,
    voidAmount: 0,
    voidColor: [1.0, 0.12, 0.3],
    caustics: 0,
    mist: 0,
  };
  post: PostParams = {
    bloom: 0.9,
    bloomThreshold: 0.62,
    chroma: 0.0012,
    flash: [1, 1, 1, 0],
    hurt: 0,
    vignette: 0.85,
    saturation: 1.05,
    contrast: 1.06,
    exposure: 1.0,
    tint: [1, 1, 1],
    grain: 0.025,
  };
  /** Flash plein écran décroissant. */
  private flashFx = { r: 1, g: 1, b: 1, a: 0, decay: 4 };
  /** Liseré de coup reçu (0..1), s'éteint en temps réel. */
  private hurtFx = 0;
  /** Aberration chromatique transitoire. */
  chromaBoost = 0;
  /** Accessibilité : atténue les flashs plein écran. */
  reduceFlashes = false;
  private bg2d: HTMLCanvasElement | null = null;
  private materials: Partial<Record<'wallA' | 'wallN' | 'floorA' | 'floorN', HTMLImageElement | HTMLCanvasElement>> = {};
  private lastFrame = 0;
  private running = false;
  private updateCallbacks: ((dt: number, time: number) => void)[] = [];
  private renderCallbacks: ((dt: number, time: number) => void)[] = [];
  fps = 60;
  private fpsAcc = 0;
  private fpsFrames = 0;
  frameTimeMs = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    this.glCanvas = document.createElement('canvas');
    this.glCanvas.className = 'layer-gl';
    this.sceneCanvas = document.createElement('canvas');
    this.sceneCanvas.className = 'layer-scene';
    root.appendChild(this.glCanvas);
    root.appendChild(this.sceneCanvas);
    const ctx = this.sceneCanvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas2D indisponible');
    this.ctx = ctx;
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
  }

  setQuality(q: Quality): void {
    this.quality = q;
    if (q === 'low') {
      this.compositor = null;
    } else if (!this.compositor) {
      try {
        this.compositor = new Compositor(this.glCanvas);
        for (const [k, img] of Object.entries(this.materials)) {
          if (img) this.compositor.loadMaterial(k as 'wallA', img);
        }
      } catch (err) {
        console.warn('[Renderer] WebGL2 indisponible, repli Canvas2D', err);
        this.compositor = null;
        this.quality = 'low';
      }
    }
    this.particles.density = this.quality === 'low' ? 0.5 : this.quality === 'medium' ? 0.8 : 1;
    this.glCanvas.style.display = this.compositor ? 'block' : 'none';
    this.sceneCanvas.style.visibility = this.compositor ? 'hidden' : 'visible';
    this.resize();
  }

  async loadMaterials(base: string): Promise<void> {
    // Sol : dalles usées peintes au démarrage (FloorTexture, défaut A8) ; murs : texture photographique.
    try {
      const floor = paintFloor();
      this.materials.floorA = floor.albedo;
      this.materials.floorN = floor.normal;
      this.compositor?.loadMaterial('floorA', floor.albedo);
      this.compositor?.loadMaterial('floorN', floor.normal);
    } catch (err) {
      console.warn('[Renderer] sol procédural indisponible', err);
    }
    const entries: ['wallA' | 'wallN', string][] = [
      ['wallA', 'textures/wall_albedo.jpg'],
      ['wallN', 'textures/wall_normal.jpg'],
    ];
    await Promise.all(
      entries.map(async ([k, src]) => {
        try {
          const img = await loadImage(base + src);
          this.materials[k] = img;
          this.compositor?.loadMaterial(k, img);
        } catch (err) {
          console.warn(err);
        }
      }),
    );
    this.bg2d = null;
  }

  resize(): void {
    const w = Math.max(1, this.root.clientWidth);
    const h = Math.max(1, this.root.clientHeight);
    const maxDpr = this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.5 : 1;
    let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    // borne le nombre total de pixels (performances)
    const maxPixels = this.quality === 'high' ? 3_400_000 : 2_100_000;
    if (w * h * dpr * dpr > maxPixels) dpr = Math.sqrt(maxPixels / (w * h));
    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (this.sceneCanvas.width !== pw || this.sceneCanvas.height !== ph) {
      this.sceneCanvas.width = pw;
      this.sceneCanvas.height = ph;
    }
    this.compositor?.resize(pw, ph);
    this.vScale = Math.min(w / SAFE_W, h / SAFE_H);
    this.bg2d = null;
  }

  /** Projette un point de la salle (mètres) dans l'espace virtuel. */
  project(X: number, Y: number, Z: number): { x: number; y: number; s: number } {
    const r = this.room;
    return { x: (r.F * X) / Z, y: r.vy0 - (r.F * Y) / Z, s: r.F / Z };
  }

  /** Point du sol (profondeur Z) à l'abscisse X. */
  floorPoint(X: number, Z: number): { x: number; y: number; s: number } {
    return this.project(X, -this.room.Hc, Z);
  }

  /** Espace virtuel → pixels CSS écran (avec caméra). */
  toScreen(vx: number, vy: number): { x: number; y: number } {
    const cam = this.camera;
    const k = this.vScale * cam.zoom;
    const dx = vx - (cam.x + cam.shakeX);
    const dy = vy - (cam.y + cam.shakeY);
    const rot = cam.rotation + cam.shakeRot;
    const c = Math.cos(rot), s = Math.sin(rot);
    return { x: this.cssW / 2 + (dx * c - dy * s) * k, y: this.cssH / 2 + (dx * s + dy * c) * k };
  }

  /** Pixels CSS écran → espace virtuel. */
  toVirtual(px: number, py: number): { x: number; y: number } {
    const cam = this.camera;
    const k = this.vScale * cam.zoom;
    const dx = (px - this.cssW / 2) / k;
    const dy = (py - this.cssH / 2) / k;
    const rot = -(cam.rotation + cam.shakeRot);
    const c = Math.cos(rot), s = Math.sin(rot);
    return { x: dx * c - dy * s + cam.x + cam.shakeX, y: dx * s + dy * c + cam.y + cam.shakeY };
  }

  /** Matrice de transformation Canvas2D (virtuel → pixels du canvas). */
  baseMatrix(): DOMMatrix {
    const cam = this.camera;
    const k = this.vScale * cam.zoom * this.dpr;
    const rot = cam.rotation + cam.shakeRot;
    const m = new DOMMatrix();
    m.translateSelf((this.cssW * this.dpr) / 2, (this.cssH * this.dpr) / 2);
    m.scaleSelf(k, k);
    m.rotateSelf((rot * 180) / Math.PI);
    m.translateSelf(-(cam.x + cam.shakeX), -(cam.y + cam.shakeY));
    return m;
  }

  shockwave(vx: number, vy: number, maxRadius: number, strength = 1, duration = 0.9, width = 40): void {
    this.waves.push({ x: vx, y: vy, t: 0, duration, maxRadius, width, strength });
    if (this.waves.length > 4) this.waves.shift();
  }

  flash(color: string, amount: number, decay = 4): void {
    const c = hexToRgb(color);
    const a = this.reduceFlashes ? amount * 0.3 : amount;
    this.flashFx = { r: c.r / 255, g: c.g / 255, b: c.b / 255, a: Math.max(this.flashFx.a, a), decay };
  }

  slowMotion(scale: number, duration: number): void {
    this.slowmo = { scale, t: 0, dur: duration };
  }

  /**
   * Arrêt sur image d'un impact (hit-stop) : quasi-gel bref. N'écourte jamais un ralenti plus long déjà en cours
   * (parade parfaite, mise à mort).
   */
  hitStop(duration: number): void {
    if (this.slowmo && this.slowmo.dur - this.slowmo.t > duration) return;
    this.slowmo = { scale: 0.04, t: 0, dur: duration };
  }

  /** Coup reçu : liseré rouge aux bords de l'écran (le centre, où se lisent héros et télégraphes, reste intact). */
  hurtVignette(amount: number): void {
    const a = this.reduceFlashes ? amount * 0.5 : amount;
    this.hurtFx = Math.max(this.hurtFx, Math.min(1, a));
  }

  /** Mise à jour de la simulation (appelée à chaque pas). */
  onUpdate(cb: (dt: number, time: number) => void): void {
    this.updateCallbacks.push(cb);
  }

  /** Rendu (appelé une fois par image affichée). */
  onRender(cb: (dt: number, time: number) => void): void {
    this.renderCallbacks.push(cb);
  }

  /** Mode manuel (tests) : la boucle n'avance que via `step()`. */
  manual = false;

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const elapsed = Math.max(0, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.fpsAcc += elapsed;
      this.fpsFrames++;
      if (this.fpsAcc >= 0.5) {
        this.fps = this.fpsFrames / this.fpsAcc;
        this.fpsAcc = 0;
        this.fpsFrames = 0;
      }
      if (!this.manual) this.step(Math.min(0.05, elapsed));
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Avance la simulation et rend une image. */
  step(rawDt: number, render = true): void {
    const t0 = performance.now();
    let scale = this.timeScale;
    if (this.slowmo) {
      this.slowmo.t += rawDt;
      const p = this.slowmo.t / this.slowmo.dur;
      if (p >= 1) this.slowmo = null;
      else scale *= this.slowmo.scale + (1 - this.slowmo.scale) * Math.pow(p, 3);
    }
    const dt = rawDt * scale;
    this.time += dt;
    this.camera.update(rawDt);
    this.updateFx(dt, rawDt);
    for (const cb of this.updateCallbacks) {
      try {
        cb(dt, this.time);
      } catch (err) {
        console.error('[Renderer] erreur de mise à jour', err);
      }
    }
    if (render) {
      for (const cb of this.renderCallbacks) {
        try {
          cb(dt, this.time);
        } catch (err) {
          console.error('[Renderer] erreur de rendu', err);
        }
      }
    }
    this.frameTimeMs = this.frameTimeMs * 0.9 + (performance.now() - t0) * 0.1;
  }

  /** Tests : avance de `seconds` par pas fixes, sans rendu intermédiaire inutile. */
  advance(seconds: number, fixedDt = 1 / 60): void {
    let left = seconds;
    while (left > 1e-6) {
      const d = Math.min(fixedDt, left);
      left -= d;
      this.step(d, left <= 1e-6);
    }
  }

  /** Prépare le canvas de scène pour une nouvelle image. */
  beginScene(): CanvasRenderingContext2D {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, this.sceneCanvas.width, this.sceneCanvas.height);
    if (!this.compositor) this.drawRoom2D(ctx);
    ctx.setTransform(this.baseMatrix());
    return ctx;
  }

  /** Termine l'image : composite WebGL (salle + scène + post-FX). */
  private timers: { t: number; fn: () => void }[] = [];

  /** Exécute `fn` après `delay` secondes de temps de jeu (respecte ralentis et pas manuels). */
  after(delay: number, fn: () => void): void {
    this.timers.push({ t: delay, fn });
  }

  /** Fait évoluer les effets plein écran (ondes, flash, aberration). */
  private updateFx(dt: number, rawDt: number): void {
    if (this.timers.length) {
      const due: (() => void)[] = [];
      this.timers = this.timers.filter((tm) => {
        tm.t -= dt;
        if (tm.t <= 0) {
          due.push(tm.fn);
          return false;
        }
        return true;
      });
      for (const fn of due) fn();
    }
    for (const w of this.waves) w.t += dt;
    this.waves = this.waves.filter((w) => w.t < w.duration);
    // le flash s'éteint en temps réel (indépendant du ralenti) : un éclair, pas un voile
    this.flashFx.a = Math.max(0, this.flashFx.a - rawDt * this.flashFx.decay * Math.max(0.25, this.flashFx.a));
    this.hurtFx = Math.max(0, this.hurtFx - rawDt * 1.8);
    this.chromaBoost = Math.max(0, this.chromaBoost - dt * 0.02);
  }

  endScene(): void {
    if (!this.compositor) {
      // repli : flash et ondes dessinés en 2D
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.flashFx.a > 0.01) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(${this.flashFx.r * 255},${this.flashFx.g * 255},${this.flashFx.b * 255},${Math.min(1, this.flashFx.a)})`;
        ctx.fillRect(0, 0, this.sceneCanvas.width, this.sceneCanvas.height);
        ctx.globalCompositeOperation = 'source-over';
      }
      if (this.hurtFx > 0.01) {
        const W = this.sceneCanvas.width;
        const H = this.sceneCanvas.height;
        const R = Math.hypot(W, H) / 2;
        const g = ctx.createRadialGradient(W / 2, H / 2, R * 0.42, W / 2, H / 2, R);
        g.addColorStop(0, 'rgba(92,0,5,0)');
        g.addColorStop(1, `rgba(92,0,5,${0.85 * this.hurtFx})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      if (this.room.darkness > 0.01) {
        ctx.fillStyle = `rgba(0,0,0,${this.room.darkness * 0.85})`;
        ctx.fillRect(0, 0, this.sceneCanvas.width, this.sceneCanvas.height);
      }
      return;
    }
    const cam = this.camera;
    const waves: Shockwave[] = this.waves.map((w) => {
      const p = w.t / w.duration;
      const sc = this.toScreen(w.x, w.y);
      const ease = 1 - Math.pow(1 - p, 2.2);
      return {
        x: sc.x,
        y: sc.y,
        radius: ease * w.maxRadius * this.vScale * cam.zoom,
        width: w.width * this.vScale * cam.zoom * (1 + p),
        strength: w.strength * Math.pow(1 - p, 1.5) * 0.9,
      };
    });
    const post: PostParams = {
      ...this.post,
      chroma: this.post.chroma + this.chromaBoost,
      flash: [this.flashFx.r, this.flashFx.g, this.flashFx.b, Math.min(1, this.flashFx.a)],
      hurt: this.hurtFx,
    };
    this.compositor.render(
      this.sceneCanvas,
      {
        pxPerUnit: this.vScale * cam.zoom * this.dpr,
        rotation: cam.rotation + cam.shakeRot,
        camX: cam.x + cam.shakeX,
        camY: cam.y + cam.shakeY,
      },
      this.room,
      this.lights,
      waves,
      post,
      this.time,
      this.dpr,
      this.quality === 'high',
    );
  }

  /** Repli Canvas2D : salle pré-rendue + halos des lumières. */
  private drawRoom2D(ctx: CanvasRenderingContext2D): void {
    if (!this.bg2d) this.bg2d = this.prerenderRoom2D();
    ctx.drawImage(this.bg2d, 0, 0);
    ctx.setTransform(this.baseMatrix());
    ctx.globalCompositeOperation = 'lighter';
    for (const l of this.lights) {
      const p = this.project(l.x, l.y, l.z);
      const r = l.radius * p.s * 1.6;
      const a = clamp(l.intensity * 0.12, 0, 0.6) * (1 - this.room.darkness);
      if (a < 0.01) continue;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, `rgba(${l.r * 255},${l.g * 255},${l.b * 255},${a})`);
      g.addColorStop(1, `rgba(${l.r * 255},${l.g * 255},${l.b * 255},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private prerenderRoom2D(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = this.sceneCanvas.width;
    c.height = this.sceneCanvas.height;
    const g = c.getContext('2d')!;
    g.fillStyle = '#07070a';
    g.fillRect(0, 0, c.width, c.height);
    const m = this.baseMatrix();
    g.setTransform(m);
    const r = this.room;
    const junction = r.vy0 + (r.F * r.Hc) / r.D;
    const left = -2000, right = 2000;
    const wall = this.materials.wallA;
    const floor = this.materials.floorA;
    if (wall) {
      const pat = g.createPattern(wall, 'repeat');
      if (pat) {
        // le mur se répète tous les 1/0,36 m, vu à la profondeur D
        const scale = ((1 / 0.36) * (r.F / r.D)) / 1024;
        pat.setTransform(new DOMMatrix().scaleSelf(scale, scale));
        g.fillStyle = pat;
        g.globalAlpha = 0.55;
        g.fillRect(left, -1500, right - left, junction + 1500);
        g.globalAlpha = 1;
      }
    }
    if (floor) {
      // Sol : la perspective d'un plan n'est pas affine. Une transformation affine locale par case (bande × colonne),
      // tangente à la vraie projection au centre de la case, comme le shader (u = X · 0,42 · 1024, v = Z · 0,42 · 1024) :
      // les joints des grandes dalles filent vers le point de fuite sans marches d'escalier d'une bande à l'autre.
      // Cases opaques dans un calque (aucune couture de transparence), atténuées en profondeur en une seule passe.
      const layer = document.createElement('canvas');
      layer.width = c.width;
      layer.height = c.height;
      const fg = layer.getContext('2d')!;
      fg.setTransform(m);
      const pat = fg.createPattern(floor, 'repeat');
      if (pat) {
        const tex = 0.42 * 1024;
        const strips = 90;
        const cols = 32;
        const bottom = 1200;
        for (let i = 0; i < strips; i++) {
          const y0 = junction + ((bottom - junction) * i) / strips;
          const y1 = junction + ((bottom - junction) * (i + 1)) / strips;
          const yc = (y0 + y1) / 2;
          const z = (r.F * r.Hc) / Math.max(1, yc - r.vy0);
          const sx = r.F / (z * tex);
          const sy = (r.F * r.Hc) / (z * z * tex);
          const vc = z * tex;
          for (let j = 0; j < cols; j++) {
            const x0 = left + ((right - left) * j) / cols;
            const x1 = left + ((right - left) * (j + 1)) / cols;
            const xc = (x0 + x1) / 2;
            const uc = ((xc * z) / r.F) * tex;
            // ∂x/∂v = −x / (z · tex) : le cisaillement qui fait converger les joints
            const k = -xc / (z * tex);
            pat.setTransform(new DOMMatrix([sx, 0, k, -sy, xc - sx * uc - k * vc, yc + sy * vc]));
            fg.fillStyle = pat;
            fg.fillRect(x0 - 0.5, y0 - 0.5, x1 - x0 + 1, y1 - y0 + 1);
          }
        }
        fg.globalCompositeOperation = 'destination-in';
        const fade = fg.createLinearGradient(0, junction, 0, bottom);
        for (let i = 0; i <= 16; i++) {
          const y = junction + ((bottom - junction) * i) / 16;
          const z = (r.F * r.Hc) / Math.max(1, y - r.vy0);
          fade.addColorStop(i / 16, `rgba(0,0,0,${0.5 * Math.min(1, 3 / z)})`);
        }
        fg.fillStyle = fade;
        fg.fillRect(left, junction - 1, right - left, bottom - junction + 1);
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(layer, 0, 0);
        g.restore();
      }
    }
    const vg = g.createLinearGradient(0, -900, 0, 900);
    vg.addColorStop(0, 'rgba(0,0,0,0.85)');
    vg.addColorStop(0.45, 'rgba(0,0,0,0.25)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg;
    g.fillRect(left, -1500, right - left, 3000);
    return c;
  }
}
