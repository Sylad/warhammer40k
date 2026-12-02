// @vitest-environment node
// L196 (revue L13) — /lore/concepts, application construite (dist), polices web bloquées :
//   M1 — à 1440 px, polices bloquées puis vraie police Inter (src/testing/polices-locales.ts), aucune ligne du texte long d'un concept (p.loreLong) ne dépasse 80 caractères (D3 de
//        docs/densite/regles.md, 40 à 80) ; avant : boîte de 980 px, ~124 caractères par ligne. Lignes
//        comptées par les boîtes des mots (Range.getClientRects, regroupées par leur haut) ;
//   M2 — à 390 px, la page ne défile pas en largeur ;
//   M3 — aucun texte affiché de la page ne contient « /lore/ » (carte « L'Empereur » : « Lien vers la fiche
//        Empereur (/lore/emperor) »).
//   M4 — L196/t1 : à 1440 et 2560 px, « Faits clés » (aside.concept-side) suit le texte : de 28 à 64 px entre le bord droit
//        de la colonne de texte (p.description, p.loreLong, citation) et l'aside, sur la même rangée ; avant : 548 et
//        1034 px de vide (grille en 1fr 280px, texte borné à 28.75rem).
// Chromium via playwright-core (sauté s'il manque).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { servirPolicesLocales } from '../../../testing/polices-locales';

const { built, stale } = distState(['src/app/features/lore-concepts/lore-concepts.component.scss', 'src/app/features/lore-concepts/lore-concepts.component.ts']);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const MAX_CARACTERES = 80;

const ECART_MAX = 64;

async function ouvrir(browser: Browser, base: string, width: number, polices = false): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  if (polices) await servirPolicesLocales(page);
  else await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(`${base}/lore/concepts`, { waitUntil: 'networkidle' });
  await page.locator('#contenu p.loreLong').first().waitFor({ timeout: 10_000 });
  if (polices) {
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('400 13.5px Inter'))).toBe(true);
  }
  return page;
}

/** Caractères par ligne de chaque p.loreLong : mots regroupés par le haut de leur boîte. */
const lignes = (page: Page) => page.evaluate(() => {
  const out: { concept: string; largeur: number; lignes: number[] }[] = [];
  const range = document.createRange();
  for (const p of document.querySelectorAll<HTMLElement>('#contenu p.loreLong')) {
    const parLigne = new Map<number, number>();
    const marche = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n = marche.nextNode(); n; n = marche.nextNode()) {
      for (const m of (n.textContent ?? '').matchAll(/\S+/g)) {
        range.setStart(n, m.index!);
        range.setEnd(n, m.index! + m[0].length);
        for (const r of Array.from(range.getClientRects())) {
          if (r.width === 0) continue;
          // Un mot coupé sur deux lignes compte sur chacune : majorant, prudent.
          const haut = Math.round(r.top);
          const cle = [...parLigne.keys()].find((k) => Math.abs(k - haut) <= 2) ?? haut;
          parLigne.set(cle, (parLigne.get(cle) ?? 0) + m[0].length + 1); // + l'espace qui suit
        }
      }
    }
    out.push({
      concept: p.closest('article')?.id ?? '?',
      largeur: Math.round(p.getBoundingClientRect().width),
      lignes: [...parLigne.values()].map((c) => c - 1),
    });
  }
  return out;
});

describe.skipIf(!built || !chromium)('/lore/concepts — largeur de lecture et libellés sans chemin (L196)', () => {
  let browser: Browser;
  let server: Server;
  let base: string;

  beforeAll(async () => {
    ({ base, server } = await startDistServer());
    browser = await chromium!.launch();
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  it('application construite à jour (sinon : ng build)', () => {
    expect(stale).toBe(false);
  });

  it.each([['polices bloquées', false], ['vraie police Inter', true]])(`M1 — 1440 px, %s : aucune ligne de loreLong au-delà de ${MAX_CARACTERES} caractères`, async (_nom, polices) => {
    const page = await ouvrir(browser, base, 1440, polices);
    try {
      const mesures = await lignes(page);
      expect(mesures.length).toBeGreaterThan(5);
      const ecarts = mesures.flatMap((m) => m.lignes
        .filter((c) => c > MAX_CARACTERES)
        .map((c) => `${m.concept} : ligne de ${c} caractères (boîte ${m.largeur} px)`));
      expect(ecarts).toEqual([]);
      // Les lignes restent des lignes de lecture, pas une colonne étroite (D3 : 40 au moins).
      const longues = mesures.map((m) => Math.max(...m.lignes));
      expect(Math.min(...longues)).toBeGreaterThanOrEqual(40);
    } finally {
      await page.close();
    }
  });

  it('M2 — 390 px : pas de défilement horizontal', async () => {
    const page = await ouvrir(browser, base, 390);
    try {
      const { scroll, client } = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll).toBeLessThanOrEqual(client);
    } finally {
      await page.close();
    }
  });

  it.each([1440, 2560])(`M4 — %i px : « Faits clés » à ${ECART_MAX} px au plus du texte, sur la même rangée`, async (width) => {
    const page = await ouvrir(browser, base, width);
    try {
      const mesures = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#contenu article')].map((a) => {
        const textes = [...a.querySelectorAll<HTMLElement>('.concept-main p.description, .concept-main p.loreLong, .concept-main .citation')];
        const droite = Math.max(...textes.map((t) => t.getBoundingClientRect().right));
        const side = a.querySelector<HTMLElement>('.concept-side')!.getBoundingClientRect();
        const main = a.querySelector<HTMLElement>('.concept-main')!.getBoundingClientRect();
        return { concept: a.id, ecart: Math.round(side.left - droite), memeRangee: Math.abs(side.top - main.top) <= 1 };
      }));
      expect(mesures.length).toBeGreaterThan(5);
      const ecarts = mesures
        .filter((m) => !m.memeRangee || m.ecart > ECART_MAX || m.ecart < 0)
        .map((m) => `${m.concept} : écart ${m.ecart} px${m.memeRangee ? '' : ', aside hors de la rangée'}`);
      expect(ecarts).toEqual([]);
    } finally {
      await page.close();
    }
  });

  it('M3 — aucun texte affiché ne contient « /lore/ » ni « Lien vers »', async () => {
    const page = await ouvrir(browser, base, 1440);
    try {
      const texte = await page.locator('#contenu').innerText();
      expect(texte).toContain('Maintenu en vie sur le Trône d\'Or');
      expect(texte).not.toContain('/lore/');
      expect(texte).not.toMatch(/Lien vers/i);
    } finally {
      await page.close();
    }
  });
});
