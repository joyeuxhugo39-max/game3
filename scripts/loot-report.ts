/**
 * Rapport d'équilibrage du loot (skill loot-balance) — lecture seule, n'écrit que dans artifacts/.
 *
 *   npm run loot:report                 (100 000 tirages par coffre, graine 20261215)
 *   npm run loot:report -- 1000000 42   (nombre de tirages, graine)
 *
 * Pour chaque coffre : probabilité affichée (normalisation de RaritySystem, la même que le jeu),
 * fréquence observée, écart en σ, puis effet de la Protection du Destin et probabilités cumulées.
 * Code de sortie 1 si un écart dépasse 4 σ ou si la protection dépasse le rang Rare.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { CHEST_ORDER, CHESTS, PITY, RARITIES, Rarity } from '../src/config/gameConfig';
import { Rng } from '../src/core/rng';
import { applyPity, buildRarityTable, chanceAtLeastOne, rollRarity } from '../src/loot/RaritySystem';

const N = Number(process.argv[2] ?? 100_000);
const SEED = Number(process.argv[3] ?? 20261215);
const pct = (p: number) => `${(p * 100).toFixed(p < 0.001 ? 5 : 3)} %`;
let failures = 0;
const out: string[] = [];
const say = (s = '') => {
  out.push(s);
  console.log(s);
};

say(`# Rapport de loot — ${N.toLocaleString('fr-FR')} tirages par coffre, graine ${SEED}`);
for (const id of CHEST_ORDER) {
  const chest = CHESTS[id];
  const table = buildRarityTable(chest.weights);
  const rng = new Rng(SEED ^ id.length * 7919);
  const u32 = () => rng.nextU32();
  const counts = new Array(RARITIES.length).fill(0);
  for (let i = 0; i < N; i++) counts[rollRarity(chest.weights, u32)]++;
  say(`\n## ${chest.name} (${id}) — somme des poids cibles ${chest.weights.reduce((a, b) => a + b, 0)}`);
  say('| Rareté | Poids cible | Affiché (normalisé) | Observé | Écart |');
  say('|---|---|---|---|---|');
  RARITIES.forEach((r, i) => {
    const p = table.probabilities[i];
    const obs = counts[i] / N;
    const sigma = Math.sqrt((p * (1 - p)) / N);
    const z = sigma > 0 ? (obs - p) / sigma : obs === 0 ? 0 : Infinity;
    if (Math.abs(z) > 4) failures++;
    say(`| ${r.name} | ${chest.weights[i]} | ${pct(p)} | ${pct(obs)} | ${Number.isFinite(z) ? `${z >= 0 ? '+' : ''}${z.toFixed(2)} σ` : '∞'}${Math.abs(z) > 4 ? ' ⚠' : ''} |`);
  });
}

// Protection du Destin sur le coffre ordinaire
const base = CHESTS.ordinary.weights;
const rng = new Rng(SEED);
const pity = { enabled: true, counter: 0 };
const counts = new Array(RARITIES.length).fill(0);
let promoted = 0;
let longest = 0;
let run = 0;
for (let i = 0; i < N; i++) {
  const r = applyPity(rollRarity(base, () => rng.nextU32()), pity);
  counts[r.rarity]++;
  if (r.promoted) {
    promoted++;
    if (r.rarity > PITY.promoteTo) failures++;
  }
  run = r.rarity >= Rarity.Rare ? 0 : run + 1;
  longest = Math.max(longest, run);
}
say(`\n## Protection du Destin (coffre ordinaire, seuil ${PITY.threshold}, promotion au plus ${RARITIES[PITY.promoteTo].name})`);
say(`- Promotions : ${promoted} (${pct(promoted / N)} des ouvertures) ; plus longue série sans Rare+ : ${longest} (≤ ${PITY.threshold - 1} attendu)`);
say(`- Part Épique+ avec protection : ${pct((counts[3] + counts[4] + counts[5]) / N)} (inchangée par construction)`);
if (longest > PITY.threshold - 1) failures++;

say('\n## Probabilités cumulées (coffre ordinaire, sans protection) — aucune garantie');
for (const [label, r] of [['Légendaire+', Rarity.Legendary], ['Mythique', Rarity.Mythic]] as const) {
  say(`- ${label} : 10 → ${pct(chanceAtLeastOne(base, r, 10))} · 100 → ${pct(chanceAtLeastOne(base, r, 100))} · 200 → ${pct(chanceAtLeastOne(base, r, 200))} · 1 000 → ${pct(chanceAtLeastOne(base, r, 1000))}`);
}

say(`\nVerdict : ${failures ? `${failures} anomalie(s) ⚠` : 'conforme (tous les écarts ≤ 4 σ, protection plafonnée au Rare)'}`);
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/loot-report.md', out.join('\n') + '\n');
console.log('\n→ artifacts/loot-report.md');
process.exit(failures ? 1 : 0);
