// @vitest-environment node
// L33 — indication du raccourci dans le bouton de recherche : « Ctrl K » hors Mac (Chromium sous
// Linux ici ; avant : « ⌘K »), et contraste ≥ 4,5:1 MESURÉ SUR LES PIXELS RENDUS (avant : or à 70 %
// d'opacité, 4,05:1 relevé en revue, 4,48:1 au pixel le plus contrasté). Navigateur réel, dist.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { bloquerPolicesWeb } from '../../../testing/polices-locales';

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

  // Relecture : « Ctrl K » (plus large que « ⌘K ») faisait défiler la page de 421 à 435 px (barre
  // à 437 px de contenu pour 421 px de large) : l'indication ne se masquait qu'à 26,25em (420 px).
  // Avec la pastille (« ☰ Menu 9+ » au-delà de 26,25em), le défilement allait jusqu'à 465 px, et
  // jusqu'à 454 px sur Mac. Balayage px par px, avec et sans pastille, dans les configurations de la
  // barre du haut (topbar.e2e.spec.ts) et sur Mac. L46 : police par défaut 18 / 20 px aussi dès
  // 320 px (avant : à partir de 400 px, « ⚜ WARHAMMER 40,000 » + « ☰ Menu » débordait déjà).
  const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
  const CONFIGS = [
    { name: 'polices web', fontSize: 16, webFonts: true, mac: false, from: 320 },
    { name: 'polices web bloquées', fontSize: 16, webFonts: false, mac: false, from: 320 },
    { name: 'police par défaut 18 px', fontSize: 18, webFonts: true, mac: false, from: 320 },
    { name: 'police par défaut 20 px', fontSize: 20, webFonts: true, mac: false, from: 320 },
    { name: 'Mac (« ⌘K »)', fontSize: 16, webFonts: true, mac: true, from: 320 },
  ];
  const news = (n: number) => ({
    project: 'warhammer40k', generated: '',
    entries: Array.from({ length: n }, (_, i) => ({ slug: `n${i}`, title: `N${i}`, date: '2026-10-01', lots: [], captures: [], html: '' })),
  });
  for (const cfg of CONFIGS) {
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
  }
});
