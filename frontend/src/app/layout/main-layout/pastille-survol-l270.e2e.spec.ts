// @vitest-environment node
// L270 — navigateur réel, application construite (dist). Revue UX L141 (H3, m1) :
//   P1 — la pastille des nouveautés non vues (« 9+ ») est à 4,5:1 au moins, partout où elle s'affiche : bouton « À propos ▾ »
//        de la barre (1440 et 1800 px, à l'arrêt et survolé, page de son groupe ou non), bouton « Menu » (390 px), lien
//        « Nouveautés » du tiroir et du panneau « À propos ». Elle était à 4,25:1 : l'opacité 0,75 du bouton « À propos ▾ »
//        atténuait aussi la pastille, et la barre translucide laisse passer ce qui défile dessous. Le contraste est calculé sur
//        les couleurs effectives (opacités des ancêtres et fonds composés), au pire de blanc et de noir sous la barre, puis
//        recoupé par les pixels de la capture de la pastille. Thème sombre seul (`color-scheme: dark`,
//        pas de thème clair).
//   M1 — avec prefers-reduced-motion: reduce, aucune carte ne se déplace au survol (getBoundingClientRect avant/après,
//        après la durée des transitions) : chaînes et vidéos (/videos), raccourcis de l'accueil, factions, galerie, romans,
//        lore, à propos, fiche faction (sous-factions et unités).
//   M2 — sans la préférence, les cartes de chaîne et de vidéo montent toujours au survol (comportement inchangé).
//   M3 (L272, revue UX de L270 m1) — avec la préférence, rien ne zoome ni ne bouge DANS la carte au survol : le transform
//        calculé de la carte, de chacun de ses descendants et de leurs ::before / ::after est le même avant et après le
//        survol (image interne .shortcut-img de l'accueil, .card-image des romans, fonds ::before des factions, de la galerie,
//        des vidéos et de la fiche faction, médaillon du primarque, chronologie, vaisseaux, boutons « agrandir » du lore,
//        boutons d'appel des fiches).
//   M4 (L272) — sans la préférence, l'image interne zoome toujours (la sonde de M3 voit bien le zoom quand il existe).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { ouvrirPage } from '../../../testing/page-reglee';

