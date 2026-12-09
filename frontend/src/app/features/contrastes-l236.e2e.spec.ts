// @vitest-environment node
// L236/t5 (revue UX L236, C5, WCAG 1.4.3 et 1.4.11) — contrastes mesurés sur les pixels rendus, même méthode que la
// revue : texte rendu transparent (`color`, `-webkit-text-fill-color`, sans `text-shadow`), capture, puis chaque pixel
// des rectangles du texte (`Range.getClientRects`) sert de fond ; on y compose la couleur calculée du texte (alpha et
// opacité des ancêtres compris) et on en tire le rapport WCAG. La revue retenait le 10e centile ; la garde retient le
// PIRE pixel (plus strict), avec les images du wiki remplacées par une image blanche (pire cas pour un texte clair).
// Avant : Segmenta 2,89 à 4,36:1, `.ch-info > span` 3,40:1, `.donut-sub` 4,24:1, `.sf-type` 4,28 à 4,66:1,
// `.eyebrow` de l'accueil au téléphone 2,44:1 (p10), icônes ⛶ `.figure-zoom` 1,03:1 et `.notable-zoom` 2,3:1.
// L268 : héros des Vidéos (chapeau, sur-titre, titre) sous le voile `.hero::after` ; avant, chapeau à 1,93:1.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { distState, startDistServer } from '../../testing/dist-server';
import { sansRequeteExterne, suivreRequetes } from '../../testing/page-reglee';

const { built, stale } = distState([
  'src/styles.scss',
  'src/styles/_videos-chaines.scss',
  'src/app/features/videos/videos.component.scss',
  'src/app/features/unit-detail/unit-detail.component.scss',
  'src/app/features/lore-galaxy/lore-galaxy.component.scss',
  'src/app/features/lore-galaxy/lore-galaxy.component.ts',
  'src/app/features/series/series.component.scss',
  'src/app/features/faction-detail/faction-detail.component.scss',
  'src/app/features/dashboard/dashboard.component.scss',
  'src/app/features/lore-civilians/lore-civilians.component.scss',
  'src/app/features/lore-chaos-gods/lore-chaos-gods.component.scss',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
/** Captures de contrôle (hors dépôt), seulement si la variable est posée. */
const CAPTURES = process.env['CAPTURES_L236'];

/** `voisins` : texte rendu transparent lui aussi, quand la boîte de contenu de la cible déborde sur lui (police de 76 px
 *  à l'interligne 0,9 : le rectangle du h1 couvre le bas du sur-titre, qui servait sinon de « fond »). */
type Cible = { route: string; sel: string; seuil: number; attente?: string; max?: number; voisins?: string };
/** Les sélecteurs cités par C5 ; 3:1 pour les icônes porteuses de sens (1.4.11). */
const CIBLES: Cible[] = [
  { route: '/lore/galaxy', sel: '.legend .seg-name', seuil: 4.5 },
  { route: '/videos', sel: 'span.ch-info > span', seuil: 4.5 },
  // L268 (revue UX L141 H1) : chapeau #cfc3ad du héros à 1,93:1 sur l'image du wiki ; sur-titre et titre (grand texte, 3:1)
  { route: '/videos', sel: '.hero-text .hero-desc', seuil: 4.5 },
  { route: '/videos', sel: '.hero-text .eyebrow', seuil: 4.5 },
  { route: '/videos', sel: '.hero-text h1', seuil: 3, voisins: '.hero-text .eyebrow' },
  { route: '/romans', sel: '.donut-label .donut-sub', seuil: 4.5 },
  { route: '/factions/space-marines', sel: '.sf-content .sf-type', seuil: 4.5, max: 8 },
  { route: '/', sel: '.hero-content .eyebrow', seuil: 4.5 },
  { route: '/lore/civilians', sel: '.figure-zoom', seuil: 3, max: 6 },
  { route: '/lore/chaos-gods', sel: '.notable-zoom', seuil: 3, max: 8 },
  // L287 : titres de la galerie liée passés à la ligne — chaque ligne, la première comprise, sur le fond sombre.
  { route: '/units/sm-calgar', sel: '.art-thumb-title', seuil: 4.5, attente: '.art-thumb-title' },
];

/** Image blanche servie à la place de toute image du wiki (aucune requête externe). */
async function imagesBlanches(page: Page): Promise<void> {
  await page.route('**/api/wiki-image**', (r) =>
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ imageUrl: 'https://image.test/blanc.svg' }) }),
  );
  // L287 : œuvres du seed (galerie liée de la fiche unité), servies par le wiki en adresse directe.
  await page.route('https://static.wikia.nocookie.net/**', (r) =>
    r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#fff"/></svg>' }),
  );
  await page.route('https://image.test/**', (r) =>
    r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#fff"/></svg>' }),
  );
}

