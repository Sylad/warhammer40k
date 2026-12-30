// @vitest-environment node
// L141 — navigateur réel, application construite (dist). Revue UX L6 (18-10), lisibilité des Vidéos :
//   C1 — 1440 px : chaque nom de chaîne (« Chaînes prioritaires » et « Chaînes recommandées ») est entier (5 sur 6 étaient
//        coupés à 82 px par une ellipse, sans infobulle) ; la description aussi ;
//   C2 — chaque carte de chaîne est un vrai lien vers sa chaîne, ouvert dans un nouvel onglet, et le dit (nom accessible) ;
//   C3 — 390 px : « Chaînes prioritaires » (doublon de 341 px de « Chaînes recommandées ») n'est pas affiché et la première
//        vidéo est plus haut que y = 1227 ;
//   C4 — une durée inconnue (« — ») n'est affichée nulle part (cartes, vidéos récentes) ;
//   C5 — l'étiquette d'une vidéo sans dialogue dit « Sans dialogue », jamais « Mute » ;
//   C6 — « Siege of the Imperium » est rangée en Animation (catégorie « animations » du seed = « Autre », hors du filtre) ;
//   C7 — la mention « Site de fan » n'apparaît qu'une fois sur la page.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { ouvrirPage } from '../../../testing/page-reglee';

