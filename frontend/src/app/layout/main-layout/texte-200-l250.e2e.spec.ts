// @vitest-environment node
// L250 — texte de la page à 200 % (`html { font-size: 200% }`, WCAG 1.4.4 et 1.4.10), application
// CONSTRUITE (dist), barre de défilement visible. Avant : les seuils de la barre (media queries en em)
// ne suivaient pas la police de la page, la barre complète restait affichée et la page défilait
// horizontalement (1440 px : scrollWidth 2076 ; 390 px : 548). Attendu, sur /, /gallery et une fiche
// unité, à 320, 390, 1024 et 1440 px, texte à 100 % et à 200 % :
//   R1 — scrollWidth = clientWidth (ni la page ni la barre ne défilent horizontalement) ;
//   R2 — à 200 %, chaque lien et bouton de l'en-tête reste atteignable au clavier : loupe et « Menu »
//        dans la fenêtre, Entrée ouvre le tiroir (focus sur « Fermer »), Tab y parcourt les 10 liens,
//        chacun entier dans la fenêtre et sans texte coupé, Échap rend le focus à « Menu » ;
//   R3 — à 100 %, les classes de seuil en rem ne changent rien : chaque boîte de la barre est la même
//        avec et sans elles (320 à 1800 px, police par défaut 16 et 20 px).
//   R4 — à 200 % avec « 9+ », logo sur une ligne dès 992 px et dans la barre (L219 r2, L281) ;
//   R5 — L282 : le logo n'est jamais réduit sans tenir sur une ligne, et ne sort jamais de la barre, même avec
//        une taille minimale de police (simulée) qui rend la réduction impuissante ; L284 : nom accessible du lien
//        (getByRole) inchangé par le repli ;
//   R6 — L284 : Cinzel arrivée après le premier rendu, le logo réduit ou replié pour la police de secours revient à
//        sa taille entière (`loadingdone`).
// Chromium via playwright-core (sauté s'il manque).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { bloquerPolicesWeb, policeDeSecoursChargee, policeDeSecoursLarge } from '../../../testing/polices-locales';

const { built, stale } = distState([
  'src/styles.scss',
  'src/app/layout/main-layout/main-layout.component.ts',
  'src/app/layout/main-layout/seuils-barre.ts',
  'src/app/layout/main-layout/logo-une-ligne.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const ROUTES = ['/', '/gallery', '/units/sm-tactique'];
const LARGEURS = [320, 390, 1024, 1440];
const CLASSES_L250 = ['barre-compacte', 'barre-tiroir', 'barre-serree', 'barre-etroite', 'barre-sans-mot', 'barre-sans-aigle', 'texte-agrandi'];

/** Fichiers de Cinzel servis par le site (L278). */
const CINZEL = /\/polices\/cinzel[^/?#]*\.woff2(?:[?#]|$)/;

/** Polices du logo : les vraies (Cinzel), coupées (police de secours du poste) ou coupées avec une police de secours
 *  large forcée (L281, `policeDeSecoursLarge`). */
type Polices = 'cinzel' | 'bloquees' | 'secours-large';

async function ouvrir(browser: Browser, route: string, width: number, fontSize = 16, polices: Polices = 'bloquees', retenirCinzel = false): Promise<{ context: BrowserContext; page: Page; libererCinzel: () => void }> {
  // Mouvement réduit : le tiroir s'ouvre sans glissé (sinon ses liens sont mesurés en route).
  const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  if (fontSize !== 16) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: fontSize } });
  }
  // Pastille « 9+ » (bouton Menu le plus large) : aucune nouveauté vue.
  await page.addInitScript(() => localStorage.setItem('wh40k.news.seen-v1', JSON.stringify({ date: '2026-01-01', slugs: [] })));
  if (polices === 'bloquees') await bloquerPolicesWeb(page);
  if (polices === 'secours-large') await policeDeSecoursLarge(page);
  // L284 : Cinzel retenue (déclarée APRÈS les coupures : la dernière route posée passe en premier) jusqu'à l'appel de
  // `libererCinzel` — le titre se dessine d'abord dans la police de secours, comme sur un réseau lent.
  let libererCinzel = () => {};
  if (retenirCinzel) {
    const libre = new Promise<void>((r) => (libererCinzel = r));
    await page.route(CINZEL, async (r) => {
      await libre;
      return r.continue();
    });
  }
  // Cinzel retenue (préchargée par index.html) : la page n'atteint pas « load » avant sa libération.
  await page.goto(`${(globalThis as { __base?: string }).__base}${route}`, { waitUntil: retenirCinzel ? 'domcontentloaded' : 'load' });
  await page.locator('header.topbar').waitFor(); // la fiche unité a aussi une `div.topbar`
  await page.locator('main h1').first().waitFor({ timeout: 10_000 }).catch(() => undefined);
  return { context, page, libererCinzel };
}

