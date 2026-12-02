/**
 * L259 r1 — les vraies polices web (Cinzel, Inter) dans un test navigateur, sans réseau.
 *
 * Depuis L278, le site sert lui-même ses polices (`public/polices/`, déclarées par `src/styles/_polices.scss`) : le
 * serveur des e2e (`dist-server.ts`) les sert avec le reste du build, comme nginx en prod. Une page de test a donc
 * les vraies polices sans rien faire ; les fonctions ci-dessous servent à les retenir ou à les couper.
 */
import type { Page } from 'playwright-core';

/** Fichiers de police du site (`/polices/*.woff2`) et, par sûreté, Google Fonts (plus appelé depuis L278). */
export const POLICES_WEB = /\/polices\/[^/?#]+\.woff2(?:[?#]|$)|fonts\.(?:googleapis|gstatic)\.com/;

/** Coupe les polices web : la page se dessine avec la police de secours (cas « polices bloquées »). */
export function bloquerPolicesWeb(page: Page): Promise<void> {
  return page.route(POLICES_WEB, (r) => r.abort());
}

/** Polices du site servies normalement. `retenir` : les fichiers de police attendent l'appel de la fonction rendue
 *  (polices arrivées après le premier rendu, comme sur un réseau lent). */
export async function servirPolicesLocales(page: Page, retenir = false): Promise<() => void> {
  if (!retenir) return () => {};
  let liberer = () => {};
  const libres = new Promise<void>((r) => (liberer = r));
  await page.route(POLICES_WEB, async (route) => {
    await libres;
    return route.continue();
  });
  return liberer;
}

/** Attend les polices web et vérifie que Cinzel est réellement chargée (pas la police de secours). */
export function cinzelChargee(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((f) => f.family.replace(/['"]/g, '') === 'Cinzel' && f.status === 'loaded');
  });
}
