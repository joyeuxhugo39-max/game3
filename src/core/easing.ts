/**
 * Fonctions d'easing (t ∈ [0,1] → valeur). Comprend anticipation, overshoot,
 * ressorts et rebonds pour donner du poids aux animations.
 */
export type Ease = (t: number) => number;

const PI = Math.PI;

export const linear: Ease = (t) => t;
export const inQuad: Ease = (t) => t * t;
export const outQuad: Ease = (t) => 1 - (1 - t) * (1 - t);
export const inOutQuad: Ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const inCubic: Ease = (t) => t * t * t;
export const outCubic: Ease = (t) => 1 - Math.pow(1 - t, 3);
export const inOutCubic: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const inQuart: Ease = (t) => t * t * t * t;
export const outQuart: Ease = (t) => 1 - Math.pow(1 - t, 4);
export const inOutQuart: Ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2);
export const outQuint: Ease = (t) => 1 - Math.pow(1 - t, 5);
export const inExpo: Ease = (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10));
export const outExpo: Ease = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const inOutExpo: Ease = (t) =>
  t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2;
export const inOutSine: Ease = (t) => -(Math.cos(PI * t) - 1) / 2;
export const outSine: Ease = (t) => Math.sin((t * PI) / 2);
export const inSine: Ease = (t) => 1 - Math.cos((t * PI) / 2);

/** Anticipation : recule avant d'avancer. */
export const inBack = (s = 1.70158): Ease => (t) => (s + 1) * t * t * t - s * t * t;
/** Overshoot : dépasse puis revient. */
export const outBack = (s = 1.70158): Ease => (t) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const inOutBack = (s = 1.70158): Ease => {
  const c2 = s * 1.525;
  return (t) =>
    t < 0.5
      ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
      : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
};

export const outElastic = (amp = 1, period = 0.3): Ease => (t) => {
  if (t === 0 || t === 1) return t;
  const s = (period / (2 * PI)) * Math.asin(1 / Math.max(1, amp));
  return Math.max(1, amp) * Math.pow(2, -10 * t) * Math.sin(((t - s) * (2 * PI)) / period) + 1;
};

export const outBounce: Ease = (t) => {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
};

/**
 * Ressort amorti analytique : renvoie la position (0 → 1) d'un ressort lâché
 * depuis 0 vers 1. `zeta` < 1 = oscillations, `omega` = raideur.
 */
export const spring = (omega = 18, zeta = 0.38): Ease => (t) => {
  const tt = t * 1.6;
  if (zeta < 1) {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * omega * tt) * (Math.cos(wd * tt) + ((zeta * omega) / wd) * Math.sin(wd * tt));
  }
  return 1 - Math.exp(-omega * tt) * (1 + omega * tt);
};

/** Oscillation amortie autour de 0 (pour les impulsions : squash, recul…). */
export const dampedWave = (freq = 3, decay = 5): Ease => (t) => Math.sin(t * PI * 2 * freq) * Math.exp(-decay * t);

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Progression normalisée de t dans [a, b], easée. */
export function seg(t: number, a: number, b: number, ease: Ease = linear): number {
  if (b <= a) return t >= b ? 1 : 0;
  return ease(clamp01((t - a) / (b - a)));
}
