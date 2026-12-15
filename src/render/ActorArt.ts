/**
 * ActorArt — silhouettes procédurales des combattants (Canvas 2D).
 *
 * Style : formes sombres découpées par une lumière de contre-jour, yeux et
 * magie lumineux (mode additif). Chaque fonction dessine l'acteur dans un
 * repère local : origine aux pieds, y vers le haut négatif, 100 unités ≈ 1 m.
 */
import { hexToRgb, RGB } from '../core/math';
import { glowSprite } from './sprites';

export interface ActorPose {
  t: number;
  /** Progression du télégraphe (0..1), 0 si aucun. */
  windup: number;
  /** Élan de l'attaque (1 → 0). */
  attack: number;
  /** Flash de coup reçu (1 → 0). */
  hurt: number;
  stun: boolean;
  /** Mort : 0 vivant → 1 disparu. */
  dead: number;
  /** Apparition : 0 → 1. */
  spawn: number;
  /** Canalisation en cours (runes). */
  channel: boolean;
  accent: string;
  tint: string;
  /** Phase du boss (0, 1, 2) : silhouette plus menaçante. */
  phase: number;
}

const rgbCache = new Map<string, RGB>();
function rgb(hex: string): RGB {
  let c = rgbCache.get(hex);
  if (!c) rgbCache.set(hex, (c = hexToRgb(hex)));
  return c;
}
const css = (c: RGB, a = 1, k = 1) => `rgba(${Math.min(255, c.r * k) | 0},${Math.min(255, c.g * k) | 0},${Math.min(255, c.b * k) | 0},${a})`;

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a = 1): void {
  if (a <= 0.01) return;
  const spr = glowSprite(rgb(color));
  const prev = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= Math.min(1, a);
  ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha /= Math.min(1, a) || 1;
  ctx.globalCompositeOperation = prev;
}

function bone(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number, color: string): void {
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = w + 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

/** Remplissage vertical : haut éclairé, bas dans l'ombre. */
function bodyFill(ctx: CanvasRenderingContext2D, top: number, bottom: number, c: RGB, lit = 1): CanvasGradient {
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, css(c, 1, 0.95 * lit));
  g.addColorStop(0.5, css(c, 1, 0.55 * lit));
  g.addColorStop(1, css(c, 1, 0.22 * lit));
  return g;
}

function rim(ctx: CanvasRenderingContext2D, color = 'rgba(255,226,190,0.32)', w = 1.4): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}

function eyes(ctx: CanvasRenderingContext2D, x: number, y: number, gap: number, size: number, color: string, intensity: number): void {
  ctx.fillStyle = '#fff';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(x + s * gap, y, size, size * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    glow(ctx, x + s * gap, y, size * 6, color, intensity);
  }
}


// Tampon hors écran : le flash de coup reçu ne teinte que la silhouette.
let buf: HTMLCanvasElement | null = null;
function paintFlashed(ctx: CanvasRenderingContext2D, box: [number, number, number, number], flash: string, draw: (g: CanvasRenderingContext2D) => void): void {
  const m = ctx.getTransform();
  const pts = [
    m.transformPoint({ x: box[0], y: box[1] }),
    m.transformPoint({ x: box[2], y: box[1] }),
    m.transformPoint({ x: box[0], y: box[3] }),
    m.transformPoint({ x: box[2], y: box[3] }),
  ];
  const minx = Math.floor(Math.min(...pts.map((q) => q.x)));
  const miny = Math.floor(Math.min(...pts.map((q) => q.y)));
  const w = Math.ceil(Math.max(...pts.map((q) => q.x))) - minx;
  const h = Math.ceil(Math.max(...pts.map((q) => q.y))) - miny;
  if (w <= 0 || h <= 0 || w > 4096 || h > 4096) {
    draw(ctx);
    return;
  }
  if (!buf) buf = document.createElement('canvas');
  if (buf.width < w) buf.width = w;
  if (buf.height < h) buf.height = h;
  const g = buf.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.globalAlpha = 1;
  g.setTransform(m.a, m.b, m.c, m.d, m.e - minx, m.f - miny);
  draw(g);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = flash;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(buf, 0, 0, w, h, minx, miny, w, h);
  ctx.restore();
}

// ===========================================================================
// ENNEMIS
// ===========================================================================

