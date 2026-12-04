// @vitest-environment node
// L283 (D-2 de Sylvain : « le titre ne semble pas aligné avec le logo à côté, un alignement vertical de type middle
// devrait régler ça ») — la fleur de lys de la barre est centrée verticalement sur le titre « WARHAMMER 40,000 »
// (+ « CODEX NUMÉRIQUE » de la barre complète, posé sur la même ligne de base). Mesuré sur l'application CONSTRUITE :
// centre de la BOÎTE de l'icône (getBoundingClientRect) contre centre OPTIQUE des capitales du titre — du haut des
// capitales de la première ligne (ligne de base − hauteur de capitale de la police rendue, mesurée au canevas) à la
// ligne de base de la dernière ligne visible (sondes de hauteur nulle posées sur la ligne de base, puis retirées).
// Pas la boîte de ligne : l'interligne et le jambage des polices la décentrent. Écart ≤ 1 px :
//   A1 — vraie police Cinzel, 390, 768, 1280, 1440 et 1800 px (barre complète), texte à 100 % et 200 % ;
//   A2 — logo réduit (L281/L282, `--logo-echelle` < 1) et logo sur deux lignes, police de secours large ;
//   A3 — repli « WARHAMMER » de L282 (`data-court`, taille minimale de police simulée comme dans texte-200-l250 R5).
// Avant L283 (Cinzel, 1440 px, 100 %) : icône 2,7 px trop haut ; 200 % : jusqu'à 11 px.
// Chromium via playwright-core (sauté s'il manque).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { policeDeSecoursChargee, policeDeSecoursLarge } from '../../../testing/polices-locales';

