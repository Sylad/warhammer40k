// L134 (porte du 30-11) — les tests navigateur lancent Chromium sans fenêtre ; il ne doit pas voir l'écran du poste.
// Sous WSL, avec DISPLAY=:0 (WSLg) dans l'environnement, il ne produisait plus aucune image quand le serveur X de
// WSLg redémarrait : ni requestAnimationFrame ni capture, et chaque clic de Playwright attendait 30 s un élément
// « stable ». La CI n'a pas d'écran : les tests y tournent déjà ainsi.

/** Variables par lesquelles Chromium rejoint l'écran du poste. */
export const ECRAN = ['DISPLAY', 'WAYLAND_DISPLAY'];

/** Retire de `env` les variables d'écran ; rend les noms retirés. */
export function sansEcran(env = process.env) {
  const retirees = ECRAN.filter((v) => env[v] !== undefined);
  for (const v of retirees) delete env[v];
  return retirees;
}
