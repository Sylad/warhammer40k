// @vitest-environment node
// L287 (QA de L236/t2 en prod, 05-12) — deux titres étaient coupés par une ellipse sans que le texte complet soit
// lisible ailleurs à l'écran : « Galerie liée » de la fiche unité (.art-thumb-title ; l'infobulle de la vignette est
// le crédit de l'image, pas son titre) et « Vidéos récentes » (.rr-title ; aucune infobulle ; une vidéo au titre long est
// ajoutée à la réponse de l'API, comme celles ajoutées en prod). Critère : chaque titre
// est affiché en entier — ni ellipse, ni texte qui dépasse de sa boîte (scrollWidth), ni ligne rognée par une boîte
// ancêtre (vignette en overflow: hidden) —, à 1440, 390 et 320 px, texte à 100 et 200 %. Le texte est mesuré par un
// Range sur ses nœuds, comme P2 de plancher-texte-l236.e2e.spec.ts (qui exempte l'ellipse, d'où ce fichier).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { distState, startDistServer } from '../../testing/dist-server';
import { ouvrirPage } from '../../testing/page-reglee';

const { built, stale } = distState([
  'src/styles.scss',
  'src/styles/_texte-agrandi.scss',
  'src/app/features/unit-detail/unit-detail.component.scss',
  'src/app/features/videos/videos.component.scss',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

/** Captures de contrôle (hors dépôt), seulement si la variable est posée. */
const CAPTURES = process.env['CAPTURES_L287'];

const CAS = [
  { route: '/units/sm-calgar', selecteur: '.art-thumb-title', attendu: 'h1' },
  { route: '/videos', selecteur: '.recent-row .rr-title', attendu: 'h1' },
];
/** Titre long d'une vidéo ajoutée par l'utilisateur (la prod en a ; le seed n'a que des titres courts en tête). */
const TITRE_LONG = 'The Horus Heresy — Analyse complète de la trahison du Maître de Guerre, épisode final';
const LARGEURS = [1440, 390, 320];
const ECHELLES = [100, 200];

async function mesurer(page: Page, selecteur: string) {
  return page.evaluate((sel) => {
    const ecarts: string[] = [];
    const els = Array.from(document.querySelectorAll<HTMLElement>(sel));
    for (const el of els) {
      const texte = (el.textContent ?? '').trim();
      const s = getComputedStyle(el);
      if (s.textOverflow === 'ellipsis' && s.overflow !== 'visible') ecarts.push(`« ${texte} » : ellipse possible (text-overflow: ellipsis)`);
      if (el.scrollWidth > el.clientWidth + 1) ecarts.push(`« ${texte} » dépasse de sa boîte (${el.scrollWidth} > ${el.clientWidth})`);
      const range = document.createRange();
      range.selectNodeContents(el);
      const lignes = Array.from(range.getClientRects()).filter((r) => r.width > 0);
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const sa = getComputedStyle(a);
        if (sa.overflowX === 'visible' && sa.overflowY === 'visible') continue;
        const b = a.getBoundingClientRect();
        for (const r of lignes) {
          if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) {
            ecarts.push(`« ${texte} » rogné par ${a.className || a.tagName} (ligne ${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)} pour ${Math.round(b.left)},${Math.round(b.top)}–${Math.round(b.right)},${Math.round(b.bottom)})`);
            break;
          }
        }
      }
    }
    return { nombre: els.length, ecarts };
  }, selecteur);
}

describe.skipIf(!built || !chromium)('titres de vignettes affichés en entier (navigateur, dist) — L287', () => {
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

  for (const echelle of ECHELLES) {
    for (const width of LARGEURS) {
      it(`${width} px, texte à ${echelle} % : titres de la galerie liée et des vidéos récentes entiers`, async () => {
        const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
        const page = await context.newPage();
        await page.route(/\/api\/videos(\?.*)?$/, async (route) => {
          const reponse = await route.fetch();
          const videos = (await reponse.json()) as Record<string, unknown>[];
          videos.push({ ...videos[videos.length - 1], id: 'l287-titre-long', titre: TITRE_LONG });
          await route.fulfill({ response: reponse, json: videos });
        });
        const ecarts: string[] = [];
        try {
          for (const c of CAS) {
            await ouvrirPage(page, `${base}${c.route}`, `main ${c.attendu}`);
            await page.locator(c.selecteur).first().waitFor({ state: 'attached' });
            await page.evaluate(async (p) => {
              document.documentElement.style.fontSize = `${p}%`;
              await document.fonts.ready;
              // classes texte-plus-grand / contenu-<px> posées par les observateurs de la mise en page
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 100))));
            }, echelle);
            const m = await mesurer(page, c.selecteur);
            expect(m.nombre, `${c.route} : titres mesurés`).toBeGreaterThan(0);
            if (c.route === '/videos') expect(await page.locator(c.selecteur).first().textContent()).toBe(TITRE_LONG);
            for (const x of m.ecarts) ecarts.push(`${c.route} ${x}`);
            if (CAPTURES) {
              mkdirSync(CAPTURES, { recursive: true });
              const panneau = page.locator(c.selecteur).first().locator('xpath=ancestor::section[1]');
              await panneau.scrollIntoViewIfNeeded();
              await panneau.screenshot({ path: join(CAPTURES, `l287${c.route.replace(/\//g, '_')}-${width}-${echelle}.png`) });
            }
          }
        } finally {
          await context.close();
        }
        expect(ecarts).toEqual([]);
      }, 120_000);
    }
  }
});
