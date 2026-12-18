/**
 * Illustrations d'objets : tracés vectoriels (game-icons.net, CC BY 3.0)
 * rendus avec un métal dégradé, un biseau intérieur, un contour et une
 * lueur selon la rareté. Les uniques ont leur propre palette.
 */
import { ICON_PATHS } from '../assets/iconPaths';
import { RARITIES, Rarity } from '../config/gameConfig';
import { hexToRgb } from '../core/math';
import { BASES_BY_ID } from '../loot/itemData';
import { UNIQUES_BY_ID } from '../loot/uniques';
import { pixelItemIcon } from './pixel/ItemPixelIcons';
import { createCanvas } from './sprites';

const MATERIALS: Record<Rarity, [string, string, string]> = {
  [Rarity.Common]: ['#25221f', '#6d675d', '#cfc6b4'],
  [Rarity.Uncommon]: ['#17241b', '#5f8a6a', '#dcf5df'],
  [Rarity.Rare]: ['#111b31', '#4469a6', '#d2e4ff'],
  [Rarity.Epic]: ['#1b0f2e', '#6a3ea6', '#efdbff'],
  [Rarity.Legendary]: ['#3a2406', '#c08a24', '#fff0b8'],
  [Rarity.Mythic]: ['#12000a', '#7a0a2e', '#ffd0dc'],
};

const pathCache = new Map<string, Path2D>();

export function iconPath(name: string): Path2D {
  let p = pathCache.get(name);
  if (!p) {
    p = new Path2D(ICON_PATHS[name] ?? ICON_PATHS['crossed-swords'] ?? 'M0 0h512v512H0z');
    pathCache.set(name, p);
  }
  return p;
}

export interface IconSpec {
  icon: string;
  /** Base de l'objet : icône pixel de Marée Morte si elle existe (lot 2.1). */
  baseId?: string;
  /** Graine de variante (identifiant de l'objet). */
  seed?: string;
  element?: string;
  /** Lueur de rareté derrière l'icône pixel (vrai par défaut ; la scène du coffre a la sienne). */
  halo?: boolean;
  rarity: Rarity;
  uniqueId?: string;
  /** Palette forcée [ombre, moyen, reflet]. */
  metal?: [string, string, string];
  glow?: string;
}

const iconCache = new Map<string, HTMLCanvasElement>();

export function specForItem(item: { id?: string; baseId: string; rarity: Rarity; uniqueId?: string; element?: string }): IconSpec {
  const base = BASES_BY_ID[item.baseId];
  const u = item.uniqueId ? UNIQUES_BY_ID[item.uniqueId] : undefined;
  return {
    icon: base?.icon ?? 'crossed-swords',
    baseId: item.baseId,
    seed: item.id,
    element: item.element && item.element !== 'physical' ? item.element : base?.element,
    rarity: item.rarity,
    uniqueId: item.uniqueId,
    metal: u?.palette.metal,
    glow: u?.palette.glow,
  };
}

/** Rend (avec cache) l'illustration d'un objet sur un canvas carré. */
const keyOf = (spec: IconSpec, size: number) => `${spec.baseId ?? spec.icon}|${spec.rarity}|${spec.uniqueId ?? ''}|${spec.seed ?? ''}|${spec.element ?? ''}|${spec.halo === false ? 0 : 1}|${size}`;

/**
 * Icône pixel (lot 2.1) posée au centre d'un carré `size` à l'échelle entière la plus grande ; une lueur douce
 * de la couleur de rareté derrière les objets Épiques et au-delà.
 */
function renderPixel(spec: IconSpec, size: number): HTMLCanvasElement | null {
  if (!spec.baseId) return null;
  const scale = Math.max(1, Math.floor(size / 16));
  const px = pixelItemIcon({ baseId: spec.baseId, rarity: spec.rarity, seed: spec.seed, uniqueId: spec.uniqueId, element: spec.element }, scale);
  if (!px) return null;
  const c = createCanvas(size, size);
  const g = c.getContext('2d')!;
  if (spec.rarity >= Rarity.Epic && spec.halo !== false) {
    const { r, g: gg, b } = hexToRgb(spec.glow ?? RARITIES[spec.rarity].color);
    const rg = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    rg.addColorStop(0, `rgba(${r},${gg},${b},${spec.rarity >= Rarity.Legendary ? 0.32 : 0.22})`);
    rg.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = rg;
    g.fillRect(0, 0, size, size);
  }
  g.imageSmoothingEnabled = false;
  g.drawImage(px, Math.round((size - px.width) / 2), Math.round((size - px.height) / 2));
  return c;
}

