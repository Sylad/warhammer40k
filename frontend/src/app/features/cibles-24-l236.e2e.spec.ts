// @vitest-environment node
// L236/t6 (revue UX L236, C6 ; WCAG 2.5.8 et skill interface-utilisable : cibles ≥ 24 px) — mesuré dans le navigateur
// sur l'application construite (dist). Avant : liens « Sources » de la fiche d'événement empilés à 20 px de haut,
// « Voir lore → » de la carte galactique à 12 px (320 px), fil d'Ariane à 15 px sur 29 pages, liens de retour à 14–17 px,
// `.primarch-go` à 12 px, `.card-toggle` à 21,6 px, `.card-name-link` à 20,7 px, liens de crédits à 19 px, liens des
// fiches de sous-faction à 17 px. Sur les 30 adresses de la revue (ROUTES_L236), à 1440, 390 et 320 px :
//   T1 — chaque cible visible (lien, bouton, champ, `summary`, rôle interactif, `tabindex` ≥ 0) mesure au moins
//        24 × 24 px (boîte de bordure, `getBoundingClientRect`). Seule exception : le lien EN LIGNE dans une phrase
//        (`display: inline` et une lettre, un chiffre ou une ponctuation de phrase hors du lien sur SA ligne : exception « en ligne » de 2.5.8 ;
//        L236/t10 : du texte ailleurs dans le bloc ne dispense pas, cf. `.rift-link` seul sous le <p> de `.rift-card`) ;
//   T2 — la page ne défile pas en largeur (les cibles agrandies ne poussent rien hors de la page).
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
  'src/app/shared/components/breadcrumb/breadcrumb.component.ts',
  'src/app/features/timeline-event-detail/timeline-event-detail.component.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
/** Captures de contrôle (hors dépôt), seulement si la variable est posée. */
const CAPTURES = process.env['CAPTURES_L236'];
const LARGEURS = [1440, 390, 320];
const CIBLE_PX = 24;

type Mesure = { petites: string[]; cibles: number; defile: number };

