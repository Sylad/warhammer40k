import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { acceptationOnly } from './scripts/acceptation-runner.mjs';
import { sansEcran } from './scripts/navigateur-sans-ecran.mjs';

// L134 : Chromium sans l'écran du poste (WSLg), comme en CI — les processus de test héritent de cet environnement.
sansEcran();

// Commande dédiée (orchestrate.accept) : seulement les fichiers du lot (CADENCE_ACCEPTATION).
// Les chemins de l'acceptation sont relatifs à la racine du dépôt.
const root = path.resolve(__dirname, '..');
export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: false,
    reporters: ['default'],
    // L276 : goto rechargé si le réseau de la machine coupe une ressource locale (net::ERR_NETWORK_CHANGED)
    setupFiles: [path.resolve(__dirname, 'src/testing/e2e-setup.ts')],
    include: acceptationOnly().map((f) => path.resolve(root, f)),
  },
});