/** Squelette / goule / noyé : silhouette osseuse, lame rouillée. */
function skeleton(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const c = rgb(p.tint);
  const boneCol = css(c, 1, 0.85);
  const sway = Math.sin(p.t * 2.2) * 1.5;
  const lean = -p.windup * 6 + p.attack * 10;
  ctx.save();
  ctx.translate(0, 0);
  // jambes
  bone(ctx, -6, -44, -9 - sway * 0.3, -22, 4, boneCol);
  bone(ctx, -9 - sway * 0.3, -22, -11, 0, 3.5, boneCol);
  bone(ctx, 6, -44, 9, -22, 4, boneCol);
  bone(ctx, 9, -22, 11, 0, 3.5, boneCol);
  ctx.rotate((lean * Math.PI) / 180 / 4);
  // bassin
  ctx.fillStyle = css(c, 1, 0.6);
  ctx.beginPath();
  ctx.ellipse(0, -46, 10, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // colonne
  bone(ctx, 0, -46, sway * 0.4, -80, 3.5, boneCol);
  // cage thoracique
  for (let i = 0; i < 4; i++) {
    const y = -60 - i * 5.2;
    const w = 13 - Math.abs(i - 1.5) * 1.6;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.ellipse(sway * 0.3, y, w, 4.2, 0, Math.PI * 0.05, Math.PI * 0.95);
    ctx.stroke();
    ctx.strokeStyle = css(c, 1, 0.8 - i * 0.05);
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }
  // épaules
  bone(ctx, -15, -80, 15, -80, 3.6, boneCol);
  // bras gauche (pendant)
  bone(ctx, -15, -80, -19, -60, 3.2, boneCol);
  bone(ctx, -19, -60, -17, -43, 3, boneCol);
  // bras droit + lame (levée pendant le télégraphe)
  const raise = p.windup * 1.9 - p.attack * 1.2;
  const ax = 15 + Math.cos(-0.9 - raise) * 18;
  const ay = -80 + Math.sin(-0.9 - raise) * -18 * -1 + 18;
  bone(ctx, 15, -80, ax, ay, 3.2, boneCol);
  const ang = -Math.PI / 2 - raise * 0.9 + 0.5;
  const bx = ax + Math.cos(ang) * 40;
  const by = ay + Math.sin(ang) * 40;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  const blade = ctx.createLinearGradient(ax, ay, bx, by);
  blade.addColorStop(0, '#5a4a3c');
  blade.addColorStop(0.2, '#9a8f86');
  blade.addColorStop(1, '#d8d2ca');
  ctx.strokeStyle = blade;
  ctx.lineWidth = 3;
  ctx.stroke();
  if (p.windup > 0) glow(ctx, bx, by, 14 + p.windup * 16, p.accent, p.windup * 0.9);
  // crâne
  const hx = sway * 0.5;
  const hy = -92;
  ctx.fillStyle = bodyFill(ctx, hy - 11, hy + 10, c, 1.1);
  ctx.beginPath();
  ctx.ellipse(hx, hy, 9, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();
  rim(ctx);
  ctx.fillStyle = css(c, 1, 0.7);
  ctx.beginPath();
  ctx.roundRect(hx - 5.5, hy + 6, 11, 6, 2);
  ctx.fill();
  ctx.fillStyle = '#060406';
  ctx.beginPath();
  ctx.ellipse(hx - 3.8, hy - 1, 2.8, 3.2, 0, 0, Math.PI * 2);
  ctx.ellipse(hx + 3.8, hy - 1, 2.8, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  eyes(ctx, hx, hy - 1, 3.8, 1.2, p.accent, 0.55 + p.windup * 0.6);
  ctx.restore();
}

/** Archer : capuche, arc tendu pendant le télégraphe. */
function archer(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const c = rgb(p.tint);
  const sway = Math.sin(p.t * 2) * 1.2;
  // cape
  ctx.fillStyle = bodyFill(ctx, -100, 0, rgb('#2a2630'), 1);
  ctx.beginPath();
  ctx.moveTo(-12, -92);
  ctx.quadraticCurveTo(-26, -50, -22, -6 + sway);
  ctx.lineTo(-8, -14);
  ctx.lineTo(0, -4);
  ctx.lineTo(9, -12);
  ctx.lineTo(22, -6 - sway);
  ctx.quadraticCurveTo(26, -50, 12, -92);
  ctx.closePath();
  ctx.fill();
  rim(ctx, 'rgba(255,226,190,0.18)');
  // jambes osseuses visibles sous la cape
  bone(ctx, -5, -18, -8, 0, 3, css(c, 1, 0.7));
  bone(ctx, 5, -18, 8, 0, 3, css(c, 1, 0.7));
  // arc
  const draw = p.windup;
  const bowX = -20 - draw * 4;
  ctx.strokeStyle = '#3b2a1c';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(bowX + 6, -98);
  ctx.quadraticCurveTo(bowX - 10, -66, bowX + 6, -34);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(230,220,200,0.6)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(bowX + 6, -98);
  ctx.lineTo(bowX + 6 + draw * 16, -66);
  ctx.lineTo(bowX + 6, -34);
  ctx.stroke();
  if (draw > 0) {
    ctx.strokeStyle = '#cfc6b0';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(bowX + 6 + draw * 16, -66);
    ctx.lineTo(bowX - 14, -66);
    ctx.stroke();
    glow(ctx, bowX - 14, -66, 10 + draw * 12, p.accent, draw);
  }
  // capuche + visage
  ctx.fillStyle = bodyFill(ctx, -112, -80, rgb('#2e2934'), 1.1);
  ctx.beginPath();
  ctx.moveTo(-13, -84);
  ctx.quadraticCurveTo(-14, -108, 0, -114);
  ctx.quadraticCurveTo(14, -108, 13, -84);
  ctx.quadraticCurveTo(0, -78, -13, -84);
  ctx.fill();
  rim(ctx);
  ctx.fillStyle = '#050307';
  ctx.beginPath();
  ctx.ellipse(0, -93, 8, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  eyes(ctx, 0, -94, 3.4, 1.1, p.accent, 0.6 + p.windup * 0.5);
}

/** Brute : masse voûtée, épaules énormes, massue. */
function brute(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const c = rgb(p.tint);
  const breathe = Math.sin(p.t * 1.6) * 1.5;
  const lift = p.windup;
  // jambes
  ctx.fillStyle = css(c, 1, 0.3);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 8, -36);
    ctx.lineTo(s * 22, -30);
    ctx.lineTo(s * 20, 0);
    ctx.lineTo(s * 8, 0);
    ctx.closePath();
    ctx.fill();
  }
  // torse
  ctx.fillStyle = bodyFill(ctx, -96, -26, c, 0.9);
  ctx.beginPath();
  ctx.moveTo(-18, -30);
  ctx.bezierCurveTo(-40, -40, -46, -80 - breathe, -26, -92 - breathe);
  ctx.quadraticCurveTo(0, -100 - breathe, 26, -92 - breathe);
  ctx.bezierCurveTo(46, -80 - breathe, 40, -40, 18, -30);
  ctx.closePath();
  ctx.fill();
  rim(ctx, 'rgba(255,226,190,0.25)', 1.8);
  // plaques d'os / armure
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(0, -52 - i * 11, 20 - i * 2, 6, 0, 0.15, Math.PI - 0.15);
    ctx.stroke();
  }
  // tête (petite, enfoncée)
  ctx.fillStyle = css(c, 1, 0.55);
  ctx.beginPath();
  ctx.ellipse(0, -96 - breathe, 9, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  eyes(ctx, 0, -97 - breathe, 3.2, 1.3, p.accent, 0.7 + lift * 0.6);
  // bras + massue
  const ang = -0.3 - lift * 2.1 + p.attack * 2.6;
  for (const s of [-1, 1]) {
    const sx = s * 30;
    const sy = -84 - breathe;
    const isWeapon = s === 1;
    const a = isWeapon ? ang : 0.25;
    const ex = sx + Math.sin(a) * 30 * s;
    const ey = sy + Math.cos(a) * 30;
    ctx.strokeStyle = css(c, 1, 0.45);
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (isWeapon) {
      const mx = ex + Math.sin(a) * 34;
      const my = ey + Math.cos(a) * 34;
      ctx.strokeStyle = '#2a1e16';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.fillStyle = '#4a4440';
      ctx.beginPath();
      ctx.ellipse(mx, my, 11, 9, a, 0, Math.PI * 2);
      ctx.fill();
      rim(ctx, 'rgba(255,226,190,0.3)');
      if (lift > 0) glow(ctx, mx, my, 20 + lift * 26, p.accent, lift * 0.9);
    }
  }
}

/** Lanceur de sorts : robe en cloche, capuche, orbe. */
function caster(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const c = rgb(p.tint);
  const float = Math.sin(p.t * 1.8) * 2.5;
  const sway = Math.sin(p.t * 1.3) * 2;
  ctx.save();
  ctx.translate(0, -4 + float);
  // robe
  ctx.fillStyle = bodyFill(ctx, -100, 0, c, 1.4);
  ctx.beginPath();
  ctx.moveTo(-12, -82);
  ctx.bezierCurveTo(-20, -50, -28, -20, -26 + sway, 2);
  ctx.lineTo(-14, -3);
  ctx.lineTo(-4, 3);
  ctx.lineTo(6, -2);
  ctx.lineTo(16, 2);
  ctx.lineTo(26 - sway, 0);
  ctx.bezierCurveTo(28, -20, 20, -50, 12, -82);
  ctx.closePath();
  ctx.fill();
  rim(ctx, 'rgba(255,226,190,0.2)');
  // liseré runique
  ctx.strokeStyle = css(rgb(p.accent), 0.35);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2, -78);
  ctx.lineTo(-3, 0);
  ctx.stroke();
  // capuche pointue
  ctx.fillStyle = bodyFill(ctx, -118, -76, c, 1.6);
  ctx.beginPath();
  ctx.moveTo(-14, -78);
  ctx.quadraticCurveTo(-16, -104, 4, -124);
  ctx.quadraticCurveTo(14, -104, 14, -78);
  ctx.quadraticCurveTo(0, -72, -14, -78);
  ctx.fill();
  rim(ctx);
  ctx.fillStyle = '#040205';
  ctx.beginPath();
  ctx.ellipse(0, -88, 8, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  eyes(ctx, 0, -89, 3.3, 1.1, p.accent, 0.8 + p.windup * 0.4);
  // mains + orbe
  const power = Math.max(p.windup, p.channel ? 0.6 + Math.sin(p.t * 8) * 0.2 : 0);
  const ox = 0;
  const oy = -58 - power * 14;
  ctx.fillStyle = css(c, 1, 0.8);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(ox + s * (7 - power * 2), oy + 5, 3.5, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = css(rgb(p.accent), 0.9, 1.2);
  ctx.beginPath();
  ctx.arc(ox, oy, 3.5 + power * 4, 0, Math.PI * 2);
  ctx.fill();
  glow(ctx, ox, oy, 18 + power * 34, p.accent, 0.5 + power * 0.8);
  // runes de canalisation
  if (p.channel) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = css(rgb(p.accent), 0.55);
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const a = p.t * 1.6 + (i / 6) * Math.PI * 2;
      const rx = Math.cos(a) * 34;
      const ry = -40 + Math.sin(a) * 9;
      ctx.beginPath();
      ctx.moveTo(rx - 3, ry - 4);
      ctx.lineTo(rx + 3, ry);
      ctx.lineTo(rx - 2, ry + 4);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Ombre : volute de fumée, griffes, yeux fendus. */
function shade(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const c = rgb(p.tint);
  const t = p.t;
  ctx.save();
  ctx.translate(0, -10 + Math.sin(t * 2.4) * 3);
  // traînée
  const g = ctx.createLinearGradient(0, -110, 0, 10);
  g.addColorStop(0, css(c, 0.95, 1.6));
  g.addColorStop(0.6, css(c, 0.85, 1));
  g.addColorStop(1, css(c, 0, 1));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -112);
  for (let i = 0; i <= 12; i++) {
    const k = i / 12;
    const y = -112 + k * 120;
    const w = Math.sin(k * Math.PI * 0.9) * (24 - k * 10) + Math.sin(t * 3 + k * 9) * 3;
    ctx.lineTo(w, y);
  }
  for (let i = 12; i >= 0; i--) {
    const k = i / 12;
    const y = -112 + k * 120;
    const w = Math.sin(k * Math.PI * 0.9) * (24 - k * 10) + Math.sin(t * 3.4 + k * 7 + 1) * 3;
    ctx.lineTo(-w, y);
  }
  ctx.fill();
  // griffes
  const reach = p.windup * 8 - p.attack * 6;
  ctx.strokeStyle = css(c, 1, 2);
  ctx.lineWidth = 1.6;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(s * 20, -64);
      ctx.quadraticCurveTo(s * (32 + reach), -58 + k * 4, s * (30 + reach), -44 + k * 5);
      ctx.stroke();
    }
  }
  // yeux fendus
  ctx.fillStyle = '#fff';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 2, -92);
    ctx.lineTo(s * 10, -96);
    ctx.lineTo(s * 9, -93);
    ctx.closePath();
    ctx.fill();
    glow(ctx, s * 7, -94, 9, p.accent, 0.8 + p.windup * 0.5);
  }
  ctx.restore();
}