/** Texte de la page à `taille` (comme la QA de L248 : après chargement), puis deux images pour la mise à jour. */
async function texte(page: Page, taille: string): Promise<void> {
  await page.evaluate((t) => { document.documentElement.style.fontSize = t; }, taille);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Mesure du logo dans la barre (R4, R5). */
async function mesurerLogo(page: Page) {
  return page.evaluate(() => {
    const barre = document.querySelector<HTMLElement>('.topbar')!;
    const b = barre.getBoundingClientRect();
    const strong = document.querySelector<HTMLElement>('.brand strong')!;
    const l = strong.getBoundingClientRect();
    const cs = getComputedStyle(barre);
    const d = document.documentElement;
    // Lignes du texte VISIBLE (sommets distincts des rectangles de ligne ; interligne « normal » à 100 %) : « 40,000 »
    // masqué par le repli de L282 n'est pas compté.
    const sommets = new Set<number>();
    const parcours = document.createTreeWalker(strong, NodeFilter.SHOW_TEXT);
    for (let n = parcours.nextNode(); n; n = parcours.nextNode()) {
      if (strong.hasAttribute('data-court') && n.parentElement?.closest('.logo-nombre')) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const q of r.getClientRects()) if (q.width > 0 && q.height > 0) sommets.add(Math.round(q.top));
    }
    const echelle = strong.style.getPropertyValue('--logo-echelle') || '1';
    // L283 r2 : les boutons ne sont plus poussés hors des marges par un logo trop large (`.brand` rétrécit) ; le même
    // manque de place se lit désormais au titre qui dépasse de son lien — il passerait sur les boutons. Les deux
    // formes sont jugées ensemble : boutons dans les marges ET titre dans son lien.
    const lien = strong.parentElement!;
    const tient = () => document.querySelector('.topbar-actions')!.getBoundingClientRect().right <= b.right - parseFloat(cs.paddingRight) + 0.5
      && strong.getBoundingClientRect().right <= lien.getBoundingClientRect().right + 0.5;
    // L282 : une réduction qui ne met pas le logo entier sur une ligne doit être NÉCESSAIRE — l'échelle juste au-dessus
    // (5 % de plus) sortirait de la barre ou pousserait les boutons hors des marges. Essayée ici, puis remise.
    let reductionInutile = false;
    if (echelle !== '1' && (sommets.size > 1 || strong.hasAttribute('data-court'))) {
      const dessus = Math.round((parseFloat(echelle) + 0.05) * 100) / 100;
      strong.style.setProperty('--logo-echelle', String(dessus));
      const l2 = strong.getBoundingClientRect();
      reductionInutile = l2.top >= b.top - 0.5 && l2.bottom <= b.bottom + 0.5 && tient();
      strong.style.setProperty('--logo-echelle', echelle);
    }
    return {
      lignes: sommets.size,
      reductionInutile,
      dansLaBarre: l.top >= b.top - 0.5 && l.bottom <= b.bottom + 0.5,
      marges: tient(),
      defile: d.scrollWidth - d.clientWidth,
      // Diagnostic (L281) : échelle posée sur le logo et classes de seuil de l'hôte au moment de la mesure.
      echelle,
      // L282 : repli (« 40,000 » masqué à l'écran) et taille rendue.
      court: strong.hasAttribute('data-court'),
      taille: getComputedStyle(strong).fontSize,
      classes: [...document.querySelector('app-main-layout')!.classList].filter((c) => c.startsWith('barre-')).join(' '),
    };
  });
}

/**
 * L284 — nombre de liens de la barre dont le nom ACCESSIBLE est exactement « Warhammer 40,000 » (rôle et nom calculés
 * par Chromium : un `display: none` ou un `aria-hidden` posé sur « 40,000 » par le repli le ferait tomber à 0).
 */
function nomDuLienDuLogo(page: Page): Promise<number> {
  return page.locator('.topbar').getByRole('link', { name: 'Warhammer 40,000', exact: true }).count();
}

