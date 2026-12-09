// @vitest-environment node
// L288 (QA de L236/t5, 06-12) — actions rapides de /romans sans bond de la page. Avant : à 390 px, « Voir l'ordre de
// lecture » faisait défiler la page de 3253 px et « Continuer ma lecture » de 3337 px (le panneau était sous la liste,
// le clic ramenait au haut du bloc) ; à 1440 px, la note de l'ordre insérée ou retirée dans la barre d'outils décalait
// de 42 px la colonne latérale, donc le bouton cliqué. Attendus, tirés du constat de la QA : au clic, ni la page ni le
// bouton cliqué ne bougent (±1 px) ; quand la liste est empilée, son effet (note de l'onglet et début de la liste) est
// en vue sous le bouton ; un bouton tout en bas de la fenêtre fait défiler d'une demi-fenêtre au plus, bouton gardé à
// l'écran. Seule tolérance : la page raccourcie par le filtre, quand elle était défilée jusqu'en bas (butée du navigateur).
// Navigateur réel sur l'application construite (dist).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { ouvrirPage } from '../../../testing/page-reglee';

const { built, stale } = distState([
  'src/app/features/series/series.component.scss',
  'src/app/features/series/series.component.ts',
  'src/styles/_texte-agrandi.scss',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const ORDRE = "Voir l'ordre de lecture";
const CONTINUER = 'Continuer ma lecture';

/** Laisse passer le rendu d'Angular, le `afterNextRender` du focus et un éventuel défilement glissé. */
const posee = (page: Page) =>
  page.evaluate(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 400)));

async function ouvrir(browser: Browser, base: string, largeur: number, agrandi = false): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 } });
  await ouvrirPage(page, `${base}/romans`, '.serie-card');
  if (agrandi) {
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForFunction(() => document.querySelector('app-main-layout')?.classList.contains('contenu-1100'));
  }
  await posee(page);
  return page;
}

/** Pose le bouton visible nommé `nom` à `y` px du haut de la fenêtre, clique, rend les écarts mesurés. */
async function cliquer(page: Page, nom: string, y: (h: number, hauteurBouton: number) => number) {
  const bouton = page.getByRole('button', { name: nom, exact: false });
  expect(await bouton.count()).toBe(1); // une seule copie visible (barre empilée ou colonne latérale)
  const placer = await bouton.evaluate((b, cible) => {
    const r = b.getBoundingClientRect();
    window.scrollBy({ top: r.top - cible, behavior: 'instant' });
    return { scrollY, top: b.getBoundingClientRect().top };
  }, y(page.viewportSize()!.height, (await bouton.boundingBox())!.height));
  await posee(page);
  const avant = await bouton.evaluate((b) => ({ scrollY, top: b.getBoundingClientRect().top }));
  expect(avant.scrollY).toBe(placer.scrollY);
  await bouton.click();
  await posee(page);
  const apres = await bouton.evaluate((b) => {
    const vue = (sel: string) => {
      const e = document.querySelector(sel);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight;
    };
    return {
      scrollY,
      top: b.getBoundingClientRect().top,
      focus: document.activeElement?.id ?? '',
      blocTop: document.querySelector('#bloc-series')!.getBoundingClientRect().top,
      boutonBas: b.getBoundingClientRect().bottom,
      note: vue('#bloc-series .sort-note') ?? vue('#bloc-series .continue-note'),
      carte: vue('#liste-series .serie-card'),
      h: innerHeight,
      enButee: Math.abs(scrollY - (document.documentElement.scrollHeight - innerHeight)) <= 1,
    };
  });
  return { avant, apres };
}

