// @vitest-environment node
// L283 (D-2 de Sylvain : « le titre ne semble pas aligné avec le logo à côté, un alignement vertical de type middle
// devrait régler ça ») — la fleur de lys de la barre est centrée verticalement sur le titre « WARHAMMER 40,000 »
// (+ « CODEX NUMÉRIQUE » de la barre complète, posé sur la même ligne de base). Mesuré sur l'application CONSTRUITE :
// centre de l'ENCRE du glyphe « ⚜ » (ligne de base de l'icône par une sonde, boîte d'encre au canevas, police de
// secours comprise) contre centre OPTIQUE des capitales du titre — du haut des capitales de la première ligne (ligne
// de base − hauteur de capitale de la police rendue, mesurée au canevas) à la ligne de base de la dernière ligne
// visible (sondes de hauteur nulle posées sur la ligne de base, puis retirées). Ni la boîte de ligne du titre ni celle
// de l'icône (r1 : la boîte de l'icône s'écarte de son encre, 1,5 px au repli de L282). Écart ≤ 1 px :
//   A1 — vraie police Cinzel, 390, 768, 1280, 1440 et 1800 px (barre complète), texte à 100 % et 200 % ;
//   A2 — logo réduit (L281/L282, `--logo-echelle` < 1) et logo sur deux lignes, police de secours large ;
//   A3 — repli « WARHAMMER » de L282 (`data-court`, taille minimale de police 40 px simulée comme dans texte-200-l250
//        R5), police de secours large, puis polices web bloquées (police du système) — ≤ 1 px aussi ;
//   A4 — r1 (majeur) : l'encre de l'icône ne sort JAMAIS de la barre, ni en haut ni en bas (Firefox, 768 px, police par
//        défaut 20 px, 200 % : le décalage coupait le haut du glyphe) — l'icône entière prime sur l'alignement, ce qui
//        arrive à 200 % au téléphone et à la tablette : là, seul le confinement est exigé ;
//   A5 — r1 : Cinzel arrivée APRÈS le premier rendu (polices retenues) : l'écart revient à ≤ 1 px une fois chargée.
// Chaque mesure garde aussi L282 : barre de 70 px, aucun défilement horizontal, titre sur une ligne hors barre étroite
// (sauf A2, où les deux lignes de L282 sont voulues), titre dans la hauteur de la barre.
// Avant L283 (Cinzel, 1440 px, 100 %) : icône 1,5 px trop BAS ; 390 px : 5,5 px ; 200 % : 10 à 15 px trop bas.
// Chromium via playwright-core (sauté s'il manque).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { bloquerPolicesWeb, cinzelChargee, policeDeSecoursChargee, policeDeSecoursLarge } from '../../../testing/polices-locales';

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

type Polices = 'cinzel' | 'secours-large' | 'bloquees' | 'cinzel-retenue';

interface Ouverte {
  context: BrowserContext;
  page: Page;
  /** Cinzel retenue (`cinzel-retenue`) : la libère. */
  liberer: () => void;
}

