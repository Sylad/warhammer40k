// @vitest-environment node
// L140 — navigateur réel, application construite (dist). Revue UX L6 : un filtre ou une recherche ne montrait rien à
// l'écran (premier résultat 981 px sous la barre à 1440, 1971 px à 390 ; « Filtres avancés » à y=5741 au téléphone ;
// doublons Animations et FR / FR uniquement). Maquette retenue : sous le h2 « Toutes les vidéos » (« + Ajouter » à sa
// droite), une seule barre — recherche, puces Tous · Lore · Animations · Officiel · FR · EN · Courte · Long format, tri,
// « N résultats » — puis la grille ; colonne latérale = « Vidéos récentes » seule, collante ; au téléphone : héros
// réduit, incontournables, chaînes repliées à 3, puis la barre.
// Critères mesurés :
//   C1 — premier résultat ≤ 120 px sous la barre, à 1440 et 390 px (au chargement et après une puce) ;
//   C2 — aucun libellé de l'en-tête de la liste n'en chevauche un autre (avec et sans « + Ajouter ») ;
//   C3 — cibles ≥ 24 px de côté, 44 px de haut visés (et tenus) pour les champs, puces, tri, « + Ajouter » et récentes ;
//   C4 — pas de défilement horizontal à 320 px ;
//   C5 — structure : plus de « Filtres avancés » ni de doublon, colonne latérale collante au bureau, ordre au téléphone.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';

