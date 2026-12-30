// @vitest-environment node
// L236/t8 (C9, C10 de la revue UX docs/ux/revue-L236.md) — navigateur réel, application construite (dist), un cas par
// critère du lot, sur ce que voit l'utilisateur.
// Données : backend/seed (le contenu servi en production), par src/testing/dist-server.ts ; le nombre de pièces attendu
// est lu dans backend/seed/equipment.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../testing/dist-server';
import { ouvrirPage } from '../../testing/page-reglee';

const { built, stale } = distState([
  'src/app/features/lore-equipment/lore-equipment.component.ts',
  'src/app/features/lore-equipment/lore-equipment.component.scss',
  'src/app/features/series/series.component.ts',
  'src/app/features/series/series.component.scss',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const PIECES = (JSON.parse(readFileSync(join(__dirname, '../../../../backend/seed/equipment.json'), 'utf8')) as unknown[]).length;

/** L'élément qui porte le focus : son nom, et ce qui le couvre (9 points de sa boîte, 1 px en retrait) ; null hors de la page. */
function focusCouvert() {
  const a = document.activeElement as HTMLElement | null;
  if (!a || !a.closest('main')) return null;
  const r = a.getBoundingClientRect();
  const visible = [r.left + 1, (r.left + r.right) / 2, r.right - 1].every((x) =>
    [r.top + 1, (r.top + r.bottom) / 2, r.bottom - 1].every((y) => {
      const dessus = document.elementFromPoint(x, y);
      // un parent : coin arrondi ou ligne d'un lien coupé ; une barre collante n'est jamais un parent des cartes
      return !!dessus && (a.contains(dessus) || dessus.contains(a));
    }));
  return { nom: `${a.tagName.toLowerCase()}.${a.className} « ${(a.getAttribute('aria-label') ?? a.textContent ?? '').trim().slice(0, 40)} »`, haut: Math.round(r.top), visible };
}

describe.skipIf(!built || !chromium)('Focus des Romans, filtres de l\'Armement en paysage (navigateur, dist) — L236/t8', () => {
  let server: Server;
  let browser: Browser;
  let base: string;
  beforeAll(async () => {
    expect(stale, 'application construite à jour (sinon : ng build)').toBe(false);
    ({ base, server } = await startDistServer());
    browser = await chromium!.launch();
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  async function nouvellePage(width: number, height: number): Promise<Page> {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    return page;
  }

  it('critère 1 — /romans : la recherche atteinte au clavier porte l\'anneau du site, un seul cadre, à 390 et 1440 px', async () => {
    for (const [largeur, hauteur] of [[390, 844], [1440, 900]] as const) {
      const page = await nouvellePage(largeur, hauteur);
      await ouvrirPage(page, base + '/romans', '.card-title');
      const cadres = () => page.evaluate(() => ['.search-bar', '.search-bar input'].map((s) => {
        const c = getComputedStyle(document.querySelector(s)!);
        return { anneau: c.outlineStyle === 'none' ? 'aucun' : `${c.outlineWidth} ${c.outlineStyle} ${c.outlineColor} ${c.outlineOffset}`, ombre: c.boxShadow, bordure: `${c.borderTopWidth} ${c.borderTopColor}` };
      }));
      const auClavier = async (selecteur: string) => {
        for (let i = 0; i < 60; i++) {
          await page.keyboard.press('Tab');
          if (await page.evaluate((s) => !!document.activeElement?.matches(s), selecteur)) return;
        }
        throw new Error(`${selecteur} jamais atteint au clavier à ${largeur} px`);
      };
      const repos = await cadres();
      expect(repos.map((c) => c.anneau), `au repos, ${largeur} px`).toEqual(['aucun', 'aucun']);
      await auClavier('.search-bar input');
      await page.waitForTimeout(400); // valeur finale, même si une transition revenait sur le cadre
      const [barre, champ] = await cadres();
      expect(barre.anneau, `anneau à ${largeur} px`).toBe('2px solid rgb(240, 210, 118) 2px');
      // un seul cadre s'ajoute : ni anneau sur le champ, ni halo, ni bordure qui change
      expect(champ).toEqual(repos[1]);
      expect({ ombre: barre.ombre, bordure: barre.bordure }).toEqual({ ombre: 'none', bordure: repos[0].bordure });
      // l'anneau (4 px autour) n'est coupé ni par le bandeau (overflow: hidden) ni par la fenêtre
      const marges = await page.evaluate(() => {
        const b = document.querySelector('.search-bar')!.getBoundingClientRect();
        const h = document.querySelector('.hero')!.getBoundingClientRect();
        return [b.left - Math.max(h.left, 0), Math.min(h.right, innerWidth) - b.right, b.top - Math.max(h.top, 70), Math.min(h.bottom, innerHeight) - b.bottom];
      });
      expect(Math.min(...marges), `place autour de la recherche à ${largeur} px`).toBeGreaterThanOrEqual(4);
      // « le reste du site » : le même anneau que la liste de tri de cette page
      await auClavier('.select-wrap select');
      expect(await page.evaluate(() => { const c = getComputedStyle(document.activeElement!); return `${c.outlineWidth} ${c.outlineStyle} ${c.outlineColor} ${c.outlineOffset}`; })).toBe(barre.anneau);
      expect((await cadres())[0].anneau).toBe('aucun');
      await page.close();
    }
  }, 60_000);

  it('critère 2 — /lore/equipment : filtres non collants sous 500 px de haut (≥ 300 px pour les cartes à 844 × 390), collés sous la barre dès 500 px', async () => {
    for (const [largeur, hauteur, collants] of [[844, 390, false], [844, 499, false], [844, 500, true], [1440, 900, true]] as const) {
      const page = await nouvellePage(largeur, hauteur);
      await ouvrirPage(page, base + '/lore/equipment', '.card-toggle');
      const m = await page.evaluate(() => {
        window.scrollTo(0, 1500);
        const filtres = document.querySelector('.filters')!.getBoundingClientRect();
        // première ligne de la fenêtre qui montre la grille, au milieu de l'écran
        let y = 0;
        while (y < innerHeight && !document.elementFromPoint(innerWidth / 2, y)?.closest('.grid')) y++;
        return { defile: window.scrollY, haut: Math.round(filtres.top), bas: Math.round(filtres.bottom), cartes: innerHeight - y };
      });
      const ou = `${largeur} × ${hauteur}`;
      expect(m.defile, ou).toBe(1500);
      if (collants) {
        expect(m.haut, `filtres collés sous la barre à ${ou}`).toBe(70);
      } else {
        expect(m.bas, `filtres partis avec la page à ${ou}`).toBeLessThan(0);
        expect(m.cartes, `hauteur laissée aux cartes à ${ou}`).toBeGreaterThanOrEqual(300);
      }
      await page.close();
    }
  }, 60_000);

  it('critère 3 — Tab jusqu\'au bout puis Maj+Tab jusqu\'en haut : le focus n\'est jamais sous une barre collante, sur les deux pages', async () => {
    for (const [route, pret, minimum] of [['/lore/equipment', '.card-toggle', PIECES], ['/romans', '.card-title', 20]] as const) {
      for (const [largeur, hauteur] of [[390, 844], [844, 390], [844, 500], [1440, 900]] as const) {
        const page = await nouvellePage(largeur, hauteur);
        await ouvrirPage(page, base + route, pret);
        const ou = `${route} à ${largeur} × ${hauteur}`;
        const couverts: string[] = [];
        for (const touche of ['Tab', 'Shift+Tab']) {
          let vus = 0;
          for (let i = 0; i < 400; i++) {
            await page.keyboard.press(touche);
            const f = await page.evaluate(focusCouvert);
            if (!f) { if (vus) break; continue; }
            vus++;
            if (!f.visible) couverts.push(`${touche} : ${f.nom}, haut à ${f.haut} px`);
          }
          expect(vus, `${touche}, éléments parcourus sur ${ou}`).toBeGreaterThanOrEqual(minimum);
        }
        expect(couverts, `focus couvert sur ${ou}`).toEqual([]);
        await page.close();
      }
    }
  }, 120_000);
});