// ===========================================================================
// BOSS
// ===========================================================================

function warden(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const c = rgb(p.tint);
  const breathe = Math.sin(p.t * 1.4) * 1.2;
  const lift = p.windup;
  // cape en lambeaux
  ctx.fillStyle = bodyFill(ctx, -92, 0, rgb('#2b2320'), 1);
  ctx.beginPath();
  ctx.moveTo(-20, -84);
  ctx.lineTo(-34, -20);
  for (let i = 0; i <= 8; i++) ctx.lineTo(-34 + i * 8.5, -6 + (i % 2) * 8 + Math.sin(p.t * 2 + i) * 1.5);
  ctx.lineTo(20, -84);
  ctx.closePath();
  ctx.fill();
  // jambes (armure)
  for (const s of [-1, 1]) {
    ctx.fillStyle = bodyFill(ctx, -44, 0, rgb('#6b6660'), 1);
    ctx.beginPath();
    ctx.moveTo(s * 4, -44);
    ctx.lineTo(s * 14, -44);
    ctx.lineTo(s * 13, 0);
    ctx.lineTo(s * 5, 0);
    ctx.closePath();
    ctx.fill();
  }
  // cuirasse
  ctx.fillStyle = bodyFill(ctx, -86, -40, rgb('#7c766e'), 1.1);
  ctx.beginPath();
  ctx.moveTo(-18, -84 - breathe);
  ctx.lineTo(18, -84 - breathe);
  ctx.lineTo(14, -44);
  ctx.lineTo(-14, -44);
  ctx.closePath();
  ctx.fill();
  rim(ctx, 'rgba(255,230,200,0.35)');
  // côtes visibles à travers la cuirasse brisée
  ctx.strokeStyle = css(c, 0.8);
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(4, -70 + i * 6, 7, 2.5, 0, 0, Math.PI);
    ctx.stroke();
  }
  // épaulières
  for (const s of [-1, 1]) {
    ctx.fillStyle = bodyFill(ctx, -94, -76, rgb('#8a847c'), 1.2);
    ctx.beginPath();
    ctx.ellipse(s * 20, -84 - breathe, 11, 7, s * 0.3, 0, Math.PI * 2);
    ctx.fill();
    rim(ctx, 'rgba(255,230,200,0.4)');
  }
  // heaume à cornes
  ctx.fillStyle = bodyFill(ctx, -112, -88, rgb('#5d5852'), 1.2);
  ctx.beginPath();
  ctx.moveTo(-9, -88 - breathe);
  ctx.lineTo(-10, -104 - breathe);
  ctx.quadraticCurveTo(0, -112 - breathe, 10, -104 - breathe);
  ctx.lineTo(9, -88 - breathe);
  ctx.closePath();
  ctx.fill();
  rim(ctx);
  ctx.strokeStyle = '#d8d0bc';
  ctx.lineWidth = 3;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 9, -102 - breathe);
    ctx.quadraticCurveTo(s * 22, -108 - breathe, s * 20, -122 - breathe);
    ctx.stroke();
  }
  ctx.fillStyle = '#050304';
  ctx.fillRect(-7, -99 - breathe, 14, 3);
  eyes(ctx, 0, -97.5 - breathe, 3.5, 1, p.accent, 0.9 + lift * 0.6 + p.phase * 0.2);
  // espadon
  const a = -0.25 - lift * 1.7 + p.attack * 2.4;
  const hx = 18;
  const hy = -66;
  const tx = hx + Math.sin(a) * 78;
  const ty = hy - Math.cos(a) * 78;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  const bl = ctx.createLinearGradient(hx, hy, tx, ty);
  bl.addColorStop(0, '#6a5f55');
  bl.addColorStop(0.5, '#b8b4ae');
  bl.addColorStop(1, '#eeeae4');
  ctx.strokeStyle = bl;
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.strokeStyle = '#3a2c20';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - Math.cos(a) * 8, hy - Math.sin(a) * 8);
  ctx.lineTo(hx + Math.cos(a) * 8, hy + Math.sin(a) * 8);
  ctx.stroke();
  if (lift > 0) glow(ctx, tx, ty, 24 + lift * 30, p.accent, lift);
}

