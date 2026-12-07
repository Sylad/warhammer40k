// L46 / L219 r2 — balayage px par px de la barre du haut, de 320 à 1800 px, avec et sans pastille « 9+ ».
// L260 : sorti de search-hint.e2e.spec.ts (~424 s à lui seul, plus long que la cible de 7 min par job de CI moins
// l'installation) ; chaque configuration est jouée par son fichier search-hint-balayage-<clé>.e2e.spec.ts, que
// scripts/e2e-parties.mjs peut placer dans des jobs différents. Une configuration ajoutée ici sans son fichier rend
// rouge ci-frontend-checks.test.mjs (L260 R2).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { bloquerPolicesWeb } from '../../../testing/polices-locales';

// Relecture : « Ctrl K » (plus large que « ⌘K ») faisait défiler la page de 421 à 435 px (barre
// à 437 px de contenu pour 421 px de large) : l'indication ne se masquait qu'à 26,25em (420 px).
// Avec la pastille (« ☰ Menu 9+ » au-delà de 26,25em), le défilement allait jusqu'à 465 px, et
// jusqu'à 454 px sur Mac. Balayage px par px, avec et sans pastille, dans les configurations de la
// barre du haut (topbar.e2e.spec.ts) et sur Mac. L46 : police par défaut 18 / 20 px aussi dès
// 320 px (avant : à partir de 400 px, « ⚜ WARHAMMER 40,000 » + « ☰ Menu » débordait déjà).
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
export const CONFIGS_BALAYAGE = {
  web: { name: 'polices web', fontSize: 16, webFonts: true, mac: false, from: 320 },
  bloquees: { name: 'polices web bloquées', fontSize: 16, webFonts: false, mac: false, from: 320 },
  'police-18': { name: 'police par défaut 18 px', fontSize: 18, webFonts: true, mac: false, from: 320 },
  'police-20': { name: 'police par défaut 20 px', fontSize: 20, webFonts: true, mac: false, from: 320 },
  mac: { name: 'Mac (« ⌘K »)', fontSize: 16, webFonts: true, mac: true, from: 320 },
} as const;
const news = (n: number) => ({
  project: 'warhammer40k', generated: '',
  entries: Array.from({ length: n }, (_, i) => ({ slug: `n${i}`, title: `N${i}`, date: '2026-10-01', lots: [], captures: [], html: '' })),
});

export type CleBalayage = keyof typeof CONFIGS_BALAYAGE;

/** Déclare les deux balayages (avec et sans pastille) d'une configuration de la barre. */
export async function balayerLaBarre(cle: CleBalayage): Promise<void> {
  const cfg = CONFIGS_BALAYAGE[cle];
  const { built, stale } = distState(['src/app/layout/main-layout/main-layout.component.ts']);
  let chromium: typeof import('playwright-core').chromium | null = null;
  try {
    chromium = (await import('playwright-core')).chromium;
  } catch {
    chromium = null;
  }

  describe.skipIf(!built || !chromium)(`barre du haut balayée de 320 à 1800 px, ${cfg.name} (navigateur, dist) — L46, L219 r2`, () => {
    let server: Server;
    let browser: Browser;
    let base: string;
    beforeAll(async () => {
      ({ base, server } = await startDistServer());
      // Barre de défilement VISIBLE (celle du site, 6 px) : Playwright sans écran lance Chromium avec
      // --hide-scrollbars, ce qui masquait le débordement de 1 à 3 px à 320 px (WCAG 1.4.10).
      browser = await chromium!.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
    });
    afterAll(async () => {
      await browser?.close();
      server?.close();
    });

    it('application construite à jour (sinon : ng build)', () => {
      expect(stale).toBe(false);
    });

    for (const badge of [true, false]) {
      it(`${cfg.name}, ${badge ? 'pastille « 9+ »' : 'sans pastille'} — de ${cfg.from} à 1800 px, chaque largeur : aucun défilement horizontal, barre dans ses marges, logo dans sa hauteur, recherche entière à l’écran`, async () => {
        const context = await browser.newContext({ viewport: { width: cfg.from, height: 600 }, ...(cfg.mac ? { userAgent: MAC_UA } : {}) });
        const page = await context.newPage();
        if (cfg.fontSize !== 16) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Page.setFontSizes', { fontSizes: { standard: cfg.fontSize } });
        }
        if (!cfg.webFonts) await bloquerPolicesWeb(page);
        await page.addInitScript(() => localStorage.setItem('wh40k.news.seen-v1', JSON.stringify({ date: '2026-09-01', slugs: [] })));
        await page.route('**/nouveautes-data/nouveautes.json', (r) => r.fulfill({ json: news(badge ? 12 : 0) }));
        await page.goto(`${base}/about`);
        await page.waitForSelector('.nav-search-kbd', { state: 'attached' });
        await page.evaluate(() => document.fonts.ready);
        expect((await page.locator('.nav-search-kbd').textContent())!.trim()).toBe(cfg.mac ? '⌘K' : 'Ctrl K');
        expect(await page.locator('.menu-toggle .news-badge').count()).toBe(badge ? 1 : 0);
        const bad: number[] = [];
        for (let width = cfg.from; width <= 1800; width++) {
          await page.setViewportSize({ width, height: 600 });
          const m = await page.evaluate(() => {
            const s = document.querySelector('.nav-search-btn')!.getBoundingClientRect();
            // L219 : le logo reste dans la hauteur de la barre (police 20 px à 620 px : deux lignes de 74 px pour 70).
            const barre = document.querySelector('.topbar')!.getBoundingClientRect();
            const logo = document.querySelector('.brand strong')!.getBoundingClientRect();
            // L219 r2 : la barre ne déborde pas de sa boîte de contenu (marge droite comprise). Polices web bloquées,
            // police de secours plus large d'une machine à l'autre : de 496 à 513 px, le bouton « Menu » mangeait les
            // 18 px de marge, puis la page défilait (9 px à 505 px chez le relecteur) ; ici, la marge seule le montre.
            const cs = getComputedStyle(document.querySelector('.topbar')!);
            const dernier = document.querySelector('.topbar-actions')!.getBoundingClientRect();
            const premier = document.querySelector('.brand')!.getBoundingClientRect();
            return {
              pleine: dernier.right > barre.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth) + 0.5
                || premier.left < barre.left + parseFloat(cs.paddingLeft) - 0.5,
              scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              on: s.left >= 0 && s.right <= innerWidth,
              logo: logo.top >= barre.top - 0.5 && logo.bottom <= barre.bottom + 0.5,
            };
          });
          if (m.scroll > 0 || !m.on || !m.logo || m.pleine) bad.push(width);
        }
        await context.close();
        // Plages (« 320–324 px »), pas une liste de 50 largeurs : lisible quand elle échoue.
        const plages = bad.reduce<string[]>((acc, w, i) => (bad[i - 1] === w - 1 ? [...acc.slice(0, -1), `${acc[acc.length - 1].split(/[ –]/)[0]}–${w} px`] : [...acc, `${w} px`]), []);
        expect(plages).toEqual([]);
      }, 180_000);
    }
  });
}
