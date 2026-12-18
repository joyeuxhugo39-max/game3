# Code de Marée Morte (même auteur), copié tel quel — D13, D17

Source : dépôt `joyeuxhugo39-max/maree-morte`, commit `72807c1`, mêmes chemins relatifs (`client/render/…`,
`shared/…`) pour que les `import` d'origine fonctionnent sans retouche.

- Ne pas réécrire ces fichiers : les relier au jeu par la couche TypeScript (`*.d.ts` à côté, `src/audio/AudioManager.ts`).
- Hasard : les copies appellent `Math.random` ; `AudioManager` les fait tourner sous un générateur propre à l'audio (leçon T3).
- Jamais copiés : `peernet.js`, `roomnet.js`, `net.js` (D1), serveur, scripts.
- Mise à jour depuis Marée Morte : recopier le fichier entier, puis `npm run check` et contrôle visuel.
