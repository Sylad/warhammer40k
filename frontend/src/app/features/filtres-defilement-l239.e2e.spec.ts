// @vitest-environment node
// L239 — navigateur réel, application construite (dist) : appliquer un filtre de la Galerie ou des Vidéos ne fait
// plus sauter la page. Revue UX de L238 (20-11) à 390 px : « Karl Kopinski » sautait de 309 px (défilement subi
// −1976 px), « Durée courte » de 858 px. Cause : ces boutons sont SOUS la liste au téléphone ; le filtre raccourcit
// le document et le navigateur ramenait scrollY au nouveau maximum (bouton sorti de l'écran par le haut).
// Revue r1 (20-11) : à 1440 px l'ancrage de défilement de Chromium faisait sauter la page de ~520 px et sortait de l'écran
// le bouton pressé (M1, m5) ; après un filtre placé au-dessus de la liste, le titre et le compte restaient sous la fenêtre
// (M2) ; sans réduction de mouvement, une image de rabattement précédait le glissé (m3).
// Règle mesurée (voir verifier()) : titre et compte des résultats en vue, focus en vue ; page immobile s'ils l'étaient
// déjà ; sinon un seul défilement (glissé sans saut) jusqu'au haut des résultats, focus sur la liste. L269 : un contrôle
// de l'en-tête des résultats (puces des Vidéos) ne défile que du nécessaire pour que cet en-tête soit entier.
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Locator, Page } from 'playwright-core';
import { distState, startDistServer } from '../../testing/dist-server';
import { ARTISTES_MISE_EN_PAGE } from '../../testing/galerie-artistes-l146'; // L146 : artistes d'avant, données de test
import { ouvrirPage } from '../../testing/page-reglee';

