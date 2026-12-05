// @vitest-environment node
// L236/t2 (revue UX L236, C2) — plancher de 12 px pour le texte, mesuré dans le navigateur sur l'application
// construite (dist). Avant : sur les 30 pages, ≈ 1 800 textes visibles sous 12 px à 1440 px (de 9 à 11,5 px :
// `.status`, `.allegiance`, `.donut-sub`, `nav.anchor-nav a`, badges, étiquettes de champ…). Ici, sur les 30
// adresses de la revue (12 pages, 13 pages du lore, une fiche de chaque type), à 390 et 1440 px :
//   P1 — chaque nœud texte visible (même méthode que la revue : `getComputedStyle(parent).fontSize`, glyphes seuls
//        exclus, texte réservé aux lecteurs d'écran exclu, masquage à 0 px exclu) mesure au moins 12 px ;
//   P2 — aucun texte remonté ne sort horizontalement de la boîte qui le coupe (`overflow` autre que visible, hors
//        défilement voulu et ellipse) ;
//   P3 — aucun texte ne chevauche un autre texte (lignes de Range.getClientRects, ramenées à leur interligne et à la
//        partie non rognée par une boîte, ≥ 2 px dans les deux sens) ;
//   P4 — la page ne défile pas en largeur.
// La garde statique est plancher-texte-l236.spec.ts (aucune font-size sous 0,75rem, exceptions nommées).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { distState, startDistServer } from '../../testing/dist-server';
import { ouvrirPage } from '../../testing/page-reglee';

const { built, stale } = distState(['src/styles.scss', 'src/app/features/gallery/gallery.component.scss', 'src/app/features/lore-primarchs/lore-primarchs.component.scss']);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
/** Captures de contrôle (hors dépôt), seulement si la variable est posée. */
const CAPTURES = process.env['CAPTURES_L236'];

/** Les 30 adresses de la revue L236. */
export const ROUTES_L236 = [
  '/', '/factions', '/factions/space-marines', '/units/sm-tactique', '/subfactions/ultramarines', '/romans', '/videos',
  '/gallery', '/jeux-video', '/nouveautes', '/plan', '/about',
  '/lore', '/lore/emperor', '/lore/primarchs', '/lore/chaos-gods', '/lore/civilians', '/lore/concepts', '/lore/galaxy',
  '/lore/equipment', '/lore/timeline', '/lore/ships', '/lore/titans', '/lore/saints',
  '/lore/primarchs/lion-eljonson', '/lore/equipment/boltgun-astartes', '/lore/timeline/war-in-heaven',
  '/lore/ships/vengeful-spirit', '/lore/titans/warhound-titan', '/lore/saints/saint-celestine',
];
const LARGEURS = [1440, 390];
const PLANCHER_PX = 12;

type Mesure = { petits: string[]; coupes: string[]; chevauchements: string[]; defile: number; textes: number };

