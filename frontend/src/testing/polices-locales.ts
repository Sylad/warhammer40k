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

/**
 * L281 — police de secours LARGE : polices web coupées, et la police de secours de `--serif` (Georgia) remplacée par
 * Inter du dépôt agrandie de 25 % (`size-adjust`), servie sous une adresse que `bloquerPolicesWeb` ne coupe pas. Le
 * logo « WARHAMMER 40,000 » y fait ~11 % de plus qu'en DejaVu Serif Bold (police de secours relevée dans Firefox par
 * la relecture de L219, la plus large des polices du poste) : un cas plus dur que les postes connus, identique en CI
 * comme en local (aucune police du système). Vérifier `policeDeSecoursChargee(page)` avant de mesurer.
 */
export const POLICE_SECOURS_LARGE = { famille: 'Georgia', fichier: 'inter-latin.woff2', agrandissement: 125 } as const;

/** `agrandissement` (%, L283 r2) : une police de secours plus large encore que le cas de L281, pour prouver qu'une marge
 *  de la barre ne dépend pas du rendu des polices. */
export async function policeDeSecoursLarge(page: Page, agrandissement: number = POLICE_SECOURS_LARGE.agrandissement): Promise<void> {
  const { readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { DIST } = await import('./dist-server');
  const body = await readFile(join(DIST, 'polices', POLICE_SECOURS_LARGE.fichier));
  await bloquerPolicesWeb(page);
  await page.route('**/l281-secours-large.woff2', (r) => r.fulfill({ body, contentType: 'font/woff2' }));
  const css = `@font-face { font-family: ${POLICE_SECOURS_LARGE.famille}; src: url(/l281-secours-large.woff2) format('woff2');`
    + ` font-weight: 100 900; size-adjust: ${agrandissement}%; }`;
  await page.addInitScript((regle) => {
    const poser = () => {
      const s = document.createElement('style');
      s.id = 'l281-secours-large';
      s.textContent = regle;
      document.head.append(s);
    };
    if (document.head) poser();
    else document.addEventListener('DOMContentLoaded', poser);
  }, css);
}

/** La police de secours large est réellement chargée (sinon le test mesurerait la police du système). */
export function policeDeSecoursChargee(page: Page): Promise<boolean> {
  return page.evaluate(async (famille) => {
    await document.fonts.load(`700 1em ${famille}`);
    await document.fonts.ready;
    return [...document.fonts].some((f) => f.family.replace(/['"]/g, '') === famille && f.status === 'loaded');
  }, POLICE_SECOURS_LARGE.famille);
}
