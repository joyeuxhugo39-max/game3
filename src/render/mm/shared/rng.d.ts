// Déclarations pour rng.js (copie de Marée Morte).
export declare function mulberry32(seed: number): () => number;
export declare function hash2(x: number, y: number, seed?: number): number;
export declare function valueNoise(x: number, y: number, seed?: number): number;
export declare function fbm(x: number, y: number, seed?: number, oct?: number): number;