function briarmother(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const c = rgb(p.tint);
  const t = p.t;
  const lift = p.windup;
  // racines au sol
  ctx.strokeStyle = css(c, 1, 0.6);
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const s = i - 3;
    ctx.lineWidth = 4 - Math.abs(s) * 0.5;
    ctx.beginPath();
    ctx.moveTo(s * 4, -18);
    ctx.quadraticCurveTo(s * 12, -6, s * 20 + Math.sin(t + i) * 2, 2);
    ctx.stroke();
  }
  // tronc / corps
  ctx.fillStyle = bodyFill(ctx, -100, -10, c, 1.3);
  ctx.beginPath();
  ctx.moveTo(-14, -14);
  ctx.bezierCurveTo(-20, -40, -8, -60, -14, -88);
  ctx.quadraticCurveTo(0, -98, 14, -88);
  ctx.bezierCurveTo(8, -60, 20, -40, 14, -14);
  ctx.closePath();
  ctx.fill();
  rim(ctx, 'rgba(220,255,180,0.25)', 1.6);
  // écorce
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(-8 + i * 4, -18);
    ctx.bezierCurveTo(-6 + i * 3, -40, -10 + i * 4, -60, -6 + i * 3, -84);
    ctx.stroke();
  }
  // cœur lumineux
  const pulse = 0.6 + Math.sin(t * 3) * 0.2 + lift * 0.5;
  ctx.fillStyle = css(rgb(p.accent), 0.9);
  ctx.beginPath();
  ctx.ellipse(0, -58, 4, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  glow(ctx, 0, -58, 26 + pulse * 20, p.accent, pulse);
  // bras-branches épineux
  for (const s of [-1, 1]) {
    const a = s === 1 ? -lift * 1.2 + p.attack * 1.6 : Math.sin(t) * 0.1;
    ctx.save();
    ctx.translate(s * 12, -82);
    ctx.rotate(s * (0.5 + a));
    ctx.strokeStyle = css(c, 1, 0.9);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(s * 20, 10, s * 34, 30);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    for (let k = 1; k < 5; k++) {
      const x = s * k * 8;
      const y = k * 7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + s * 4, y - 6);
      ctx.stroke();
    }
    ctx.restore();
  }
  // couronne d'épines + visage
  ctx.fillStyle = '#0a0806';
  ctx.beginPath();
  ctx.ellipse(0, -96, 9, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = css(c, 1, 1.1);
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 9, -100 + Math.sin(a) * 8);
    ctx.lineTo(Math.cos(a) * 18, -100 + Math.sin(a) * 18 - (p.phase > 0 ? 4 : 0));
    ctx.stroke();
  }
  eyes(ctx, 0, -97, 3.6, 1.2, p.accent, 0.9 + lift * 0.5);
}