async function mesurer(page: Page): Promise<Mesure> {
  return page.evaluate((plancher) => {
    const nom = (e: Element) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : ''}`;
    const html = document.documentElement;
    type Ligne = { el: Element; x: number; y: number; r: number; b: number };
    const lignes: Ligne[] = [];
    const petits = new Map<string, number>();
    const coupes = new Set<string>();
    let textes = 0;
    const marche = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = marche.nextNode(); n; n = marche.nextNode()) {
      const texte = (n.textContent ?? '').trim();
      // glyphes seuls (⚜ ⚔ ▾ →…) exclus, comme la revue
      if (!/[\p{L}\p{N}]/u.test(texte)) continue;
      const el = n.parentElement;
      if (!el || el.closest('[hidden], [inert], .sr-only, .visually-hidden, script, style, noscript, title')) continue;
      const s = getComputedStyle(el);
      if (s.visibility !== 'visible' || s.display === 'none') continue;
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
      if (!rects.length) continue;
      const taille = parseFloat(s.fontSize);
      if (taille === 0) continue; // masquage (`.art-open` de la galerie, exception nommée de la garde statique)
      // masqué par un ancêtre (opacité nulle, clip à 1 px)
      let cache = false;
      for (let a: Element | null = el; a && a !== html; a = a.parentElement) {
        const sa = getComputedStyle(a);
        if (sa.opacity === '0' || (sa.position === 'absolute' && /rect\(0/.test(sa.clip))) { cache = true; break; }
      }
      if (cache) continue;
      textes++;
      if (taille < plancher - 0.01) {
        const cle = `${nom(el)} ${taille} px « ${texte.replace(/\s+/g, ' ').slice(0, 24)} »`;
        petits.set(cle, (petits.get(cle) ?? 0) + 1);
      }
      // P2 : boîte coupante la plus proche (hors défilement voulu et ellipse)
      if (s.textOverflow !== 'ellipsis') {
        for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
          const sa = getComputedStyle(a);
          if (sa.textOverflow === 'ellipsis') break;
          if (sa.overflowX === 'visible') continue;
          if (/auto|scroll/.test(sa.overflowX) && a.scrollWidth > a.clientWidth) break; // défilement voulu (bande de puces…)
          const b = a.getBoundingClientRect();
          const bl = b.left + a.clientLeft;
          const br = bl + a.clientWidth;
          for (const r of rects) {
            if (r.right > br + 1 || r.left < bl - 1) coupes.add(`${nom(el)} « ${texte.slice(0, 24)} » sort de ${nom(a)} (${Math.round(r.left)}–${Math.round(r.right)} pour ${Math.round(bl)}–${Math.round(br)})`);
          }
          break;
        }
      }
      // partie visible : chaque ligne coupée par les boîtes qui la rognent (texte replié, carte, défilement)
      let clip = { x: -Infinity, y: -Infinity, r: Infinity, b: Infinity };
      for (let a: Element | null = el; a && a !== html; a = a.parentElement) {
        const sa = getComputedStyle(a);
        const cx = sa.overflowX !== 'visible';
        const cy = sa.overflowY !== 'visible';
        if (!cx && !cy) continue;
        const b = a.getBoundingClientRect();
        if (cx) clip = { ...clip, x: Math.max(clip.x, b.left + a.clientLeft), r: Math.min(clip.r, b.left + a.clientLeft + a.clientWidth) };
        if (cy) clip = { ...clip, y: Math.max(clip.y, b.top + a.clientTop), b: Math.min(clip.b, b.top + a.clientTop + a.clientHeight) };
      }
      // hauteur de la boîte de ligne (interligne) : un titre à interligne serré (0,92) a une zone de police qui
      // déborde de sa ligne dans le vide au-dessus des capitales, sans encre — ce n'est pas un chevauchement
      const lh = parseFloat(s.lineHeight) || taille * 1.2;
      for (const r of rects) {
        const mi = (r.top + r.bottom) / 2;
        const haut = Math.min(r.height, lh);
        const l = { el, x: Math.max(r.left, clip.x), y: Math.max(mi - haut / 2, clip.y), r: Math.min(r.right, clip.r), b: Math.min(mi + haut / 2, clip.b) };
        if (l.r - l.x < 1 || l.b - l.y < 1) continue;
        lignes.push({ el, x: l.x + scrollX, y: l.y + scrollY, r: l.r + scrollX, b: l.b + scrollY });
      }
    }
    // P3 : chevauchements entre lignes de deux éléments distincts (balayage trié par y)
    lignes.sort((a, b) => a.y - b.y);
    const chevauchements = new Set<string>();
    for (let i = 0; i < lignes.length; i++) {
      const a = lignes[i];
      for (let j = i + 1; j < lignes.length && lignes[j].y < a.b - 2; j++) {
        const b = lignes[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const dx = Math.min(a.r, b.r) - Math.max(a.x, b.x);
        const dy = Math.min(a.b, b.b) - Math.max(a.y, b.y);
        if (dx >= 2 && dy >= 2) chevauchements.add(`${nom(a.el)} « ${(a.el.textContent ?? '').trim().slice(0, 20)} » × ${nom(b.el)} « ${(b.el.textContent ?? '').trim().slice(0, 20)} »`);
      }
    }
    return {
      petits: [...petits].map(([k, v]) => `${k} ×${v}`),
      coupes: [...coupes],
      chevauchements: [...chevauchements],
      defile: html.scrollWidth - html.clientWidth,
      textes,
    };
  }, PLANCHER_PX);
}

describe.skipIf(!built || !chromium)('plancher de 12 px pour le texte (navigateur, dist) — L236/t2', () => {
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

  for (const width of LARGEURS) {
    it(`${width} px : sur les 30 pages, aucun texte sous 12 px, ni coupé, ni chevauché, ni défilement horizontal`, async () => {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const ecarts: string[] = [];
      let textes = 0;
      for (const route of ROUTES_L236) {
        try {
          await ouvrirPage(page, `${(globalThis as { __base?: string }).__base}${route}`, 'main h1');
        } catch (e) {
          throw new Error(`${route} à ${width} px : ${(e as Error).message}`);
        }
        const m = await mesurer(page);
        textes += m.textes;
        for (const x of m.petits) ecarts.push(`P1 ${width} ${route} ${x}`);
        for (const x of m.coupes) ecarts.push(`P2 ${width} ${route} ${x}`);
        for (const x of m.chevauchements) ecarts.push(`P3 ${width} ${route} ${x}`);
        if (m.defile > 0) ecarts.push(`P4 ${width} ${route} défile de ${m.defile} px`);
        if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `plancher-${route.replace(/\//g, '_') || '_'}-${width}.png`), fullPage: true });
      }
      await context.close();
      expect(textes, 'textes mesurés').toBeGreaterThan(1000);
      expect(ecarts).toEqual([]);
    }, 300_000);
  }
});
