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
  rarity: Rarity;
  uniqueId?: string;
  /** Palette forcée [ombre, moyen, reflet]. */
  metal?: [string, string, string];
  glow?: string;
}

const iconCache = new Map<string, HTMLCanvasElement>();

export function specForItem(item: { baseId: string; rarity: Rarity; uniqueId?: string }): IconSpec {
  const base = BASES_BY_ID[item.baseId];
  const u = item.uniqueId ? UNIQUES_BY_ID[item.uniqueId] : undefined;
  return {
    icon: base?.icon ?? 'crossed-swords',
    rarity: item.rarity,
    uniqueId: item.uniqueId,
    metal: u?.palette.metal,
    glow: u?.palette.glow,
  };
}

/** Rend (avec cache) l'illustration d'un objet sur un canvas carré. */
export function renderIcon(spec: IconSpec, size = 256): HTMLCanvasElement {
  const key = `${spec.icon}|${spec.rarity}|${spec.uniqueId ?? ''}|${size}`;
  const hit = iconCache.get(key);
  if (hit) return hit;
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
  const key = `${spec.icon}|${spec.rarity}|${spec.uniqueId ?? ''}|${size}`;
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

/** Icônes d'armes dont la pointe est dessinée en bas à droite (les autres : en haut à droite). */
const TIP_DOWN = new Set(['bloody-sword', 'bowie-knife', 'plain-dagger', 'stiletto', 'curvy-knife', 'bone-knife', 'barbed-arrow', 'spine-arrow']);
const weaponCache = new Map<string, HTMLCanvasElement>();

/** Sprite d'arme normalisé : pointe toujours en haut à droite (tenue en main). */
export function weaponSprite(spec: IconSpec, size = 128): HTMLCanvasElement {
  const src = renderIcon(spec, size);
  if (!TIP_DOWN.has(spec.icon)) return src;
  const key = `${spec.icon}|${spec.rarity}|${spec.uniqueId ?? ''}|${size}`;
  let c = weaponCache.get(key);
  if (!c) {
    c = createCanvas(size, size);
    const g = c.getContext('2d')!;
    g.translate(0, size);
    g.scale(1, -1);
    g.drawImage(src, 0, 0);
    weaponCache.set(key, c);
  }
  return c;
}
