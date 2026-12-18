/**
 * Couche typée du pixel art de Marée Morte (D13, D17) : affichage net, à échelle entière, sans lissage.
 *
 * Les dessins viennent du code copié dans `src/render/mm/` (feuilles de personnages, armes, icônes, décors).
 * Ici, seulement la façon de les poser à l'écran : en pixels de l'appareil, coordonnées arrondies, et un
 * multiple entier de la taille d'origine pour que chaque pixel d'art reste un carré net.
 */
import type { CharSheet } from '../mm/client/render/sprites-chars.js';

export type { CharSheet };
export { PB, mix, shade, rampOf } from '../mm/client/render/pixel.js';
export { humanSheet, mobSheet, MOB_LOOKS, parrotSheet, portraitOf, weaponSprite } from '../mm/client/render/sprites-chars.js';
export { heldWeapon, drawWeaponIcon, MAT } from '../mm/client/render/weapons.js';
export { iconCanvas } from '../mm/client/render/sprites-items.js';
export { textCanvas, textWidth } from '../mm/client/render/font.js';

/** Direction d'une feuille de personnage de Marée Morte (ordre des lignes). */
export const Dir = { Down: 0, Left: 1, Right: 2, Up: 3 } as const;
export type Dir = (typeof Dir)[keyof typeof Dir];

/**
 * Échelle entière d'un pixel d'art : la plus proche de `wanted` (pixels de l'appareil par pixel d'art), au moins 1.
 * Sous 1,5 on garde 1 (une échelle fractionnaire déformerait les pixels).
 */
export function integerScale(wanted: number): number {
  if (!Number.isFinite(wanted) || wanted < 1.5) return 1;
  return Math.max(1, Math.round(wanted));
}

/** Rectangle source d'une image de feuille (direction × pas). */
export function frameRect(sheet: CharSheet, dir: Dir, frame: number): { sx: number; sy: number; sw: number; sh: number } {
  const f = ((frame % 4) + 4) % 4;
  return { sx: f * sheet.fw, sy: dir * sheet.fh, sw: sheet.fw, sh: sheet.fh };
}

/**
 * Pose une image (ou une partie) à l'échelle entière `scale`, ancrée en (`x`, `y`) pixels de l'appareil,
 * l'ancre étant le point (`ax`, `ay`) de l'image source. Lissage coupé, coordonnées arrondies.
 */
export function blitPixel(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  x: number,
  y: number,
  scale: number,
  ax = 0,
  ay = 0,
  flip = false,
): void {
  const s = Math.max(1, Math.round(scale));
  const dx = Math.round(x - ax * s);
  const dy = Math.round(y - ay * s);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  if (flip) {
    ctx.translate(Math.round(x) * 2, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, sx, sy, sw, sh, dx, dy, sw * s, sh * s);
  ctx.restore();
}

/** Pose une image de personnage (ancre aux pieds). */
export function drawCharFrame(
  ctx: CanvasRenderingContext2D,
  sheet: CharSheet,
  dir: Dir,
  frame: number,
  x: number,
  y: number,
  scale: number,
): void {
  const r = frameRect(sheet, dir, frame);
  blitPixel(ctx, sheet.cv, r.sx, r.sy, r.sw, r.sh, x, y, scale, sheet.ax, sheet.ay);
}
