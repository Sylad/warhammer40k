// @vitest-environment node
// L269 — navigateur réel, application construite (dist). Revue UX de L141 (H2, 01-12) à 390 px : la puce « Lore »
// faisait sauter la page de 619 px (règle de L239 : en-tête des résultats pas entier → défilement jusqu'au haut des
// résultats ; ici 4 px de l'en-tête sous la fenêtre suffisaient à déclencher 463 px), et « Charger plus » défilait de
// 531 px (focus donné au premier ajout par `focus()`, que Chromium CENTRE dans la fenêtre). Le focus sur le premier
// ajout est voulu (le bouton disparaît, WCAG 2.4.3) ; le saut ne l'est pas.
// Critères mesurés :
//   S1 — puce de la barre (dans l'en-tête des résultats) cliquée sous le pointeur : la page défile au plus de ce qui
//        manquait pour que l'en-tête soit entier dans la fenêtre (rien s'il l'était), l'en-tête est ensuite entier, le
//        focus reste sur la puce, cochée ;
//   S2 — (L273, revue UX de L270, H1 : « Charger plus » défilait encore de 31 px pour les chaînes, de 155 à 171 px pour
//        les incontournables et les vidéos, de 183 px bouton juste sous la barre par l'ancrage de Chromium) chaque
//        « Charger plus » de la page, bouton au bas de la fenêtre (2 px), au milieu, ou juste sous la barre du haut :
//        la page ne défile PAS (scrollY à ±1 px, aussi pendant un éventuel glissé), le focus est sur le premier ajout,
//        dont la carte (qui dessine le focus, :focus-within) prend la place du bouton : au moins 24 px d'elle en vue sous
//        la barre ; l'ancrage de défilement est rendu ensuite.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { ouvrirPage } from '../../../testing/page-reglee';

