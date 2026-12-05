// @vitest-environment node
// L236/t3 (revue UX L236, C3 ; WCAG 1.4.10 Redistribution) — rien ne déborde à 320 px, mesuré dans le navigateur sur
// l'application construite (dist). Avant : /lore/ships défilait de 22 px (h1 « VAISSEAUX LÉGENDAIRES », 2e ligne de
// 59 à 342 px, hors de sa carte) et /lore/timeline/war-in-heaven de 35 px (colonne `1fr` de `section.layout` à 325 px
// pour 260 : « warhammer40k.fandom.com → » coupé au bord). Sur les 30 adresses de la revue (ROUTES_L236), à 320 px :
//   R1 — la page ne défile pas en largeur (`scrollWidth` == `clientWidth` de <html>) ;
//   R2 — aucun texte ne sort de la boîte d'un de ses ancêtres de bloc (ligne de Range.getClientRects contre la boîte
//        de bordure, ±1 px), du bloc qui le porte jusqu'à <body> : ni titre hors de sa carte, ni colonne de grille plus
//        large que sa grille. On s'arrête à la première boîte qui défile en largeur (bande de puces : défilement voulu),
//        à un élément positionné en absolu ou fixe, ou transformé (sa boîte n'est plus dans le flux de son parent).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { distState, startDistServer } from '../../testing/dist-server';
import { ouvrirPage } from '../../testing/page-reglee';
import { ROUTES_L236 } from '../../testing/routes-l236';

const { built, stale } = distState([
  'src/styles.scss',
  'src/app/features/lore-ships/lore-ships.component.scss',
  'src/app/features/ship-detail/ship-detail.component.scss',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
/** Captures de contrôle (hors dépôt), seulement si la variable est posée. */
const CAPTURES = process.env['CAPTURES_L236'];
const LARGEUR = 320;

type Mesure = { sorties: string[]; defile: number; textes: number };

async function mesurer(page: Page): Promise<Mesure> {
  return page.evaluate(() => {
    const nom = (e: Element) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : ''}`;
    const html = document.documentElement;
    const enLigne = (s: CSSStyleDeclaration) => s.display.startsWith('inline') && !s.display.includes('-');
    const transforme = (s: CSSStyleDeclaration) => s.transform !== 'none' && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(s.transform);
    const sorties = new Set<string>();
    let textes = 0;
    const marche = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = marche.nextNode(); n; n = marche.nextNode()) {
      const texte = (n.textContent ?? '').trim();
      if (!/[\p{L}\p{N}]/u.test(texte)) continue;
      const el = n.parentElement;
      if (!el || el.closest('[hidden], [inert], .sr-only, .visually-hidden, script, style, noscript, title')) continue;
      const s = getComputedStyle(el);
      if (s.visibility !== 'visible' || s.display === 'none' || parseFloat(s.fontSize) === 0) continue;
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
      if (!rects.length) continue;
      // masqué à l'écran par une boîte de 1 px qui le rogne (texte réservé aux lecteurs d'écran : `.tr-sujet`, en-têtes
      // de tableau masqués au téléphone…)
      let masque = false;
      for (let a: Element | null = el; a && a !== html; a = a.parentElement) {
        const sa = getComputedStyle(a);
        if ((sa.overflowX !== 'visible' || sa.clipPath !== 'none' || sa.clip !== 'auto') && a.getBoundingClientRect().width <= 2) { masque = true; break; }
      }
      if (masque) continue;
      textes++;
      // du bloc qui porte le texte à <body> : la première boîte dont il sort est nommée
      monte: for (let a: Element | null = el; a && a !== html; a = a.parentElement) {
        const sa = getComputedStyle(a);
        if (/auto|scroll/.test(sa.overflowX)) break; // défilement voulu
        if (sa.textOverflow === 'ellipsis' && sa.overflowX !== 'visible') break; // coupe voulue, marquée d'une ellipse
        if (!enLigne(sa) && sa.display !== 'contents') {
          const b = a.getBoundingClientRect();
          for (const r of rects) {
            if (r.right > b.right + 1 || r.left < b.left - 1) {
              sorties.add(`${nom(el)} « ${texte.replace(/\s+/g, ' ').slice(0, 28)} » sort de ${nom(a)} (${Math.round(r.left)}–${Math.round(r.right)} pour ${Math.round(b.left)}–${Math.round(b.right)})`);
              break monte;
            }
          }
        }
        // une boîte qui rogne : au-delà, rien ne se voit ; positionnée ou transformée : hors du flux de son parent
        if (sa.overflowX !== 'visible' || /absolute|fixed/.test(sa.position) || transforme(sa)) break;
      }
    }
    return { sorties: [...sorties], defile: html.scrollWidth - html.clientWidth, textes };
  });
}

describe.skipIf(!built || !chromium)('rien ne déborde à 320 px (navigateur, dist) — L236/t3', () => {
  let server: Server;
  let browser: Browser;
  beforeAll(async () => {
    const s = await startDistServer();
    server = s.server;
    (globalThis as { __base?: string }).__base = s.base;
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

  it('320 px : sur les 30 pages, ni défilement horizontal ni texte hors de son conteneur', async () => {
    const context = await browser.newContext({ viewport: { width: LARGEUR, height: 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const ecarts: string[] = [];
    let textes = 0;
    for (const route of ROUTES_L236) {
      try {
        await ouvrirPage(page, `${(globalThis as { __base?: string }).__base}${route}`, 'main h1');
      } catch (e) {
        throw new Error(`${route} à ${LARGEUR} px : ${(e as Error).message}`);
      }
      const m = await mesurer(page);
      textes += m.textes;
      if (m.defile !== 0) ecarts.push(`R1 ${route} défile de ${m.defile} px`);
      for (const x of m.sorties) ecarts.push(`R2 ${route} ${x}`);
      if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `redistribution-${route.replace(/\//g, '_') || '_'}-${LARGEUR}.png`), fullPage: true });
    }
    await context.close();
    expect(textes, 'textes mesurés').toBeGreaterThan(1000);
    expect(ecarts).toEqual([]);
  }, 300_000);
});
