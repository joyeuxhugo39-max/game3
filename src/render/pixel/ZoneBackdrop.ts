/**
 * Décors de combat des zones (lot 4.1), en pixel art dans le style de Marée Morte : ciel, lointain, accessoires de
 * `sprites-env.js` (tombes, croix, arbres, lanternes, roseaux…) et sol où se tiennent les combattants.
 *
 * Le décor est peint une fois par zone et par taille d'écran (pixels d'art), avec ses sources de lumière (lanternes,
 * lune, lave) que la passe de lumière de `PixelArena` éclaire ensuite (technique de `lighting.js` de Marée Morte :
 * carte de lumière colorée multipliée, halos additifs). Hasard : `hash2` / générateur propre (jamais `Math.random`).
 */
import { PB, mix, shade, type Px } from '../mm/client/render/pixel.js';
import { buildEnvSprites, type EnvSprite } from '../mm/client/render/sprites-env.js';
import { hash2, mulberry32 } from '../mm/shared/rng.js';

/** Couleurs de lumière (palette de `lighting.js` de Marée Morte). */
export const LIGHT_COL = {
  warm: [255, 168, 88],
  fire: [255, 128, 52],
  cold: [96, 164, 255],
  green: [96, 255, 150],
  purple: [184, 120, 255],
  moon: [150, 172, 255],
  lava: [255, 104, 40],
} as const;

export interface ZoneLight {
  x: number;
  y: number;
  /** Rayon en pixels d'art. */
  r: number;
  col: readonly number[];
  /** Vacillement (0 = fixe). */
  flicker: number;
}

export type Weather = 'fog' | 'fireflies' | 'rain' | 'embers' | 'bubbles';

export interface Backdrop {
  cv: HTMLCanvasElement;
  lights: ZoneLight[];
  /** Ambiance (multipliée) : couleur de la lumière du lieu. */
  ambient: readonly number[];
  weather: Weather;
  /** Ligne de l'eau (mangrove) pour les reflets ondulants ; -1 sinon. */
  waterY: number;
  waterX0: number;
  waterX1: number;
  /** Lignes du décor qui ondulent (chaleur au-dessus de la lave) ; absent sinon. */
  shimmer?: { y0: number; y1: number; amp: number };
  /** Rayons de lumière venus de la surface (Ys) : abscisses de départ. */
  rays?: number[];
}

/** Jonction ciel / sol, en pixels d'art sous le centre. */
export const HORIZON = 6;

let envCache: Record<string, EnvSprite[]> | null = null;
const env = () => (envCache ??= buildEnvSprites());
/** Sprites de décor de Marée Morte (construits une fois, partagés). */
export const envSprites = env;

function sky(pb: PB, top: Px, bottom: Px, hy: number, seed: number): void {
  for (let y = 0; y < hy; y++) {
    const t = y / Math.max(1, hy);
    for (let x = 0; x < pb.w; x++) {
      // bandes tramées (dithering ordonné) : dégradé net, sans flou
      const d = ((x + y * 2) & 3) / 4 - 0.375;
      const k = Math.min(1, Math.max(0, t + d * 0.08));
      let c = mix(top, bottom, Math.round(k * 10) / 10);
      if (hash2(x, y, seed) > 0.9985 && t < 0.6) c = mix(c, 0xe8e8ff, 0.7); // étoiles
      pb.set(x, y, c);
    }
  }
}

/** Silhouette ondulée du lointain (collines, cimes) : `h(x)` en hauteur au-dessus de `base`. */
function ridge(pb: PB, base: number, col: Px, h: (x: number) => number): void {
  for (let x = 0; x < pb.w; x++) {
    const top = Math.round(base - h(x));
    for (let y = top; y <= base; y++) pb.set(x, y, col);
  }
}

