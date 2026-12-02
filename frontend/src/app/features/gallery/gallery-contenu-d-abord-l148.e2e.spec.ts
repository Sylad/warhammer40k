// @vitest-environment node
// L148 — navigateur réel, application construite (dist). Revue UX L7 (Nielsen 8, contenu d'abord) : la première œuvre
// de la galerie était à 998 px du haut à 1440×900 et à 1669 px à 390×844 — six grandes cartes de catégorie (deux
// rangées au bureau dès la 7e catégorie, quatre au téléphone) passaient avant la grille. Attendu :
//   C1 — première œuvre à 650 px au plus du haut à 1440×900, à 900 px au plus à 390×844 ;
//   C2 — catégories en une rangée compacte (1440) ou bande de puces qui défile en largeur (390, 320) : une seule rangée,
//        puces ≥ 44 px de haut, la page ne défile jamais en largeur (320 px compris) ; un fondu signale les puces
//        hors de vue ;
//   C3 — un clic sur une catégorie amène la grille en vue (en-tête des résultats et première œuvre entiers dans la
//        fenêtre), puce pressée ; une puce atteinte au clavier est entière dans la bande (r1 : TOUTES, à 390 et 1440) ;
//   r1 (revue UX du 02-12, M2) — au bureau, boutons ‹ › de 44 px qui font défiler la bande, grisés au bout ; m1 : un
//        filtre d'artiste ne ramène pas la bande à son début ;
//   C4 — contrastes : nom et effectif des puces ≥ 4,5:1 sur leur fond, au repos comme pressées.
// Deux jeux de données : le seed seul (6 catégories) et une galerie comme en prod (images perso classées dans 9
// catégories de plus : 16 puces, celles qui ont fait passer les cartes sur deux rangées à 1440).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';