/** `policeDefaut` : police par défaut du navigateur (CDP Page.setFontSizes, comme topbar et texte-200-l250). */
async function ouvrir(browser: Browser, width: number, polices: Polices, policeDefaut = 16): Promise<Ouverte> {
  const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  if (policeDefaut !== 16) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: policeDefaut } });
  }
  // Pastille « 9+ » (bouton Menu le plus large, logo le plus serré).
  await page.addInitScript(() => localStorage.setItem('wh40k.news.seen-v1', JSON.stringify({ date: '2026-01-01', slugs: [] })));
  if (polices === 'secours-large') await policeDeSecoursLarge(page);
  if (polices === 'bloquees') await bloquerPolicesWeb(page);
  // Cinzel seule retenue : Inter arrive à l'heure, la barre et ses boutons ne bougent pas ; seul le titre change, que
  // seul le chargement de police (`loadingdone` de logo-une-ligne.ts) signale.
  let liberer = () => {};
  if (polices === 'cinzel-retenue') {
    const libres = new Promise<void>((r) => (liberer = r));
    await page.route(/\/polices\/cinzel[^/?#]*\.woff2(?:[?#]|$)/, async (route) => {
      await libres;
      return route.continue();
    });
  }
  // /plan : page sans débordement propre (/about déborde à 320 px, .other-card — défaut antérieur, hors barre, cf. topbar).
  // Cinzel retenue : la page n'atteint pas « load » avant sa libération.
  await page.goto(`${(globalThis as { __base?: string }).__base}/plan`, { waitUntil: polices === 'cinzel-retenue' ? 'domcontentloaded' : 'load' });
  await page.locator('.topbar').waitFor();
  if (polices === 'secours-large') expect(await policeDeSecoursChargee(page)).toBe(true);
  if (polices === 'cinzel') expect(await cinzelChargee(page)).toBe(true);
  if (polices !== 'cinzel-retenue') await page.evaluate(() => document.fonts.ready);
  return { context, page, liberer };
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
  /** Centre de l'ENCRE du glyphe − centre optique des capitales du titre (px, + = icône trop bas). Critère L283. */
  ecart: number;
  /** Même écart, centre de la BOÎTE de l'icône (diagnostic seulement : la boîte s'écarte de l'encre). */
  ecartBoite: number;
  /** Haut de l'encre de l'icône − haut de la barre (px, ≥ 0 : rien de coupé en haut). */
  encreHaut: number;
  /** Bas de l'intérieur de la barre (filet exclu) − bas de l'encre (px, ≥ 0). */
  encreBas: number;
  /** Encre plus haute que la barre (alors centrée dans la barre, pas sur le titre). */
  encreTropHaute: boolean;
  lignes: number;
  echelle: string;
  court: boolean;
  /** Barre étroite (deux lignes resserrées prévues par L219). */
  etroite: boolean;
  /** Le logo reste dans la hauteur de la barre (boîte du titre). */
  dansLaBarre: boolean;
  /** Hauteur de la barre (L282 : 70 px). */
  hauteurBarre: number;
  /** Défilement horizontal de la page (px). */
  debordeX: number;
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
    // Encre du glyphe : ligne de base de l'icône (sonde) + boîte d'encre au canevas (police de secours comprise).
    const sa = sonde();
    aigle.append(sa);
    const baseAigle = sa.getBoundingClientRect().bottom;
    sa.remove();
    const csa = getComputedStyle(aigle);
    ctx.font = `${csa.fontWeight} ${csa.fontSize} ${csa.fontFamily}`;
    const enc = ctx.measureText(aigle.textContent ?? '');
    const centreEncre = baseAigle + (enc.actualBoundingBoxDescent - enc.actualBoundingBoxAscent) / 2;
    const topbar = document.querySelector('.topbar')!;
    const barre = topbar.getBoundingClientRect();
    const filet = parseFloat(getComputedStyle(topbar).borderBottomWidth) || 0;
    const encreH = baseAigle - enc.actualBoundingBoxAscent;
    const encreB = baseAigle + enc.actualBoundingBoxDescent;
    const host = document.querySelector('app-main-layout')!;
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
      ecart: arrondi(centreEncre - centreTitre),
      ecartBoite: arrondi((ra.top + ra.bottom) / 2 - centreTitre),
      encreHaut: arrondi(encreH - barre.top),
      encreBas: arrondi(barre.bottom - filet - encreB),
      encreTropHaute: encreB - encreH > barre.height - filet,
      lignes: sommets.size,
      echelle: strong.style.getPropertyValue('--logo-echelle') || '1',
      court,
      etroite: host.classList.contains('barre-etroite') || matchMedia('(width < 31em)').matches,
      dansLaBarre: l.top >= barre.top - 0.5 && l.bottom <= barre.bottom + 0.5,
      hauteurBarre: arrondi(barre.height),
      debordeX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

/** Tolérance de l'alignement (px). */
const TOLERANCE = 1;
/** Encre « contre le bord » de la barre : la borne de logo-une-ligne.ts (MARGE_ENCRE, 1 px) a joué. */
const AU_BORD = 1.5;

/** L283 r1 (majeur) : l'encre de l'icône reste entière dans la barre, en haut comme en bas. */
function encreHorsBarre(m: MesureAlignement): boolean {
  return m.encreHaut < 0 || m.encreBas < 0;
}

/** L'alignement a cédé à la borne (icône entière d'abord) : encre contre un bord, ou plus haute que la barre. */
function bornee(m: MesureAlignement): boolean {
  return m.encreTropHaute || m.encreHaut <= AU_BORD || m.encreBas <= AU_BORD;
}