describe.skipIf(!built || !chromium)('Romans : actions rapides sans bond (navigateur, dist) — L288', () => {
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

  // Liste empilée : 390 et 768 px, et 1280 px à 200 % (texte agrandi : colonne latérale sous la liste, contenu-1100).
  for (const [largeur, agrandi] of [[390, false], [768, false], [1280, true]] as const) {
    it(`empilé à ${largeur} px${agrandi ? ' (texte 200 %)' : ''} : les actions sont au-dessus de la liste, le clic ne fait rien défiler, l'effet est en vue`, async () => {
      const page = await ouvrir(browser, base, largeur, agrandi);
      try {
        const ordre = await page.evaluate(() => {
          const haut = document.querySelector('.actions-haut')!;
          const bloc = document.querySelector('#bloc-series')!;
          return {
            visible: haut.getBoundingClientRect().height > 0,
            avantLaListe: haut.getBoundingClientRect().bottom <= bloc.getBoundingClientRect().top + 0.5,
            domAvant: !!(haut.compareDocumentPosition(bloc) & Node.DOCUMENT_POSITION_FOLLOWING),
            panneauMasque: (document.querySelector('.actions-panel') as HTMLElement).getBoundingClientRect().height === 0,
          };
        });
        expect(ordre).toEqual({ visible: true, avantLaListe: true, domAvant: true, panneauMasque: true });

        // Suite de la QA : ordre, continuer, ordre — bouton au tiers de la fenêtre.
        for (const nom of [ORDRE, CONTINUER, ORDRE]) {
          const { avant, apres } = await cliquer(page, nom, (h) => Math.round(h / 3));
          expect(Math.abs(apres.scrollY - avant.scrollY), `${nom} : défilement`).toBeLessThanOrEqual(1);
          expect(Math.abs(apres.top - avant.top), `${nom} : saut du bouton`).toBeLessThanOrEqual(1);
          expect(apres.focus, nom).toBe('bloc-series');
          expect(apres.note, `${nom} : note de l'effet en vue`).toBe(true);
          expect(apres.carte, `${nom} : première série en vue`).toBe(true);
        }

        // Bouton tout en bas de la fenêtre : le début de la liste vient à mi-hauteur, pas plus loin.
        const { avant, apres } = await cliquer(page, CONTINUER, (h, hb) => h - hb - 2);
        const d = apres.scrollY - avant.scrollY;
        expect(d).toBeGreaterThan(0);
        expect(d).toBeLessThan(apres.h);
        expect(Math.abs(apres.blocTop - apres.h / 2), 'début de la liste à mi-hauteur').toBeLessThanOrEqual(2);
        expect(apres.note, 'note de l’effet en vue').toBe(true);
        expect(apres.top, 'le bouton cliqué reste sous la barre du haut').toBeGreaterThan(70);
      } finally {
        await page.close();
      }
    }, 60_000);
  }

  it('1440 px : colonne latérale, ni défilement ni saut du bouton (la note de l’ordre ne décale plus la colonne)', async () => {
    const page = await ouvrir(browser, base, 1440);
    try {
      expect(await page.evaluate(() => (document.querySelector('.actions-haut') as HTMLElement).getBoundingClientRect().height)).toBe(0);
      // Départs : page en haut (colonne à sa place) et page défilée (colonne collée) ; suite ordre, continuer, ordre.
      for (const y of [(h: number) => Math.round(h * 0.75), () => 300]) {
        for (const nom of [ORDRE, CONTINUER, ORDRE]) {
          const { avant, apres } = await cliquer(page, nom, y);
          // La liste raccourcie (« Continuer ») peut ramener une page défilée jusqu'en bas : butée, pas un bond.
          if (!(apres.enButee && apres.scrollY < avant.scrollY)) {
            expect(Math.abs(apres.scrollY - avant.scrollY), `${nom} : défilement ${JSON.stringify({ avant, apres })}`).toBeLessThanOrEqual(1);
          }
          // La colonne est collée (top 90 px) : le bouton ne bouge pas, butée comprise.
          expect(Math.abs(apres.top - avant.top), `${nom} : saut du bouton`).toBeLessThanOrEqual(1);
        }
      }
    } finally {
      await page.close();
    }
  }, 60_000);
});