type Mesure = { texte: string; pire: number; p10: number };

/** Pire rapport (et 10e centile) de chaque élément visible de `sel`, au plus `max` éléments. */
async function mesurer(page: Page, sel: string, max: number, voisins?: string): Promise<Mesure[]> {
  const n = Math.min(max, await page.locator(sel).count());
  const out: Mesure[] = [];
  for (let k = 0; k < n; k++) {
    const loc = page.locator(sel).nth(k);
    if (!(await loc.isVisible())) continue;
    await loc.scrollIntoViewIfNeeded();
    // L287 : dans une colonne collée plus haute que la fenêtre (fiche unité), scrollIntoView laisse l'élément sous la
    // fenêtre ; la page défile jusqu'à ce qu'il y entre (la colonne ne remonte qu'en butée de son conteneur).
    await loc.evaluate(async (el) => {
      for (let i = 0; i < 40; i++) {
        const r = el.getBoundingClientRect();
        if (r.bottom <= innerHeight && r.top >= 0) return;
        const avant = scrollY;
        scrollBy(0, r.bottom > innerHeight ? r.bottom - innerHeight + 8 : r.top - 8);
        await new Promise((ok) => requestAnimationFrame(ok));
        if (scrollY === avant) return;
      }
    });
    await page.waitForTimeout(150);
    // couleur du texte composée de l'opacité des ancêtres, rectangles du texte (fenêtre), puis texte transparent
    const info = await loc.evaluate((el) => {
      const m = getComputedStyle(el).color.match(/[\d.]+/g)!.map(Number);
      let alpha = m.length > 3 ? m[3] : 1;
      for (let a: Element | null = el; a; a = a.parentElement) alpha *= parseFloat(getComputedStyle(a).opacity);
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5)
        .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
      el.setAttribute('data-l236-mesure', '');
      return { rgb: m.slice(0, 3), alpha, rects, texte: (el.textContent ?? '').trim().slice(0, 30) };
    });
    if (!info.rects.length) continue;
    const cibles = ['[data-l236-mesure]', '[data-l236-mesure] *', ...(voisins ? [voisins, `:is(${voisins}) *`] : [])].join(', ');
    const style = await page.addStyleTag({
      content: cibles + ' { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; transition: none !important; }',
    });
    await page.waitForTimeout(50);
    const x0 = Math.max(0, Math.floor(Math.min(...info.rects.map((r) => r.x))));
    const y0 = Math.max(0, Math.floor(Math.min(...info.rects.map((r) => r.y))));
    const x1 = Math.ceil(Math.max(...info.rects.map((r) => r.x + r.w)));
    const y1 = Math.ceil(Math.max(...info.rects.map((r) => r.y + r.h)));
    const buf = await page.screenshot({ clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } });
    await style.evaluate((s) => s.remove());
    await loc.evaluate((el) => el.removeAttribute('data-l236-mesure'));
    const r = await page.evaluate(async ([b64, i, ox, oy]) => {
      const { rgb, alpha, rects } = i as { rgb: number[]; alpha: number; rects: { x: number; y: number; w: number; h: number }[] };
      const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
      const cv = document.createElement('canvas');
      cv.width = bmp.width;
      cv.height = bmp.height;
      const ctx = cv.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
      const rapports: number[] = [];
      for (const r of rects) {
        for (let y = Math.ceil(r.y - (oy as number)); y < Math.floor(r.y + r.h - (oy as number)); y++) {
          for (let x = Math.ceil(r.x - (ox as number)); x < Math.floor(r.x + r.w - (ox as number)); x++) {
            if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) continue;
            const p = (y * cv.width + x) * 4;
            const fond = [d[p], d[p + 1], d[p + 2]];
            const texte = rgb.map((v, c) => v * alpha + fond[c] * (1 - alpha));
            const [a, b] = [lum(texte), lum(fond)].sort((u, w) => w - u);
            rapports.push((a + 0.05) / (b + 0.05));
          }
        }
      }
      rapports.sort((u, w) => u - w);
      return { pire: rapports[0] ?? 0, p10: rapports[Math.floor(rapports.length * 0.1)] ?? 0 };
    }, [buf.toString('base64'), info, x0, y0] as const);
    out.push({ texte: info.texte, ...r });
  }
  return out;
}

