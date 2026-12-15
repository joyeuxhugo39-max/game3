/**
 * Playwright — contrôle visuel de LOOT RUSH.
 *
 * Projets :
 *  - smoke  : interactions réelles (clics, clavier, sauvegarde, donjon).
 *  - visual : régression visuelle (captures comparées aux références).
 *  - tools  : outils à la demande (captures de scènes, planches d'animation),
 *             lancés via `npm run visual:capture` / `npm run visual:anim`.
 *
 * Le rendu WebGL passe par SwiftShader (logiciel) : identique d'une exécution à
 * l'autre sur une même plateforme. Les références sont donc rangées par
 * plateforme (voir TESTING_GUIDE.md).
 */
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{arg}{ext}',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      // Rendu déterministe (graine, horloge simulée, animations DOM pilotées : e2e/harness.ts ;
      // rastérisation stable : --disable-partial-raster ci-dessous). Comparaison exacte :
      // aucun pixel ne peut changer, d'aucun niveau. (L'ancien seuil 0,1 laissait passer un écart
      // de ~80/255 ; voir TESTING_GUIDE.md › Contre-tests.)
      maxDiffPixels: 0,
      threshold: 0,
      animations: 'disabled',
      caret: 'hide',
      stylePath: 'e2e/screenshot.css',
    },
  },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    trace: 'off',
    launchOptions: {
      // WebGL logiciel stable en headless (Linux, CI, conteneurs).
      // --disable-partial-raster : sans lui, une page figée alterne entre 2-3 rendus (anticrénelage
      // des bords d'éléments pivotés selon la zone de tuile re-rastérisée) ; mesuré par
      // e2e/tools/stability.spec.ts : 10 captures identiques sur 10 avec, 2-3 variantes sans.
      args: [
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--disable-partial-raster',
        '--autoplay-policy=no-user-gesture-required',
      ],
    },
  },
  projects: [
    { name: 'smoke', testMatch: 'smoke.spec.ts' },
    { name: 'visual', testMatch: 'visual.spec.ts' },
    { name: 'tools', testMatch: 'tools/*.spec.ts' },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: 'ignore',
  },
});
