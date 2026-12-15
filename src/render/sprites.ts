/**
 * Sprites pré-rendus (halos, étincelles, étoiles…) mis en cache par couleur.
 * Dessiner une image pré-rendue est bien plus rapide que de recalculer un
 * dégradé radial pour chaque particule.
 */
import { hexToRgb, RGB } from '../core/math';

type Canvas = HTMLCanvasElement;

function makeCanvas(w: number, h: number): Canvas {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const cache = new Map<string, Canvas>();

function key(kind: string, c: RGB): string {
  return `${kind}:${c.r | 0},${c.g | 0},${c.b | 0}`;
}

/** Halo radial doux, centre presque blanc. */
export function glowSprite(c: RGB): Canvas {
  const k = key('glow', c);
  let s = cache.get(k);
  if (s) return s;
  const size = 64;
  s = makeCanvas(size, size);
  const g = s.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const hot = `rgba(${Math.min(255, c.r + 140)},${Math.min(255, c.g + 140)},${Math.min(255, c.b + 140)},1)`;
  grd.addColorStop(0, hot);
  grd.addColorStop(0.12, `rgba(${c.r},${c.g},${c.b},0.95)`);
  grd.addColorStop(0.35, `rgba(${c.r},${c.g},${c.b},0.38)`);
  grd.addColorStop(0.7, `rgba(${c.r},${c.g},${c.b},0.08)`);
  grd.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  cache.set(k, s);
  return s;
}

/** Halo très diffus (lumière d'ambiance). */
export function softSprite(c: RGB): Canvas {
  const k = key('soft', c);
  let s = cache.get(k);
  if (s) return s;
  const size = 128;
  s = makeCanvas(size, size);
  const g = s.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, `rgba(${c.r},${c.g},${c.b},0.55)`);
  grd.addColorStop(0.3, `rgba(${c.r},${c.g},${c.b},0.25)`);
  grd.addColorStop(0.65, `rgba(${c.r},${c.g},${c.b},0.06)`);
  grd.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  cache.set(k, s);
  return s;
}

/** Traînée horizontale (étincelle), à étirer selon la vitesse. */
export function streakSprite(c: RGB): Canvas {
  const k = key('streak', c);
  let s = cache.get(k);
  if (s) return s;
  const w = 64;
  const h = 12;
  s = makeCanvas(w, h);
  const g = s.getContext('2d')!;
  const lin = g.createLinearGradient(0, 0, w, 0);
  lin.addColorStop(0, `rgba(${c.r},${c.g},${c.b},0)`);
  lin.addColorStop(0.7, `rgba(${c.r},${c.g},${c.b},0.7)`);
  lin.addColorStop(0.92, `rgba(${Math.min(255, c.r + 120)},${Math.min(255, c.g + 120)},${Math.min(255, c.b + 120)},1)`);
  lin.addColorStop(1, `rgba(255,255,255,0)`);
  g.fillStyle = lin;
  g.beginPath();
  g.moveTo(0, h / 2);
  g.quadraticCurveTo(w * 0.7, 0, w, h / 2);
  g.quadraticCurveTo(w * 0.7, h, 0, h / 2);
  g.fill();
  cache.set(k, s);
  return s;
}

/** Étoile à 4 branches scintillante. */
export function starSprite(c: RGB): Canvas {
  const k = key('star', c);
  let s = cache.get(k);
  if (s) return s;
  const size = 64;
  s = makeCanvas(size, size);
  const g = s.getContext('2d')!;
  const cx = size / 2;
  g.globalCompositeOperation = 'lighter';
  const hot = `rgba(${Math.min(255, c.r + 150)},${Math.min(255, c.g + 150)},${Math.min(255, c.b + 150)},1)`;
  for (const [w, h] of [
    [size * 0.5, 2.2],
    [2.2, size * 0.5],
  ]) {
    const grd = g.createRadialGradient(cx, cx, 0, cx, cx, Math.max(w, h));
    grd.addColorStop(0, hot);
    grd.addColorStop(0.4, `rgba(${c.r},${c.g},${c.b},0.5)`);
    grd.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(cx, cx, w, h, 0, 0, Math.PI * 2);
    g.fill();
  }
  const core = g.createRadialGradient(cx, cx, 0, cx, cx, 8);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
  g.fillStyle = core;
  g.fillRect(cx - 8, cx - 8, 16, 16);
  cache.set(k, s);
  return s;
}

/** Bouffée de fumée/poussière (blend normal). */
export function smokeSprite(c: RGB): Canvas {
  const k = key('smoke', c);
  let s = cache.get(k);
  if (s) return s;
  const size = 64;
  s = makeCanvas(size, size);
  const g = s.getContext('2d')!;
  // Plusieurs lobes pour un contour irrégulier
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = size / 2 + Math.cos(a) * 7;
    const y = size / 2 + Math.sin(a) * 7;
    const grd = g.createRadialGradient(x, y, 0, x, y, size * 0.34);
    grd.addColorStop(0, `rgba(${c.r},${c.g},${c.b},0.22)`);
    grd.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  }
  cache.set(k, s);
  return s;
}

/** Anneau lumineux (onde de choc dessinée). */
export function ringSprite(c: RGB): Canvas {
  const k = key('ring', c);
  let s = cache.get(k);
  if (s) return s;
  const size = 256;
  s = makeCanvas(size, size);
  const g = s.getContext('2d')!;
  const grd = g.createRadialGradient(size / 2, size / 2, size * 0.36, size / 2, size / 2, size / 2);
  grd.addColorStop(0, `rgba(${c.r},${c.g},${c.b},0)`);
  grd.addColorStop(0.55, `rgba(${c.r},${c.g},${c.b},0.5)`);
  grd.addColorStop(0.8, `rgba(${Math.min(255, c.r + 100)},${Math.min(255, c.g + 100)},${Math.min(255, c.b + 100)},0.9)`);
  grd.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  cache.set(k, s);
  return s;
}

export function rgb(hex: string): RGB {
  return hexToRgb(hex);
}

export function createCanvas(w: number, h: number): Canvas {
  return makeCanvas(w, h);
}