/** Une largeur de fenêtre, puis deux images pour la mise à jour. */
async function largeur(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/**
 * L282 — taille minimale de police du navigateur, SIMULÉE (Chromium n'a pas l'équivalent de `font.minimum-size` de
 * Firefox : son réglage `minimumFontSize` agrandit aussi le rem, donc les seuils de la barre, et le cas ne se produit
 * plus). Comme Firefox : la taille RENDUE ne descend pas sous `min` px, le rem et les seuils ne changent pas. Boutons
 * de droite figés à max(min, leur taille) ; le logo garde ses règles (échelle de L281, barre étroite) bornées à `min`.
 */
async function tailleMinimaleSimulee(page: Page, min: number): Promise<void> {
  await page.evaluate((m) => {
    for (const el of document.querySelectorAll<HTMLElement>('.topbar-actions, .topbar-actions *')) {
      el.style.setProperty('font-size', `max(${m}px, ${getComputedStyle(el).fontSize})`, 'important');
    }
    const s = document.createElement('style');
    s.id = 'l282-taille-minimale';
    s.textContent = `app-main-layout:not(.barre-etroite) .brand strong { font-size: max(${m}px, calc(1.4rem * var(--logo-echelle, 1))) !important; }`
      + ` app-main-layout.barre-etroite .brand strong { font-size: max(${m}px, min(1.05rem, 7.5vw)) !important; }`;
    document.head.append(s);
  }, min);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function debordement(page: Page) {
  return page.evaluate(() => {
    const d = document.documentElement;
    const bar = document.querySelector<HTMLElement>('.topbar')!;
    return { page: d.scrollWidth - d.clientWidth, barre: bar.scrollWidth - bar.clientWidth };
  });
}

describe.skipIf(!built || !chromium)('en-tête — texte de la page à 200 % (navigateur, dist) — L250', () => {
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

  for (const route of ROUTES) {
    it(`R1 — ${route} : ni la page ni la barre ne défilent horizontalement, 100 % et 200 %`, async () => {
      const bad: string[] = [];
      for (const width of LARGEURS) {
        const { context, page } = await ouvrir(browser, route, width);
        for (const taille of ['100%', '200%']) {
          await texte(page, taille);
          const m = await debordement(page);
          if (m.page > 0 || m.barre > 0) bad.push(`${width} px ${taille} ${JSON.stringify(m)}`);
        }
        await context.close();
      }
      expect(bad).toEqual([]);
    }, 120_000);
  }

  for (const width of LARGEURS) {
    it(`R2 — ${width} px, 200 % : loupe et Menu dans la fenêtre, tiroir parcouru au clavier`, async () => {
      const { context, page } = await ouvrir(browser, '/gallery', width);
      await texte(page, '200%');
      const actions = await page.evaluate(() => {
        const cw = document.documentElement.clientWidth;
        return ['.nav-search-btn', '.menu-toggle', '.brand'].map((s) => {
          const e = document.querySelector<HTMLElement>(s)!;
          const r = e.getBoundingClientRect();
          return { s, visible: getComputedStyle(e).display !== 'none' && r.width > 0, dedans: r.left >= 0 && r.right <= cw + 0.5 };
        });
      });
      expect(actions).toEqual([
        { s: '.nav-search-btn', visible: true, dedans: true },
        { s: '.menu-toggle', visible: true, dedans: true },
        { s: '.brand', visible: true, dedans: true },
      ]);
      // La barre complète est repliée : ses liens ne sont plus dans l'ordre de tabulation.
      expect(await page.locator('nav.nav').isVisible()).toBe(false);

      await page.locator('.menu-toggle').focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('drawer-close'))).toBe(true);
      const vus: string[] = [];
      const coupes: string[] = [];
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press('Tab');
        const m = await page.evaluate(() => {
          const a = document.activeElement as HTMLElement;
          const r = a.getBoundingClientRect();
          const cw = document.documentElement.clientWidth;
          const vh = window.innerHeight;
          return {
            texte: (a.textContent ?? '').replace(/\s+/g, ' ').trim(),
            dansTiroir: !!a.closest('#menu-telephone'),
            dedans: r.left >= 0 && r.right <= cw + 0.5 && r.top >= 0 && r.bottom <= vh + 0.5,
            coupe: a.scrollWidth > a.clientWidth + 0.5,
          };
        });
        if (!m.dansTiroir) break;
        vus.push(m.texte.replace(/ ?\d\+?.*$/, ''));
        if (!m.dedans || m.coupe) coupes.push(`${m.texte} ${JSON.stringify(m)}`);
        await page.evaluate(() => (document.activeElement as HTMLElement).scrollIntoView({ block: 'nearest' }));
      }
      expect(vus).toEqual(['Accueil', 'Factions', 'Romans', 'Vidéos', 'Jeux vidéo', 'Galerie', 'Lore', 'Nouveautés', 'Plan de travail', 'À propos']);
      expect(coupes).toEqual([]);
      const tiroir = await page.evaluate(() => {
        const d = document.querySelector<HTMLElement>('#menu-telephone')!;
        return { horizontal: d.scrollWidth - d.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      expect(tiroir).toEqual({ horizontal: 0, page: 0 });
      await page.keyboard.press('Escape');
      expect(await page.evaluate(() => document.activeElement?.classList.contains('menu-toggle'))).toBe(true);
      await context.close();
    }, 60_000);
  }

  it('R2 — texte posé à 200 % avant le chargement (feuille de l’utilisateur) : même barre repliée', async () => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 800 } });
    const page = await context.newPage();
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      const s = document.createElement('style');
      s.id = 'feuille-utilisateur';
      s.textContent = 'html { font-size: 200% !important; }';
      document.head.append(s);
    }));
    await bloquerPolicesWeb(page);
    await page.goto(`${(globalThis as { __base?: string }).__base}/`);
    await page.locator('.topbar').waitFor();
    expect(await page.locator('.menu-toggle').isVisible()).toBe(true);
    expect(await debordement(page)).toEqual({ page: 0, barre: 0 });
    // Retour à 100 % : la barre compacte revient (la sonde de 1rem suit la police de la page).
    await page.evaluate(() => document.getElementById('feuille-utilisateur')!.remove());
    await expect.poll(() => page.locator('nav.nav').isVisible()).toBe(true);
    expect(await page.locator('.menu-toggle').isVisible()).toBe(false);
    await context.close();
  }, 60_000);

  for (const fontSize of [16, 20]) {
    it(`R3 — texte à 100 %, police par défaut ${fontSize} px : la barre est la même avec et sans les classes en rem`, async () => {
      const ecarts: string[] = [];
      const { context, page } = await ouvrir(browser, '/', 320, fontSize);
      for (const width of [320, 340, 343, 344, 345, 390, 429, 430, 431, 480, 500, 530, 543, 544, 545, 600, 679, 680, 681, 1024, 1343, 1344, 1345, 1440, 1699, 1700, 1701, 1800, 2100]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const res = await page.evaluate((classes) => {
          const host = document.querySelector<HTMLElement>('app-main-layout')!;
          const boites = () => [...document.querySelectorAll<HTMLElement>('.topbar, .topbar *')]
            .map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left * 10)},${Math.round(r.top * 10)},${Math.round(r.width * 10)},${Math.round(r.height * 10)}`; });
          const avec = boites();
          const posees = classes.filter((c) => host.classList.contains(c));
          host.classList.remove(...posees);
          const sans = boites();
          host.classList.add(...posees);
          const diff = avec.map((b, i) => (b === sans[i] ? null : `${i}: ${b} ≠ ${sans[i]}`)).filter(Boolean);
          return { posees, diff };
        }, CLASSES_L250);
        if (res.posees.includes('texte-agrandi')) ecarts.push(`${width} px : texte-agrandi posé à 100 %`);
        if (res.diff.length) ecarts.push(`${width} px [${res.posees.join(' ')}] ${res.diff.slice(0, 3).join(' ; ')}`);
      }
      await context.close();
      expect(ecarts).toEqual([]);
    }, 120_000);
  }
  // L219 r2 (relecture) — 200 %, pastille « 9+ » : la loupe dessinée (1,25rem = 40 px) faisait passer le logo sur
  // deux lignes de 47 px de 992 à 1037 px (Cinzel ; 992–1000 polices bloquées) : 94 px dans une barre de 70, haut de
  // « WARHAMMER » coupé, « 40,000 » sous le filet. Hauteur MESURÉE, px par px : le logo tient sur une ligne et dans
  // la barre, la barre dans ses marges, la page sans défilement horizontal.
  // L281 (relecture Codex du 03-12, Firefox, /about) : avec une police de secours plus large que celle de Chromium ici,
  // deux lignes encore de 992 à 1050 px et de 1088 à 1115 px. Troisième cas : police de secours LARGE forcée (Inter
  // ×1,25, plus large que DejaVu Serif Bold ; polices-locales.ts) — rouge avant l'ajustement mesuré du logo
  // (logo-une-ligne.ts) : deux lignes à chaque largeur de 992 à 1120 px (129 sur 129). DejaVu Serif Bold forcée
  // (cas de Codex) : 992–1039 et 1088–1103 px ; vertes toutes deux après, de 992 à 2700 px. Sous charge, 1088 px
  // rougissait encore : `transition: all` du bouton de recherche animait ses marges APRÈS l'ajustement (couleurs
  // seules depuis) ; le logo est aussi remesuré à chaque changement des classes de l'hôte.
  for (const polices of ['cinzel', 'bloquees', 'secours-large'] as const) {
    const nom = { cinzel: 'Cinzel', bloquees: 'polices web bloquées', 'secours-large': 'police de secours large' }[polices];
    it(`R4 — 200 %, « 9+ », ${nom}, 960 à 1120 px : logo sur une ligne, dans la barre`, async () => {
      const { context, page } = await ouvrir(browser, '/about', 960, 16, polices);
      if (polices === 'secours-large') expect(await policeDeSecoursChargee(page)).toBe(true);
      await page.evaluate(() => document.fonts.ready);
      await texte(page, '200%');
      expect(await page.locator('.menu-toggle .news-badge').textContent()).toBe('9+');
      const bad: string[] = [];
      for (let width = 960; width <= 1120; width++) {
        await largeur(page, width);
        const m = await mesurerLogo(page);
        // Sous 31rem (992 px), barre étroite : le logo resserré peut passer sur deux lignes, pourvu qu'il tienne.
        const uneLigne = width >= 992 ? m.lignes === 1 : true;
        if (!uneLigne || m.court || !m.dansLaBarre || !m.marges || m.defile > 0) bad.push(`${width} px ${JSON.stringify(m)}`);
      }
      await context.close();
      expect(bad).toEqual([]);
    }, 180_000);
  }
  // L282 (revues de L281, Codex, Firefox) :
  //  (a) 560 px, texte à 100 %, « 9+ », police de secours large : le logo passait de 22,4 à 16,8 px (échelle 0,75) et
  //      restait sur deux lignes (de 496 à 580 px ici, rouge avant L282). Taille entière sur deux lignes dès qu'elle
  //      tient dans la barre (dès 504 px) ; en dessous, « WARHAMMER » entier pousserait les boutons hors des marges :
  //      la réduction y est nécessaire.
  //  (b) taille minimale de police de 40 px, 200 %, « 9+ », police de secours large : la réduction ne descend plus
  //      sous 40 px, deux lignes de 42 px = 84 px dans une barre de 70 de 992 à 1120 px (rouge avant L282 à chaque
  //      largeur). Repli : « 40,000 » masqué à l'écran, « WARHAMMER » dans la barre.
  // Dans les deux : une réduction sans une ligne entière au bout n'est gardée que si l'échelle au-dessus déborde ; logo
  // dans la barre ; barre dans ses marges ; page sans défilement horizontal.
  const R5 = [
    { nom: '100 %, police de secours large, 480 à 760 px', taille: '100%', min: 0, de: 480, a: 760, pas: 2 },
    { nom: '200 %, police de secours large, taille minimale 40 px simulée, 960 à 1120 px', taille: '200%', min: 40, de: 960, a: 1120, pas: 2 },
  ];
  for (const cas of R5) {
    it(`R5 — « 9+ », ${cas.nom} : jamais réduit pour rien, jamais hors de la barre`, async () => {
      const { context, page } = await ouvrir(browser, '/about', cas.de, 16, 'secours-large');
      expect(await policeDeSecoursChargee(page)).toBe(true);
      await page.evaluate(() => document.fonts.ready);
      await texte(page, cas.taille);
      if (cas.min) await tailleMinimaleSimulee(page, cas.min);
      expect(await page.locator('.menu-toggle .news-badge').textContent()).toBe('9+');
      const bad: string[] = [];
      let replis = 0;
      let nomsAuRepli = 0;
      for (let width = cas.de; width <= cas.a; width += cas.pas) {
        await largeur(page, width);
        const m = await mesurerLogo(page);
        // L284 : nom ACCESSIBLE du lien du logo (arbre d'accessibilité de Chromium, pas le textContent du titre) au
        // premier repli — « 40,000 » masqué à l'écran doit rester lu.
        if (m.court && !replis) nomsAuRepli = await nomDuLienDuLogo(page);
        if (m.court) replis++;
        if (width === 560 && m.echelle !== '1') bad.push(`560 px (cas Codex) : réduit ${JSON.stringify(m)}`);
        if (m.reductionInutile || !m.dansLaBarre || !m.marges || m.defile > 0) bad.push(`${width} px ${JSON.stringify(m)}`);
      }
      // Témoins : (a) à 100 %, deux lignes entières suffisent, aucun repli ; (b) le repli est bien ce qui joue.
      if (cas.min) expect(replis).toBeGreaterThan(0);
      else expect(replis).toBe(0);
      // Nom du lien inchangé par le repli (« 40,000 » masqué à l'écran seulement) : lu au premier repli, et à la fin.
      if (cas.min) expect(nomsAuRepli).toBe(1);
      expect(await nomDuLienDuLogo(page)).toBe(1);
      await context.close();
      expect(bad).toEqual([]);
    }, 180_000);
  }

  // L284 (revues de L282 du 04-12) : le logo réduit ou replié pour une police de secours large doit revenir à sa taille
  // entière quand Cinzel, plus étroite à 200 %, arrive APRÈS le premier rendu. La barre, ses boutons (Inter coupée) et
  // la fenêtre ne bougent pas : seul l'événement `loadingdone` (logo-une-ligne.ts, suivreLogo) le signale — sans lui,
  // l'échelle de la police de secours reste posée (vérifié : 0,9 à 1040 px, repli « court » à 700 px). Mesuré
  // (sonde) : avant Cinzel, 0,8 à 0,95 de 992 à 1120 px, repli à 700 px ; après, 1 partout.
  for (const cas of [
    { width: 1040, avant: (m: { echelle: string; court: boolean }) => m.echelle !== '1' && !m.court, temoin: 'réduit' },
    { width: 700, avant: (m: { echelle: string; court: boolean }) => m.court, temoin: 'replié' },
  ]) {
    it(`R6 — 200 %, « 9+ », ${cas.width} px : ${cas.temoin} en police de secours large, taille entière à l'arrivée de Cinzel`, async () => {
      const { context, page, libererCinzel } = await ouvrir(browser, '/about', cas.width, 16, 'secours-large', true);
      // policeDeSecoursChargee attend document.fonts.ready, qui attendrait Cinzel : chargement de la seule police de secours.
      expect(await page.evaluate(async () => {
        await document.fonts.load('700 1em Georgia');
        return [...document.fonts].some((f) => f.family.replace(/['"]/g, '') === 'Georgia' && f.status === 'loaded');
      })).toBe(true);
      await texte(page, '200%');
      expect(await page.locator('.menu-toggle .news-badge').textContent()).toBe('9+');
      const cinzelLa = () => page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/['"]/g, '') === 'Cinzel' && f.status === 'loaded'));
      expect(await cinzelLa()).toBe(false);
      const avant = await mesurerLogo(page);
      // Témoin : la police de secours a bien fait réduire (ou replier) le logo, sinon le cas n'exercerait rien.
      expect(cas.avant(avant), JSON.stringify(avant)).toBe(true);
      expect(avant.dansLaBarre && avant.marges && avant.defile <= 0, JSON.stringify(avant)).toBe(true);
      libererCinzel();
      await page.evaluate(() => document.fonts.ready);
      expect(await cinzelLa()).toBe(true);
      // Laisse passer l'événement et le réajustement (rendu sous charge) ; sans retour à 100 %, la mesure ci-dessous échoue.
      await page.waitForFunction(() => {
        const s = document.querySelector<HTMLElement>('.brand strong')!;
        return !s.style.getPropertyValue('--logo-echelle') && !s.hasAttribute('data-court');
      }, undefined, { timeout: 5_000 }).catch(() => undefined);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const apres = await mesurerLogo(page);
      expect({ echelle: apres.echelle, court: apres.court, lignes: apres.lignes, dansLaBarre: apres.dansLaBarre, marges: apres.marges, defile: apres.defile }, JSON.stringify(apres))
        .toEqual({ echelle: '1', court: false, lignes: 1, dansLaBarre: true, marges: true, defile: 0 });
      await context.close();
    }, 60_000);
  }
});