function ground(pb: PB, hy: number, a: Px, b: Px, seed: number): void {
  for (let y = hy; y < pb.h; y++) {
    const t = (y - hy) / Math.max(1, pb.h - hy);
    for (let x = 0; x < pb.w; x++) {
      const n = hash2(x >> 1, y, seed);
      let c = mix(a, b, Math.min(1, t * 1.4));
      if (n < 0.12) c = shade(c, 0.82);
      else if (n > 0.93) c = shade(c, 1.15);
      pb.set(x, y, c);
    }
  }
}

function put(g: CanvasRenderingContext2D, key: string, v: number, x: number, y: number, flip = false, dark = 1): void {
  const list = env()[key];
  const s = list?.[((v % list.length) + list.length) % list.length];
  if (!s) return;
  g.save();
  if (dark < 1) g.filter = `brightness(${dark})`;
  if (flip) {
    g.translate(Math.round(x), 0);
    g.scale(-1, 1);
    g.drawImage(s.cv, -(s.w - s.ax), Math.round(y - s.ay));
  } else g.drawImage(s.cv, Math.round(x - s.ax), Math.round(y - s.ay));
  g.restore();
}

function canvasOf(pb: PB): { cv: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const cv = pb.toCanvas();
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { cv, g };
}

/** Cimetière de Port-Lanterne : nuit bleue, lune, église au loin, grille, tombes, lanternes, brouillard bas. */
function cemetery(W: number, H: number): Backdrop {
  const cx = W >> 1, cy = H >> 1, hy = cy + HORIZON;
  const pb = new PB(W, H);
  sky(pb, 0x0e1428, 0x2c3a5e, hy, 11);
  // lune et son halo
  const mx = cx + 96, my = cy - 58;
  for (let y = my - 14; y <= my + 14; y++)
    for (let x = mx - 14; x <= mx + 14; x++) {
      const d = Math.hypot(x - mx, y - my);
      if (d < 8) pb.set(x, y, d < 7 && hash2(x, y, 3) > 0.8 ? 0xc8ccd8 : 0xe8ecf4);
      else if (d < 14 && ((x + y) & 1) === 0) pb.set(x, y, mix(pb.get(x, y), 0x8a9ac8, 0.35 * (1 - (d - 8) / 6)));
    }
  // collines et église au lointain
  ridge(pb, hy, 0x1a2238, (x) => 8 + Math.sin(x * 0.03) * 4 + Math.sin(x * 0.011 + 1) * 5);
  const chx = cx - 70;
  pb.rect(chx - 14, hy - 30, 28, 22, 0x141a2c);
  pb.rect(chx + 6, hy - 50, 9, 22, 0x141a2c);
  for (let i = 0; i < 9; i++) pb.hl(chx + 10 - (9 - i) / 2, hy - 59 + i, 9 - i, 0x141a2c);
  pb.vl(chx + 10, hy - 66, 7, 0x141a2c);
  pb.hl(chx + 8, hy - 63, 5, 0x141a2c);
  pb.rect(chx - 8, hy - 24, 3, 5, 0xffc860); // vitraux allumés
  pb.rect(chx + 1, hy - 24, 3, 5, 0xffc860);
  pb.rect(chx + 9, hy - 42, 3, 4, 0xffb04a);
  // maisons de Port-Lanterne à droite
  for (let i = 0; i < 4; i++) {
    const hx = cx + 30 + i * 22, hh = 10 + ((i * 7) % 6);
    pb.rect(hx, hy - hh, 18, hh, 0x161c30);
    for (let k = 0; k < 10; k++) pb.hl(hx - 1 + k, hy - hh - 10 + k, 20 - k * 2, 0x161c30);
    if (i !== 2) pb.rect(hx + 6, hy - hh + 3, 3, 3, 0xffc060);
  }
  ground(pb, hy, 0x2a3326, 0x1a2018, 17);
  // allée de terre battue où se tiennent les combattants
  for (let y = hy + 18; y < H; y++)
    for (let x = 0; x < W; x++) {
      const w = (y - hy) * 4.2;
      if (Math.abs(x - cx) < w && hash2(x >> 1, y >> 1, 29) > 0.08) pb.set(x, y, mix(pb.get(x, y), hash2(x, y, 31) > 0.5 ? 0x4a3e30 : 0x3e3428, 0.75));
    }
  const { cv, g } = canvasOf(pb);
  // grille de fer du cimetière, au fond
  for (let x = 0; x < W; x += 4) {
    if (Math.abs(x - cx) < 40 && x % 8 === 0) continue;
    g.fillStyle = '#0c0e16';
    g.fillRect(x, hy - 13, 1, 13);
    g.fillRect(x, hy - 14, 1, 1);
  }
  g.fillRect(0, hy - 10, W, 1);
  g.fillRect(0, hy - 4, W, 1);
  // tombes et croix : rang du fond (assombries), puis rang du devant sur les côtés
  for (let i = 0; i < 14; i++) {
    const x = (i * 29 + 7) % W;
    put(g, i % 3 ? 'grave' : 'cross', i, x, hy + 2, i % 2 === 1, 0.55);
  }
  put(g, 'deadtree', 0, cx - 128, hy + 14);
  put(g, 'deadtree', 1, cx + 132, hy + 12, true);
  put(g, 'crypt', 0, cx + 108, hy + 4, false, 0.7);
  for (const [k, x, y, f] of [['grave', -112, 34, false], ['cross', -96, 46, true], ['grave', 116, 44, true], ['skull', -60, 56, false], ['bones', 70, 58, false], ['grave', 140, 28, false]] as const)
    put(g, k, Math.abs(x), cx + x, hy + y, f);
  // lanternes sur poteaux, de part et d'autre de l'allée
  const lights: ZoneLight[] = [{ x: mx, y: my, r: 120, col: LIGHT_COL.moon, flicker: 0 }];
  for (const side of [-1, 1]) {
    const lx = cx + side * 118, ly = hy + 30;
    put(g, 'lamp', side > 0 ? 1 : 0, lx, ly);
    lights.push({ x: lx, y: ly - 22, r: 46, col: LIGHT_COL.warm, flicker: 1 });
  }
  lights.push({ x: chx - 2, y: hy - 22, r: 22, col: LIGHT_COL.warm, flicker: 0.5 });
  return { cv, lights, ambient: [92, 104, 156], weather: 'fog', waterY: -1, waterX0: 0, waterX1: 0 };
}

