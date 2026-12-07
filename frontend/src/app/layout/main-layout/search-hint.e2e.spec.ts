// @vitest-environment node
// L33 — indication du raccourci dans le bouton de recherche : « Ctrl K » hors Mac (Chromium sous
// Linux ici ; avant : « ⌘K »), et contraste ≥ 4,5:1 MESURÉ SUR LES PIXELS RENDUS (avant : or à 70 %
// d'opacité, 4,05:1 relevé en revue, 4,48:1 au pixel le plus contrasté). Navigateur réel, dist.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';

const { built, stale } = distState(['src/app/layout/main-layout/main-layout.component.ts']);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

describe.skipIf(!built || !chromium)('bouton de recherche : raccourci de la plateforme, indication lisible (navigateur, dist) — L33', () => {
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

  it('1440 px, hors Mac : « Ctrl K » affiché, nom « Rechercher (Ctrl+K) », contraste rendu ≥ 4,5:1', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 300 }, deviceScaleFactor: 4 });
    await page.goto(`${base}/about`);
    const hint = page.locator('button.nav-search-btn .nav-search-kbd');
    await hint.waitFor();
    await page.evaluate(() => document.fonts.ready);
    expect((await hint.textContent())!.trim()).toBe('Ctrl K');
    expect(await page.locator('button.nav-search-btn').getAttribute('aria-label')).toBe('Rechercher (Ctrl+K)');
    // Fond = couleur la plus fréquente de la capture ; texte = pixel le plus éloigné en luminance.
    const png = (await hint.screenshot()).toString('base64');
    const ratio = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const lum = (r: number, g: number, b: number) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const counts = new Map<number, number>();
      for (let i = 0; i < d.length; i += 4) {
        const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      const bgKey = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const bg = lum(bgKey >> 16, (bgKey >> 8) & 255, bgKey & 255);
      let text = bg;
      for (let i = 0; i < d.length; i += 4) {
        const l = lum(d[i], d[i + 1], d[i + 2]);
        if (Math.abs(l - bg) > Math.abs(text - bg)) text = l;
      }
      return (Math.max(text, bg) + 0.05) / (Math.min(text, bg) + 0.05);
    }, png);
    await page.close();
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  // L219 : la loupe était le glyphe ⌕, un dessin de 7 × 7 px dans un bouton de 36 × 44 ; elle est dessinée en
  // 1,25rem (20 px à 16 px, 25 px en police 20), au téléphone comme au bureau. r2 (relecture) : mesurer le TRACÉ
  // (cercle + manche, boîtes des éléments dessinés), pas seulement la boîte du SVG — un tracé de 6 × 6 dans un SVG de
  // 20 × 20 passait —, et la cible en largeur ET en hauteur (≥ 24 × 24, WCAG 2.5.8 ; 44 de haut avec le tiroir).
  for (const fontSize of [16, 20]) {
    for (const width of [320, 390, 620, 1280, 1440]) {
      it(`police ${fontSize} px, ${width} px : loupe dessinée sur ≥ 70 % de 1,25rem, cible ≥ 24 × 24 (44 de haut sous 84em)`, async () => {
        const context = await browser.newContext({ viewport: { width, height: 400 } });
        const page = await context.newPage();
        if (fontSize !== 16) {
          const cdp = await context.newCDPSession(page);
          await cdp.send('Page.setFontSizes', { fontSizes: { standard: fontSize } });
        }
        await page.goto(`${base}/about`);
        await page.waitForSelector('.nav-search-btn .loupe');
        const m = await page.evaluate(() => {
          const btn = document.querySelector('.nav-search-btn')!.getBoundingClientRect();
          const svg = document.querySelector('.nav-search-btn .loupe')!.getBoundingClientRect();
          // Boîte réunie des éléments dessinés (géométrie, sans le trait) : ce que l'œil voit de la loupe.
          const traces = [...document.querySelectorAll('.nav-search-btn .loupe :is(path, circle, line, rect, ellipse, polyline)')]
            .map((e) => e.getBoundingClientRect());
          const g = Math.min(...traces.map((r) => r.left)), d = Math.max(...traces.map((r) => r.right));
          const h = Math.min(...traces.map((r) => r.top)), b = Math.max(...traces.map((r) => r.bottom));
          return {
            w: svg.width, h: svg.height, traceW: d - g, traceH: b - h, traces: traces.length,
            btnW: btn.width, btnH: btn.height,
            dedans: svg.left >= btn.left && svg.right <= btn.right && g >= btn.left && d <= btn.right && h >= btn.top && b <= btn.bottom,
          };
        });
        await context.close();
        const loupe = 1.25 * fontSize;
        expect(m.w).toBeCloseTo(loupe, 0);
        expect(m.h).toBeCloseTo(loupe, 0);
        expect(m.traces).toBeGreaterThan(0);
        expect(m.traceW).toBeGreaterThanOrEqual(0.7 * loupe);
        expect(m.traceH).toBeGreaterThanOrEqual(0.7 * loupe);
        expect(m.btnW).toBeGreaterThanOrEqual(Math.max(24, loupe));
        expect(m.btnH).toBeGreaterThanOrEqual(width < 84 * fontSize ? 44 : 24);
        expect(m.dedans).toBe(true);
      });
    }
  }

  // L260 : le balayage de la barre px par px (dix balayages de 320 à 1800 px, ~424 s, le plus long fichier e2e)
  // est dans search-hint-balayage.ts, joué par cinq fichiers search-hint-balayage-<config>.e2e.spec.ts : un fichier
  // ne se partage pas entre deux jobs de la CI, et celui-ci tenait à lui seul la partie la plus longue au-dessus de 7 min.
});