const { built, stale } = distState([
  'src/app/features/gallery/gallery.component.ts',
  'src/app/features/gallery/gallery.component.scss',
  'src/styles/_gallery-filtres.scss',
  'src/styles/_gallery-categories.scss',
  'src/app/core/utils/resultats-en-vue.ts',
  'src/app/core/utils/indice-de-suite.ts',
  'src/app/core/utils/bande-defilante.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const HAUT_MAX: Record<number, number> = { 1440: 650, 390: 820 }; // r1 : 820 à 390 (consigne du lead, 804 mesuré)
const CATEGORIES_PERSO = ['Primarques', 'Batailles', 'Titans', 'Inquisition', 'Adeptus Mechanicus', 'Nécrons', 'Orks', 'Aeldari', 'Tyranides'];

describe.skipIf(!built || !chromium)('Galerie, contenu d\'abord (navigateur, dist) — L148', () => {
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

  async function ouvrir(width: number, height: number, prod: boolean): Promise<Page> {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await page.route((u) => !u.host.startsWith('127.0.0.1'), (r) => r.abort()); // aucune requête externe
    if (prod) {
      // 60 images perso : 54 classées dans 9 catégories hors de la liste de base, 6 sans catégorie (« Mes images »)
      const fichiers = Array.from({ length: 60 }, (_, i) => `perso-${i + 1}.jpg`);
      const meta = Object.fromEntries(fichiers.map((f, i) => [f, i % 10 === 9 ? {} : { categories: [CATEGORIES_PERSO[i % 10]] }]));
      await page.route('**/api/images', (r) => r.fulfill({ json: fichiers }));
      await page.route('**/api/image-meta', (r) => r.fulfill({ json: meta }));
    }
    await page.goto(base + '/gallery', { waitUntil: 'networkidle' });
    await page.locator('[data-testid="grille-oeuvres"] .art-card').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    return page;
  }

  /** Géométrie de la page : première œuvre, puces, bande, défilement horizontal. */
  const mesure = (page: Page) => page.evaluate(() => {
    const r = (e: Element) => e.getBoundingClientRect();
    const bande = document.querySelector<HTMLElement>('[data-testid="bande-categories"]')!;
    const puces = [...bande.querySelectorAll('.category-card')].map((p) => r(p));
    return {
      oeuvre: Math.round(r(document.querySelector('[data-testid="grille-oeuvres"] .art-card')!).top + scrollY),
      puces: puces.length,
      hauteursPuces: [...new Set(puces.map((p) => Math.round(p.height)))],
      rangees: new Set(puces.map((p) => Math.round(p.top))).size,
      bande: { haut: Math.round(r(bande).height), deborde: bande.scrollWidth > bande.clientWidth + 1, suite: bande.hasAttribute('data-suite') },
      largeurPage: document.documentElement.scrollWidth,
      fenetre: innerWidth,
    };
  });

  for (const prod of [false, true]) {
    const jeu = prod ? 'galerie comme en prod (16 catégories)' : 'seed (6 catégories)';
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      it(`C1 — ${width}×${height}, ${jeu} : première œuvre à ${HAUT_MAX[width]} px au plus du haut`, async () => {
        const page = await ouvrir(width, height, prod);
        const m = await mesure(page);
        await page.close();
        expect(m.oeuvre, JSON.stringify(m)).toBeLessThanOrEqual(HAUT_MAX[width]);
      });
    }
    for (const [width, height] of [[1440, 900], [390, 844], [320, 640]]) {
      it(`C2 — ${width} px, ${jeu} : une seule rangée de puces de 44 px au moins, aucun défilement horizontal de la page`, async () => {
        const page = await ouvrir(width, height, prod);
        const m = await mesure(page);
        await page.close();
        expect(m.puces, JSON.stringify(m)).toBe(prod ? 16 : 6);
        expect(m.rangees, JSON.stringify(m)).toBe(1);
        for (const h of m.hauteursPuces) expect(h, JSON.stringify(m)).toBeGreaterThanOrEqual(44);
        expect(m.bande.haut, JSON.stringify(m)).toBeLessThanOrEqual(64); // rangée compacte (les cartes faisaient 173 px)
        expect(m.largeurPage, JSON.stringify(m)).toBeLessThanOrEqual(m.fenetre);
        // des puces hors de vue (bande qui défile) → le fondu le dit
        expect(m.bande.suite, JSON.stringify(m)).toBe(m.bande.deborde);
        if (prod || width < 1000) expect(m.bande.deborde, JSON.stringify(m)).toBe(true);
      });
    }
  }

  /** En-tête des résultats et première œuvre entiers dans la fenêtre, sous la barre du haut. */
  const grilleEnVue = (page: Page) => page.evaluate(() => {
    const marge = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const tete = document.querySelector('[data-testid="section-resultats"] > header')!.getBoundingClientRect();
    const oeuvre = document.querySelector('[data-testid="grille-oeuvres"] .art-card')!.getBoundingClientRect();
    return { y: Math.round(scrollY), tete: Math.round(tete.top), oeuvre: [Math.round(oeuvre.top), Math.round(oeuvre.bottom)], marge, fenetre: innerHeight, enVue: tete.top >= marge - 2 && oeuvre.bottom <= innerHeight + 2 };
  });

  for (const [width, height] of [[1440, 900], [390, 844], [390, 667]]) {
    it(`C3 — ${width}×${height} : un clic sur une catégorie amène la grille en vue, puce pressée`, async () => {
      const page = await ouvrir(width, height, true);
      const puce = page.locator('.category-card', { hasText: 'Chaos' });
      await puce.click();
      await page.waitForTimeout(400);
      const apres = await grilleEnVue(page);
      const pressee = await puce.getAttribute('aria-pressed');
      const titre = (await page.locator('[data-testid="section-resultats"] .section-title').textContent())!.trim();
      await page.close();
      expect(apres.enVue, JSON.stringify(apres)).toBe(true);
      expect(pressee).toBe('true');
      expect(titre).toBe('Chaos');
      // au téléphone la grille était sous la fenêtre : la page a défilé
      if (width < 1000) expect(apres.y, JSON.stringify(apres)).toBeGreaterThan(0);
    });
  }

  /** Puce focalisée (ou `sel`) : entière dans la bande, hors du fondu (48 px) des bords qui ont une suite. */
  const placeDansBande = (page: Page, sel?: string) => page.evaluate((s) => {
    const a = (s ? document.querySelector(s) : document.activeElement) as HTMLElement | null;
    const bande = a?.closest<HTMLElement>('[data-testid="bande-categories"]');
    if (!a || !bande || !a.classList.contains('category-card')) return null;
    const p = a.getBoundingClientRect(), b = bande.getBoundingClientRect();
    const fondu = parseFloat(getComputedStyle(bande).getPropertyValue('--fondu-l'));
    const fg = bande.hasAttribute('data-precede') ? fondu : 0, fd = bande.hasAttribute('data-suite') ? fondu : 0;
    const st = getComputedStyle(a);
    // r2 : l'anneau de focus (outline + décalage) compte, sans tolérance ; nom et effectif jamais coupés
    const anneau = parseFloat(st.outlineWidth) + parseFloat(st.outlineOffset);
    const coupe = (e: Element | null) => !e || e.scrollWidth > e.clientWidth + 0.5 || e.getBoundingClientRect().right > p.right + 0.5;
    return {
      avecAnneau: fondu > 0 && p.left - anneau >= b.left + fg - 0.5 && p.right + anneau <= b.right - fd + 0.5,
      texteCoupe: coupe(a.querySelector('.cat-name')) || coupe(a.querySelector('.cat-count')),
      hauteur: p.height, largeur: Math.round(p.width), bande: Math.round(b.width),
      puce: a.querySelector('.cat-name')!.textContent!.trim(),
      // 2 px de tolérance : à 2 px de son bord intérieur, le fondu de 48 px est encore opaque à 96 % (bande au début :
      // « Imperium » finit à 934,4 px pour un fondu qui commence à 933)
      entiere: fondu > 0 && p.left >= b.left + fg - 2 && p.right <= b.right - fd + 2,
      gauche: Math.round(p.left - b.left), droite: Math.round(b.right - p.right), fg, fd,
      anneau: `${st.outlineStyle} ${st.outlineWidth}`, y: scrollY,
    };
  }, sel);

  // L148 r2 (revue UX du 02-12, M1 / m1) : à 320×640, « Adeptus Mechanicus » focalisée faisait 295 px pour une bande de
  // 278 px (41 px hors bande, « 6 œu… », anneau rogné) ; « Personnages » passait 11 px sous le fondu droit. Chaque puce,
  // au Tab puis au Maj+Tab, ANNEAU COMPRIS et sans tolérance, entière dans la bande hors du fondu ; nom et effectif
  // entiers ; cible ≥ 44 px.
  for (const prod of [false, true]) {
    for (const [width, height] of [[320, 640], [390, 844], [1440, 900]]) {
      it(`C3 r2 — ${width} px, ${prod ? '16 catégories' : 'seed'} : chaque puce focalisée, anneau compris, entière hors du fondu, texte entier`, async () => {
        const page = await ouvrir(width, height, prod);
        const n = await page.locator('.category-card').count();
        await page.locator('.category-card').first().focus();
        for (const [touche, sens] of [['Tab', 'aller'], ['Shift+Tab', 'retour']] as const) {
          for (let i = 0; i < n; i++) {
            if (i > 0) await page.keyboard.press(touche);
            await page.waitForTimeout(30);
            const r = await placeDansBande(page);
            expect(r, `${sens} ${i} : le focus a quitté les puces`).not.toBeNull();
            expect(r!.avecAnneau, `${sens} ${i} : ${JSON.stringify(r)}`).toBe(true);
            expect(r!.texteCoupe, `${sens} ${i} : ${JSON.stringify(r)}`).toBe(false);
            expect(r!.hauteur, `${sens} ${i}`).toBeGreaterThanOrEqual(44);
          }
        }
        await page.close();
      });
    }
  }

  // L148 r1 (revue UX, M1) : la 7e puce seule tombait juste ; une puce sur deux restait coupée (Chaos : 61 px hors de la
  // bande à 390, Personnages : 98 px à 1440). Toutes les puces, à l'aller (Tab) puis au retour (Maj+Tab).
  for (const prod of [false, true]) {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      it(`C3 — ${width} px, ${prod ? '16 catégories' : 'seed'} : chaque puce atteinte au clavier, à l'aller et au retour, est entière dans la bande, hors du fondu`, async () => {
        const page = await ouvrir(width, height, prod);
        const n = await page.locator('.category-card').count();
        await page.locator('.category-card').first().focus();
        const vus: unknown[] = [];
        const y0 = await page.evaluate(() => scrollY);
        for (const [touche, sens] of [['Tab', 'aller'], ['Shift+Tab', 'retour']] as const) {
          for (let i = 0; i < n; i++) {
            if (i > 0) await page.keyboard.press(touche);
            await page.waitForTimeout(30);
            const r = await placeDansBande(page);
            vus.push({ sens, i, ...r });
            expect(r, `${sens} ${i} : le focus a quitté les puces`).not.toBeNull();
            expect(r!.entiere, `${sens} ${i} : ${JSON.stringify(r)}`).toBe(true);
            expect(r!.anneau).toBe('solid 2px');
            expect(r!.y, 'la page ne défile pas pour une puce').toBe(y0);
          }
        }
        await page.close();
        expect(vus.length).toBe(2 * n);
      });
    }
  }

  // L148 r1 (revue UX, M2 — Nielsen 6) : à 1440, 11 catégories sur 16 hors de vue, signalées par un fondu seul.
  for (const prod of [false, true]) {
    it(`C2 — 1440×900, ${prod ? '16 catégories' : 'seed'} : boutons ‹ › de 44 px, chaque catégorie atteinte à la souris, grisés au bout`, async () => {
      const page = await ouvrir(1440, 900, prod);
      const prec = page.getByRole('button', { name: 'Catégories précédentes' });
      const suiv = page.getByRole('button', { name: 'Catégories suivantes' });
      for (const b of [prec, suiv]) {
        const box = (await b.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      expect(await prec.getAttribute('aria-disabled')).toBe('true');
      expect(await suiv.getAttribute('aria-disabled')).toBe('false');
      const n = await page.locator('.category-card').count();
      const vues = new Set<string>();
      const noter = async () => {
        for (let i = 0; i < n; i++) {
          const r = await placeDansBande(page, `.category-card:nth-child(${i + 1})`);
          if (r?.entiere) vues.add(r.puce);
        }
      };
      await noter();
      let clics = 0;
      while ((await suiv.getAttribute('aria-disabled')) === 'false' && clics < 20) {
        await suiv.click();
        await page.waitForTimeout(60);
        clics++;
        await noter();
      }
      expect(clics, 'la bande déborde : au moins une page').toBeGreaterThan(0);
      expect(vues.size, [...vues].join(', ')).toBe(n);
      expect(await suiv.getAttribute('aria-disabled')).toBe('true');
      expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'le focus reste sur le bouton grisé').toBe('bande-suivante');
      // un clic sur le bouton grisé ne fait rien
      const auBout = await page.evaluate(() => document.querySelector('[data-testid="bande-categories"]')!.scrollLeft);
      await suiv.click({ force: true }); // Playwright attend qu'un bouton aria-disabled redevienne actif
      await page.waitForTimeout(60);
      expect(await page.evaluate(() => document.querySelector('[data-testid="bande-categories"]')!.scrollLeft)).toBe(auBout);
      vues.clear();
      await noter();
      clics = 0;
      while ((await prec.getAttribute('aria-disabled')) === 'false' && clics < 20) {
        await prec.click();
        await page.waitForTimeout(60);
        clics++;
        await noter();
      }
      const debut = await page.evaluate(() => document.querySelector('[data-testid="bande-categories"]')!.scrollLeft);
      await page.close();
      expect(vues.size, [...vues].join(', ')).toBe(n);
      expect(debut).toBe(0);
    });
  }

  for (const [width, height] of [[390, 844], [320, 640]]) {
    it(`C2 — ${width} px : pas de boutons ‹ › (la bande garde sa largeur, se glisse au doigt)`, async () => {
      const page = await ouvrir(width, height, true);
      const affichage = await page.evaluate(() =>
        [...document.querySelectorAll('.bande-fleche')].map((b) => getComputedStyle(b).display));
      await page.close();
      expect(affichage).toEqual(['none', 'none']);
    });
  }

  // L148 r1 (revue UX, m1) : à 390, un filtre d'artiste ramenait la bande à son début (dx -290 px).
  it('390 px : un filtre d\'artiste laisse la bande des catégories où elle était', async () => {
    const page = await ouvrir(390, 844, true);
    const avant = await page.evaluate(() => {
      const bande = document.querySelector<HTMLElement>('[data-testid="bande-categories"]')!;
      const xenos = [...bande.querySelectorAll<HTMLElement>('.category-card')].find((p) => p.textContent!.includes('Xénos'))!;
      bande.scrollLeft = xenos.offsetLeft - bande.offsetLeft - 3;
      return { s: bande.scrollLeft, x: Math.round(xenos.getBoundingClientRect().left) };
    });
    expect(avant.s).toBeGreaterThan(100);
    await page.locator('.artist-row', { hasText: 'Games Workshop' }).click();
    await page.waitForTimeout(400);
    const apres = await page.evaluate(() => {
      const bande = document.querySelector<HTMLElement>('[data-testid="bande-categories"]')!;
      const puces = [...bande.querySelectorAll<HTMLElement>('.category-card')];
      const xenos = puces.find((p) => p.textContent!.includes('Xénos'));
      return { puces: puces.length, s: bande.scrollLeft, x: xenos ? Math.round(xenos.getBoundingClientRect().left) : null };
    });
    await page.close();
    expect(apres.puces, 'le filtre retire des puces (sinon le cas ne prouve rien)').toBeLessThan(16);
    expect(apres.x, JSON.stringify(apres)).not.toBeNull();
    expect(Math.abs(apres.x! - avant.x), JSON.stringify({ avant, apres })).toBeLessThanOrEqual(1);
  });

  for (const width of [1440, 390]) {
    it(`C4 — ${width} px : nom et effectif des puces ≥ 4,5:1, au repos et pressées`, async () => {
      const page = await ouvrir(width, 844, false);
      const mesurer = () => page.evaluate(() => {
        const rgb = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
        return [...document.querySelectorAll<HTMLElement>('.category-card')].flatMap((p) => {
          const fond = getComputedStyle(p).backgroundColor;
          if (rgb(fond).length < 3 || /rgba\(.*,\s*0(\.\d+)?\)$/.test(fond)) return [{ texte: 'fond transparent', ratio: 0 }];
          return ['.cat-name', '.cat-count'].map((s) => ({ texte: p.querySelector(s)!.textContent!.trim(), ratio: Math.round(ratio(rgb(getComputedStyle(p.querySelector(s)!).color), rgb(fond)) * 100) / 100 }));
        });
      });
      const repos = await mesurer();
      await page.locator('.category-card', { hasText: 'Chaos' }).click();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(300);
      const pressees = await mesurer();
      await page.close();
      for (const x of [...repos, ...pressees]) expect(x.ratio, x.texte).toBeGreaterThanOrEqual(4.5);
    });
  }
});