const { built, stale } = distState([
  'src/app/features/videos/videos.component.ts',
  'src/app/core/utils/resultats-en-vue.ts',
  'src/app/core/utils/focus-au-plus-pres.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const TETE = '[data-testid="liste-videos"] > header';

describe.skipIf(!built || !chromium)('Vidéos : ni puce ni « Charger plus » ne font sauter la page (navigateur, dist) — L269', () => {
  let server: Server;
  let browser: Browser;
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

  async function ouvrir(width: number, reducedMotion: 'reduce' | 'no-preference' = 'reduce'): Promise<Page> {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion });
    await ouvrirPage(page, base + '/videos', '[data-testid="liste-videos"] .results-count');
    await page.evaluate(() => document.fonts.ready);
    return page;
  }

  /** Défile pour que le bas de `sel` soit à `bas` px du bas de la fenêtre. */
  const placer = (page: Page, sel: string, bas: number) =>
    page.evaluate(([s, b]) => {
      const r = document.querySelector(s as string)!.getBoundingClientRect();
      window.scrollBy({ top: r.bottom - (innerHeight - (b as number)), behavior: 'instant' });
    }, [sel, bas] as const);

  /** Fin du glissé éventuel : scrollY immobile sur 6 images ; puis pointeur hors des cartes (une carte survolée monte de
   *  quelques px sans réduction de mouvement, L270) et attente de sa transition. */
  async function repos(page: Page, motion: 'reduce' | 'no-preference') {
    await page.evaluate(async () => {
      const image = () => new Promise((r) => requestAnimationFrame(() => r(null)));
      for (let i = 0, stables = 0, y = -1; i < 120 && stables < 6; i++) {
        await image();
        stables = scrollY === y ? stables + 1 : 0;
        y = scrollY;
      }
    });
    await page.mouse.move(1, 1);
    if (motion !== 'reduce') await page.waitForTimeout(350);
  }

  const etat = (page: Page) => page.evaluate((tete) => {
    const marge = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const t = document.querySelector(tete)!.getBoundingClientRect();
    const a = document.activeElement as HTMLElement;
    const f = a.getBoundingClientRect();
    // ce qui manque pour que l'en-tête soit entier sous la barre
    const manque = Math.max(0, t.bottom - innerHeight, marge - t.top);
    return { y: Math.round(scrollY), marge, fenetre: innerHeight, teteHaut: t.top, teteBas: t.bottom, manque, focusHaut: f.top, focusBas: f.bottom, focus: a.className, texte: (a.textContent ?? '').trim().slice(0, 40) };
  }, TETE);

  // S1 — départs : puce à 10, 120, 200, 400 px du bas de la fenêtre (10 et 120 : la revue, en-tête coupé par le bas),
  // et puce juste sous la barre (en-tête coupé par le haut)
  for (const [width, motion] of [[390, 'reduce'], [390, 'no-preference'], [1440, 'reduce']] as const) {
    it(`S1 — ${width} px (${motion}) : puces Lore, Animations, Courte → défilement minimal, focus sur la puce`, async () => {
      const page = await ouvrir(width, motion);
      try {
        for (const puce of ['Lore', 'Animations', 'Courte']) {
          const loc = page.locator('.toolbar .filter', { hasText: puce });
          for (const bas of [10, 120, 200, 400, 'haut'] as const) {
            await page.locator('.toolbar .filter', { hasText: 'Tous' }).click();
            await repos(page, motion);
            if (bas === 'haut') {
              await page.evaluate(() => {
                const r = document.querySelector('.toolbar .filter')!.getBoundingClientRect();
                const m = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
                window.scrollBy({ top: r.top - m - 4, behavior: 'instant' });
              });
            } else await placer(page, `.toolbar .filter[data-filtre]:nth-child(${['Tous', 'Lore', 'Animations', 'Officiel', 'FR', 'EN', 'Courte', 'Long format'].indexOf(puce) + 1})`, bas);
            const avant = await etat(page);
            const box = (await loc.boundingBox())!;
            expect(box.y >= avant.marge && box.y + box.height <= avant.fenetre, `puce ${puce} à ${box.y} px`).toBe(true);
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            await repos(page, motion);
            const apres = await etat(page);
            const ctx = `${puce}, départ ${bas} : scrollY ${avant.y} → ${apres.y}, il manquait ${Math.round(avant.manque)} px, en-tête ${Math.round(apres.teteHaut)}–${Math.round(apres.teteBas)} (fenêtre ${apres.fenetre})`;
            expect(Math.abs(apres.y - avant.y), ctx).toBeLessThanOrEqual(Math.ceil(avant.manque) + 1);
            expect(apres.manque, ctx).toBeLessThanOrEqual(2);
            expect(apres.texte, ctx).toBe(puce);
            expect(await loc.getAttribute('aria-checked')).toBe('true');
          }
        }
      } finally {
        await page.close();
      }
    });
  }

  // S2 (L273) — chaque « Charger plus » de la page : au bas de l'écran (2 px), au milieu, juste sous la barre du haut
  const BOUTONS = [
    ["d'incontournables", '.featured-grid ~ .load-more-row .load-more', '.featured-grid .card-link'],
    ['de chaînes', '.channel-grid ~ .load-more-row .load-more', '.channel-grid .channel-card'],
    ['de vidéos', '[data-testid="liste-videos"] .load-more-row .load-more', '[data-testid="liste-videos"] .card-link'],
  ] as const;
  for (const [width, motion] of [[390, 'reduce'], [390, 'no-preference'], [1440, 'reduce']] as const) {
    for (const [nom, bouton, items] of BOUTONS) {
      for (const bas of [2, 300, 'haut'] as const) {
        it(`S2 (L273) — ${width} px (${motion}) : « Charger plus ${nom} » ${bas === 'haut' ? 'sous la barre' : `à ${bas} px du bas`} → aucun défilement, focus sur le premier ajout en vue`, async () => {
          const page = await ouvrir(width, motion);
          try {
            const btn = page.locator(bouton);
            if (!(await btn.count())) return; // tout tient déjà sans bouton à cette largeur (chaînes au bureau)
            if (bas === 'haut') {
              await page.evaluate((s) => {
                const r = document.querySelector(s)!.getBoundingClientRect();
                const m = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
                window.scrollBy({ top: r.top - m - 2, behavior: 'instant' });
              }, bouton);
            } else await placer(page, bouton, bas);
            const avant = await etat(page);
            const n = await page.locator(items).count();
            const box = (await btn.boundingBox())!;
            // scrollY relevé à chaque image pendant 1 s après le clic : ni saut ni glissé, même passager
            const trace = page.evaluate(async () => {
              const ys: number[] = [];
              const fin = performance.now() + 1000;
              while (performance.now() < fin) {
                ys.push(Math.round(scrollY));
                await new Promise((r) => requestAnimationFrame(() => r(null)));
              }
              return ys;
            });
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            const ys = await trace;
            await repos(page, motion);
            const apres = await page.evaluate((sel) => {
              const a = document.activeElement as HTMLElement;
              const c = (a.closest('.video-card') ?? a).getBoundingClientRect();
              const marge = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
              return {
                y: Math.round(scrollY), carteHaut: c.top, carteBas: c.bottom,
                enVue: Math.min(c.bottom, innerHeight) - Math.max(c.top, marge),
                ancrage: document.documentElement.style.overflowAnchor,
                index: [...document.querySelectorAll(sel)].indexOf(a),
              };
            }, items);
            const ctx = `${nom} : bouton ${Math.round(box.y)}–${Math.round(box.y + box.height)}, scrollY ${avant.y} → ${apres.y} (trace ${Math.min(...ys)}–${Math.max(...ys)}), carte focalisée ${Math.round(apres.carteHaut)}–${Math.round(apres.carteBas)} (fenêtre ${avant.fenetre}, barre ${avant.marge})`;
            expect(Math.abs(apres.y - avant.y), ctx).toBeLessThanOrEqual(1);
            expect(Math.max(...ys.map((y) => Math.abs(y - avant.y))), ctx).toBeLessThanOrEqual(1);
            expect(apres.index, ctx).toBe(n);
            expect(apres.enVue, ctx).toBeGreaterThanOrEqual(24);
            expect(apres.ancrage, ctx).toBe('');
          } finally {
            await page.close();
          }
        });
      }
    }
  }
});