const { built, stale } = distState([
  'src/app/features/videos/videos.component.ts',
  'src/app/features/videos/videos.component.scss',
  'src/styles/_videos-chaines.scss',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

describe.skipIf(!built || !chromium)('Vidéos, lisibilité des chaînes et des cartes (navigateur, dist) — L141', () => {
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

  /** `enPlus` : vidéo ajoutée à la réponse de l'API, pour un cas que le seed n'a plus. */
  async function ouvrir(width: number, enPlus?: Record<string, unknown>): Promise<Page> {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce' });
    if (enPlus) {
      await page.route(/\/api\/videos(\?.*)?$/, async (route) => {
        const reponse = await route.fetch();
        await route.fulfill({ response: reponse, json: [...((await reponse.json()) as unknown[]), enPlus] });
      });
    }
    await ouvrirPage(page, base + '/videos', '[data-testid="liste-videos"] .results-count'); // aucune requête externe
    await page.evaluate(() => document.fonts.ready);
    return page;
  }

  /** Vidéos visibles : on déplie « Charger plus » jusqu'au bout pour voir tout le catalogue. */
  async function toutDeplier(page: Page): Promise<void> {
    for (let i = 0; i < 20; i++) {
      const plus = page.locator('[data-testid="liste-videos"] .load-more-row .load-more');
      if ((await plus.count()) === 0) return;
      await plus.first().evaluate((b: HTMLElement) => b.click()); // la barre collante du haut peut recouvrir le bouton
      await page.waitForTimeout(50);
    }
  }

  it('C1 — 1440 px : noms et descriptions des chaînes entiers (ni ellipse, ni débordement)', async () => {
    const page = await ouvrir(1440);
    const m = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.channel-card .ch-info > *, .channel-mini .ch-info > *')].map((e) => {
        const s = getComputedStyle(e);
        const carte = e.closest('a')!.getBoundingClientRect();
        const r = e.getBoundingClientRect();
        return {
          texte: e.innerText,
          coupe: e.scrollWidth > e.clientWidth + 1 || s.textOverflow === 'ellipsis',
          dehors: r.right > carte.right + 0.5 || r.bottom > carte.bottom + 0.5,
        };
      }));
    await page.close();
    expect(m.length).toBeGreaterThanOrEqual(2 * (6 + 2)); // 6 cartes + 2 prioritaires, nom et description
    for (const e of m) {
      expect(e.coupe, e.texte).toBe(false);
      expect(e.dehors, e.texte).toBe(false);
    }
  });

  it('C1 — 1440 px : chaque nom de chaîne tient sur deux lignes au plus, la flèche « nouvel onglet » jamais seule', async () => {
    const page = await ouvrir(1440);
    const noms = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.channel-card .ch-info strong, .channel-mini .ch-info strong')].map((e) => {
        const ligne = parseFloat(getComputedStyle(e).lineHeight);
        const fleche = e.querySelector('.ext')!.getClientRects();
        const nom = document.createRange();
        nom.selectNodeContents(e.firstChild!);
        const rects = [...nom.getClientRects()];
        return { texte: e.innerText, lignes: Math.round(e.getBoundingClientRect().height / ligne), flecheTop: fleche[0].top, dernierMotTop: rects[rects.length - 1].top };
      }));
    await page.close();
    for (const n of noms) {
      expect(n.lignes, n.texte).toBeLessThanOrEqual(2);
      expect(Math.abs(n.flecheTop - n.dernierMotTop), n.texte).toBeLessThan(2);
    }
  });

  it('C2 — chaque chaîne est un lien vers sa chaîne, nouvel onglet annoncé', async () => {
    const page = await ouvrir(1440);
    const liens = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.channel-card, .channel-mini')].map((e) => ({
        tag: e.tagName,
        href: e.getAttribute('href'),
        target: e.getAttribute('target'),
        rel: e.getAttribute('rel') ?? '',
      })));
    const cartes = await page.locator('.channel-grid .channel-card').count();
    expect(cartes).toBe(6);
    expect(liens.length).toBeGreaterThan(cartes); // + panneau « Chaînes prioritaires »
    for (const l of liens) {
      expect(l.tag).toBe('A');
      expect(l.href).toMatch(/^https:\/\/www\.youtube\.com\/@/);
      expect(l.target).toBe('_blank');
      expect(l.rel.split(' ')).toContain('noopener');
    }
    // Nom accessible : le nom de la chaîne et « nouvel onglet »
    const lien = page.getByRole('link', { name: /Le Librarium.*nouvel onglet/ });
    expect(await lien.count()).toBe(2); // panneau prioritaire et carte recommandée
    // le seul texte ajouté au nom est « (nouvel onglet) » : la flèche est décorative
    expect(await lien.first().evaluate((a) => a.querySelector('.ext')?.getAttribute('aria-hidden'))).toBe('true');
    await page.close();
  });

  it('C3 — 390 px : « Chaînes prioritaires » absent, première vidéo plus haut que y = 1227', async () => {
    const page = await ouvrir(390);
    const m = await page.evaluate(() => ({
      panneau: document.querySelector('.hero-panel')!.getBoundingClientRect().height,
      visible: [...document.querySelectorAll('h2')].some((h) => h.textContent === 'Chaînes prioritaires' && (h as HTMLElement).offsetParent !== null),
      premiere: Math.round(document.querySelector('[data-testid="carte-video"]')!.getBoundingClientRect().top + scrollY),
    }));
    await page.close();
    expect(m.panneau).toBe(0);
    expect(m.visible).toBe(false);
    expect(m.premiere).toBeLessThan(1227);
  });

  // Fiche « astartes » du seed jusqu'à L293 (backend/seed/videos.json, commit a06269534f) : la seule vidéo sans dialogue du
  // catalogue, retirée parce que YouTube l'a supprimée. Son identifiant YouTube n'est pas repris.
  const SANS_DIALOGUE = {
    id: 'l293-sans-dialogue',
    titre: 'Astartes — version remasterisée 8K',
    createur: "D_Play (ré-upload de l'animation de Syama Pedersen)",
    description: "Des Space Marines en action, sans aucun dialogue ni explication, juste l'atmosphère pure du 41e millénaire.",
    url: '',
    embedId: '',
    embedType: 'video',
    type: 'Animation fan',
    langue: 'Sans dialogue',
    tags: ['Space Marines', 'Action'],
    incontournable: false,
    thumbnail: null,
    duration: '12:43',
    category: 'animation',
    language: 'Sans dialogue',
    featured: false,
  };

  it('C4, C5, C6 — durées inconnues absentes, « Sans dialogue », Siege of the Imperium en Animation', async () => {
    const page = await ouvrir(1440, SANS_DIALOGUE);
    await toutDeplier(page);
    const m = await page.evaluate(() => {
      const cartes = [...document.querySelectorAll<HTMLElement>('[data-testid="carte-video"]')];
      const siege = cartes.find((c) => c.querySelector('.video-title')?.textContent?.trim() === 'Siege of the Imperium');
      return {
        durees: [...document.querySelectorAll('.duration, .recent-row small')].map((e) => e.textContent!.trim()),
        tags: [...document.querySelectorAll('.tag')].map((e) => e.textContent!.trim()),
        siege: siege ? { duree: siege.querySelector('.duration')?.textContent ?? null, tags: [...siege.querySelectorAll('.tag')].map((t) => t.textContent!.trim()) } : null,
      };
    });
    expect(m.durees.length).toBeGreaterThan(0);
    for (const d of m.durees) expect(d).not.toMatch(/^[-–—]*$/);
    expect(m.tags).not.toContain('Mute');
    expect(m.tags).toContain('Sans dialogue');
    expect(m.siege).not.toBeNull();
    expect(m.siege!.duree).toBeNull();
    expect(m.siege!.tags).toContain('Animation');
    expect(m.siege!.tags).not.toContain('Autre');
    // la puce « Animations » la trouve
    await page.locator('[data-testid="barre-videos"] .filter', { hasText: 'Animations' }).click();
    await toutDeplier(page);
    const titres = await page.locator('[data-testid="liste-videos"] .video-title').allTextContents();
    expect(titres.map((t) => t.trim())).toContain('Siege of the Imperium');
    await page.close();
  });

  it('C7 — « Site de fan » une seule fois sur la page', async () => {
    const page = await ouvrir(1440);
    const n = await page.evaluate(() => (document.body.innerText.match(/site (de )?fan/gi) ?? []).length);
    await page.close();
    expect(n).toBe(1);
  });
});
