/**
 * Crédits (D7, D17, D19) : source unique, affichée dans Options › Crédits et recopiée dans `public/CREDITS.md`
 * (le test `tests/credits.test.ts` vérifie que chaque entrée y figure). Toute nouvelle ressource s'ajoute ici,
 * avec sa licence, avant d'entrer dans le jeu.
 */
export interface Credit {
  /** Ce qui est utilisé dans le jeu. */
  what: string;
  author: string;
  licence: 'CC0' | 'CC BY 3.0' | 'CC BY 4.0' | 'SIL OFL 1.1' | 'Même auteur';
  url: string;
}

export const CREDITS: readonly Credit[] = [
  {
    what: 'Graphismes (personnages, ennemis, boss, armes, icônes, décors, interface), musique générative et bruitages synthétisés',
    author: 'Marée Morte, du même auteur que ce jeu',
    licence: 'Même auteur',
    url: 'https://github.com/joyeuxhugo39-max/maree-morte',
  },
  {
    what: 'Icônes monochromes de l’interface',
    author: 'game-icons.net (Lorc, Delapouite, sbed)',
    licence: 'CC BY 3.0',
    url: 'https://game-icons.net',
  },
  { what: 'Texture de mur', author: 'ambientCG', licence: 'CC0', url: 'https://ambientcg.com' },
  { what: 'Polices Cinzel et Spectral', author: 'Natanael Gama ; Production Type', licence: 'SIL OFL 1.1', url: 'https://fonts.google.com' },
  { what: 'Police pixel Pixelify Sans (titres et étiquettes)', author: 'Stefie Justprince (The Pixelify Sans Project Authors)', licence: 'SIL OFL 1.1', url: 'https://github.com/eifetx/Pixelify-Sans' },
];