/** Mangrove : crépuscule turquoise, palétuviers sur racines, eau qui ondule, lucioles. */
function mangrove(W: number, H: number): Backdrop {
  const cx = W >> 1, cy = H >> 1, hy = cy + HORIZON;
  const pb = new PB(W, H);
  sky(pb, 0x16302e, 0x8a7a4a, hy, 13);
  // cimes lointaines
  ridge(pb, hy - 2, 0x1c3026, (x) => 14 + Math.abs(Math.sin(x * 0.07)) * 9 + Math.sin(x * 0.019) * 6);
  ridge(pb, hy, 0x132820, (x) => 6 + Math.abs(Math.sin(x * 0.11 + 2)) * 6);
  // eau du lagon jusqu'à la berge
  const waterY = hy, bank = hy + 22;
  for (let y = waterY; y < bank; y++)
    for (let x = 0; x < W; x++) {
      const t = (y - waterY) / (bank - waterY);
      let c = mix(0x3a5a50, 0x1a3430, t);
      if (hash2(x >> 2, y, 41) > 0.9) c = mix(c, 0x8aa080, 0.35);
      pb.set(x, y, c);
    }
  // berge de vase où se tiennent les combattants
  for (let y = bank; y < H; y++)
    for (let x = 0; x < W; x++) {
      const edge = bank + Math.round(Math.sin(x * 0.09) * 2);
      if (y < edge) {
        pb.set(x, y, 0x1a3430); // l'eau vient lécher la berge (aucun pixel transparent : la lumière s'y verrait)
        continue;
      }
      const n = hash2(x >> 1, y, 43);
      let c = mix(0x3a3424, 0x221e16, Math.min(1, (y - bank) / 50));
      if (n < 0.1) c = shade(c, 0.8);
      else if (n > 0.94) c = mix(c, 0x4a5a2a, 0.6);
      pb.set(x, y, c);
    }
  const { cv, g } = canvasOf(pb);
  // palétuviers : troncs sur racines arquées (dessinés), feuillage de Marée Morte
  const tree = (x: number, base: number, sc: number, dark: number) => {
    const col = (c: Px) => `#${shade(c, dark).toString(16).padStart(6, '0')}`;
    g.fillStyle = col(0x3a2c1e);
    for (let k = -3; k <= 3; k++) {
      const rx = x + k * 4 * sc;
      for (let t = 0; t <= 10; t++) {
        const px = Math.round(x + (rx - x) * (t / 10)), py = Math.round(base - 12 * sc + (12 * sc) * (t / 10) - Math.sin((t / 10) * Math.PI) * 3 * sc);
        g.fillRect(px, py, 1, 1);
      }
    }
    g.fillRect(Math.round(x - sc), Math.round(base - 34 * sc), Math.max(2, Math.round(2 * sc)), Math.round(23 * sc));
    put(g, 'jtree', Math.round(x), x, base - 26 * sc, x % 2 === 0, dark);
  };
  // lisière lointaine irrégulière : espèces, hauteurs et écarts variés (pas de rangée répétée)
  const rnd = mulberry32(0x6a2);
  for (let x = -10 + rnd() * 20; x < W + 20; x += 26 + rnd() * 44) {
    const k = rnd();
    const key = k < 0.45 ? 'jtree' : k < 0.75 ? 'tree' : 'palm';
    const y = hy - 1 + Math.round(rnd() * 4);
    put(g, key, Math.floor(rnd() * 8), Math.round(x), y - (key === 'jtree' ? 6 : 0), rnd() < 0.5, 0.35 + rnd() * 0.15);
  }
  for (let x = 30 + rnd() * 30; x < W; x += 70 + rnd() * 60) tree(Math.round(x), hy + 3, 0.6 + rnd() * 0.2, 0.55);
  tree(cx - 128, bank + 10, 1, 0.9);
  tree(cx + 130, bank + 8, 1, 0.9);
  for (const [k, x, y] of [['reeds', -100, 26], ['reeds', 96, 30], ['fern', -70, 52], ['lily', -40, 12], ['lily', 50, 16], ['mushroom', 84, 50], ['driftwood', 20, 60], ['reeds', 150, 40]] as const)
    put(g, k, Math.abs(x), cx + x, hy + y);
  const lights: ZoneLight[] = [{ x: cx, y: hy - 6, r: 140, col: LIGHT_COL.warm, flicker: 0 }];
  put(g, 'torch', 0, cx - 108, bank + 30);
  lights.push({ x: cx - 108, y: bank + 12, r: 40, col: LIGHT_COL.fire, flicker: 1 });
  return { cv, lights, ambient: [118, 150, 132], weather: 'fireflies', waterY, waterX0: 0, waterX1: W };
}

