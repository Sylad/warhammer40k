// @vitest-environment node
// L236/t4 (revue UX L236, C4 ; Nielsen 1 et 9) — une adresse inconnue montre une page « introuvable », mesurée dans le
// navigateur sur l'application construite (dist). Avant : `{ path: '**', redirectTo: 'factions' }` renvoyait en silence
// vers /factions (h1 « Factions ✠ », adresse changée). Cas :
//   P1 — /nimporte-quoi et une adresse profonde : l'adresse reste, h1 « Page introuvable », alerte qui cite l'adresse,
//        titre du document « Page introuvable — … », liens vers l'accueil et les factions (le second y mène) ;
//   P2 — /factions/inconnue et /units/inconnue : la fiche dit « … introuvable » (L97), titre du document compris ;
//   P3 — aucune des 30 adresses de la revue (ROUTES_L236) ne montre la page introuvable ;
//   P4 — 320 et 390 px : ni défilement horizontal ni texte hors de la page, cibles ≥ 24 px (44 voulus), texte ≥ 4,5:1.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { ouvrirPage } from '../../../testing/page-reglee';
import { ROUTES_L236 } from '../../../testing/routes-l236';

const { built, stale } = distState([
  'src/app/app.routes.ts',
  'src/app/features/page-introuvable/page-introuvable.component.ts',
  'src/app/core/services/page-title.service.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
const base = () => (globalThis as { __base?: string }).__base!;
const S = ' — Warhammer 40 000';

describe.skipIf(!built || !chromium)('page introuvable (navigateur, dist) — L236/t4', () => {
  let server: Server;
  let browser: Browser;
  beforeAll(async () => {
    const s = await startDistServer();
    server = s.server;
    (globalThis as { __base?: string }).__base = s.base;
    browser = await chromium!.launch();
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  async function nouvellePage(width: number): Promise<Page> {
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    return context.newPage();
  }

  it('application construite à jour (sinon : ng build)', () => {
    expect(stale).toBe(false);
  });

  it.each(['/nimporte-quoi', '/lore/inconnu/x/y'])('P1 %s : adresse gardée, h1, alerte, titre, liens vers / et /factions', async (adresse) => {
    const page = await nouvellePage(1440);
    await ouvrirPage(page, base() + adresse, '[data-testid="page-introuvable"] h1');
    const m = await page.evaluate(() => {
      const section = document.querySelector('[data-testid="page-introuvable"]')!;
      return {
        chemin: location.pathname,
        h1: [...document.querySelectorAll('main h1')].map((h) => h.textContent!.trim()),
        alerte: section.querySelector('[role="alert"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        titre: document.title,
        liens: [...section.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent!.trim()]),
        fil: document.querySelector('app-breadcrumb [aria-current="page"]')?.textContent?.trim() ?? null,
      };
    });
    expect(m.chemin).toBe(adresse);
    expect(m.h1).toEqual(['Page introuvable']);
    expect(m.alerte).toContain(adresse);
    expect(m.titre).toBe('Page introuvable' + S);
    expect(m.liens).toEqual([['/', 'Retour à l’accueil'], ['/factions', 'Voir les factions']]);
    if (m.fil !== null) expect(m.fil).toBe('Page introuvable');
    await page.getByRole('link', { name: 'Voir les factions' }).click();
    await page.waitForURL(/\/factions$/);
    await page.locator('main h1').first().waitFor();
    expect(await page.locator('[data-testid="page-introuvable"]').count()).toBe(0);
    expect(await page.title()).toBe('Factions' + S);
    await page.context().close();
  });

  it.each([['/factions/inconnue', 'Faction introuvable'], ['/units/inconnue', 'Unité introuvable']])(
    'P2 %s : « %s » (h1, alerte, titre du document)', async (adresse, attendu) => {
      const page = await nouvellePage(390);
      await ouvrirPage(page, base() + adresse, 'main h1');
      await page.waitForFunction((t) => document.querySelector('main h1')?.textContent?.trim() === t, attendu);
      expect(new URL(page.url()).pathname).toBe(adresse);
      expect(await page.locator('main [role="alert"]').count()).toBeGreaterThan(0);
      expect(await page.title()).toBe(attendu + S);
      await page.context().close();
    });

  it('P3 : aucune des 30 adresses de la revue ne montre la page introuvable', async () => {
    const page = await nouvellePage(1440);
    const fautives: string[] = [];
    for (const route of ROUTES_L236) {
      await ouvrirPage(page, base() + route, 'main h1');
      const m = await page.evaluate(() => ({
        page404: !!document.querySelector('[data-testid="page-introuvable"]'),
        h1: document.querySelector('main h1')!.textContent!.trim(),
        titre: document.title,
        chemin: location.pathname,
      }));
      if (m.page404 || /introuvable/i.test(m.h1 + m.titre) || m.chemin !== route) fautives.push(`${route} → ${m.chemin} « ${m.h1} » / ${m.titre}`);
    }
    await page.context().close();
    expect(fautives).toEqual([]);
  }, 180_000);

  it.each([320, 390])('P4 %i px : rien ne déborde, cibles ≥ 24 px, texte ≥ 4,5:1', async (width) => {
    const page = await nouvellePage(width);
    // Adresse longue d'un seul tenant : l'alerte doit la couper plutôt que déborder.
    await ouvrirPage(page, base() + '/une-adresse-tres-longue-sans-espace-qui-ne-mene-nulle-part-du-tout', '[data-testid="page-introuvable"] h1');
    const m = await page.evaluate(() => {
      const html = document.documentElement;
      const section = document.querySelector('[data-testid="page-introuvable"]')!;
      const largeur = html.clientWidth;
      const sorties: string[] = [];
      const range = document.createRange();
      const marche = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
      for (let n = marche.nextNode(); n; n = marche.nextNode()) {
        if (!n.textContent!.trim()) continue;
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.left < -1 || r.right > largeur + 1) sorties.push(`« ${n.textContent!.trim().slice(0, 30)} » ${Math.round(r.left)}–${Math.round(r.right)}`);
      }
      const cibles = [...section.querySelectorAll('a')].map((a) => {
        const r = a.getBoundingClientRect();
        return { texte: a.textContent!.trim(), l: r.width, h: r.height };
      });
      const parse = (c: string) => {
        const v = c.match(/[\d.]+/g)!.map(Number);
        return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 };
      };
      const lum = ({ r, g, b }: { r: number; g: number; b: number }) => {
        const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const over = (t: { r: number; g: number; b: number; a: number }, u: { r: number; g: number; b: number }) => ({
        r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a),
      });
      const fond = (el: Element) => {
        const chaine: Element[] = [];
        for (let e: Element | null = el; e; e = e.parentElement) chaine.unshift(e);
        let bg = { r: 5, g: 4, b: 3 }; // --bg
        for (const e of chaine) {
          const c = parse(getComputedStyle(e).backgroundColor);
          if (c.a > 0) bg = over(c, bg);
        }
        return bg;
      };
      const faibles: string[] = [];
      let textes = 0;
      for (const el of section.querySelectorAll<HTMLElement>('*')) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
        textes++;
        const bg = fond(el);
        const fg = over(parse(getComputedStyle(el).color), bg);
        const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
        const ratio = (l1 + 0.05) / (l2 + 0.05);
        if (ratio < 4.5) faibles.push(`${el.tagName.toLowerCase()}.${el.className} ${ratio.toFixed(2)}:1`);
      }
      return { defile: html.scrollWidth - html.clientWidth, sorties, cibles, faibles, textes };
    });
    await page.context().close();
    expect(m.defile).toBe(0);
    expect(m.sorties).toEqual([]);
    expect(m.cibles.length).toBe(2);
    for (const c of m.cibles) {
      expect(c.h, c.texte).toBeGreaterThanOrEqual(44);
      expect(c.l, c.texte).toBeGreaterThanOrEqual(24);
    }
    expect(m.textes).toBeGreaterThanOrEqual(5);
    expect(m.faibles).toEqual([]);
  });
});