interface Options {
  /** Les deux lignes de L282 sont voulues (A2). */
  deuxLignes?: boolean;
  /** Ne pas exiger la boîte du titre dans la barre (A4, hors du domaine de L282, voir ce cas). */
  titreDebordant?: boolean;
}

/** Gardes de L282 reprises à chaque mesure : barre de 70 px, pas de défilement horizontal, titre dans la barre et sur
 *  une ligne hors barre étroite. */
function ecartsL282(m: MesureAlignement, { deuxLignes = false, titreDebordant = false }: Options = {}): string[] {
  const e: string[] = [];
  if (Math.abs(m.hauteurBarre - 70) > 0.5) e.push(`barre de ${m.hauteurBarre} px`);
  if (m.debordeX > 0) e.push(`défilement horizontal de ${m.debordeX} px`);
  if (!titreDebordant && !m.dansLaBarre) e.push('titre hors de la barre');
  if (!deuxLignes && !m.etroite && m.lignes !== 1) e.push(`titre sur ${m.lignes} lignes`);
  return e;
}

/** Tous les écarts d'une mesure : confinement de l'encre, alignement (sauf borne), L282. */
function ecarts(m: MesureAlignement, options: Options = {}): string[] {
  const e = ecartsL282(m, options);
  if (encreHorsBarre(m)) e.push('encre de l’icône hors de la barre');
  if (Math.abs(m.ecart) > TOLERANCE && !bornee(m)) e.push(`écart ${m.ecart} px`);
  return e;
}

