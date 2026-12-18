// Couche typée (D13) des armes de Marée Morte (weapons.js copié tel quel).
import type { PB } from './pixel.js';
/** Descriptif d'arme (`form`) : famille `k` (blade, blunt, pole, staff, whip, gun…) et pièces/matériaux. */
export interface WeaponForm { k?: string; [part: string]: unknown }
export interface HeldWeapon { cv: HTMLCanvasElement; gx: number; gy: number; w: number; h: number; glow: string | null; thrust: boolean }
export declare const MAT: Record<string, number[]>;
export declare function drawWeaponIcon(pb: PB, f: WeaponForm | undefined): void;
export declare function heldWeapon(f: WeaponForm | null | undefined, key?: string): HeldWeapon | null;
