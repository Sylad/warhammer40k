// @vitest-environment node
// L134 (revue, constat 2) — raccord de bout en bout du champ `imageLocale` : le serveur des e2e le calcule comme
// `UnitsController` (dossiers backend/public/datasheets et portraits), l'application construite le lit. Une visite de
// fiche d'unité ou de fiche faction ne fait alors AUCUNE requête HEAD, ne lit pas l'index L222 et ne reçoit aucun 404
// d'image. Si le champ change de nom d'un seul côté, le frontend retombe sur l'index + HEAD et ce test échoue.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page, Request, Response } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { suivreRequetes } from '../../../testing/page-reglee';

const { built, stale } = distState([
  'src/app/core/services/warhammer.service.ts',
  'src/app/core/utils/local-unit-image.ts',
  'src/app/features/unit-detail/unit-detail.component.ts',
  'src/app/features/faction-detail/faction-detail.component.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
vi.setConfig({ testTimeout: 30000, hookTimeout: 60000 });

interface Journal { heads: string[]; index: string[]; images404: string[]; wiki: string[]; locales200: string[] }

describe.skipIf(!built || !chromium)('images d\'unité par imageLocale, sans HEAD ni 404 (navigateur, dist) — L134', () => {
  let server: Server;
  let browser: Browser;
  let base: string;

  /** Ouvre `path`, attend `pret`, puis laisse les requêtes tardives se faire ; rend le journal du réseau. */
  async function visiter(path: string, pret: (p: Page) => Promise<unknown>, prep?: (p: Page) => Promise<void>): Promise<Journal> {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    ctx.setDefaultTimeout(8000);
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); // aucune requête externe (icônes du wiki)
    const page = await ctx.newPage();
    const j: Journal = { heads: [], index: [], images404: [], wiki: [], locales200: [] };
    const reglee = suivreRequetes(page); // L276 : à la place de networkidle
    page.on('request', (r: Request) => {
      if (r.method() === 'HEAD') j.heads.push(r.url());
      if (r.url().includes('/api/images/unit-images')) j.index.push(r.url());
      if (r.url().includes('/api/wiki-image')) j.wiki.push(r.url());
    });
    page.on('response', (r: Response) => {
      const img = r.request().resourceType() === 'image' || r.url().includes('/api/images/');
      if (img && r.status() === 404) j.images404.push(r.url());
      if (/\/api\/images\/(datasheets|portraits)\//.test(r.url()) && r.status() === 200) j.locales200.push(r.url());
    });
    try {
      if (prep) await prep(page);
      await page.goto(`${base}${path}`);
      await pret(page);
      await reglee({ calmeMs: 500 }); // 500 ms sans requête : une requête tardive (HEAD, index) a le temps de partir
      return j;
    } finally {
      await ctx.close();
    }
  }

  const imageChargee = (p: Page, sel: string) =>
    p.waitForFunction((s) => {
      const i = document.querySelector<HTMLImageElement>(s);
      return !!i && i.complete && i.naturalWidth > 0;
    }, sel, { polling: 100 });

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

  it('le serveur des e2e porte imageLocale comme UnitsController (fiche, portrait)', async () => {
    const one = await (await fetch(`${base}/api/units/sm-tactique`)).json();
    expect(one.imageLocale).toBe('fiche');
    const all: { id: string; imageLocale: unknown }[] = await (await fetch(`${base}/api/units?factionId=chaos-space-marines`)).json();
    expect(all.find((u) => u.id === 'csm-horus')?.imageLocale).toBe('portrait');
    expect(all.every((u) => u.imageLocale === 'fiche' || u.imageLocale === 'portrait' || u.imageLocale === null)).toBe(true);
  });

  it('/units/sm-tactique : la fiche technique s\'affiche, aucun HEAD, aucun index, aucun 404 d\'image', async () => {
    let naturel = 0;
    const j = await visiter('/units/sm-tactique', async (p) => {
      await imageChargee(p, '.hero figure img[src*="/api/images/datasheets/sm-tactique"]');
      naturel = await p.locator('.hero figure img').first().evaluate((i: HTMLImageElement) => i.naturalWidth);
    });
    expect(naturel).toBe(898);
    expect(j).toMatchObject({ heads: [], index: [], images404: [] });
  });

  it('/units/csm-horus : le portrait local s\'affiche, aucun HEAD, aucun index, aucun 404 d\'image', async () => {
    const j = await visiter('/units/csm-horus', (p) => imageChargee(p, '.hero figure img[src*="/api/images/portraits/csm-horus"]'));
    expect(j).toMatchObject({ heads: [], index: [], images404: [] });
  });

  it('imageLocale null : le wiki est demandé, jamais de HEAD ni d\'index', async () => {
    const j = await visiter('/units/sm-tactique', (p) => p.locator('.hero h1').first().waitFor(), async (p) => {
      await p.route('**/api/units/sm-tactique', async (r) => {
        const res = await r.fetch();
        r.fulfill({ response: res, json: { ...(await res.json()), imageLocale: null } });
      });
    });
    expect(j.wiki.length).toBeGreaterThan(0);
    expect(j).toMatchObject({ heads: [], index: [], images404: [] });
  });

  it('/factions/space-marines : les cartes d\'unités prennent leur fiche technique en fond, aucun HEAD, aucun index, aucun 404 d\'image', async () => {
    const j = await visiter('/factions/space-marines', (p) =>
      p.waitForFunction(() => document.querySelectorAll('[style*="/api/images/datasheets/"]').length > 0, undefined, { polling: 100 }));
    expect(j.locales200.length).toBeGreaterThan(0);
    expect(j).toMatchObject({ heads: [], index: [], images404: [] });
  });
});