const { built, stale } = distState([
  'src/app/layout/main-layout/main-layout.component.ts',
  'src/app/layout/about-menu/about-menu.component.ts',
  'src/styles.scss',
  'src/styles/_survol-sans-mouvement.scss',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

/** Douze nouveautés plus récentes que la dernière visite → pastille « 9+ ». */
const NEWS = {
  project: 'warhammer40k', generated: '',
  entries: Array.from({ length: 12 }, (_, i) => ({
    slug: `n${i}`, title: `N${i}`, date: '2026-10-01', lots: [], captures: [], html: '',
  })),
};

const PAGES = ['/', '/factions', '/videos', '/gallery', '/romans', '/lore', '/about', '/plan'];

type Rgb = [number, number, number];
function luminance([r, g, b]: Rgb): number {
  const c = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}
function contraste(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Couleurs effectives de la pastille : fond et texte, opacités des ancêtres et fonds composés depuis la barre (ou le tiroir).
 * La barre est translucide (rgba 0,86, flou) : ce qui défile dessous (image claire d'un héros) traverse. `dessous` est la
 * couleur supposée sous la barre ; le test prend le pire de blanc et de noir.
 */
async function couleursPastille(page: Page, selecteur: string, dessous: Rgb): Promise<{ fond: Rgb; texte: Rgb; texteOutil: Rgb; opacite: number }> {
  return page.evaluate(([sel, base]) => {
    const parse = (s: string): [number, number, number, number] => {
      const m = s.match(/[\d.]+/g)!.map(Number);
      return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1];
    };
    const sur = (haut: number[], a: number, bas: number[]) => haut.map((v, i) => v * a + bas[i] * (1 - a));
    const badge = document.querySelector<HTMLElement>(sel)!;
    const haut = badge.closest('.topbar, #menu-telephone')!;
    const chaine: HTMLElement[] = [];
    for (let e = badge.parentElement; e; e = e.parentElement) {
      chaine.unshift(e);
      if (e === haut) break;
    }
    let fond: number[] = base;
    let opacite = 1;
    for (const e of chaine) {
      const s = getComputedStyle(e);
      const [r, g, b, a] = parse(s.backgroundColor);
      if (a > 0) fond = sur([r, g, b], a, fond);
      opacite *= Number(s.opacity);
    }
    const s = getComputedStyle(badge);
    opacite *= Number(s.opacity);
    const [br, bg, bb, ba] = parse(s.backgroundColor);
    const [tr, tg, tb, ta] = parse(s.color);
    const fondPastille = sur([br, bg, bb], ba, fond);
    const textePastille = sur([tr, tg, tb], ta, fondPastille);
    // Opacité de groupe : pastille et texte rendus ensemble, puis posés à `opacite` sur le fond.
    const fondEffectif = sur(fondPastille, opacite, fond);
    return {
      fond: fondEffectif.map(Math.round) as [number, number, number],
      texte: sur(textePastille, opacite, fond).map(Math.round) as [number, number, number],
      // Calcul des vérificateurs (axe-core, outils de développement) : l'opacité rend aussi le texte translucide SUR le fond
      // déjà atténué de la pastille. Plus sévère que le rendu ; la revue l'a relevé sous 4,5:1.
      texteOutil: sur(textePastille, opacite, fondEffectif).map(Math.round) as [number, number, number],
      opacite,
    };
  }, [selecteur, dessous] as const);
}

/**
 * Pixels de la pastille, capture décodée par le navigateur : couleur dominante (son fond) et pixel le plus contrasté avec
 * elle (le cœur des glyphes « 9+ »), comme les mesure une pipette sur une capture.
 */
async function pixelsCapture(page: Page, selecteur: string): Promise<{ fond: Rgb; texte: Rgb }> {
  const buf = await page.locator(selecteur).first().screenshot({ animations: 'disabled' });
  return page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const cv = document.createElement('canvas');
    cv.width = bmp.width;
    cv.height = bmp.height;
    const ctx = cv.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    const n = new Map<string, number>();
    for (let i = 0; i < d.length; i += 4) {
      const k = `${d[i]},${d[i + 1]},${d[i + 2]}`;
      n.set(k, (n.get(k) ?? 0) + 1);
    }
    const fond = [...n.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number) as [number, number, number];
    const lum = (c: number[]): number => {
      const l = c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
    };
    // Texte sombre sur fond or : le pixel le plus sombre de la pastille.
    let texte = fond;
    for (const k of n.keys()) {
      const c = k.split(',').map(Number) as [number, number, number];
      if (lum(c) < lum(texte)) texte = c;
    }
    return { fond, texte };
  }, buf.toString('base64'));
}

describe.skipIf(!built || !chromium)('Pastille « 9+ » contrastée, cartes immobiles au survol en mouvement réduit (navigateur, dist) — L270', () => {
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

  async function ouvrir(chemin: string, width: number, reduce: boolean, pastille = false, images = false): Promise<Page> {
    const page = await browser.newPage({
      viewport: { width, height: width < 600 ? 844 : 900 },
      reducedMotion: reduce ? 'reduce' : 'no-preference',
    });
    if (pastille) {
      await page.addInitScript(() => localStorage.setItem('wh40k.news.seen-v1', JSON.stringify({ date: '2026-09-01', slugs: [] })));
      await page.route('**/nouveautes-data/nouveautes.json', (r) => r.fulfill({ json: NEWS }));
    }
    // L293 : sans image, plus de bouton ⛶ ; les cas qui survolent un ⛶ reçoivent une image à chaque requête.
    if (images) await page.route('**/api/wiki-image*', (r) => r.fulfill({ json: { imageUrl: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22700%22 height=%22400%22/%3E' } }));
    await ouvrirPage(page, base + chemin, 'main h1'); // aucune requête externe
    await page.evaluate(() => document.fonts.ready);
    return page;
  }

  async function verifierPastille(page: Page, selecteur: string, cas: string): Promise<void> {
    await page.locator(selecteur).first().waitFor();
    await page.waitForTimeout(250); // fin des transitions d'opacité et de couleur (0,2 s)
    expect(await page.locator(selecteur).first().textContent(), cas).toBe('9+');
    const bornes: Rgb[] = [];
    for (const dessous of [[255, 255, 255], [0, 0, 0]] as Rgb[]) {
      const c = await couleursPastille(page, selecteur, dessous);
      bornes.push(c.fond);
      const ratio = contraste(c.fond, c.texte);
      expect(ratio, `${cas}, ${dessous} sous la barre : ${ratio.toFixed(2)}:1 (fond ${c.fond}, texte ${c.texte}, opacité ${c.opacite})`)
        .toBeGreaterThanOrEqual(4.5);
      const outil = contraste(c.fond, c.texteOutil);
      expect(outil, `${cas}, ${dessous} sous la barre, calcul des vérificateurs : ${outil.toFixed(2)}:1 (opacité ${c.opacite})`)
        .toBeGreaterThanOrEqual(4.5);
    }
    // Recoupement par les pixels : le fond capturé de la pastille est entre ses deux bornes calculées (le calcul suit le rendu).
    const { fond: pixels, texte: glyphe } = await pixelsCapture(page, selecteur);
    const mesure = contraste(pixels, glyphe);
    expect(mesure, `${cas} : capture ${mesure.toFixed(2)}:1 (fond ${pixels}, glyphe ${glyphe})`).toBeGreaterThanOrEqual(4.5);
    for (let i = 0; i < 3; i++) {
      const [lo, hi] = [Math.min(bornes[0][i], bornes[1][i]), Math.max(bornes[0][i], bornes[1][i])];
      expect(pixels[i], `${cas} : fond capturé ${pixels} hors de [${bornes[1]} ; ${bornes[0]}]`).toBeGreaterThanOrEqual(lo - 3);
      expect(pixels[i], `${cas} : fond capturé ${pixels} hors de [${bornes[1]} ; ${bornes[0]}]`).toBeLessThanOrEqual(hi + 3);
    }
  }

  for (const chemin of PAGES) {
    it(`P1 — ${chemin} : pastille ≥ 4,5:1 sur « À propos ▾ » (1440 et 1800 px, à l'arrêt et survolé) et sur « Menu » (390 px)`, async () => {
      for (const width of [1440, 1800]) {
        const page = await ouvrir(chemin, width, true, true);
        await verifierPastille(page, '.about-toggle .news-badge', `${chemin} ${width} px`);
        await page.locator('.about-toggle').hover();
        await verifierPastille(page, '.about-toggle .news-badge', `${chemin} ${width} px, survolé`);
        await page.close();
      }
      const page = await ouvrir(chemin, 390, true, true);
      await verifierPastille(page, '.menu-toggle .news-badge', `${chemin} 390 px`);
      await page.close();
    });
  }

  it('P1 — lien « Nouveautés » du panneau « À propos » (1440 px) et du tiroir (390 px) : pastille ≥ 4,5:1', async () => {
    let page = await ouvrir('/', 1440, true, true);
    await page.locator('.about-toggle').click();
    await verifierPastille(page, '.about-panel .news-badge', 'panneau « À propos »');
    await page.close();
    page = await ouvrir('/', 390, true, true);
    await page.locator('.menu-toggle').click();
    await verifierPastille(page, '#menu-telephone .news-badge', 'tiroir');
    await page.close();
  });

  /** Déplacement de chaque carte au survol : rect avant, survol, attente des transitions, rect après. */
  async function deplacements(page: Page, selecteur: string, max = 4): Promise<{ carte: string; dy: number; dx: number }[]> {
    const cartes = page.locator(selecteur);
    await cartes.first().waitFor({ timeout: 10000 }).catch(() => undefined);
    const n = Math.min(max, await cartes.count());
    expect(n, `aucune carte « ${selecteur} »`).toBeGreaterThan(0);
    const out: { carte: string; dy: number; dx: number }[] = [];
    for (let i = 0; i < n; i++) {
      const carte = cartes.nth(i);
      await carte.scrollIntoViewIfNeeded();
      await page.mouse.move(1, 1);
      await page.waitForTimeout(400);
      const avant = await carte.evaluate((e) => e.getBoundingClientRect().toJSON());
      const box = (await carte.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(400); // transitions de 0,2 à 0,35 s
      const apres = await carte.evaluate((e) => ({ ...e.getBoundingClientRect().toJSON(), survol: e.matches(':hover') }));
      expect(apres.survol, `${selecteur} n°${i} non survolée`).toBe(true);
      out.push({ carte: `${selecteur} n°${i}`, dy: apres.y - avant.y, dx: apres.x - avant.x });
    }
    return out;
  }

  const CARTES: [string, number, string][] = [
    ['/videos', 1440, '.channel-card'],
    ['/videos', 1440, '[data-testid="carte-video"]'],
    ['/videos', 390, '.channel-card'],
    ['/', 1440, '.ql-card'],
    ['/', 1440, '.shortcut'],
    ['/factions', 1440, '.card'],
    ['/gallery', 1440, '.category-card'],
    ['/gallery', 1440, '.art-card'],
    ['/romans', 1440, '.serie-card'],
    ['/lore', 1440, '.card'],
    ['/about', 1440, '.stack-card'],
    ['/about', 1440, '.inspi'],
    ['/factions/necrons', 1440, '.sf-card'],
    ['/factions/necrons', 1440, '.unit-card'],
  ];
  for (const [chemin, width, selecteur] of CARTES) {
    it(`M1 — ${chemin} ${width} px, mouvement réduit : « ${selecteur} » ne bouge pas au survol`, async () => {
      const page = await ouvrir(chemin, width, true);
      const d = await deplacements(page, selecteur);
      await page.close();
      for (const x of d) {
        expect(Math.abs(x.dy), x.carte).toBeLessThan(0.5);
        expect(Math.abs(x.dx), x.carte).toBeLessThan(0.5);
      }
    });
  }

  /**
   * Transforms calculés de la cible, de ses descendants et de leurs ::before / ::after, avant et après le survol de la cible
   * (attente de 700 ms : les transitions de transform vont jusqu'à 0,5 s). Rend chaque élément dont le transform a changé.
   */
  async function zoomsAuSurvol(page: Page, selecteur: string, max = 3): Promise<{ cible: string; changes: string[] }[]> {
    const cibles = page.locator(selecteur);
    await cibles.first().waitFor({ timeout: 10000 }).catch(() => undefined);
    const n = Math.min(max, await cibles.count());
    expect(n, `aucune cible « ${selecteur} »`).toBeGreaterThan(0);
    const releve = (e: Element) => {
      const out: Record<string, string> = {};
      const tous = [e, ...e.querySelectorAll('*')];
      tous.forEach((x, i) => {
        const nom = `${i}:${x.tagName.toLowerCase()}.${[...x.classList].join('.')}`;
        out[nom] = getComputedStyle(x).transform;
        out[nom + '::before'] = getComputedStyle(x, '::before').transform;
        out[nom + '::after'] = getComputedStyle(x, '::after').transform;
      });
      return out;
    };
    const res: { cible: string; changes: string[] }[] = [];
    for (let i = 0; i < n; i++) {
      const cible = cibles.nth(i);
      await cible.scrollIntoViewIfNeeded();
      await page.mouse.move(1, 1);
      await page.waitForTimeout(700);
      const avant = await cible.evaluate(releve);
      const box = (await cible.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(700);
      expect(await cible.evaluate((e) => e.matches(':hover')), `${selecteur} n°${i} non survolée`).toBe(true);
      const apres = await cible.evaluate(releve);
      const changes = Object.keys(apres).filter((k) => apres[k] !== avant[k]).map((k) => `${k} : ${avant[k]} → ${apres[k]}`);
      res.push({ cible: `${selecteur} n°${i}`, changes });
    }
    return res;
  }

  const ZOOMS: [string, number, string][] = [
    ['/', 1440, '.shortcut'],
    ['/romans', 1440, '.serie-card'],
    ['/factions', 1440, '.card'],
    ['/gallery', 1440, '.art-card'],
    ['/videos', 1440, '[data-testid="carte-video"]'],
    ['/factions/space-marines', 1440, '.sf-card'],
    ['/factions/necrons', 1440, '.unit-card'],
    ['/factions/necrons', 1440, '.cta'],
    ['/units/sm-tactique', 1440, '.cta-solid'],
    ['/lore/timeline', 1440, '.t-card'],
    ['/lore/ships', 1440, '.card'],
    ['/lore/concepts', 1440, '.concept-zoom'],
    ['/lore/chaos-gods', 1440, '.god-zoom'],
    // .card-zoom de /lore/equipment : même règle, mais le bouton n'apparaît qu'avec une image du wiki, coupé ici.
  ];
  for (const [chemin, width, selecteur] of ZOOMS) {
    it(`M3 — ${chemin} ${width} px, mouvement réduit : rien ne zoome ni ne bouge dans « ${selecteur} » au survol`, async () => {
      const page = await ouvrir(chemin, width, true, false, /-zoom$/.test(selecteur));
      const r = await zoomsAuSurvol(page, selecteur);
      await page.close();
      for (const x of r) expect(x.changes, x.cible).toEqual([]);
    });
  }

  it('M4 — sans préférence : l\'image interne zoome toujours au survol (accueil, romans)', async () => {
    for (const [chemin, selecteur, image] of [['/', '.shortcut', 'shortcut-img'], ['/romans', '.serie-card', 'card-image']]) {
      const page = await ouvrir(chemin, 1440, false);
      const r = await zoomsAuSurvol(page, selecteur, 1);
      await page.close();
      expect(r[0].changes.some((c) => c.includes(image) && c.includes('→ matrix(1.0')), `${chemin} : ${r[0].changes.join(' ; ')}`).toBe(true);
    }
  });

  it('M2 — /videos 1440 px, sans préférence : cartes de chaîne et de vidéo montent toujours au survol', async () => {
    const page = await ouvrir('/videos', 1440, false);
    const chaines = await deplacements(page, '.channel-card', 2);
    const videos = await deplacements(page, '[data-testid="carte-video"]', 2);
    await page.close();
    for (const x of chaines) expect(x.dy, x.carte).toBeCloseTo(-4, 0);
    for (const x of videos) expect(x.dy, x.carte).toBeCloseTo(-5, 0);
  });
});