const { built, stale } = distState([
  'src/app/features/videos/videos.component.ts',
  'src/app/features/videos/videos.component.scss',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const PUCES = ['Tous', 'Lore', 'Animations', 'Officiel', 'FR', 'EN', 'Courte', 'Long format'];
const ECART_MAX = 120;

describe.skipIf(!built || !chromium)('Vidéos, barre de filtres au-dessus des résultats (navigateur, dist) — L140', () => {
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

  async function ouvrir(width: number, edition = false): Promise<Page> {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce' });
    await page.route((u) => !u.host.startsWith('127.0.0.1'), (r) => r.abort()); // aucune requête externe
    if (edition) await page.addInitScript(() => sessionStorage.setItem('wh40k.pin', '1234'));
    await page.goto(base + '/videos', { waitUntil: 'networkidle' });
    await page.locator('[data-testid="liste-videos"] .results-count').waitFor();
    await page.evaluate(() => document.fonts.ready);
    return page;
  }

  /** Bas de la barre, haut du premier résultat (dans la fenêtre), et si ce premier résultat est visible. */
  const ecart = (page: Page) => page.evaluate(() => {
    const barre = document.querySelector('[data-testid="barre-videos"]')!.getBoundingClientRect();
    const carte = document.querySelector('[data-testid="liste-videos"] [data-testid="carte-video"]')!.getBoundingClientRect();
    return { barre: Math.round(barre.bottom), carte: Math.round(carte.top), ecart: Math.round(carte.top - barre.bottom), visible: carte.top < innerHeight && carte.bottom > 0 };
  });

  for (const width of [1440, 390]) {
    it(`C1 — ${width} px : premier résultat ≤ ${ECART_MAX} px sous la barre, au chargement et après la puce « Courte »`, async () => {
      const page = await ouvrir(width);
      const avant = await ecart(page);
      expect(avant.ecart, JSON.stringify(avant)).toBeGreaterThanOrEqual(0);
      expect(avant.ecart, JSON.stringify(avant)).toBeLessThanOrEqual(ECART_MAX);
      await page.locator('[data-testid="barre-videos"] .filter', { hasText: 'Courte' }).click();
      await page.waitForTimeout(300);
      const apres = await ecart(page);
      expect(apres.ecart, JSON.stringify(apres)).toBeLessThanOrEqual(ECART_MAX);
      expect(apres.visible, `premier résultat filtré hors de la fenêtre : ${JSON.stringify(apres)}`).toBe(true);
      await page.close();
    });
  }

  for (const [width, edition] of [[1440, false], [1440, true], [1024, true], [390, false], [390, true], [320, true]] as const) {
    it(`C2, C3 — ${width} px${edition ? ', mode édition' : ''} : libellés de l'en-tête sans chevauchement, cibles ≥ 24 px (44 de haut)`, async () => {
      const page = await ouvrir(width, edition);
      const m = await page.evaluate(() => {
        const tete = document.querySelector('[data-testid="liste-videos"] > header')!;
        const elements = [...tete.querySelectorAll<HTMLElement>('h2, .add-btn, input.search, .filter, select, .results-count')];
        const boites = elements.map((e) => {
          const r = e.getBoundingClientRect();
          return { nom: `${e.tagName.toLowerCase()}.${e.className.split(' ')[0]} « ${(e.textContent || (e as HTMLInputElement).placeholder || '').trim().slice(0, 24)} »`, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, cible: e.matches('button, input, select') };
        });
        const chevauchements: string[] = [];
        for (let i = 0; i < boites.length; i++) for (let j = i + 1; j < boites.length; j++) {
          const a = boites[i], b = boites[j];
          if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) chevauchements.push(`${a.nom} ∩ ${b.nom}`);
        }
        // texte coupé dans sa boîte (puce, bouton, compte)
        const coupes = elements.filter((e) => e.matches('.filter, .add-btn, .results-count') && (e.scrollWidth > e.clientWidth + 1)).map((e) => e.textContent?.trim());
        const recentes = [...document.querySelectorAll<HTMLElement>('.recent-row')].map((e) => {
          const r = e.getBoundingClientRect();
          return { nom: `récente « ${e.textContent?.trim().slice(0, 20)} »`, w: r.width, h: r.height, cible: true };
        });
        return { boites, chevauchements, coupes, recentes, ajout: !!tete.querySelector('.add-btn') };
      });
      await page.close();
      expect(m.ajout).toBe(edition);
      expect(m.chevauchements).toEqual([]);
      expect(m.coupes).toEqual([]);
      const cibles = [...m.boites.filter((b) => b.cible), ...m.recentes];
      expect(cibles.length).toBeGreaterThanOrEqual(PUCES.length + 2 + 3);
      expect(cibles.filter((c) => c.w < 24 || c.h < 24).map((c) => `${c.nom} ${c.w}×${c.h}`), 'cible sous 24 px').toEqual([]);
      expect(cibles.filter((c) => c.h < 44).map((c) => `${c.nom} ${c.w}×${c.h}`), 'cible sous 44 px de haut').toEqual([]);
    });
  }

  it('C4 — 320 px : pas de défilement horizontal, barre entière dans la fenêtre', async () => {
    const page = await ouvrir(320, true);
    const m = await page.evaluate(() => {
      const barre = document.querySelector('[data-testid="barre-videos"]')!.getBoundingClientRect();
      return { scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth, gauche: barre.left, droite: barre.right, vw: innerWidth };
    });
    await page.close();
    expect(m.scroll).toBe(0);
    expect(m.gauche).toBeGreaterThanOrEqual(0);
    expect(m.droite).toBeLessThanOrEqual(m.vw);
  });

  it('C5 — 1440 px : puces sans doublon, plus de « Filtres avancés », la barre suit le h2, colonne latérale = « Vidéos récentes » collante', async () => {
    const page = await ouvrir(1440, true);
    const m = await page.evaluate(() => {
      const liste = document.querySelector('[data-testid="liste-videos"]')!;
      const h2 = liste.querySelector('h2')!.getBoundingClientRect();
      const ajout = liste.querySelector('.add-btn')!.getBoundingClientRect();
      const barre = liste.querySelector('[data-testid="barre-videos"]')!.getBoundingClientRect();
      const aside = document.querySelector('aside.sidebar')!;
      return {
        puces: [...liste.querySelectorAll('.filter')].map((e) => e.textContent!.trim()),
        avances: document.body.textContent!.includes('Filtres avancés') || document.body.textContent!.includes('FR uniquement'),
        barreSousH2: Math.round(barre.top - h2.bottom),
        ajoutADroite: ajout.left > h2.right && Math.abs((ajout.top + ajout.bottom) / 2 - (h2.top + h2.bottom) / 2) < 12,
        panneaux: [...aside.querySelectorAll('h3')].map((e) => e.textContent!.trim()),
        position: getComputedStyle(aside).position,
      };
    });
    expect(m.puces).toEqual(PUCES);
    expect(m.avances).toBe(false);
    expect(m.barreSousH2).toBeGreaterThanOrEqual(0);
    expect(m.barreSousH2).toBeLessThanOrEqual(24);
    expect(m.ajoutADroite).toBe(true);
    expect(m.panneaux).toEqual(['Vidéos récentes']);
    expect(m.position).toBe('sticky');
    // collante : après un long défilement, « Vidéos récentes » est toujours à l'écran
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
    await page.waitForTimeout(100);
    const haut = await page.locator('aside.sidebar').evaluate((e) => e.getBoundingClientRect().top);
    expect(haut).toBeGreaterThanOrEqual(0);
    expect(haut).toBeLessThan(200);
    await page.close();
  });

  it('C5 — 390 px : héros réduit (sans chaînes prioritaires), incontournables, 3 chaînes, puis la barre', async () => {
    const page = await ouvrir(390);
    const m = await page.evaluate(() => {
      const top = (s: string) => document.querySelector(s)!.getBoundingClientRect().top + scrollY;
      return {
        hero: Math.round(document.querySelector('.hero')!.getBoundingClientRect().height),
        panneau: getComputedStyle(document.querySelector('.hero-panel')!).display,
        ordre: [top('.hero'), top('.featured-grid'), top('.channel-grid'), top('[data-testid="barre-videos"]')],
        chaines: document.querySelectorAll('.channel-grid .channel-card').length,
      };
    });
    await page.close();
    expect(m.panneau).toBe('none');
    expect(m.hero).toBeLessThanOrEqual(300);
    expect([...m.ordre].sort((a, b) => a - b)).toEqual(m.ordre);
    expect(m.chaines).toBe(3);
  });
});