function drownedking(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const c = rgb(p.tint);
  const t = p.t;
  const lift = p.windup;
  const bob = Math.sin(t * 1.2) * 2;
  // robe trempée
  ctx.fillStyle = bodyFill(ctx, -92, 0, rgb('#2a3a42'), 1.2);
  ctx.beginPath();
  ctx.moveTo(-16, -84 + bob);
  ctx.bezierCurveTo(-34, -60, -36, -20, -32, 0);
  for (let i = 0; i <= 8; i++) ctx.lineTo(-32 + i * 8, (i % 2) * 5 + Math.sin(t * 2 + i) * 1.5);
  ctx.bezierCurveTo(36, -20, 34, -60, 16, -84 + bob);
  ctx.closePath();
  ctx.fill();
  rim(ctx, 'rgba(180,240,255,0.25)', 1.6);
  // algues
  ctx.strokeStyle = 'rgba(60,110,90,0.7)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 6; i++) {
    const x = -24 + i * 9;
    ctx.beginPath();
    ctx.moveTo(x, -70 + bob);
    ctx.quadraticCurveTo(x + Math.sin(t * 2 + i) * 5, -40, x - 2, -14 - (i % 3) * 6);
    ctx.stroke();
  }
  // tête gonflée
  ctx.fillStyle = bodyFill(ctx, -108, -84, c, 1.1);
  ctx.beginPath();
  ctx.ellipse(0, -94 + bob, 11, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  rim(ctx);
  ctx.fillStyle = '#04080a';
  ctx.beginPath();
  ctx.ellipse(-4, -95 + bob, 2.6, 3, 0, 0, Math.PI * 2);
  ctx.ellipse(4, -95 + bob, 2.6, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  eyes(ctx, 0, -95 + bob, 4, 1.1, p.accent, 0.8 + lift * 0.5);
  // couronne à flammes froides
  ctx.fillStyle = '#7d8a8a';
  ctx.beginPath();
  ctx.moveTo(-11, -104 + bob);
  for (let i = 0; i <= 4; i++) {
    ctx.lineTo(-11 + i * 5.5, -116 + bob - (i % 2 === 0 ? 4 : 0));
    ctx.lineTo(-8.25 + i * 5.5, -106 + bob);
  }
  ctx.lineTo(11, -104 + bob);
  ctx.closePath();
  ctx.fill();
  const flame = 0.7 + Math.sin(t * 9) * 0.15 + (p.channel ? 0.6 : 0) + p.phase * 0.15;
  for (let i = 0; i < 3; i++) glow(ctx, -11 + i * 11, -120 + bob - Math.sin(t * 7 + i) * 2, 8 + flame * 10, p.accent, flame);
  // trident
  const a = -0.15 - lift * 1.4 + p.attack * 2;
  const hx = 24;
  const hy = -60 + bob;
  const tx = hx + Math.sin(a) * 84;
  const ty = hy - Math.cos(a) * 84;
  ctx.strokeStyle = '#3c4a4c';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(hx - Math.sin(a) * 20, hy + Math.cos(a) * 20);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.strokeStyle = '#a8c6cc';
  ctx.lineWidth = 2.4;
  for (const o of [-6, 0, 6]) {
    const ox = Math.cos(a) * o;
    const oy = Math.sin(a) * o;
    ctx.beginPath();
    ctx.moveTo(tx + ox, ty + oy);
    ctx.lineTo(tx + ox + Math.sin(a) * 14, ty + oy - Math.cos(a) * 14);
    ctx.stroke();
  }
  if (lift > 0) glow(ctx, tx, ty, 20 + lift * 26, p.accent, lift);
  // canalisation : anneau de flamme froide
  if (p.channel) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = css(rgb(p.accent), 0.5 + Math.sin(t * 6) * 0.2);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -55, 44, 64, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function velzhar(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  const t = p.t;
  const lift = p.windup;
  const c = rgb(p.tint);
  const ac = p.accent;
  // tentacules
  for (let i = 0; i < 8; i++) {
    const s = i < 4 ? -1 : 1;
    const k = (i % 4) / 3;
    ctx.strokeStyle = css(c, 1, 1.8 - k * 0.6);
    ctx.lineWidth = 6 - k * 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const bx = s * (10 + k * 6);
    const by = -40 + k * 14;
    ctx.moveTo(bx, by);
    const w1 = Math.sin(t * 1.7 + i) * 10;
    const w2 = Math.sin(t * 2.3 + i * 1.7) * 12;
    ctx.bezierCurveTo(bx + s * 24, by + w1, bx + s * (40 + lift * 10), by + 20 + w2, bx + s * (54 + k * 10), by + 34 + w1 * 0.5);
    ctx.stroke();
  }
  // masse principale aux contours instables
  ctx.fillStyle = (() => {
    const g = ctx.createRadialGradient(0, -70, 4, 0, -64, 60);
    g.addColorStop(0, css(c, 1, 3));
    g.addColorStop(0.5, css(c, 1, 1.4));
    g.addColorStop(1, css(c, 1, 0.6));
    return g;
  })();
  ctx.beginPath();
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 44 + Math.sin(a * 5 + t * 2) * 4 + Math.sin(a * 9 - t * 3) * 2.5 + lift * 4;
    const x = Math.cos(a) * r * 0.85;
    const y = -66 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.fill();
  rim(ctx, 'rgba(255,80,110,0.35)', 2);
  // multitude d'yeux
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996;
    const r = 14 + (i % 3) * 9;
    const x = Math.cos(a) * r * 0.8;
    const y = -70 + Math.sin(a) * r * 0.9;
    const blink = Math.sin(t * 1.3 + i * 2) > 0.92 ? 0.2 : 1;
    ctx.fillStyle = '#ffd6de';
    ctx.beginPath();
    ctx.ellipse(x, y, 2.4, 1.6 * blink, 0, 0, Math.PI * 2);
    ctx.fill();
    glow(ctx, x, y, 8, ac, 0.6);
  }
  // œil central
  const open = 0.6 + lift * 0.6 + p.phase * 0.15;
  ctx.fillStyle = '#12030a';
  ctx.beginPath();
  ctx.ellipse(0, -66, 16, 9 * open, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff0f4';
  ctx.beginPath();
  ctx.ellipse(0, -66, 5, 7 * open, 0, 0, Math.PI * 2);
  ctx.fill();
  glow(ctx, 0, -66, 30 + lift * 50, ac, 0.8 + lift);
  // couronne d'étincelles
  for (let i = 0; i < 6; i++) {
    const a = t * 0.8 + (i / 6) * Math.PI * 2;
    glow(ctx, Math.cos(a) * 58, -70 + Math.sin(a) * 18, 6, ac, 0.5);
  }
}

const DRAW: Record<string, (ctx: CanvasRenderingContext2D, p: ActorPose) => void> = {
  skeleton,
  archer,
  brute,
  caster,
  shade,
  warden,
  briarmother,
  drownedking,
  velzhar,
};

/**
 * Dessine un ennemi. (x, y) = pieds en espace virtuel, s = pixels par mètre.
 */
export function drawEnemy(ctx: CanvasRenderingContext2D, look: string, x: number, y: number, s: number, size: number, p: ActorPose): void {
  const k = (s / 100) * size;
  const spawn = Math.min(1, p.spawn);
  const alpha = Math.min(1, spawn * 1.5) * (1 - p.dead);
  if (alpha <= 0.01) return;
  // ombre de contact
  ctx.save();
  ctx.globalAlpha = 0.55 * alpha;
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.beginPath();
  ctx.ellipse(x, y, 30 * k, 7 * k, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  // apparition : surgit du sol ; mort : s'affaisse
  const rise = (1 - spawn) * 40;
  const sink = p.dead * 30;
  const stunWobble = p.stun ? Math.sin(p.t * 18) * 0.05 : 0;
  ctx.scale(k, k);
  ctx.translate(0, rise + sink);
  ctx.rotate(stunWobble + p.attack * 0.08 - p.windup * 0.03);
  if (rise > 0) {
    ctx.beginPath();
    ctx.rect(-80, -260, 160, 260 - rise * 0.2);
    ctx.clip();
  }
  ctx.globalAlpha = alpha;
  const fn = DRAW[look] ?? skeleton;
  if (p.hurt > 0.02) paintFlashed(ctx, [-90, -150, 90, 12], `rgba(255,245,235,${p.hurt * 0.75})`, (g) => fn(g, p));
  else fn(ctx, p);
  ctx.restore();
  if (p.stun) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const a = p.t * 5 + (i / 3) * Math.PI * 2;
      glow(ctx, x + Math.cos(a) * 18 * k, y - 118 * k * Math.max(1, size * 0.6) + Math.sin(a) * 5 * k, 6 * k, '#ffe9a0', 0.9);
    }
    ctx.restore();
  }
}

// ===========================================================================
// HÉROS (vu de dos)
// ===========================================================================

export interface HeroPose {
  t: number;
  /** Élan d'attaque (1 → 0). */
  swing: number;
  /** Posture de parade (0..1). */
  parry: number;
  /** Éclat de parade parfaite (1 → 0). */
  perfect: number;
  hurt: number;
  /** Inclinaison pendant le changement de couloir (−1..1). */
  lean: number;
  down: number;
  rooted: boolean;
  invuln: boolean;
  potion: number;
  skill: number;
  ranged: boolean;
}

export function drawHero(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, p: HeroPose, weapon: HTMLCanvasElement | null, shield: HTMLCanvasElement | null, trim: string): void {
  const k = s / 100;
  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = 'rgba(0,0,0,0.9)';
  ctx.beginPath();
  ctx.ellipse(x, y, 28 * k, 7 * k, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // racines
  if (p.rooted) {
    ctx.save();
    ctx.strokeStyle = '#4b5a24';
    ctx.lineWidth = 3 * k;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 24 * k, y + Math.sin(a) * 6 * k);
      ctx.quadraticCurveTo(x + Math.cos(a) * 8 * k, y - 20 * k, x + Math.cos(a) * 12 * k, y - 34 * k);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  const fall = p.down;
  ctx.rotate(p.lean * 0.12 + fall * 0.9);
  ctx.translate(0, fall * 20);
  ctx.globalAlpha = 1 - fall * 0.55;
  const body = (ctx: CanvasRenderingContext2D) => heroBody(ctx, p, weapon, shield, trim);
  if (p.hurt > 0.02) paintFlashed(ctx, [-70, -130, 70, 12], `rgba(255,60,60,${p.hurt * 0.55})`, body);
  else body(ctx);
  ctx.restore();
}

function heroBody(ctx: CanvasRenderingContext2D, p: HeroPose, weapon: HTMLCanvasElement | null, shield: HTMLCanvasElement | null, trim: string): void {
  const breathe = Math.sin(p.t * 2) * 0.8;
  const atk = p.swing;
  // jambes
  ctx.fillStyle = '#16141a';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sgn * 3, -40);
    ctx.lineTo(sgn * 13, -40);
    ctx.lineTo(sgn * 12 + sgn * 2, 0);
    ctx.lineTo(sgn * 4, 0);
    ctx.closePath();
    ctx.fill();
  }
  const parry = p.parry;
  // cape
  const capeG = ctx.createLinearGradient(0, -80, 0, -14);
  capeG.addColorStop(0, '#2c2832');
  capeG.addColorStop(1, '#121016');
  ctx.fillStyle = capeG;
  ctx.beginPath();
  ctx.moveTo(-17, -76 - breathe);
  ctx.bezierCurveTo(-26, -50, -28, -30, -27 - p.lean * 4, -14);
  for (let i = 0; i <= 6; i++) ctx.lineTo(-27 + i * 9 - p.lean * 4 * (1 - i / 6), -14 + ((i % 2) * 4 - 2) + Math.sin(p.t * 3 + i) * 0.8);
  ctx.bezierCurveTo(28, -30, 26, -50, 17, -76 - breathe);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,226,190,0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // plis
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  for (const xo of [-9, 0, 9]) {
    ctx.beginPath();
    ctx.moveTo(xo * 0.6, -70);
    ctx.quadraticCurveTo(xo * 1.1, -44, xo * 1.4, -16);
    ctx.stroke();
  }
  // liseré (couleur du joueur)
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-27 - p.lean * 4, -14);
  for (let i = 0; i <= 6; i++) ctx.lineTo(-27 + i * 9 - p.lean * 4 * (1 - i / 6), -14 + ((i % 2) * 4 - 2) + Math.sin(p.t * 3 + i) * 0.8);
  ctx.stroke();
  // épaulières
  for (const sgn of [-1, 1]) {
    const g = ctx.createLinearGradient(0, -86, 0, -70);
    g.addColorStop(0, '#9c958c');
    g.addColorStop(1, '#3d3a38');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(sgn * 15, -77 - breathe, 9, 6, sgn * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,200,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // capuche
  const hg = ctx.createLinearGradient(0, -100, 0, -76);
  hg.addColorStop(0, '#3a3540');
  hg.addColorStop(1, '#1a171e');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.moveTo(-10, -78 - breathe);
  ctx.quadraticCurveTo(-12, -98 - breathe, 0, -101 - breathe);
  ctx.quadraticCurveTo(12, -98 - breathe, 10, -78 - breathe);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,226,190,0.25)';
  ctx.stroke();
  // bouclier sur le bras gauche
  if (shield) {
    ctx.save();
    const sx = -22 + parry * 10;
    const sy = -56 - parry * 18;
    ctx.translate(sx, sy);
    ctx.rotate(-0.2 + parry * 0.2);
    ctx.drawImage(shield, -17, -17, 34, 34);
    ctx.restore();
  }
  // arme au bras droit
  if (weapon) {
    ctx.save();
    // repos : arme tenue lame vers le haut ; attaque : arc de droite à gauche ; parade : à l'horizontale
    let ang = 0.35 - atk * 2.2 + (1 - atk) * 0;
    let wx = 20 - atk * 18;
    let wy = -58 - atk * 6;
    if (parry > 0) {
      ang = ang * (1 - parry) + -1.2 * parry;
      wx = wx * (1 - parry) + 4 * parry;
      wy = wy * (1 - parry) + -94 * parry;
    }
    if (p.ranged) {
      ang = -0.25 - atk * 0.3;
      wx = 18;
      wy = -66 - atk * 4;
    }
    ctx.translate(wx, wy);
    ctx.rotate(ang);
    // les icônes d'armes sont dessinées en diagonale (pointe en haut à droite)
    ctx.rotate(-Math.PI / 4);
    const S = 54;
    ctx.drawImage(weapon, -S * 0.32, -S * 0.68, S, S);
    ctx.restore();
    // traînée de l'attaque
    if (atk > 0.05 && !p.ranged) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,236,200,${atk * 0.6})`;
      ctx.lineWidth = 10 * atk;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(4, -70, 46, -1.1 - (1 - atk) * 1.8, -0.2 - (1 - atk) * 1.8, false);
      ctx.stroke();
      ctx.restore();
    }
  }
  // éclats d'état
  if (p.perfect > 0.02) glow(ctx, 4, -94, 40 + p.perfect * 50, '#bfe4ff', p.perfect);
  if (p.potion > 0.02) glow(ctx, 0, -50, 50, '#ff4d6a', p.potion * 0.7);
  if (p.skill > 0.02) glow(ctx, 20, -70, 40, '#ffcf70', p.skill);
  if (p.invuln) glow(ctx, 0, -50, 60, '#9fe8ff', 0.35);
}