const { built, stale } = distState([
  'src/styles.scss',
  'src/app/layout/main-layout/main-layout.component.ts',
  'src/app/layout/main-layout/logo-une-ligne.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

type Polices = 'cinzel' | 'secours-large';

async function ouvrir(browser: Browser, width: number, polices: Polices): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  // Pastille « 9+ » (bouton Menu le plus large, logo le plus serré).
  await page.addInitScript(() => localStorage.setItem('wh40k.news.seen-v1', JSON.stringify({ date: '2026-01-01', slugs: [] })));
  if (polices === 'secours-large') await policeDeSecoursLarge(page);
  await page.goto(`${(globalThis as { __base?: string }).__base}/about`);
  await page.locator('.topbar').waitFor();
  if (polices === 'secours-large') expect(await policeDeSecoursChargee(page)).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

async function deuxImages(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function regler(page: Page, width: number, taille: string): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.evaluate((t) => { document.documentElement.style.fontSize = t; }, taille);
  await deuxImages(page);
  await deuxImages(page);
}

/** Taille minimale de police SIMULÉE (copie de texte-200-l250 R5) : la réduction du logo n'y peut rien, repli. */
async function tailleMinimaleSimulee(page: Page, min: number): Promise<void> {
  await page.evaluate((m) => {
    for (const el of document.querySelectorAll<HTMLElement>('.topbar-actions, .topbar-actions *')) {
      el.style.setProperty('font-size', `max(${m}px, ${getComputedStyle(el).fontSize})`, 'important');
    }
    const s = document.createElement('style');
    s.textContent = `app-main-layout:not(.barre-etroite) .brand strong { font-size: max(${m}px, calc(1.4rem * var(--logo-echelle, 1))) !important; }`
      + ` app-main-layout.barre-etroite .brand strong { font-size: max(${m}px, min(1.05rem, 7.5vw)) !important; }`;
    document.head.append(s);
  }, min);
  await deuxImages(page);
}

export interface MesureAlignement {
  /** Icône affichée (masquée sous 19em/19rem). */
  aigle: boolean;
  /** Centre de la boîte de l'icône − centre optique des capitales du titre (px, + = icône trop bas). */
  ecart: number;
  /** Même écart, centre de l'ENCRE du glyphe (diagnostic). */
  ecartEncre: number;
  lignes: number;
  echelle: string;
  court: boolean;
  /** Le logo reste dans la hauteur de la barre (boîte du titre). */
  dansLaBarre: boolean;
}

/** Mesure indépendante de la mise en œuvre : sondes de ligne de base + hauteur de capitale au canevas. */
function mesurer(page: Page): Promise<MesureAlignement> {
  return page.evaluate(() => {
    const strong = document.querySelector<HTMLElement>('.brand strong')!;
    const aigle = document.querySelector<HTMLElement>('.brand .aigle')!;
    const court = strong.hasAttribute('data-court');
    const sonde = () => {
      const s = document.createElement('span');
      s.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
      return s;
    };
    // Première ligne : sonde en tête ; dernière ligne visible : fin du texte (avant « 40,000 » masqué par le repli).
    const premiere = sonde();
    const derniere = sonde();
    strong.prepend(premiere);
    if (court) strong.querySelector('.logo-nombre')!.before(derniere);
    else strong.querySelector('.logo-nombre')!.append(derniere);
    const baseHaut = premiere.getBoundingClientRect().bottom;
    const baseBas = derniere.getBoundingClientRect().bottom;
    premiere.remove();
    derniere.remove();
    const ctx = document.createElement('canvas').getContext('2d')!;
    const cs = getComputedStyle(strong);
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const cap = ctx.measureText('H').actualBoundingBoxAscent;
    const centreTitre = (baseHaut - cap + baseBas) / 2;
    const ra = aigle.getBoundingClientRect();
    const visible = getComputedStyle(aigle).display !== 'none' && ra.height > 0;
    // Encre du glyphe (diagnostic) : ligne de base de l'icône + boîte d'encre au canevas.
    const sa = sonde();
    aigle.append(sa);
    const baseAigle = sa.getBoundingClientRect().bottom;
    sa.remove();
    const csa = getComputedStyle(aigle);
    ctx.font = `${csa.fontWeight} ${csa.fontSize} ${csa.fontFamily}`;
    const enc = ctx.measureText(aigle.textContent ?? '');
    const centreEncre = baseAigle + (enc.actualBoundingBoxDescent - enc.actualBoundingBoxAscent) / 2;
    const barre = document.querySelector('.topbar')!.getBoundingClientRect();
    const l = strong.getBoundingClientRect();
    const sommets = new Set<number>();
    const r = document.createRange();
    r.selectNodeContents(strong.firstChild!);
    for (const q of r.getClientRects()) if (q.width > 0 && q.height > 0) sommets.add(Math.round(q.top));
    if (!court) {
      r.selectNodeContents(strong.querySelector('.logo-nombre')!);
      for (const q of r.getClientRects()) if (q.width > 0 && q.height > 0) sommets.add(Math.round(q.top));
    }
    const arrondi = (n: number) => Math.round(n * 100) / 100;
    return {
      aigle: visible,
      ecart: arrondi((ra.top + ra.bottom) / 2 - centreTitre),
      ecartEncre: arrondi(centreEncre - centreTitre),
      lignes: sommets.size,
      echelle: strong.style.getPropertyValue('--logo-echelle') || '1',
      court,
      dansLaBarre: l.top >= barre.top - 0.5 && l.bottom <= barre.bottom + 0.5,
    };
  });
}

describe.skipIf(!built || !chromium)('barre — fleur de lys centrée sur le titre (navigateur, dist) — L283', () => {
  let server: Server;
  let browser: Browser;
  beforeAll(async () => {
    const s = await startDistServer();
    server = s.server;
    (globalThis as { __base?: string }).__base = s.base;
    browser = await chromium!.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  it('application construite à jour (sinon : ng build)', () => {
    expect(stale).toBe(false);
  });

  it('A1 — Cinzel, 390 à 1800 px, texte à 100 % et 200 % : écart ≤ 1 px', async () => {
    const { context, page } = await ouvrir(browser, 1440, 'cinzel');
    const bad: string[] = [];
    let vus = 0;
    for (const taille of ['100%', '200%']) {
      for (const width of [390, 768, 1280, 1440, 1800]) {
        await regler(page, width, taille);
        const m = await mesurer(page);
        if (!m.aigle) continue; // 200 % au téléphone : icône masquée (barre-sans-aigle, 19rem)
        vus++;
        if (Math.abs(m.ecart) > 1 || !m.dansLaBarre) bad.push(`${width} px ${taille} ${JSON.stringify(m)}`);
      }
    }
    await context.close();
    expect(bad).toEqual([]);
    expect(vus).toBeGreaterThanOrEqual(8);
  }, 120_000);

  it('A2 — police de secours large, 320 à 760 px : logo réduit et sur deux lignes, toujours centré', async () => {
    const { context, page } = await ouvrir(browser, 320, 'secours-large');
    const bad: string[] = [];
    const vus = { reduit: 0, deuxLignes: 0 };
    for (let width = 320; width <= 760; width += 8) {
      await regler(page, width, '100%');
      const m = await mesurer(page);
      if (!m.aigle) continue;
      if (m.echelle !== '1') vus.reduit++;
      if (m.lignes > 1) vus.deuxLignes++;
      if (Math.abs(m.ecart) > 1 || !m.dansLaBarre) bad.push(`${width} px ${JSON.stringify(m)}`);
    }
    await context.close();
    expect(bad).toEqual([]);
    // Témoins : les deux états de L281/L282 ont bien été mesurés.
    expect(vus.reduit).toBeGreaterThan(0);
    expect(vus.deuxLignes).toBeGreaterThan(0);
  }, 120_000);

  it('A3 — repli « WARHAMMER » (L282), 200 %, taille minimale 40 px simulée : toujours centré', async () => {
    const { context, page } = await ouvrir(browser, 960, 'secours-large');
    await regler(page, 960, '200%');
    await tailleMinimaleSimulee(page, 40);
    const bad: string[] = [];
    let replis = 0;
    for (let width = 992; width <= 1120; width += 8) {
      await regler(page, width, '200%');
      const m = await mesurer(page);
      if (!m.aigle) continue;
      if (m.court) replis++;
      if (Math.abs(m.ecart) > 1 || !m.dansLaBarre) bad.push(`${width} px ${JSON.stringify(m)}`);
    }
    await context.close();
    expect(bad).toEqual([]);
    expect(replis).toBeGreaterThan(0);
  }, 120_000);
});
