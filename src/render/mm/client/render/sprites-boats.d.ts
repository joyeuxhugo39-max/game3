// Couche typée (D13) des embarcations de Marée Morte (sprites-boats.js copié tel quel).
export interface BoatSail { cv: HTMLCanvasElement; x: number; y: number }
/** Une image d'embarcation vue de dessus : coque (ancre ax, ay) et voiles posées par-dessus. */
export interface BoatFrame { cv: HTMLCanvasElement; ax: number; ay: number; seat: [number, number]; sails: BoatSail[] }
/** Par modèle : 4 directions (0 bas, 1 gauche, 2 droite, 3 haut) × 2 images. */
export declare function boatSprites(): Record<string, BoatFrame[][]>;
