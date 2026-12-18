// Couche typée (D13) des personnages de Marée Morte (sprites-chars.js copié tel quel).
import type { PB } from './pixel.js';
export interface CharLook {
  skin?: number | string; undead?: number; hunch?: number; hair?: number; hairStyle?: string; beard?: number; beardCol?: number;
  top?: string; topCol?: string; pants?: string; boots?: string; hat?: string; hatCol?: string; eye?: string; eyeCol?: number;
  cape?: string; claws?: number; big?: number; skel?: number; bones?: number[]; dog?: number; fur?: number[]; wound?: number;
  crab?: number[]; golem?: number; rock?: number[]; fire?: number[]; seed?: number;
}
export interface FrameMeta { eyes: [number, number][]; hand: [number, number] }
/** Feuille 4 directions (lignes : bas, gauche, droite, haut) × 4 images (pas). */
export interface CharSheet { cv: HTMLCanvasElement; meta: FrameMeta[][]; fw: number; fh: number; ax: number; ay: number; white: HTMLCanvasElement | null }
export declare const FW: number, FH: number, AX: number, AY: number;
export declare const SKINS: number[][];
export declare const UNDEAD_SKINS: Record<string, number[]>;
export declare const HAIRS: number[][];
export declare const CLOTH: Record<string, number[]>;
export declare const CLOTH_KEYS: string[];
export declare const LOOK_PARTS: { top: string[]; hairStyle: string[]; hat: string[] };
export declare const MOB_LOOKS: Record<string, CharLook>;
export declare function humanSheet(look: CharLook): CharSheet;
export declare function mobSheet(kind: string): CharSheet;
export declare function whiteSheet(s: CharSheet): HTMLCanvasElement;
export declare function parrotSheet(): CharSheet;
export declare function catSheet(col: string): CharSheet;
export interface HeldSprite { cv: HTMLCanvasElement; gx: number; gy: number; w?: number; h?: number }
export declare function weaponSprite(kind: string, tint?: string): HeldSprite;
export declare function portraitOf(sheet: CharSheet): HTMLCanvasElement;
export type { PB };