/** Comme `ecarts`, sans excuse de la borne : là où l'icône tient centrée dans la barre, l'écart est exigé. */
function ecartsStricts(m: MesureAlignement, options: Options = {}): string[] {
  const e = ecarts(m, options);
  if (Math.abs(m.ecart) > TOLERANCE && bornee(m)) e.push(`écart ${m.ecart} px (borné)`);
  return e;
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

  it('A1 — Cinzel, 390 à 1800 px, texte à 100 % et 200 % : écart d’encre ≤ 1 px, icône dans la barre', async () => {
    const { context, page } = await ouvrir(browser, 1440, 'cinzel');
    const bad: string[] = [];
    let vus = 0;
    for (const taille of ['100%', '200%']) {
      for (const width of [390, 768, 1280, 1440, 1800]) {
        await regler(page, width, taille);
        const m = await mesurer(page);
        // Icône masquée (200 % au téléphone, barre-sans-aigle) : rien à aligner, L282 seule.
        // À 100 %, l'icône tient toujours centrée : la borne ne doit jamais y jouer.
        const e = !m.aigle ? ecartsL282(m) : taille === '100%' ? ecartsStricts(m) : ecarts(m);
        if (m.aigle) vus++;
        if (e.length) bad.push(`${width} px ${taille} ${e.join(', ')} ${JSON.stringify(m)}`);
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
      // Défaut ANTÉRIEUR connu, hors L283 (relevé par cette garde en r1) : à 320 px, barre de défilement visible (314 px
      // utiles), la police de secours large artificielle met la barre dans le cas 4 de L282 (« rien ne tient », repli
      // posé) et le bouton Menu dépasse de 1,8 px. `translate` ne change pas la mise en page : même débordement sans
      // L283. Toléré à cette seule largeur et à ≤ 2 px, signalé au lead ; partout ailleurs, aucun défilement.
      const toleranceX = width === 320 && m.court && m.debordeX <= 2;
      // 100 % : jamais borné.
      const e = (m.aigle ? ecartsStricts(m, { deuxLignes: true }) : ecartsL282(m, { deuxLignes: true }))
        .filter((x) => !(toleranceX && x.startsWith('défilement horizontal')));
      if (m.aigle && m.echelle !== '1') vus.reduit++;
      if (m.aigle && m.lignes > 1) vus.deuxLignes++;
      if (e.length) bad.push(`${width} px ${e.join(', ')} ${JSON.stringify(m)}`);
    }
    await context.close();
    expect(bad).toEqual([]);
    // Témoins : les deux états de L281/L282 ont bien été mesurés.
    expect(vus.reduit).toBeGreaterThan(0);
    expect(vus.deuxLignes).toBeGreaterThan(0);
  }, 120_000);

  for (const cas of [
    { nom: 'police de secours large, 992 à 1120 px', polices: 'secours-large' as const, de: 992, a: 1120 },
    { nom: 'polices web bloquées (police du système), 992 à 1120 px', polices: 'bloquees' as const, de: 992, a: 1120 },
  ]) {
    it(`A3 — repli « WARHAMMER » (L282), 200 %, taille minimale 40 px simulée, ${cas.nom} : écart d’encre ≤ 1 px`, async () => {
      const { context, page } = await ouvrir(browser, 960, cas.polices);
      await regler(page, 960, '200%');
      await tailleMinimaleSimulee(page, 40);
      const bad: string[] = [];
      let replis = 0;
      for (let width = cas.de; width <= cas.a; width += 8) {
        await regler(page, width, '200%');
        const m = await mesurer(page);
        if (!m.aigle) continue;
        if (m.court) replis++;
        // Repli de L282 : l'icône tient dans la barre centrée, la borne n'a pas à jouer.
        const e = ecartsStricts(m);
        if (e.length) bad.push(`${width} px ${e.join(', ')} ${JSON.stringify(m)}`);
      }
      await context.close();
      expect(bad).toEqual([]);
      expect(replis).toBeGreaterThan(0);
    }, 120_000);
  }

  // Police par défaut 20 px × 200 % = 1rem de 40 px : la BOÎTE de ligne du titre (1,4rem, interligne de la police)
  // dépasse déjà les 70 px de la barre sur une ligne — hors du domaine de L282 (16 px × 200 %), qui y prend son repli à
  // toute largeur ; seule la boîte déborde, pas l'encre des capitales. Le confinement du titre n'est donc pas exigé ici,
  // celui de l'icône l'est : centrée sur le titre, son encre sortirait de 8 à 11 px par le haut. La borne la garde
  // entière (haut de l'encre à ≥ 0 px du haut de la barre) ; l'écart au titre y dépasse alors 1 px, voulu.
  it('A4 — r1 : 768 px, police par défaut 20 px, texte à 200 % : encre de l’icône entière dans la barre', async () => {
    const bad: string[] = [];
    const bornes: string[] = [];
    let vus = 0;
    for (const polices of ['cinzel', 'secours-large', 'bloquees'] as const) {
      const { context, page } = await ouvrir(browser, 768, polices, 20);
      for (const width of [560, 640, 768, 900, 1024, 1280]) {
        await regler(page, width, '200%');
        const m = await mesurer(page);
        if (!m.aigle) continue;
        vus++;
        if (bornee(m) && Math.abs(m.ecart) > TOLERANCE) bornes.push(`${polices} ${width}`);
        const e = ecarts(m, { titreDebordant: true });
        if (e.length) bad.push(`${polices} ${width} px ${e.join(', ')} ${JSON.stringify(m)}`);
      }
      await context.close();
    }
    expect(bad).toEqual([]);
    expect(vus).toBeGreaterThanOrEqual(6);
    // Témoin : la borne a bien joué (sinon le cas de la revue ne serait plus exercé).
    expect(bornes.length).toBeGreaterThan(0);
  }, 180_000);

  it('A5 — r1 : Cinzel arrivée après le premier rendu, 1440 et 390 px : écart d’encre ≤ 1 px une fois chargée', async () => {
    const bad: string[] = [];
    for (const width of [1440, 390]) {
      const { context, page, liberer } = await ouvrir(browser, width, 'cinzel-retenue');
      await deuxImages(page);
      const avant = await page.evaluate(() => document.querySelector('.brand strong')!.getBoundingClientRect().width);
      // Témoin : Cinzel n'est pas encore là (le titre est dans la police de secours).
      expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/['"]/g, '') === 'Cinzel' && f.status === 'loaded'))).toBe(false);
      liberer();
      expect(await cinzelChargee(page)).toBe(true);
      await deuxImages(page);
      await deuxImages(page);
      const apres = await page.evaluate(() => document.querySelector('.brand strong')!.getBoundingClientRect().width);
      expect(Math.abs(apres - avant)).toBeGreaterThan(1); // le titre a bien changé de police
      const m = await mesurer(page);
      const e = ecartsStricts(m);
      if (e.length) bad.push(`${width} px ${e.join(', ')} ${JSON.stringify(m)}`);
      await context.close();
    }
    expect(bad).toEqual([]);
  }, 120_000);
});