/** Marais des pendus : ciel gris-vert, gibets, arbres morts, mares, brume verdâtre, pluie et corbeaux. */
function swamp(W: number, H: number): Backdrop {
  const cx = W >> 1, cy = H >> 1, hy = cy + HORIZON;
  const pb = new PB(W, H);
  sky(pb, 0x1c2222, 0x4a5246, hy, 19);
  // nuages lourds
  for (let y = 0; y < hy - 20; y++)
    for (let x = 0; x < W; x++) {
      const n = Math.sin(x * 0.05 + y * 0.3) + Math.sin(x * 0.013 - y * 0.11) + hash2(x >> 3, y >> 2, 23);
      if (n > 1.3) pb.set(x, y, mix(pb.get(x, y), 0x2a3230, 0.6));
    }
  ridge(pb, hy, 0x1e2622, (x) => 5 + Math.sin(x * 0.04) * 3 + hash2(x >> 3, 1, 7) * 3);
  ground(pb, hy, 0x2e3424, 0x1c2016, 37);
  // mares d'eau croupie
  for (const [mx, my, rx] of [[-90, 20, 26], [70, 14, 30], [140, 34, 20], [-150, 40, 18]] as const)
    for (let y = -4; y <= 4; y++)
      for (let x = -rx; x <= rx; x++)
        if ((x * x) / (rx * rx) + (y * y) / 16 < 1) pb.set(cx + mx + x, hy + my + y, hash2(x, y, 51) > 0.85 ? 0x5a6a50 : 0x26302a);
  const { cv, g } = canvasOf(pb);
  // gibets avec pendus (silhouettes) au lointain et au bord
  const gallows = (x: number, base: number, sc: number, dark: string) => {
    g.fillStyle = dark;
    g.fillRect(x, base - 30 * sc, 2, 30 * sc);
    g.fillRect(x, base - 30 * sc, 14 * sc, 2);
    g.fillRect(x + 2, base - 26 * sc, 3, 1);
    g.fillRect(x + 12 * sc, base - 28 * sc, 1, 5 * sc);
    // pendu : tête, corps, jambes
    g.fillRect(x + 12 * sc - 1, base - 23 * sc, 3, 3);
    g.fillRect(x + 12 * sc - 1, base - 20 * sc, 3, 7 * sc);
    g.fillRect(x + 12 * sc - 1, base - 13 * sc, 1, 4 * sc);
    g.fillRect(x + 12 * sc + 1, base - 13 * sc, 1, 4 * sc);
  };
  gallows(cx - 40, hy + 1, 1, '#161c18');
  gallows(cx + 52, hy, 1, '#161c18');
  gallows(cx - 150, hy + 36, 1.4, '#0e120e');
  const rnd = mulberry32(0x5a3);
  for (let x = rnd() * 20; x < W; x += 30 + rnd() * 50) put(g, 'deadtree', Math.floor(rnd() * 8), Math.round(x), hy - 2 + Math.round(rnd() * 3), rnd() < 0.5, 0.28 + rnd() * 0.1);
  for (let x = 20 + rnd() * 30; x < W; x += 60 + rnd() * 70) put(g, 'deadtree', Math.floor(rnd() * 8), Math.round(x), hy + 6 + Math.round(rnd() * 4), rnd() < 0.5, 0.5);
  put(g, 'deadtree', 2, cx + 128, hy + 30, true);
  for (const [k, x, y] of [['reeds', -120, 48], ['reeds', -76, 24], ['reeds', 110, 20], ['skull', 60, 54], ['bones', -40, 58], ['mushroom', 150, 52], ['reeds', 160, 36]] as const)
    put(g, k, Math.abs(x), cx + x, hy + y);
  const lights: ZoneLight[] = [{ x: cx - 30, y: hy - 30, r: 150, col: [170, 190, 160], flicker: 0 }];
  put(g, 'lamp', 0, cx + 104, hy + 40);
  lights.push({ x: cx + 104, y: hy + 18, r: 40, col: LIGHT_COL.green, flicker: 1 });
  return { cv, lights, ambient: [128, 144, 120], weather: 'rain', waterY: -1, waterX0: 0, waterX1: 0 };
}

