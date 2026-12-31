// @vitest-environment node
// L294 — fiche unité au téléphone : toucher un onglet montre tout de suite son panneau. Avant, « Informations clés »
// (L128) était rendu ENTRE la barre d'onglets et le panneau : titre du panneau 440 à 490 px sous les onglets, hors de
// l'écran ; l'onglet semblait ne rien faire. Navigateur réel sur l'application construite (dist), unités du seed
// (backend/seed/units.json, servi par dist-server) de trois factions différentes, plus la seule qui a des variantes.
// Joué par `npm run test:e2e` (dernière partie de porte.test : à la porte de livraison, `cadence verify --gate`).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { ouvrirPage } from '../../../testing/page-reglee';

const { built, stale } = distState([
  'src/app/features/unit-detail/unit-detail.component.ts',
  'src/app/features/unit-detail/unit-detail.component.scss',
  'src/app/features/unit-detail/onglets-fiche.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

/** Premier titre du panneau de chaque onglet ; ork-boyz n'a pas d'équipement au seed : panneau « Équipement ». */
const TITRES: Record<string, string | RegExp> = {
  'Aperçu': 'Description',
  'Équipement': /^Équipement( standard)?$/,
  'Histoire & Lore': 'Histoire & Lore',
  'Variantes': 'Variantes & options',
};
const TROIS = ['Aperçu', 'Équipement', 'Histoire & Lore'];
const UNITES: [string, string[]][] = [
  ['sm-calgar', TROIS],
  ['csm-horus', TROIS],
  ['ork-boyz', TROIS],
  ['sm-primaris-intercessor', [...TROIS, 'Variantes']],
];
const TELEPHONES: [number, number][] = [[390, 844], [320, 640]];

describe.skipIf(!built || !chromium)('fiche unité — un onglet montre son panneau (navigateur, dist) — L294', () => {
  let server: Server;
  let browser: Browser;
  let base: string;

  async function ouvrir(unite: string, width: number, height: number, mouvement: 'reduce' | 'no-preference' = 'reduce'): Promise<{ ctx: BrowserContext; page: Page }> {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, reducedMotion: mouvement });
    ctx.setDefaultTimeout(8000);
    const page = await ctx.newPage();
    await ouvrirPage(page, `${base}/units/${unite}`, '.main h2');
    return { ctx, page };
  }

  /** Boîtes dans la fenêtre : barre d'onglets, premier titre du panneau, Informations clés, contenu, bas de la barre du haut. */
  const mesurer = (page: Page) => page.evaluate(() => {
    const b = (s: string) => {
      const r = document.querySelector(s)!.getBoundingClientRect();
      return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right };
    };
    return {
      onglets: b('.tabs'), titre: b('.main h2'), infos: b('.sp-info'), contenu: b('.main'),
      texte: document.querySelector('.main h2')!.textContent!.trim(),
      y: scrollY, fenetre: innerHeight,
      sousBarre: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
    };
  });

  /** Pose la barre d'onglets dans la fenêtre : haut à `y` px, ou bas au ras du bas de la fenêtre. */
  const placer = (page: Page, y: number | 'bas') => page.evaluate((v) => {
    const r = document.querySelector('.tabs')!.getBoundingClientRect();
    window.scrollBy({ top: v === 'bas' ? r.bottom - innerHeight : r.top - v, behavior: 'instant' });
  }, y);

  const onglet = (page: Page, nom: string) => page.locator('.tabs button', { hasText: nom });

  async function titreSousLesOnglets(page: Page, nom: string): Promise<void> {
    await expect.poll(async () => (await mesurer(page)).texte).toMatch(TITRES[nom]);
    // Le défilement éventuel est glissé sans prefers-reduced-motion : attendre l'arrivée.
    await expect.poll(async () => { const m = await mesurer(page); return m.titre.bas - m.fenetre; }, { message: `« ${nom} » : titre du panneau sous le bas de l'écran (px)` }).toBeLessThanOrEqual(0);
    const m = await mesurer(page);
    expect(m.titre.haut, `« ${nom} » : titre sous les onglets`).toBeGreaterThanOrEqual(m.onglets.bas);
    expect(m.titre.haut - m.onglets.bas, `« ${nom} » : rien entre les onglets et leur panneau`).toBeLessThanOrEqual(60);
    expect(m.onglets.haut, `« ${nom} » : onglets sous la barre du haut`).toBeGreaterThanOrEqual(m.sousBarre - 1);
  }

  beforeAll(async () => {
    ({ base, server } = await startDistServer());
    browser = await chromium!.launch();
  });
  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
  });

  it('le dist est à jour avec les sources', () => {
    expect(stale, 'relancer `npm run build`').toBe(false);
  });

  for (const [w, h] of TELEPHONES) {
    for (const [unite, noms] of UNITES) {
      it(`${unite} à ${w}×${h} — chaque onglet touché montre le titre de son panneau, onglets au milieu ou au ras du bas de l'écran`, async () => {
        const { ctx, page } = await ouvrir(unite, w, h);
        try {
          expect(await page.locator('.tabs button').allInnerTexts().then((t) => t.length)).toBe(noms.length);
          // Le dernier d'abord : Aperçu est déjà choisi au chargement.
          for (const nom of [...noms].reverse()) {
            await placer(page, 'bas');
            await onglet(page, nom).tap();
            await titreSousLesOnglets(page, nom);
          }
          for (const nom of [...noms].reverse()) {
            await placer(page, 120);
            const avant = (await mesurer(page)).y;
            await onglet(page, nom).tap();
            await titreSousLesOnglets(page, nom);
            expect((await mesurer(page)).y, `« ${nom} » : titre déjà en vue, la page ne bouge pas`).toBe(avant);
          }
        } finally { await ctx.close(); }
      });
    }

    it(`${w}×${h} — au chargement la page reste en haut, Informations clés se lit avant les onglets sans en toucher un`, async () => {
      const { ctx, page } = await ouvrir('sm-calgar', w, h);
      try {
        const m = await mesurer(page);
        expect(m.y).toBe(0);
        expect(m.infos.bas).toBeLessThanOrEqual(m.onglets.haut);
        expect(m.onglets.haut - m.infos.bas).toBeLessThanOrEqual(40);
        expect(await page.locator('.sp-info .info-row').count()).toBe(6);
        expect(await page.locator('.sp-info').isVisible()).toBe(true);
      } finally { await ctx.close(); }
    });
  }

  it('390×844 sans prefers-reduced-motion — onglet au ras du bas : le défilement glissé arrive au titre', async () => {
    const { ctx, page } = await ouvrir('csm-horus', 390, 844, 'no-preference');
    try {
      await placer(page, 'bas');
      await onglet(page, 'Équipement').tap();
      await titreSousLesOnglets(page, 'Équipement');
    } finally { await ctx.close(); }
  });

  for (const [w, h] of [[390, 844], [1440, 900]] as const) {
    it(`clavier à ${w} px — flèches, Début, Fin et Entrée : focus sur l'onglet choisi, aria-selected et panneau suivent`, async () => {
      const { ctx, page } = await ouvrir('sm-primaris-intercessor', w, h);
      try {
        const etat = () => page.evaluate(() => {
          const t = [...document.querySelectorAll<HTMLElement>('.tabs [role=tab]')];
          const a = document.activeElement as HTMLElement;
          const p = document.getElementById(a.getAttribute('aria-controls') ?? '');
          return {
            focus: a.textContent!.trim(),
            choisis: t.filter((x) => x.getAttribute('aria-selected') === 'true').map((x) => x.textContent!.trim()),
            tabulables: t.filter((x) => x.tabIndex === 0).map((x) => x.textContent!.trim()),
            panneau: p?.getAttribute('role'), nomme: p?.getAttribute('aria-labelledby') === a.id,
            titre: p?.querySelector('h2')?.textContent!.trim(),
          };
        });
        const attendu = (nom: string) => ({ focus: nom, choisis: [nom], tabulables: [nom], panneau: 'tabpanel', nomme: true, titre: expect.stringMatching(TITRES[nom]) });
        await onglet(page, 'Aperçu').focus();
        for (const [touche, nom] of [
          ['Enter', 'Aperçu'], ['ArrowRight', 'Équipement'], ['Enter', 'Équipement'], ['End', 'Variantes'], ['ArrowRight', 'Aperçu'],
          ['ArrowLeft', 'Variantes'], ['Home', 'Aperçu'],
        ]) {
          await page.keyboard.press(touche);
          expect(await etat(), touche).toEqual(attendu(nom));
        }
      } finally { await ctx.close(); }
    });
  }

  // Au-dessus de 760 px, la mise en page d'avant L294 (mesurée élément par élément sur le dist d'avant : 22 px entre
  // les onglets et le contenu) : Informations clés à droite du contenu à 1440 px, sous lui jusqu'à 1280 px.
  for (const w of [761, 840, 1280, 1440]) {
    it(`${w} px — ordre et écarts inchangés, la page ne défile pas au clic`, async () => {
      const { ctx, page } = await ouvrir('sm-calgar', w, 900);
      try {
        await placer(page, 'bas');
        for (const nom of ['Équipement', 'Histoire & Lore', 'Aperçu']) {
          const avant = (await mesurer(page)).y;
          await onglet(page, nom).click();
          await expect.poll(async () => (await mesurer(page)).texte).toMatch(TITRES[nom]);
          const m = await mesurer(page);
          expect(m.y).toBe(avant);
          expect(m.contenu.haut - m.onglets.bas).toBeCloseTo(22, 0);
          if (w > 1280) {
            expect(m.infos.haut).toBeCloseTo(m.contenu.haut, 0);
            expect(m.infos.gauche - m.contenu.droite).toBeCloseTo(26, 0);
          } else {
            expect(m.infos.haut - m.contenu.bas).toBeCloseTo(26, 0);
          }
        }
      } finally { await ctx.close(); }
    });
  }
});
