// Couche typée (D13) des icônes de Marée Morte (sprites-items.js copié tel quel).
import type { PB } from './pixel.js';
export declare function registerIcons(map: Record<string, (pb: PB, tint?: string) => void>): void;
export declare function hasIcon(icon: string): boolean;
/** Icône 16×16 (× scale), contour automatique, mise en cache. */
export declare function iconCanvas(icon: string, tint?: string, scale?: number): HTMLCanvasElement;
export declare function iconURL(icon: string, tint?: string): string;