const { built, stale } = distState([
  'src/app/features/gallery/gallery.component.ts',
  'src/app/features/videos/videos.component.ts',
  'src/app/core/utils/resultats-en-vue.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

interface Cas {
  page: '/gallery' | '/videos';
  nom: string;
  /** Le bouton ou la liste du filtre. */
  controle: (p: Page) => Locator;
  /** Applique le filtre (clic ou choix dans la liste). */
  appliquer: (c: Locator) => Promise<unknown>;
  /** La section des résultats ; son premier enfant <header> porte le titre et le compte. */
  resultats: string;
  /** Au téléphone, le panneau Filtres de la galerie est replié : l'ouvrir d'abord. */
  ouvrirFiltres?: boolean;
  /** Liste déroulante : le focus reste dessus (WCAG 3.2.2), le compte est dans le panneau au téléphone. */
  liste?: boolean;
  /** L148 : la carte de catégorie amène aussi la GRILLE en vue — ce premier élément de la liste, entier dans la fenêtre. */
  premier?: string;
}

const clic = (c: Locator) => c.click();
const GALERIE = '[data-testid="section-resultats"]';
const VIDEOS = '[data-testid="liste-videos"]';
const CAS: Cas[] = [
  // sous la grille au téléphone, colonne de droite au bureau
  { page: '/gallery', nom: 'artiste « Karl Kopinski »', controle: (p) => p.locator('.artist-row', { hasText: 'Karl Kopinski' }), appliquer: clic, resultats: GALERIE },
  { page: '/gallery', nom: 'artiste « Wayne England »', controle: (p) => p.locator('.artist-row', { hasText: 'Wayne England' }), appliquer: clic, resultats: GALERIE },
  { page: '/gallery', nom: 'collection « Horus Heresy »', controle: (p) => p.locator('.col-row', { hasText: 'Horus Heresy' }), appliquer: clic, resultats: GALERIE },
  // au-dessus de la grille
  { page: '/gallery', nom: 'faction « Space Marines »', controle: (p) => p.getByTestId('filtre-faction'), appliquer: async (c) => { await c.focus(); await c.selectOption({ label: 'Space Marines' }); }, resultats: GALERIE, ouvrirFiltres: true, liste: true },
  { page: '/gallery', nom: 'carte de catégorie', controle: (p) => p.locator('.category-card').first(), appliquer: clic, resultats: GALERIE, premier: '.art-card' },
  // barre d'outils, dans l'en-tête de la liste (L140)
  { page: '/videos', nom: 'puce « Lore »', controle: (p) => p.locator('.toolbar .filter', { hasText: 'Lore' }), appliquer: clic, resultats: VIDEOS },
  { page: '/videos', nom: 'puce « Animations »', controle: (p) => p.locator('.toolbar .filter', { hasText: 'Animations' }), appliquer: clic, resultats: VIDEOS },
  { page: '/videos', nom: 'puce « Courte »', controle: (p) => p.locator('.toolbar .filter', { hasText: 'Courte' }), appliquer: clic, resultats: VIDEOS },
];
const cas = (nom: string) => CAS.find((c) => c.nom.includes(nom))!;

describe.skipIf(!built || !chromium)('filtres de la Galerie et des Vidéos : pas de saut de page (navigateur, dist) — L239', () => {
  let server: Server;
  let browser: Browser;
  let base: string;
  beforeAll(async () => {
    ({ base, server } = await startDistServer({ artistes: ARTISTES_MISE_EN_PAGE }));
    browser = await chromium!.launch();
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });
  /** Une page par configuration (largeur × hauteur, réduction de mouvement), chargée une fois (correction L240 du 21-11). */
  const pages = new Map<string, { page: Page; style: string }>();

  it('application construite à jour (sinon : ng build)', () => {
    expect(stale).toBe(false);
  });

  /**
   * Page de `adresse` telle qu'au premier chargement. Correction L240 du 21-11 : chaque cas ouvrait sa page et attendait
   * le repos du réseau (~1,3 s par cas ; L276 : plus `networkidle`, page réglée de `ouvrirPage`). La page d'une configuration est chargée une fois ; les cas suivants y reviennent
   * par la navigation de l'application (/about puis `adresse` : composant recréé, filtres et panneaux d'origine), après
   * la fin du gel d'un filtre précédent (`avantFiltre`, au plus GEL_MAX_MS) et un redimensionnement qui rend toute hauteur
   * tenue ; l'état d'arrivée est vérifié : haut de page, focus sur le corps, document sans style posé, images toutes
   * chargées ou en échec et mise en page immobile sur deux images. Un cas en échec ferme sa page (le suivant repart d'un
   * chargement).
   */
  async function ouvrir(width: number, adresse: string, reducedMotion: 'reduce' | 'no-preference' = 'reduce', height = width > 500 ? 900 : 844): Promise<Page> {
    const cle = `${width}×${height} ${reducedMotion}`;
    const deja = pages.get(cle);
    onTestFailed(async () => {
      const p = pages.get(cle);
      pages.delete(cle);
      await p?.page.close();
    });
    if (!deja) {
      const page = await browser.newPage({ reducedMotion });
      await page.setViewportSize({ width, height });
      // aucune requête externe ; réglée = vignettes en échec posées : la page ne bouge plus
      await ouvrirPage(page, base + adresse, `${adresse === '/gallery' ? GALERIE : VIDEOS} > header`);
      pages.set(cle, { page, style: (await page.evaluate(() => document.documentElement.getAttribute('style'))) ?? '' });
      return page;
    }
    const { page, style } = deja;
    await page.mouse.move(0, 0);
    const arrivee = await page.evaluate(async (adresse) => {
      const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const image = () => new Promise((r) => requestAnimationFrame(() => r(null)));
      const html = document.documentElement;
      for (let i = 0; i < 200 && (html.style.minHeight || html.style.overflowAnchor); i++) await attendre(10);
      dispatchEvent(new Event('resize'));
      const routee = () => document.querySelector('main router-outlet')?.nextElementSibling?.tagName ?? '';
      const aller = async (u: string, balise: string) => {
        history.pushState(null, '', u);
        dispatchEvent(new PopStateEvent('popstate'));
        for (let i = 0; i < 300 && routee() !== balise; i++) await attendre(10);
      };
      await aller('/about', 'APP-ABOUT');
      await aller(adresse, adresse === '/gallery' ? 'APP-GALLERY' : 'APP-VIDEOS');
      (document.activeElement as HTMLElement | null)?.blur();
      // vignettes chargées ou en échec, puis mise en page immobile sur deux images
      let hauteur = -1;
      for (let i = 0, stables = 0; i < 300 && stables < 2; i++) {
        await image();
        const pretes = Array.from(document.images).every((img) => img.complete);
        stables = pretes && html.scrollHeight === hauteur ? stables + 1 : 0;
        hauteur = html.scrollHeight;
      }
      return { route: routee(), y: scrollY, actif: document.activeElement === document.body, style: html.getAttribute('style') ?? '', images: Array.from(document.images).every((img) => img.complete) };
    }, adresse);
    expect(arrivee, `retour à ${adresse} (${cle})`).toEqual({ route: adresse === '/gallery' ? 'APP-GALLERY' : 'APP-VIDEOS', y: 0, actif: true, style, images: true });
    return page;
  }

  /** Contrôle prêt (catalogue lu, panneau Filtres ouvert au téléphone). */
  async function pret(page: Page, c: Cas): Promise<Locator> {
    const controle = c.controle(page);
    const bouton = page.getByTestId('bouton-filtres');
    if (c.ouvrirFiltres) await bouton.waitFor({ state: 'attached' });
    if (c.ouvrirFiltres && (await bouton.isVisible()) && (await bouton.getAttribute('aria-expanded')) !== 'true') await bouton.click();
    await controle.waitFor();
    await expect.poll(() => controle.isEnabled()).toBe(true); // catalogue lu
    return controle;
  }

  /** scrollY, haut de la section des résultats et de son en-tête (titre + compte), élément focalisé, dans la fenêtre. */
  const mesure = (page: Page, sel: string, premier?: string) =>
    page.evaluate(([s, p]) => {
      const section = document.querySelector<HTMLElement>(s!)!;
      const tete = section.querySelector(':scope > header')!.getBoundingClientRect();
      const un = p ? section.querySelector(p)?.getBoundingClientRect() : undefined;
      const actif = document.activeElement as HTMLElement;
      const a = actif.getBoundingClientRect();
      return {
        y: Math.round(scrollY),
        haut: Math.round(section.getBoundingClientRect().top),
        teteHaut: Math.round(tete.top),
        teteBas: Math.round(tete.bottom),
        marge: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
        fenetre: innerHeight,
        finDePage: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1,
        focusResultats: actif === section,
        actifHaut: Math.round(a.top),
        actifBas: Math.round(a.bottom),
        // L148 : premier élément de la liste entier dans la fenêtre (vrai sans sélecteur)
        premierEnVue: !un || un.bottom <= innerHeight + 1,
      };
    }, [sel, premier] as const);
  type Mesure = Awaited<ReturnType<typeof mesure>>;
  const teteEnVue = (m: Mesure) => m.teteHaut >= m.marge - 2 && m.teteBas <= m.fenetre + 2 && m.premierEnVue;

  /**
   * Règle du lot, mesurée après le filtre :
   *  - le focus est dans la fenêtre, sous la barre (WCAG 2.4.11) : sur le contrôle pressé, ou sur la liste ;
   *  - le titre et le compte des résultats sont dans la fenêtre (liste déroulante : son rappel du compte, au téléphone) ;
   *  - s'ils l'étaient déjà avant, la page n'a pas bougé (±1 px) et le focus est resté sur le contrôle ;
   *  - sinon un seul défilement a posé le haut des résultats sous la barre, focus sur la liste.
   */
  async function verifier(page: Page, c: Cas, controle: Locator, avant: Mesure, apres: Mesure, width: number) {
    const ctx = `scrollY ${avant.y} → ${apres.y}, en-tête ${avant.teteHaut} → ${apres.teteHaut}–${apres.teteBas} px (fenêtre ${apres.fenetre}, barre ${apres.marge}), focus ${apres.actifHaut}–${apres.actifBas} px`;
    // un contrôle entièrement visible ; la liste (plus haute que l'écran) au moins par son haut
    const focusEnVue = apres.actifHaut >= apres.marge - 2 && (apres.focusResultats ? apres.actifHaut < apres.fenetre - 40 : apres.actifBas <= apres.fenetre + 2);
    expect(focusEnVue, `focus hors écran : ${ctx}`).toBe(true);
    if (c.liste) {
      // WCAG 3.2.2 : un choix dans une liste ne déplace ni le focus ni la page ; au téléphone le compte est dans le
      // panneau, sous les listes (R6), au bureau le titre des résultats est à côté
      expect(Math.abs(apres.y - avant.y), ctx).toBeLessThanOrEqual(1);
      expect(apres.focusResultats, ctx).toBe(false);
      if (width < 500) await expect.poll(() => page.getByTestId('resultats-panneau').evaluate((e) => {
        const r = e.getBoundingClientRect();
        return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight;
      })).toBe(true);
      else expect(teteEnVue(apres), `titre des résultats hors écran : ${ctx}`).toBe(true);
      return;
    }
    expect(teteEnVue(apres), `titre et compte des résultats hors écran : ${ctx}`).toBe(true);
    // L269 (revue UX de L141, H2) : contrôle DANS l'en-tête des résultats (puces des Vidéos) — la page défile au plus de
    // ce qui manquait pour que l'en-tête soit entier (« Lore » sautait de 463 à 619 px pour 4 px), focus sur le contrôle
    if (await controle.evaluate((e, s) => !!document.querySelector(`${s} > header`)?.contains(e), c.resultats)) {
      const manque = Math.max(0, avant.teteBas - avant.fenetre, avant.marge - avant.teteHaut);
      expect(Math.abs(apres.y - avant.y), `défilement plus grand que nécessaire (${manque} px) : ${ctx}`).toBeLessThanOrEqual(manque + 1);
      expect(apres.focusResultats, ctx).toBe(false);
      expect(await controle.evaluate((e) => e === document.activeElement), ctx).toBe(true);
    } else if (teteEnVue(avant)) {
      expect(Math.abs(apres.y - avant.y), `la page a bougé : ${ctx}`).toBeLessThanOrEqual(1);
      expect(apres.focusResultats, ctx).toBe(false);
    } else {
      // sous la barre ; plus bas seulement si la page filtrée finit avant (on ne défile pas au-delà de sa fin), ou si le
      // contrôle pressé, dans une colonne collée, serait passé sous la barre : la colonne, arrivée au bas de son
      // conteneur, reste à son `top` collé (L240 r1), ou le contrôle seul juste sous la barre
      const colle = await placeColle(controle);
      const borneParLeControle = colle !== null && colle.auBas
        && (Math.abs(colle.haut - apres.marge) <= 2 || Math.abs(colle.colonne - colle.topColle) <= 2);
      if (!apres.finDePage && !borneParLeControle) expect(Math.abs(apres.haut - apres.marge), `haut des résultats pas sous la barre : ${ctx}`).toBeLessThanOrEqual(2);
      expect(apres.focusResultats, `focus pas sur la liste : ${ctx}`).toBe(true);
    }
    // L240 (revue r2, m1) : un contrôle d'une colonne collée reste entièrement sous la barre après le défilement
    const colle = await placeColle(controle);
    if (colle) expect(colle.haut, `contrôle collé sous la barre (${colle.haut}–${colle.bas} px, barre ${apres.marge}) : ${ctx}`).toBeGreaterThanOrEqual(apres.marge - 2);
    // L140 r1 : les puces des Vidéos sont un groupe radio (aria-checked), les rangées de la galerie des boutons pressés
    expect(await controle.getAttribute(await controle.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-pressed')).toBe('true');
  }

  /**
   * Haut et bas du contrôle, haut de sa colonne et son `top` collé, dans la fenêtre, et si la colonne touche le bas de son
   * conteneur (elle ne peut plus rester collée plus bas), s'il est dans un bloc `position: sticky` ; sinon null.
   */
  const placeColle = (controle: Locator) =>
    controle.evaluate((e) => {
      let colle: HTMLElement | null = null;
      for (let x: HTMLElement | null = e; x && x !== document.body; x = x.parentElement) if (getComputedStyle(x).position === 'sticky') colle = x;
      if (!colle) return null;
      const r = e.getBoundingClientRect();
      const c = colle.getBoundingClientRect();
      const parent = colle.parentElement!;
      const fin = parent.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(parent).paddingBottom) || 0);
      return {
        haut: Math.round(r.top),
        bas: Math.round(r.bottom),
        colonne: Math.round(c.top),
        topColle: parseFloat(getComputedStyle(colle).top),
        auBas: c.bottom + (parseFloat(getComputedStyle(colle).marginBottom) || 0) >= fin - 2,
      };
    });

  for (const width of [390, 1440]) {
    for (const c of CAS) {
      it(`${width} px, ${c.page} : ${c.nom} → aucun saut, titre et compte des résultats en vue, focus visible`, async () => {
        const page = await ouvrir(width, c.page);
        const controle = await pret(page, c);
        // la page n'est pas en haut : le contrôle est dans l'écran, à 200 px de son bord bas
        await controle.scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollBy(0, 200 - innerHeight / 2));
        await controle.scrollIntoViewIfNeeded();
        await page.waitForTimeout(100);
        const avant = await mesure(page, c.resultats, c.premier);
        await c.appliquer(controle);
        await page.waitForTimeout(400);
        await verifier(page, c, controle, avant, await mesure(page, c.resultats, c.premier), width);
        if (c.liste) expect(await controle.inputValue()).not.toBe('');
      });
    }
  }

  // Revue UX r1, M1 et m5 : au bureau, la colonne de droite est collée ; quand le titre des résultats vient de passer
  // sous la barre (ou est juste dessous), l'ancrage de défilement de Chromium faisait sauter la page de ~520 px au
  // filtre et sortait de l'écran le bouton pressé, qui gardait le focus. Départ : haut des résultats à `decalage` px de
  // la barre (négatif : au-dessus).
  const ANCRAGE: [Cas, number][] = [
    // -107 : départ de la revue (scrollY 778, titre « Œuvres récentes » à −29 px du bord de la fenêtre)
    [cas('Horus Heresy'), -107], [cas('Horus Heresy'), -30], [cas('Horus Heresy'), 100], [cas('Horus Heresy'), -300],
    [cas('Karl Kopinski'), -107], [cas('Karl Kopinski'), -30], [cas('Karl Kopinski'), 100],
  ];
  for (const [c, decalage] of ANCRAGE) {
    it(`1440 px, ${c.page} : ${c.nom}, haut des résultats à ${decalage} px de la barre → pas de saut, focus visible`, async () => {
      const page = await ouvrir(1440, c.page);
      const controle = await pret(page, c);
      await page.evaluate(([s, d]) => {
        const m = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
        window.scrollBy(0, document.querySelector(s)!.getBoundingClientRect().top - m - d);
      }, [c.resultats, decalage] as const);
      await page.waitForTimeout(100);
      // le contrôle (colonne collée) est à l'écran avant le clic ; un clic de Playwright ne fait pas défiler
      const avant = await mesure(page, c.resultats);
      expect(Math.abs(avant.haut - avant.marge - decalage), `départ : ${JSON.stringify(avant)}`).toBeLessThanOrEqual(2);
      const box = (await controle.boundingBox())!;
      expect(box.y >= avant.marge && box.y + box.height <= avant.fenetre, `contrôle à ${box.y} px`).toBe(true);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(400);
      await verifier(page, c, controle, avant, await mesure(page, c.resultats), 1440);
    });
  }

  // L140 : « Filtres avancés » des Vidéos supprimés (puces Courte et Long format dans la barre, au-dessus de la liste) :
  // les cas de la colonne collée des Vidéos (L240 m1, r1, r2) et de la colonne sous la liste (L241) sont partis avec elle.

  // L240 (revue r2 de L239, m2) : un clic sur la puce déjà active (« Tous » au chargement, ou Lore cliquée deux fois)
  // faisait défiler la page de 1554 px (1440) ou 2737 px (390) sans changer la liste. Attendu : rien ne bouge.
  for (const width of [390, 1440]) {
    for (const puce of ['Tous', 'Lore'] as const) {
      it(`${width} px, /videos : clic sur la puce « ${puce} » déjà active → ni défilement ni déplacement du focus`, async () => {
        const page = await ouvrir(width, '/videos');
        const controle = page.locator('.toolbar .filter', { hasText: puce });
        await controle.waitFor();
        if (puce !== 'Tous') {
          await controle.click();
          await expect.poll(() => controle.getAttribute('aria-checked')).toBe('true');
          await page.waitForTimeout(400);
        }
        expect(await controle.getAttribute('aria-checked')).toBe('true');
        await controle.scrollIntoViewIfNeeded();
        await page.waitForTimeout(100);
        const avant = await mesure(page, VIDEOS);
        const nombre = await page.locator(`${VIDEOS} .card-link`).count();
        await controle.click();
        await page.waitForTimeout(400);
        const apres = await mesure(page, VIDEOS);
        expect(Math.abs(apres.y - avant.y), `scrollY ${avant.y} → ${apres.y}`).toBeLessThanOrEqual(1);
        expect(apres.focusResultats).toBe(false);
        expect(await controle.evaluate((e) => e === document.activeElement)).toBe(true);
        expect(await page.locator(`${VIDEOS} .card-link`).count()).toBe(nombre);
      });
    }
  }

  // L240 (revue r2 de L239, m3) : téléphone bas (390×667), liste Faction entièrement visible au bas de l'écran (631-667
  // px dans la revue). Le choix ne déplace ni la page ni le focus (WCAG 3.2.2) ; le rappel du compte du panneau était
  // sous Trier par, 174 px plus bas (805 px, hors de la fenêtre). Attendu : le compte est dans la fenêtre, page et focus
  // immobiles. Départ : bas de la liste à `marge` px du bas de l'écran.
  for (const [hauteur, marge] of [[667, 0], [667, 40], [844, 0], [844, 300]] as const) {
    it(`390×${hauteur}, /gallery, liste Faction à ${marge} px du bas de l'écran : choix → le compte du panneau est à l'écran, rien ne bouge`, async () => {
      const c = cas('faction');
      const page = await ouvrir(390, c.page, 'reduce', hauteur);
      const controle = await pret(page, c);
      await controle.evaluate((e, m) => window.scrollBy(0, e.getBoundingClientRect().bottom - innerHeight + m), marge);
      await page.waitForTimeout(100);
      const liste = (await controle.boundingBox())!;
      expect(liste.y >= 70 && liste.y + liste.height <= hauteur + 1, `liste Faction à ${liste.y} px`).toBe(true);
      const avant = await mesure(page, c.resultats);
      await c.appliquer(controle);
      await expect.poll(() => page.getByTestId('resultats-panneau').textContent()).toMatch(/^\s*\d+ résultats?\s*$/);
      await page.waitForTimeout(300);
      const apres = await mesure(page, c.resultats);
      expect(Math.abs(apres.y - avant.y), `scrollY ${avant.y} → ${apres.y}`).toBeLessThanOrEqual(1);
      expect(await controle.evaluate((e) => e === document.activeElement)).toBe(true);
      const r = await page.getByTestId('resultats-panneau').evaluate((e) => {
        const b = e.getBoundingClientRect();
        return { haut: Math.round(b.top), bas: Math.round(b.bottom), h: b.height };
      });
      expect(r.h).toBeGreaterThan(0);
      expect(r.haut >= apres.marge - 2 && r.bas <= hauteur, `compte à ${r.haut}–${r.bas} px (fenêtre ${hauteur}, barre ${apres.marge})`).toBe(true);
      // la région d'état de la grille annonce le même compte (le rappel du panneau est aria-hidden)
      expect((await page.getByTestId('resultats-statut').textContent())?.trim()).toBe((await page.getByTestId('resultats-panneau').textContent())?.trim());
    });
  }

  // Revue UX r1, m3 : sans réduction de mouvement, le filtre placé sous la liste (téléphone) faisait d'abord rabattre la
  // page en une image (832 à 2054 px), puis venait le glissé. Attendu : un glissé seul, chaque image se rapproche du
  // but sans le dépasser, aucune ne fait plus de la moitié du chemin, et il finit sur le haut des résultats.
  for (const c of [cas('Karl Kopinski'), cas('Horus Heresy')]) {
    it(`390 px, ${c.page} : ${c.nom} est sous la liste ; sans « reduce », un seul glissé jusqu'au haut des résultats`, async () => {
      const page = await ouvrir(390, c.page, 'no-preference');
      const controle = await pret(page, c);
      await controle.scrollIntoViewIfNeeded();
      const avant = await mesure(page, c.resultats);
      expect(avant.haut).toBeLessThan(0);
      await page.evaluate(() => {
        const trace: number[] = []; // propre à ce cas (même page que les cas précédents)
        (window as unknown as { traceY: number[] }).traceY = trace;
        const pas = () => { trace.push(scrollY); if (trace.length < 240) requestAnimationFrame(pas); };
        requestAnimationFrame(pas);
      });
      await c.appliquer(controle);
      await expect.poll(async () => {
        const m = await mesure(page, c.resultats);
        return Math.abs(m.haut - m.marge) <= 2 && m.focusResultats;
      }, { timeout: 3000 }).toBe(true);
      await page.waitForTimeout(200);
      const trace = await page.evaluate(() => (window as unknown as { traceY: number[] }).traceY);
      const fin = (await mesure(page, c.resultats)).y;
      const chemin = avant.y - fin;
      expect(chemin).toBeGreaterThan(0);
      for (let i = 1; i < trace.length; i++) {
        const pas = trace[i - 1] - trace[i];
        expect(pas, `image ${i} : ${trace[i - 1]} → ${trace[i]} (chemin ${avant.y} → ${fin})`).toBeGreaterThanOrEqual(-1);
        expect(pas, `image ${i} : ${trace[i - 1]} → ${trace[i]} (chemin ${avant.y} → ${fin})`).toBeLessThanOrEqual(chemin / 2);
        expect(trace[i], `dépassement image ${i}`).toBeGreaterThanOrEqual(fin - 1);
      }
      expect(trace.filter((y, i) => i > 0 && y !== trace[i - 1]).length, `glissé en ${trace.length} images`).toBeGreaterThan(3);
    });
  }
});
