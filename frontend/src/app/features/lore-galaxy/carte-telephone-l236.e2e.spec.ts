// @vitest-environment node
// L236/t1 (revue UX L236, C1) — carte galactique utilisable au téléphone. Avant : à 390 px, l'image n'occupait que
// 331×203 px d'un conteneur de 358×633 (≈ 430 px vides dessous), 57 des 69 marqueurs avaient leur centre à moins de
// 24 px d'un autre (110 paires ; 22 paires à 1440), les étiquettes de 10 px se superposaient en un bloc illisible
// (2,33:1 au p10) et la consigne parlait de survol. Ici, navigateur réel sur le dist : au zoom initial, aucune paire de
// marqueurs à moins de 24 px (les lieux proches forment un cercle chiffré), aucune étiquette visible qui en recouvre
// une autre ou une cible, étiquettes ≥ 12 px sur fond sombre, carte sans vide sous l'image ; un groupe touché zoome
// et se sépare, au clavier le focus reste sur la carte.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../../testing/dist-server';
import { HOT_ZONES } from './lore-galaxy.data';

const { built, stale } = distState([
  'src/app/features/lore-galaxy/lore-galaxy.component.ts',
  'src/app/features/lore-galaxy/lore-galaxy.component.scss',
  'src/app/features/lore-galaxy/lore-galaxy.utils.ts',
  'src/app/features/lore-galaxy/carte-leaflet.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}
/** Captures de contrôle (hors dépôt), seulement si la variable est posée. */
const CAPTURES = process.env['CAPTURES_L236'];

type Rect = { x: number; y: number; w: number; h: number };
type Etat = {
  marqueurs: { cx: number; cy: number; groupe: number; nom: string }[];
  etiquettes: { texte: string; r: Rect; taille: number; fond: string }[];
  /** cibles des marqueurs et boutons de la carte (zoom, plein écran) */
  cibles: Rect[];
  conteneur: Rect;
  image: Rect;
};

const recouvre = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function etat(page: Page): Promise<Etat> {
  return page.evaluate(() => {
    const r = (e: Element) => {
      const b = e.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const icones = [...document.querySelectorAll('.leaflet-galaxy .leaflet-marker-icon')];
    return {
      marqueurs: icones.map((e) => {
        const b = e.getBoundingClientRect();
        const g = e.querySelector('.lf-groupe');
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, groupe: g ? Number(g.textContent) : 1, nom: e.getAttribute('aria-label') ?? '' };
      }),
      etiquettes: [...document.querySelectorAll<HTMLElement>('.leaflet-galaxy .lf-zone-label')]
        .filter((e) => getComputedStyle(e).visibility === 'visible')
        .map((e) => ({ texte: e.textContent ?? '', r: r(e), taille: parseFloat(getComputedStyle(e).fontSize), fond: getComputedStyle(e).backgroundColor })),
      cibles: [...icones, ...document.querySelectorAll('.leaflet-galaxy .leaflet-control')].map(r),
      conteneur: r(document.querySelector('.leaflet-galaxy')!),
      image: r(document.querySelector('.leaflet-galaxy .leaflet-image-layer')!),
    };
  });
}

function verifier(e: Etat, contexte: string): void {
  // 0 paire de marqueurs à moins de 24 px
  const proches: string[] = [];
  for (let i = 0; i < e.marqueurs.length; i++) {
    for (let j = i + 1; j < e.marqueurs.length; j++) {
      const a = e.marqueurs[i];
      const b = e.marqueurs[j];
      if (Math.hypot(a.cx - b.cx, a.cy - b.cy) < 24) proches.push(`${a.nom} / ${b.nom}`);
    }
  }
  expect(proches, `${contexte} : marqueurs à moins de 24 px`).toEqual([]);
  // les 69 lieux sont tous là, seuls ou dans un groupe
  expect(e.marqueurs.reduce((n, m) => n + m.groupe, 0), contexte).toBe(HOT_ZONES.length);
  verifierEtiquettes(e, contexte);
}

function verifierEtiquettes(e: Etat, contexte: string): void {
  // étiquettes visibles : ≥ 12 px, fond sombre presque opaque, aucune ne recouvre une autre ni une autre cible
  for (const l of e.etiquettes) {
    expect(l.taille, `${contexte} : ${l.texte}`).toBeGreaterThanOrEqual(12);
    const [, rr, vv, bb, aa] = l.fond.match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/) ?? [];
    expect(Math.max(Number(rr), Number(vv), Number(bb)), `${contexte} : fond de ${l.texte}`).toBeLessThanOrEqual(10);
    // fond ≥ 0,8 d'opacité : sur du blanc pur, blanc sur ce fond reste au-dessus de 9:1
    expect(Number(aa ?? 1), `${contexte} : fond de ${l.texte}`).toBeGreaterThanOrEqual(0.8);
  }
  for (let i = 0; i < e.etiquettes.length; i++) {
    for (let j = i + 1; j < e.etiquettes.length; j++) {
      expect(recouvre(e.etiquettes[i].r, e.etiquettes[j].r), `${contexte} : ${e.etiquettes[i].texte} / ${e.etiquettes[j].texte}`).toBe(false);
    }
    const autres = e.cibles.filter((c) => recouvre(c, e.etiquettes[i].r));
    expect(autres, `${contexte} : ${e.etiquettes[i].texte} sur une cible`).toEqual([]);
  }
}

describe.skipIf(!built || !chromium)('carte galactique au téléphone (navigateur, dist) — L236/t1', () => {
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

  for (const [w, h] of [[390, 844], [1440, 900]] as const) {
    it(`${w}×${h} : zoom initial sans marqueurs proches ni étiquettes superposées, carte sans vide, consigne tactile`, async () => {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await page.goto(`${base}/lore/galaxy`);
      await page.locator('.leaflet-galaxy[data-cadree]').waitFor();
      const e = await etat(page);
      if (CAPTURES) await page.locator('.map-wrap').screenshot({ path: `${CAPTURES}/galaxie-${w}.png` });
      verifier(e, `${w} px`);
      // au bureau, des étiquettes lisibles dès le zoom initial (au téléphone, elles viennent au zoom où elles tiennent)
      if (w >= 1440) expect(e.etiquettes.length).toBeGreaterThanOrEqual(10);
      expect(e.marqueurs.some((m) => m.groupe > 1)).toBe(true);
      // carte cadrée sur la largeur, sans bande vide sous l'image (bordure de 1 px et arrondi : ≤ 6 px ; avant, 430 px)
      expect(Math.abs(e.image.w - e.conteneur.w)).toBeLessThanOrEqual(6);
      expect(Math.abs(e.image.h - e.conteneur.h)).toBeLessThanOrEqual(6);
      // consigne valable au toucher
      const lede = await page.locator('.lede').textContent();
      expect(lede).not.toMatch(/survol/i);
      expect(lede).toMatch(/Touchez/);
      expect(await page.locator('.map-help').textContent()).not.toMatch(/survol|clic-glissé/i);
      await page.close();
    }, 60_000);
  }

  it('390 px : toucher un groupe zoome et le sépare ; au clavier, Entrée sur un groupe garde le focus sur la carte', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await page.goto(`${base}/lore/galaxy`);
    await page.locator('.leaflet-galaxy[data-cadree]').waitFor();
    const avant = await etat(page);
    await page.locator('.leaflet-galaxy').scrollIntoViewIfNeeded();
    const groupe = page.locator('.leaflet-marker-icon:has(.lf-groupe)').first();
    const nom = (await groupe.getAttribute('aria-label')) ?? '';
    expect(nom).toMatch(/^\d+ lieux regroupés : .+ Zoomer pour les séparer$/);
    await groupe.tap();
    await page.waitForFunction((n) => document.querySelectorAll('.leaflet-galaxy .leaflet-marker-icon').length !== n || false, avant.marqueurs.length, { timeout: 5000 }).catch(() => undefined);
    await page.waitForTimeout(400);
    const apres = await etat(page);
    expect(apres.marqueurs.some((m) => m.groupe > 1) ? Math.max(...apres.marqueurs.map((m) => m.groupe)) : 1)
      .toBeLessThanOrEqual(Math.max(...avant.marqueurs.map((m) => m.groupe)));
    // après le zoom, la règle des 24 px et des étiquettes tient toujours (seulement les marqueurs dans la carte)
    const dans = (m: { cx: number; cy: number }) => m.cx >= apres.conteneur.x && m.cx <= apres.conteneur.x + apres.conteneur.w && m.cy >= apres.conteneur.y && m.cy <= apres.conteneur.y + apres.conteneur.h;
    const visibles = apres.marqueurs.filter(dans);
    for (let i = 0; i < visibles.length; i++) {
      for (let j = i + 1; j < visibles.length; j++) {
        expect(Math.hypot(visibles[i].cx - visibles[j].cx, visibles[i].cy - visibles[j].cy)).toBeGreaterThanOrEqual(24);
      }
    }
    if (CAPTURES) await page.locator('.map-wrap').screenshot({ path: `${CAPTURES}/galaxie-390-zoom.png` });
    verifierEtiquettes(apres, '390 px après zoom');
    expect(apres.etiquettes.length, 'des étiquettes apparaissent au zoom où elles tiennent').toBeGreaterThan(0);
    const premier = nom.replace(/^\d+ lieux regroupés : /, '').split(', ')[0];
    // le premier lieu du groupe est désormais seul ou dans un groupe plus petit
    const sienne = apres.marqueurs.find((m) => m.nom === premier || (m.groupe > 1 && m.nom.includes(`: ${premier}`)));
    expect(sienne, `${premier} introuvable après le zoom`).toBeDefined();
    expect(sienne!.groupe).toBeLessThan(Number(nom.match(/^\d+/)![0]));

    // clavier : Entrée sur un groupe → zoom, et le focus va au marqueur qui porte son premier lieu
    await page.reload();
    await page.locator('.leaflet-galaxy[data-cadree]').waitFor();
    const g2 = page.locator('.leaflet-marker-icon:has(.lf-groupe)').first();
    await g2.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.classList.contains('leaflet-marker-icon') && !document.activeElement.querySelector('.lf-groupe[data-x]'), undefined, { timeout: 5000 });
    await page.waitForTimeout(400);
    const focus = await page.evaluate(() => ({
      marqueur: !!document.activeElement?.classList.contains('leaflet-marker-icon'),
      dansCarte: !!document.activeElement?.closest('.leaflet-galaxy'),
    }));
    expect(focus).toEqual({ marqueur: true, dansCarte: true });
    await page.close();
  }, 60_000);

  it('un lieu touché : fiche sous la carte au téléphone (la bulle n\'y tiendrait pas), bulle entière dans la carte au bureau', async () => {
    const tel = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await tel.goto(`${base}/lore/galaxy`);
    await tel.locator('.leaflet-galaxy[data-cadree]').waitFor();
    await tel.locator('.leaflet-galaxy').scrollIntoViewIfNeeded();
    const lieu = tel.locator('.leaflet-marker-icon:not(:has(.lf-groupe))').first();
    const nom = await lieu.getAttribute('aria-label');
    await lieu.tap();
    const fiche = tel.locator('.lieu-fiche');
    await fiche.waitFor();
    expect(await fiche.locator('h2').textContent()).toBe(nom);
    expect(await tel.locator('.leaflet-popup').count()).toBe(0);
    const r = (await fiche.boundingBox())!;
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.height).toBeLessThanOrEqual(844);
    if (CAPTURES) await tel.screenshot({ path: `${CAPTURES}/galaxie-390-fiche.png` });
    await fiche.getByRole('button', { name: 'Fermer' }).click();
    await tel.locator('.lieu-fiche').waitFor({ state: 'detached' });
    expect(await tel.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe(nom);
    await tel.close();

    const bureau = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await bureau.goto(`${base}/lore/galaxy`);
    await bureau.locator('.leaflet-galaxy[data-cadree]').waitFor();
    await bureau.locator('.leaflet-marker-icon[aria-label="Holy Terra"], .leaflet-marker-icon:not(:has(.lf-groupe))').first().click();
    const bulle = bureau.locator('.leaflet-popup');
    await bulle.waitFor();
    await bureau.waitForTimeout(500); // déplacement automatique de la carte pour montrer la bulle
    const b = (await bulle.boundingBox())!;
    const c = (await bureau.locator('.leaflet-galaxy').boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(c.y);
    expect(b.y + b.height).toBeLessThanOrEqual(c.y + c.height);
    expect(await bureau.locator('.lieu-fiche').count()).toBe(0);
    await bureau.close();
  }, 60_000);
});
