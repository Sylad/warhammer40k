/**
 * L276 — ouvrir une page dans un e2e sans `waitUntil: 'networkidle'`.
 *
 * `networkidle` attend 500 ms sans AUCUNE connexion de la page, externes comprises : en CI (réseau ouvert), /gallery
 * chargeait ses œuvres depuis static.wikia.nocookie.net et `page.goto` a dépassé 30 s (02-12, R5 de
 * texte-200-contenu-l253), alors que la porte locale était verte. Playwright le déconseille ; L113 l'avait déjà retiré
 * d'`ancres.e2e.spec.ts`.
 *
 * À la place : requêtes externes coupées (la page a le même état en CI et en local : vignettes en échec, posées tout
 * de suite), `domcontentloaded`, attente d'un élément de la page, puis « page réglée » — aucune requête de la page en
 * vol et polices posées, constaté sans interruption pendant `calmeMs` (le chargement d'une donnée ou d'une police ne
 * part qu'après le rendu qui la réclame). Une page qui ne se règle pas échoue en nommant les requêtes en vol.
 */
import type { Page, Request } from 'playwright-core';

/** Coupe toute requête hors du serveur local des e2e (aucune requête externe). */
export async function sansRequeteExterne(page: Page): Promise<void> {
  await page.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort());
}

export interface Reglage {
  /** Durée sans requête en vol ni police en chargement (ms) ; 100 par défaut. */
  calmeMs?: number;
  /** Délai au-delà duquel la page est déclarée non réglée (ms) ; 15 000 par défaut. */
  timeout?: number;
}

/**
 * Suit les requêtes de la page (à poser AVANT `goto`) ; la fonction rendue attend que la page soit réglée.
 * Une seule installation par page : elle vaut pour toutes les navigations suivantes.
 */
export function suivreRequetes(page: Page): (r?: Reglage) => Promise<void> {
  const enVol = new Set<Request>();
  page.on('request', (r) => { enVol.add(r); });
  const fin = (r: Request) => { enVol.delete(r); };
  page.on('requestfinished', fin);
  page.on('requestfailed', fin);
  return async ({ calmeMs = 100, timeout = 15_000 } = {}) => {
    const debut = Date.now();
    let calmeDepuis: number | null = null;
    for (;;) {
      // une image d'animation : les requêtes que réclame le dernier rendu sont parties
      const policesPosees = await page.evaluate(() => new Promise<boolean>((r) => requestAnimationFrame(() => r(document.fonts.status !== 'loading'))));
      const maintenant = Date.now();
      if (enVol.size === 0 && policesPosees) {
        calmeDepuis ??= maintenant;
        if (maintenant - calmeDepuis >= calmeMs) return;
      } else {
        calmeDepuis = null;
      }
      if (maintenant - debut > timeout) {
        const urls = [...enVol].map((r) => r.url()).slice(0, 5);
        throw new Error(`page non réglée après ${timeout} ms : ${enVol.size} requête(s) en vol ${JSON.stringify(urls)}, polices ${policesPosees ? 'posées' : 'en chargement'}`);
      }
      await page.waitForTimeout(50);
    }
  };
}

const suivies = new WeakMap<Page, (r?: Reglage) => Promise<void>>();

/**
 * Ouvre `url` : requêtes externes coupées, `domcontentloaded`, `selecteur` attendu (premier élément), page réglée.
 * Rend la fonction « page réglée » pour la réutiliser après un geste.
 */
export async function ouvrirPage(page: Page, url: string, selecteur: string, reglage: Reglage = {}): Promise<(r?: Reglage) => Promise<void>> {
  let reglee = suivies.get(page);
  if (!reglee) {
    await sansRequeteExterne(page);
    reglee = suivreRequetes(page);
    suivies.set(page, reglee);
  }
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator(selecteur).first().waitFor({ timeout: reglage.timeout ?? 15_000 });
  await reglee(reglage);
  return reglee;
}