async function mesurer(page: Page): Promise<Mesure> {
  return page.evaluate((minimum) => {
    const nom = (e: Element) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : ''}`;
    const html = document.documentElement;
    const SELECTEUR = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=radio], [role=tab], [role=checkbox], [tabindex]:not([tabindex="-1"])';
    /** Texte de phrase : lettre, chiffre ou ponctuation de phrase (le point qui suit un lien renvoyé à la ligne en
     *  fait encore une phrase) ; pas les séparateurs décoratifs (·, ›, →, |) d'une rangée de liens. */
    const PHRASE = /[\p{L}\p{N}.,;:!?…«»()]/u;
    /** Vrai si un caractère de phrase hors du lien est rendu sur la même ligne que lui : chevauchement
     *  vertical d'au moins la moitié de la plus petite des deux hauteurs (deux lignes voisines ne se recouvrent pas
     *  autant, même avec un interligne serré). */
    const partageSaLigne = (lien: HTMLElement, rl: DOMRect): boolean => {
      let bloc: Element | null = lien.parentElement;
      while (bloc && getComputedStyle(bloc).display.startsWith('inline')) bloc = bloc.parentElement;
      if (!bloc) return false;
      const memeLigne = (t: DOMRect) =>
        t.width > 0 && t.height > 0 &&
        Math.min(t.bottom, rl.bottom) - Math.max(t.top, rl.top) >= Math.min(t.height, rl.height) / 2;
      const marche = document.createTreeWalker(bloc, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n = marche.nextNode(); n; n = marche.nextNode()) {
        if (lien.contains(n)) continue;
        const texte = n.textContent ?? '';
        if (!PHRASE.test(texte)) continue;
        range.selectNodeContents(n);
        if (![...range.getClientRects()].some(memeLigne)) continue;
        for (let i = 0; i < texte.length; i++) {
          if (!PHRASE.test(texte[i])) continue;
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          if (memeLigne(range.getBoundingClientRect())) return true;
        }
      }
      return false;
    };
    const petites = new Map<string, number>();
    let cibles = 0;
    for (const el of document.querySelectorAll<HTMLElement>(SELECTEUR)) {
      if (el.closest('[hidden], [inert], .sr-only, .visually-hidden, dialog:not([open])')) continue;
      if ((el as HTMLButtonElement).disabled) continue;
      const s = getComputedStyle(el);
      if (s.visibility !== 'visible' || s.display === 'none' || s.pointerEvents === 'none') continue;
      let r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      // lien étiré (L159, `.card-name-link::after { position: absolute; inset: 0 }`) : la cible est la boîte du
      // pseudo-élément, posée sur l'ancêtre positionné, pas la boîte du texte du lien
      const apres = getComputedStyle(el, '::after');
      const porteur = el.offsetParent;
      if (apres.content !== 'none' && apres.position === 'absolute' && porteur) {
        const p = porteur.getBoundingClientRect();
        const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : NaN);
        const [h, d, b, g] = [apres.top, apres.right, apres.bottom, apres.left].map(px);
        if (![h, d, b, g].some(Number.isNaN)) r = new DOMRect(p.left + g, p.top + h, p.width - g - d, p.height - h - b);
      }
      // hors de l'écran (lien d'évitement au repos) : pas une cible tant qu'il n'est pas visible
      if (r.right <= 0 || r.bottom <= -window.scrollY) continue;
      let cache = false;
      for (let a: Element | null = el; a && a !== html; a = a.parentElement) {
        const sa = getComputedStyle(a);
        if (sa.opacity === '0' || sa.display === 'none') { cache = true; break; }
      }
      if (cache) continue;
      cibles++;
      if (r.width >= minimum - 0.01 && r.height >= minimum - 0.01) continue;
      // exception « en ligne » (L236/t10) : un lien qui fait partie d'une phrase — une lettre ou un chiffre hors du
      // lien partage SA boîte de ligne. Du texte ailleurs dans le bloc (paragraphe au-dessus, titre) ne suffit pas :
      // un lien seul sur sa ligne sous un <p> est une cible comme une autre.
      if (s.display === 'inline' && partageSaLigne(el, r)) continue;
      const texte = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
      const cle = `${nom(el)} « ${texte} » ${Math.round(r.width * 10) / 10}×${Math.round(r.height * 10) / 10}`;
      petites.set(cle, (petites.get(cle) ?? 0) + 1);
    }
    return {
      petites: [...petites].map(([k, n]) => (n > 1 ? `${k} (×${n})` : k)),
      cibles,
      defile: html.scrollWidth - html.clientWidth,
    };
  }, CIBLE_PX);
}

describe.skipIf(!built || !chromium)('cibles d’au moins 24 × 24 px (navigateur, dist) — L236/t6', () => {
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

  for (const largeur of LARGEURS) {
    it(`${largeur} px : sur les 30 pages, aucune cible sous 24 × 24 px hors liens en ligne`, async () => {
      const context = await browser.newContext({ viewport: { width: largeur, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const ecarts: string[] = [];
      let cibles = 0;
      for (const route of ROUTES_L236) {
        try {
          await ouvrirPage(page, `${(globalThis as { __base?: string }).__base}${route}`, 'main h1');
        } catch (e) {
          throw new Error(`${route} à ${largeur} px : ${(e as Error).message}`);
        }
        const m = await mesurer(page);
        cibles += m.cibles;
        for (const x of m.petites) ecarts.push(`T1 ${route} ${x}`);
        if (m.defile !== 0) ecarts.push(`T2 ${route} défile de ${m.defile} px`);
        if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `cibles-${route.replace(/\//g, '_') || '_'}-${largeur}.png`), fullPage: true });
      }
      await context.close();
      expect(cibles, 'cibles mesurées').toBeGreaterThan(1000);
      expect(ecarts).toEqual([]);
    }, 300_000);
  }
});
