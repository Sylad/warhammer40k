// @vitest-environment node
// L238 — navigateur réel, dist : la mention des droits de Games Workshop est au pied de CHAQUE route
// (pages fixes et une fiche par route à paramètre) ; les images du wiki et les fiches techniques portent
// leur crédit (infobulle + liste « Crédits des images de cette page ») ; pas de débordement à 320/390 px.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer, FRONTEND } from '../../../testing/dist-server';

const { built, stale } = distState([
  'src/app/layout/main-layout/main-layout.component.ts',
  'src/app/layout/credits-page/credits-page.component.ts',
  'src/app/core/credits/credit-image.ts',
  'src/app/features/about/about.component.ts',
  'src/app/features/gallery/gallery.component.ts',
  'src/styles/_gallery-visionneuse.scss',
  'src/app/shared/components/credit-legende/credit-legende.component.ts',
  'src/app/features/unit-detail/unit-datasheet-dialog.component.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const SEED = resolve(FRONTEND, '../backend/seed');
/** L147 — œuvres du seed : la galerie montre leur `image`, sans recherche wiki. */
const ARTWORKS = JSON.parse(readFileSync(resolve(SEED, 'artworks.json'), 'utf8')) as
  { id: string; title: string; artist: string; image: string; source: string; sourceFichier: string; wikiQuery?: string }[];
const premier = (f: string) => (JSON.parse(readFileSync(resolve(SEED, f), 'utf8')) as { id: string }[])[0].id;
const PARAMS: Record<string, string> = {
  'factions/:id': `factions/${premier('factions.json')}`,
  'units/:id': 'units/admech-cawl',
  'factions/:factionId/units/:unitId': 'factions/adeptus-mechanicus/units/admech-cawl',
  'subfactions/:id': `subfactions/${premier('subfactions.json')}`,
  'lore/primarchs/:id': `lore/primarchs/${premier('primarchs.json')}`,
  'lore/ships/:id': `lore/ships/${premier('legendary-ships.json')}`,
  'lore/titans/:id': `lore/titans/${premier('god-machines.json')}`,
  'lore/saints/:id': `lore/saints/${premier('living-saints.json')}`,
  'lore/timeline/:id': `lore/timeline/${premier('timeline-events.json')}`,
  'lore/equipment/:id': `lore/equipment/${premier('equipment.json')}`,
};
// Lu dans le source (importer app.routes chargerait Angular sans compilateur dans cet environnement node).
const ROUTES_TS = readFileSync(resolve(FRONTEND, 'src/app/app.routes.ts'), 'utf8');
const PAGES = [...new Set(ROUTES_TS.split('\n')
  .filter((l) => !l.includes('redirectTo'))
  .flatMap((l) => [...l.matchAll(/path: '([^']*)'/g)].map((m) => m[1])))]
  .map((p) => '/' + (p.includes(':') ? PARAMS[p] : p));

const WIKI = 'https://static.wikia.nocookie.net/warhammer40k/images/c/c1/Adeptus_Astartes_Icon.jpg/revision/latest/scale-to-width-down/700';
// Captures à la demande : CAPTURES_DIR=<dossier hors du dépôt> npm run test:e2e (aucune capture sinon).
const CAPTURES = process.env['CAPTURES_DIR'] ? resolve(process.env['CAPTURES_DIR']) : null;
if (CAPTURES) mkdirSync(CAPTURES, { recursive: true });
const JPEG = readFileSync(resolve(FRONTEND, '../backend/public/datasheets/admech-cawl.jpg'));

/** Wiki et fiches techniques servis localement : aucune requête externe, mêmes adresses qu'en prod. */
async function brancher(page: Page): Promise<void> {
  await page.route('**/api/wiki-image**', (r) => r.fulfill({ json: { imageUrl: WIKI, pageTitle: 'Adeptus Astartes', pageUrl: 'https://warhammer40k.fandom.com/wiki/Adeptus_Astartes' } }));
  await page.route('https://static.wikia.nocookie.net/**', (r) => r.fulfill({ body: JPEG, contentType: 'image/jpeg' }));
  await page.route('**/api/images/datasheets/**', (r) => r.fulfill({ body: JPEG, contentType: 'image/jpeg' }));
  await page.route('**/api/images/unit-images', (r) => r.fulfill({ json: { datasheets: ['admech-cawl'], portraits: [] } }));
  await page.route(/^https:\/\/(?!static\.wikia)/, (r) => r.abort());
}

describe.skipIf(!built || !chromium)('crédits et droits (navigateur, dist) — L238', () => {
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

  it('chaque route a une adresse testée (route à paramètre sans fiche d’exemple : à ajouter à PARAMS)', () => {
    expect(PAGES.every((p) => !p.includes('undefined'))).toBe(true);
    expect(PAGES.length).toBeGreaterThan(25);
  });

  it('la mention des droits de Games Workshop est au pied de chaque route', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await brancher(page);
    const manquantes: string[] = [];
    for (const p of PAGES) {
      await page.goto(base + p);
      const mention = page.locator('footer.legal [data-testid="mention-droits"]');
      await mention.waitFor({ timeout: 10_000 });
      const texte = (await mention.innerText()).replace(/\s+/g, ' ');
      if (!texte.includes('sans approbation de Games Workshop') || !texte.includes('© Games Workshop Limited') || !(await mention.isVisible())) manquantes.push(p);
    }
    expect(manquantes).toEqual([]);
    await page.close();
  }, 120_000);

  it('fiche unité : la fiche technique et les images du wiki portent leur crédit ; la liste du pied les nomme', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await brancher(page);
    await page.goto(`${base}/units/admech-cawl`);
    const fiche = page.locator('img[src*="/api/images/datasheets/admech-cawl"]').first();
    await fiche.waitFor();
    await expect.poll(() => fiche.getAttribute('title')).toBe('Fiche technique © Games Workshop');
    await expect.poll(() => page.locator('[data-credit="fandom"]').count()).toBeGreaterThan(0);
    // Infobulle posée par le crédit (une infobulle propre à l'élément est gardée, data-credit-titre absent).
    const titres = await page.locator('[data-credit="fandom"][data-credit-titre]').evaluateAll((els) => els.map((e) => e.getAttribute('title')));
    expect(titres.length).toBeGreaterThan(0);
    for (const t of titres) expect(t).toMatch(/^Illustration © Games Workshop — via le Warhammer 40k Wiki \(Fandom\), fichier « .+ »$/);
    expect(titres).toContain('Illustration © Games Workshop — via le Warhammer 40k Wiki (Fandom), fichier « Adeptus Astartes Icon.jpg »'); // image du proxy
    expect(titres).toContain('Illustration © Games Workshop — via le Warhammer 40k Wiki (Fandom), fichier « MechanicusLogo.jpg »'); // icône de faction (seed)
    const credits = page.locator('[data-testid="credits-page"]');
    await expect.poll(() => credits.locator('li').evaluateAll((l) => l.map((x) => x.getAttribute('data-source')))).toEqual(['fandom', 'fiche']);
    await credits.locator('summary').click();
    expect(await credits.locator('li[data-source="fandom"] a').evaluateAll((a) => a.map((x) => x.getAttribute('href')))).toEqual(
      expect.arrayContaining(['https://warhammer40k.fandom.com/wiki/File:Adeptus_Astartes_Icon.jpg', 'https://warhammer40k.fandom.com/wiki/File:MechanicusLogo.jpg']));
    await page.close();
  });

  for (const [w, h] of [[1440, 900], [390, 844], [320, 640]] as const) {
    it(`${w} px : pied de page et « Crédits et droits » sans débordement, cibles ≥ 24 px, captures`, async () => {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await brancher(page);
      await page.goto(`${base}/factions`);
      const credits = page.locator('[data-testid="credits-page"]');
      await credits.waitFor();
      await credits.locator('summary').click();
      await credits.locator('li').first().waitFor();
      const footer = page.locator('footer.legal');
      await footer.scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      for (const b of await footer.locator('a, summary').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
        expect(b).toBeGreaterThanOrEqual(24);
      }
      if (CAPTURES && w !== 320) await footer.screenshot({ path: `${CAPTURES}/l238-pied-factions-${w}.png` });

      await page.goto(`${base}/about#credits`);
      const section = page.locator('section#credits');
      await section.waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      if (CAPTURES && w !== 320) await section.screenshot({ path: `${CAPTURES}/l238-about-credits-${w}.png` });
      await page.close();
    });
  }

  // ── r1 ──────────────────────────────────────────────────────────────────────────────────────────
  it('r1 (WCAG 1.4.1) : « Crédits et droits », les liens de fichiers et « Tous les crédits » sont soulignés', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await brancher(page);
    await page.goto(`${base}/factions`);
    const credits = page.locator('[data-testid="credits-page"]');
    await credits.waitFor();
    await credits.locator('summary').click();
    await credits.locator('.credits-liens a').first().waitFor();
    const deco = (sel: string) => page.locator(sel).evaluateAll((els) => els.map((e) => getComputedStyle(e).textDecorationLine));
    for (const sel of ['[data-testid="mention-droits"] a', '.credits-liens a', '.credits-tout']) {
      const d = await deco(sel);
      expect(d.length, sel).toBeGreaterThan(0);
      for (const x of d) expect(x, sel).toContain('underline');
    }
    await page.close();
  });

  // r2 — la visionneuse ne dit « Aucune image trouvée » que si le wiki a répondu sans image.
  // L147 : les cas r2 (recherche en cours, panne du wiki, « Réessayer ») et r3 (Fandom en panne) de la visionneuse
  // de la galerie n'ont plus de sujet : une œuvre du catalogue montre son image vérifiée du seed, sans recherche wiki.

  for (const [w, h] of [[1440, 900], [390, 844]] as const) {
    it(`r1 ${w} px : galerie — artiste et image de l’œuvre du seed (L147), source de l’image, visionneuse avec le crédit en légende 12 px et « Source ↗ »`, async () => {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await brancher(page);
      const requetes: string[] = [];
      page.on('request', (r) => {
        if (r.url().includes('/api/wiki-image')) requetes.push(new URL(r.url()).searchParams.get('q')!);
      });
      await page.goto(`${base}/gallery`);
      const carte = page.locator('.art-card').first();
      await carte.waitFor();
      const o = ARTWORKS[0];
      expect(await carte.locator('.art-open').getAttribute('data-art-id')).toBe(o.id);
      await expect.poll(() => carte.locator('.art-artist').innerText()).toBe(o.artist);
      await expect.poll(() => carte.locator('[data-testid="source-image"]').innerText()).toBe('Image : Warhammer 40k Wiki');
      expect(await carte.getAttribute('style')).toContain(o.image);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      if (CAPTURES) await page.locator('.art-grid').screenshot({ path: `${CAPTURES}/l238r1-galerie-cartes-${w}.png` });
      await carte.locator('.art-open').click();
      const d = page.locator('dialog.modal');
      await d.waitFor();
      await expect.poll(() => d.locator('[data-testid="viewer-artiste"]').innerText()).toBe(o.artist);
      expect(await d.locator('[data-testid="viewer-ecart"]').count()).toBe(0);
      const legende = d.locator('[data-testid="credit-legende"]');
      const fichier = decodeURIComponent(o.sourceFichier.split('File:')[1]).replace(/_/g, ' ');
      await expect(legende.innerText()).resolves.toContain(`Illustration © Games Workshop — via le Warhammer 40k Wiki (Fandom), fichier « ${fichier} »`);
      expect(await legende.evaluate((e) => getComputedStyle(e).fontSize)).toBe('12px');
      expect(await legende.locator('a').getAttribute('href')).toBe(o.sourceFichier);
      expect(await legende.locator('a').evaluate((e) => getComputedStyle(e).textDecorationLine)).toContain('underline');
      expect(await d.locator('[data-testid="viewer-source"]').getAttribute('href')).toBe(o.source);
      const b = (await legende.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(w);
      // Aucune recherche wiki pour une œuvre du seed (le bandeau et les catégories gardent la leur).
      for (const a of ARTWORKS) {
        if (a.wikiQuery) expect(requetes).not.toContain(a.wikiQuery);
        expect(requetes.some((q) => q.includes(a.title))).toBe(false);
      }
      if (CAPTURES) {
        await page.waitForTimeout(400); // fondu d'ouverture (0,2 s)
        await page.screenshot({ path: `${CAPTURES}/l238r1-galerie-visionneuse-${w}.png` });
      }
      await page.close();
    });

    it(`r1 ${w} px : agrandissement de la fiche unité — crédit visible en légende 12 px, sous l’image, dans l’écran`, async () => {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await brancher(page);
      await page.goto(`${base}/units/admech-cawl`);
      const bouton = page.locator('.zoom-btn').first();
      await bouton.waitFor();
      await bouton.click();
      const d = page.locator('dialog.ds-dialog');
      await d.waitFor();
      const legende = d.locator('[data-testid="credit-legende"]');
      await expect(legende.innerText()).resolves.toBe('Fiche technique © Games Workshop');
      expect(await legende.evaluate((e) => getComputedStyle(e).fontSize)).toBe('12px');
      expect(await legende.isVisible()).toBe(true);
      const l = (await legende.boundingBox())!;
      const sc = (await d.locator('.ds-scroll').boundingBox())!;
      expect(l.y).toBeGreaterThanOrEqual(sc.y + sc.height - 1); // sous la zone de l'image, jamais recouverte
      expect(l.y + l.height).toBeLessThanOrEqual(h);
      if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/l238r1-agrandissement-fiche-${w}.png` });
      await page.close();
    });
  }
});
