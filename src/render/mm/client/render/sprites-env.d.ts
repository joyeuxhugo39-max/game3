// Couche typée (D13) des décors de Marée Morte (sprites-env.js copié tel quel).
import type { PB } from './pixel.js';
export interface EnvSprite { cv: HTMLCanvasElement; ax: number; ay: number; w: number; h: number; [k: string]: unknown }
export declare const LEAF: number[], JLEAF: number[], STONE: number[], WOOD: number[], IRON: number[], GOLD: number[], BONE: number[];
export declare const mk: (pb: PB, ax: number, ay: number, extra?: Record<string, unknown>) => EnvSprite;
export declare function buildEnvSprites(): Record<string, EnvSprite[]>;