/** Volcan (acte 4) : ciel de braise, panache de cendre, cône et coulées, lac et rivière de lave, chaleur qui ondule. */
function volcano(W: number, H: number): Backdrop {
  const cx = W >> 1, cy = H >> 1, hy = cy + HORIZON;
  const pb = new PB(W, H);
  sky(pb, 0x1a0a0c, 0x5a2216, hy, 29);
  ridge(pb, hy, 0x24140f, (x) => {
    const d = Math.abs(x - cx - 30);
    return Math.max(4, 62 - d * 0.75) + Math.sin(x * 0.05) * 2;
  });
  // coulées sur le cône
  for (let y = hy - 58; y < hy; y++) {
    const x = cx + 30 + Math.round(Math.sin(y * 0.3) * 3 + (y - (hy - 58)) * 0.35);
    pb.set(x, y, 0xff7a2a);
    pb.set(x + 1, y, 0xc43a12);
  }
  ground(pb, hy, 0x2a1c18, 0x140c0a, 47);
  for (let i = 0; i < 26; i++) {
    let x = (i * 37) % W, y = hy + 8 + ((i * 13) % 60);
    for (let k = 0; k < 10; k++) {
      pb.set(x, y, k % 3 ? 0xff6a20 : 0xffb040);
      x += hash2(i, k, 5) > 0.5 ? 1 : -1;
      y += 1;
    }
  }
  // panache de cendre au-dessus du cratère
  for (let y = 0; y < hy - 60; y++) {
    const spread = 6 + (hy - 60 - y) * 0.55;
    for (let x = Math.round(cx + 30 - spread); x <= cx + 30 + spread; x++) {
      const n = hash2(x >> 2, y >> 2, 61) + Math.sin(x * 0.11 + y * 0.17) * 0.3;
      if (n > 0.55) pb.set(x, y, mix(pb.get(x, y), 0x2a1a1a, 0.55 + (n - 0.55)));
    }
  }
  // lac de lave au pied du cône, croûte sombre qui le fend
  const lakeY = hy + 3;
  for (let y = -3; y <= 4; y++)
    for (let x = -64; x <= 64; x++) {
      const edge = (x * x) / (64 * 64) + (y * y) / 16 + (hash2(x >> 2, y, 77) - 0.5) * 0.25;
      if (edge > 1) continue;
      const n = hash2(x >> 1, y, 71);
      // croûte sombre au bord, lave vive au cœur, plaques noires qui flottent
      const c = edge > 0.78 ? 0x3a1a10 : n > 0.9 ? 0x4a1e10 : edge < 0.25 ? 0xffd060 : n > 0.45 ? 0xff7a2a : 0xe0501a;
      pb.set(cx + 30 + x, lakeY + y, c);
    }
  // rivière de lave qui traverse l'avant-plan en biais
  for (let y = hy + 40; y < H; y++) {
    const x0 = Math.round(cx - 150 + (y - hy - 40) * 1.6 + Math.sin(y * 0.25) * 3);
    for (let k = 0; k < 7; k++) pb.set(x0 + k, y, k === 0 || k === 6 ? 0x5a1c0c : hash2(x0 + k, y, 73) > 0.6 ? 0xffc050 : 0xff6a20);
  }
  const { cv, g } = canvasOf(pb);
  for (const [k, x, y] of [['rock', -120, 40], ['rock', 120, 36], ['rock', -60, 58], ['pillar', 150, 30], ['skull', 70, 56], ['bones', 30, 62], ['cristal', 160, 52], ['rock', -170, 30]] as const) put(g, k, Math.abs(x), cx + x, hy + y, false, k === 'cristal' ? 0.6 : 1);
  const lights: ZoneLight[] = [
    { x: cx + 30, y: hy - 60, r: 110, col: LIGHT_COL.lava, flicker: 0.4 },
    { x: cx + 30, y: lakeY, r: 90, col: LIGHT_COL.lava, flicker: 0.5 },
    { x: cx - 80, y: hy + 40, r: 50, col: LIGHT_COL.lava, flicker: 0.6 },
    { x: cx + 90, y: hy + 50, r: 50, col: LIGHT_COL.lava, flicker: 0.6 },
    { x: cx - 160, y: hy + 70, r: 60, col: LIGHT_COL.fire, flicker: 0.7 },
  ];
  return { cv, lights, ambient: [150, 104, 92], weather: 'embers', waterY: -1, waterX0: 0, waterX1: 0, shimmer: { y0: hy - 64, y1: lakeY, amp: 1 } };
}