export function renderIcon(spec: IconSpec, size = 256): HTMLCanvasElement {
  const key = keyOf(spec, size);
  const hit = iconCache.get(key);
  if (hit) return hit;
  const pixel = renderPixel(spec, size);
  if (pixel) {
    iconCache.set(key, pixel);
    return pixel;
  }
  const c = createCanvas(size, size);
  const g = c.getContext('2d')!;
  const path = iconPath(spec.icon);
  const metal = spec.metal ?? MATERIALS[spec.rarity];
  const glowHex = spec.glow ?? RARITIES[spec.rarity].color;
  const glow = hexToRgb(glowHex);
  const pad = size * 0.1;
  const s = (size - pad * 2) / 512;

  const inner = (fn: () => void) => {
    g.save();
    g.translate(pad, pad);
    g.scale(s, s);
    fn();
    g.restore();
  };

  // Lueur extérieure selon la rareté
  if (spec.rarity >= Rarity.Uncommon) {
    inner(() => {
      g.shadowColor = `rgba(${glow.r},${glow.g},${glow.b},${0.25 + spec.rarity * 0.12})`;
      g.shadowBlur = (10 + spec.rarity * 6) * (size / 256) / s * s;
      g.fillStyle = `rgba(${glow.r},${glow.g},${glow.b},0.9)`;
      g.fill(path);
      g.shadowBlur = 0;
    });
  }
  // Ombre portée + contour
  inner(() => {
    g.save();
    g.translate(10, 14);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fill(path);
    g.restore();
    g.lineJoin = 'round';
    g.strokeStyle = '#050405';
    g.lineWidth = 22;
    g.stroke(path);
  });
  // Remplissage métal
  inner(() => {
    const grd = g.createLinearGradient(0, 0, 512, 512);
    grd.addColorStop(0, metal[2]);
    grd.addColorStop(0.28, metal[1]);
    grd.addColorStop(0.46, metal[2]);
    grd.addColorStop(0.62, metal[1]);
    grd.addColorStop(1, metal[0]);
    g.fillStyle = grd;
    g.fill(path);
    // Biseau intérieur
    g.save();
    g.clip(path);
    const hi = g.createLinearGradient(0, 0, 0, 512);
    hi.addColorStop(0, 'rgba(255,255,255,0.32)');
    hi.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    hi.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = hi;
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 26;
    g.stroke(path);
    g.translate(-5, -6);
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 7;
    g.stroke(path);
    g.restore();
    // Liseré coloré pour les hautes raretés
    if (spec.rarity >= Rarity.Epic) {
      g.save();
      g.clip(path);
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = `rgba(${glow.r},${glow.g},${glow.b},${spec.rarity >= Rarity.Legendary ? 0.55 : 0.35})`;
      g.lineWidth = 12;
      g.stroke(path);
      g.restore();
    }
  });
  iconCache.set(key, c);
  return c;
}

/** Icône d'interface monochrome (teinte unique). */
export function renderGlyph(name: string, color: string, size = 64): HTMLCanvasElement {
  const key = `glyph|${name}|${color}|${size}`;
  const hit = iconCache.get(key);
  if (hit) return hit;
  const c = createCanvas(size, size);
  const g = c.getContext('2d')!;
  g.scale(size / 512, size / 512);
  g.fillStyle = color;
  g.fill(iconPath(name));
  iconCache.set(key, c);
  return c;
}

/** Données d'URL pour l'usage en CSS / <img>. */
const urlCache = new Map<string, string>();
export function iconDataUrl(spec: IconSpec, size = 128): string {
  const key = keyOf(spec, size);
  let u = urlCache.get(key);
  if (!u) {
    u = renderIcon(spec, size).toDataURL('image/png');
    urlCache.set(key, u);
  }
  return u;
}

export function glyphDataUrl(name: string, color: string, size = 64): string {
  const key = `g|${name}|${color}|${size}`;
  let u = urlCache.get(key);
  if (!u) {
    u = renderGlyph(name, color, size).toDataURL('image/png');
    urlCache.set(key, u);
  }
  return u;
}