describe.skipIf(!built || !chromium)('contrastes C5 mesurés par pixels (navigateur, dist) — L236/t5', () => {
  let server: Server;
  let browser: Browser;
  let base: string;
  beforeAll(async () => {
    ({ base, server } = await startDistServer());
    browser = await chromium!.launch();
    if (CAPTURES) mkdirSync(CAPTURES, { recursive: true });
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  it('application construite à jour (sinon : ng build)', () => {
    expect(stale).toBe(false);
  });

  for (const width of [1440, 390]) {
    it(`${width} px : Segmenta, chaînes, « terminé », types de chapitre, sur-titre de l'accueil, héros des Vidéos, galerie liée de la fiche unité ≥ 4,5:1 (titre 3:1) ; icônes ⛶ ≥ 3:1`, async () => {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const ecarts: string[] = [];
      const releves: string[] = [];
      for (const c of CIBLES) {
        const page = await context.newPage();
        // requêtes externes coupées PUIS images blanches : la dernière route posée l'emporte
        await sansRequeteExterne(page);
        await imagesBlanches(page);
        const reglee = suivreRequetes(page);
        await page.goto(`${base}${c.route}`, { waitUntil: 'domcontentloaded' });
        await page.locator(c.attente ?? 'main h1').first().waitFor();
        await reglee();
        await page.locator(c.sel).first().waitFor({ state: 'attached' });
        const mesures = await mesurer(page, c.sel, c.max ?? 20, c.voisins);
        if (!mesures.length) ecarts.push(`${c.route} ${c.sel} : aucun élément visible mesuré`);
        for (const m of mesures) {
          releves.push(`${c.sel} « ${m.texte} » ${m.pire.toFixed(2)} (p10 ${m.p10.toFixed(2)})`);
          if (m.pire < c.seuil) ecarts.push(`${width} ${c.route} ${c.sel} « ${m.texte} » : ${m.pire.toFixed(2)}:1 (p10 ${m.p10.toFixed(2)}) < ${c.seuil}:1`);
        }
        if (CAPTURES) {
          await page.locator(c.sel).filter({ visible: true }).first().scrollIntoViewIfNeeded({ timeout: 5_000 }).catch(() => undefined);
          await page.screenshot({ path: join(CAPTURES, `contrastes-${c.route.replace(/\//g, '_') || '_'}-${width}.png`) });
        }
        await page.close();
      }
      if (process.env['RELEVES_L236']) console.log(releves.join('\n'));
      await context.close();
      expect(ecarts).toEqual([]);
    }, 180_000);
  }
});