/** Ys la Noyée (acte 5) : sous la mer, cité engloutie (cathédrale et clocher), algues, coraux, cloche tombée, rayons. */
function ys(W: number, H: number): Backdrop {
  const cx = W >> 1, cy = H >> 1, hy = cy + HORIZON;
  const pb = new PB(W, H);
  // « ciel » : la masse d'eau, claire vers la surface, sans étoiles (graine hors du seuil)
  for (let y = 0; y < hy; y++) {
    const t = y / hy;
    for (let x = 0; x < W; x++) {
      const d = ((x + y * 2) & 3) / 4 - 0.375;
      const k = Math.min(1, Math.max(0, t + d * 0.08));
      pb.set(x, y, mix(0x2a7a86, 0x0a2a36, Math.round(k * 10) / 10));
    }
  }
  // surface vue d'en dessous : ondulations claires
  for (let x = 0; x < W; x++) {
    const y = Math.round(2 + Math.sin(x * 0.09) * 1.5 + Math.sin(x * 0.23) * 0.8);
    pb.set(x, y, 0x9fe8f0);
    if (hash2(x, 3, 81) > 0.6) pb.set(x, y + 1, 0x5ab8c4);
  }
  // cité engloutie au lointain : remparts, maisons, cathédrale et clocher
  const city = 0x0c2c38, cityHi = 0x1e5866;
  ridge(pb, hy, city, (x) => 6 + (hash2(x >> 3, 2, 83) > 0.5 ? 8 : 4) + (((x >> 2) & 3) === 0 ? 2 : 0));
  const tower = (x: number, w: number, h: number, spire: number) => {
    for (let y = hy - h; y < hy; y++) for (let k = 0; k < w; k++) pb.set(x + k, y, k === 0 ? cityHi : city);
    for (let s = 0; s < spire; s++) for (let k = Math.round(s * w / (2 * spire)); k < w - Math.round(s * w / (2 * spire)); k++) pb.set(x + k, hy - h - s, city);
  };
  tower(cx - 120, 9, 30, 10);
  tower(cx - 70, 7, 22, 6);
  tower(cx + 96, 8, 26, 8);
  // cathédrale : nef, rosace, clocher avec sa cloche
  const kx = cx - 6;
  for (let y = hy - 26; y < hy; y++) for (let x = kx - 22; x < kx + 22; x++) pb.set(x, y, city);
  for (let s = 0; s < 12; s++) for (let x = kx - 22 + s * 2; x < kx + 22 - s * 2; x++) pb.set(x, hy - 26 - s, city);
  tower(kx + 22, 11, 46, 14);
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y <= 9) pb.set(kx + x, hy - 18 + y, x * x + y * y >= 6 ? 0x2a6a74 : 0x5ad0dc);
  for (const wx of [kx - 16, kx - 10, kx + 10, kx + 16]) for (let y = 0; y < 6; y++) pb.set(wx, hy - 12 + y, 0x3a9aa6);
  // baie du clocher et cloche
  for (let y = hy - 40; y < hy - 32; y++) for (let x = kx + 25; x < kx + 30; x++) pb.set(x, y, 0x06161c);
  for (let y = 0; y < 5; y++) for (let x = -1 - (y >> 1); x <= 1 + (y >> 1); x++) pb.set(kx + 27 + x, hy - 38 + y, y === 4 ? 0xb89a4a : 0x8a6a2a);
  ground(pb, hy, 0x3a5650, 0x16262a, 91);
  // sable plus clair et rides
  for (let y = hy + 2; y < H; y += 6)
    for (let x = 0; x < W; x++) if (hash2(x >> 2, y, 93) > 0.55 && Math.sin(x * 0.2 + y) > 0.3) pb.set(x, y, 0x4a6a60);
  const { cv, g } = canvasOf(pb);
  // ruines, épave, ancre, coraux et algues
  const rnd = mulberry32(0x7e5);
  for (const [k, v, x, y, d] of [['ruinwall', 0, -150, 14, 0.55], ['ruinwall', 1, 140, 10, 0.55], ['pillar', 0, -96, 26, 0.75], ['pillar', 1, 118, 30, 0.75], ['wreck', 0, 196, 20, 0.5], ['anchor', 0, -186, 56, 0.9], ['skull', 0, 66, 58, 1], ['bones', 0, -40, 62, 1], ['shell', 1, 30, 64, 1], ['starfish', 2, -120, 66, 1], ['shell', 3, 150, 60, 1], ['rock', 2, 170, 44, 0.8], ['rock', 4, -170, 40, 0.8]] as const)
    put(g, k, v, cx + x, hy + y, x > 0, d);
  // algues : rubans verts qui montent (dessinés ici, ondulent via la passe météo)
  const kelp = (x: number, base: number, h: number, col: string) => {
    g.fillStyle = col;
    for (let y = 0; y < h; y++) g.fillRect(Math.round(x + Math.sin(y * 0.35 + x) * 1.6), base - y, 1 + (y < h * 0.6 ? 1 : 0), 1);
  };
  for (let x = 6 + rnd() * 20; x < W; x += 18 + rnd() * 40) if (Math.abs(x - cx) > 60) kelp(x, hy + 30 + rnd() * 30, 18 + rnd() * 26, rnd() < 0.5 ? '#2a6a3a' : '#1f5430');
  // coraux : petits buissons rouges et roses
  // corail branchu : un tronc qui se divise, bouts clairs
  const coral = (x: number, y: number, col: string, hi: string) => {
    g.fillStyle = col;
    g.fillRect(x - 1, y - 3, 3, 4);
    const branch = (bx: number, by: number, dx: number, len: number) => {
      let px = bx, py = by;
      for (let k = 0; k < len; k++) {
        g.fillStyle = col;
        g.fillRect(px, py, 2, 1);
        py--;
        if (k % 2 === 1) px += dx;
      }
      g.fillStyle = hi;
      g.fillRect(px, py, 2, 1);
    };
    branch(x - 1, y - 4, -1, 7);
    branch(x, y - 4, 0, 9);
    branch(x + 1, y - 4, 1, 6);
    branch(x - 3, y - 8, -1, 3);
    branch(x + 3, y - 7, 1, 3);
  };
  for (const [x, y, c, h] of [[-134, 50, '#a8384a', '#ff7a8a'], [-58, 64, '#c45a3a', '#ffa070'], [96, 58, '#a8384a', '#ff7a8a'], [176, 66, '#8a3a8a', '#e08ae0'], [-196, 70, '#c45a3a', '#ffa070']] as const)
    coral(cx + x, hy + y, c, h);
  // la cloche tombée, à demi enfouie (vert-de-gris)
  const bx = cx - 92, by = hy + 50;
  for (let y = 0; y < 12; y++) {
    const half = 3 + Math.round(y * 0.55);
    for (let x = -half; x <= half; x++) {
      g.fillStyle = x === -half ? '#2a6a5a' : x > half - 2 ? '#1a3a34' : hash2(x, y, 97) > 0.8 ? '#5aa08a' : '#3a7a6a';
      g.fillRect(bx + x, by - 12 + y, 1, 1);
    }
  }
  g.fillStyle = '#2a5a4c';
  g.fillRect(bx - 1, by - 14, 3, 2);
  g.fillStyle = '#16262a';
  g.fillRect(bx - 10, by, 21, 2);
  const lights: ZoneLight[] = [
    { x: kx, y: hy - 18, r: 46, col: [90, 230, 255], flicker: 0.2 },
    { x: cx - 92, y: hy + 40, r: 40, col: [120, 220, 200], flicker: 0 },
    { x: cx + 60, y: 0, r: 160, col: [110, 200, 230], flicker: 0 },
    { x: cx - 140, y: 0, r: 120, col: [110, 200, 230], flicker: 0 },
  ];
  const rays = [cx - 170, cx - 60, cx + 30, cx + 130];
  return { cv, lights, ambient: [96, 146, 164], weather: 'bubbles', waterY: -1, waterX0: 0, waterX1: 0, rays };
}

const PAINTERS = [cemetery, mangrove, swamp, volcano, ys];

/** Décor de l'acte `act` (1–5) pour un canevas d'art de `W` × `H`. */
export function buildBackdrop(act: number, W: number, H: number): Backdrop {
  const p = PAINTERS[Math.max(0, Math.min(PAINTERS.length - 1, act - 1))];
  return p(W, H);
}
