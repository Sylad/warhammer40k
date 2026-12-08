// @vitest-environment node
// L52 (correction de revue) — le rechargement sur « morceau absent » ne part que si le morceau répond
// vraiment 404. Le navigateur donne le même message quand le réseau est coupé ou quand le serveur répond
// 502 : recharger alors quitte la page lue pour la page d'erreur du navigateur. Navigateur réel, dist.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, BrowserContext, Page, Request } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';

const { built, stale } = distState(['src/app/core/utils/morceau-absent.ts', 'src/app/app.config.ts']);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

// L280 : empreinte en base64url depuis Angular 22 (chunk-B0A-Ifku.js, chunk-DsWG_4aS.js).
const MORCEAU = /\/chunk-[A-Za-z0-9_-]+\.js$/;

describe.skipIf(!built || !chromium)('Morceau absent : rechargement seulement sur un vrai 404 (navigateur, dist) — L52', () => {
  let server: Server;
  let browser: Browser;
  let base: string;
  let ctx: BrowserContext;
  beforeAll(async () => {
    ({ base, server } = await startDistServer());
    browser = await chromium!.launch();
  });
  afterEach(async () => {
    await ctx?.close();
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  /** Ouvre l'accueil dans un contexte neuf (sessionStorage vierge) et note les requêtes de document
   *  (chemin dans `documents`, adresse complète dans `adresses`). */
  async function accueil(): Promise<{ page: Page; documents: string[]; adresses: string[] }> {
    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(base + '/');
    await page.getByRole('link', { name: 'Romans' }).first().waitFor();
    const documents: string[] = [];
    const adresses: string[] = [];
    ctx.on('request', (r: Request) => {
      if (r.resourceType() !== 'document') return;
      documents.push(new URL(r.url()).pathname);
      adresses.push(r.url());
    });
    return { page, documents, adresses };
  }

  /** Clique « Romans » (page pas encore chargée : son morceau est demandé au clic) et laisse 2 s au gestionnaire. */
  async function versRomans(page: Page): Promise<void> {
    await page.getByRole('link', { name: 'Romans' }).first().click();
    await page.waitForTimeout(2000);
  }

  it('application construite à jour (sinon : ng build)', () => {
    expect(stale).toBe(false);
  });

  it('R7 — réseau coupé : le visiteur reste sur la page qu’il lisait, aucun rechargement', async () => {
    const { page, documents } = await accueil();
    await ctx.setOffline(true);
    await versRomans(page);
    expect(documents).toEqual([]);
    expect(page.url()).toBe(base + '/');
  });

  it('R8 — le morceau répond 404 : la page est rechargée sur l’adresse visée, une fois', async () => {
    const { page, documents, adresses } = await accueil();
    await ctx.route(MORCEAU, (route) => route.fulfill({ status: 404, body: 'Not found' }));
    await versRomans(page);
    expect(documents).toEqual(['/romans']);
    // L280 : l'adresse rechargée est lue sur la requête de document, pas sur page.url() à la fin. Ici
    // le morceau reste en 404 APRÈS le rechargement (garde « une fois ») : la navigation initiale de la
    // page rechargée échoue, et depuis Angular 22 le routeur remet alors l'adresse à « / » (le
    // composant est chargé avant que l'adresse finale soit posée). Le cas réel suit (R8 bis).
    expect(adresses).toEqual([base + '/romans']);
  });

  it('R8 bis — 404, puis la nouvelle version est servie au rechargement : le visiteur arrive sur la page visée', async () => {
    const { page, documents } = await accueil();
    // Le morceau de l'ancienne version manque (GET et HEAD de vérification en 404) jusqu'au
    // rechargement ; la page rechargée trouve ses morceaux, comme après une livraison.
    let recharge = false;
    ctx.on('request', (r: Request) => {
      if (r.resourceType() === 'document') recharge = true;
    });
    await ctx.route(MORCEAU, (route) => (recharge ? route.fallback() : route.fulfill({ status: 404, body: 'Not found' })));
    await versRomans(page);
    expect(documents).toEqual(['/romans']);
    await page.locator('main h1', { hasText: 'Romans' }).waitFor();
    expect(page.url()).toBe(base + '/romans');
  });

  it('R8 — le morceau répond 502 (passerelle en redémarrage) : pas de rechargement', async () => {
    const { page, documents } = await accueil();
    await ctx.route(MORCEAU, (route) => route.fulfill({ status: 502, body: 'Bad gateway' }));
    await versRomans(page);
    expect(documents).toEqual([]);
    expect(page.url()).toBe(base + '/');
  });
});
