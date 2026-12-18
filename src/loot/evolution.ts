/**
 * Armes évolutives (lot 2.3) : une arme portée compte les ennemis vaincus et passe des paliers ; chaque palier
 * ajoute +6 % à ses dégâts de base. Aucune part de hasard : le joueur voit le compteur et le palier suivant.
 */
export const EVO_THRESHOLDS = [25, 100, 300] as const;
export const EVO_DMG = 0.06;
export const EVO_NAMES = ['', 'Aguerrie', 'Redoutée', 'Mythe des mers'] as const;

/** Palier atteint (0 à 3) pour un nombre d'ennemis vaincus. */
export function evolutionStage(kills: number): number {
  let s = 0;
  for (const t of EVO_THRESHOLDS) if (kills >= t) s++;
  return s;
}

/** Multiplicateur des dégâts de base de l'arme. */
export function evolutionMult(kills: number): number {
  return 1 + EVO_DMG * evolutionStage(kills);
}

/** Prochain seuil (ou `null` au dernier palier). */
export function nextEvolution(kills: number): number | null {
  return EVO_THRESHOLDS.find((t) => kills < t) ?? null;
}
