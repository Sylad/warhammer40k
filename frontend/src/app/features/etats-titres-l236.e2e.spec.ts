// @vitest-environment node
// L236/t7 (C7, C8, C11 de la revue UX docs/ux/revue-L236.md) — navigateur réel, application construite (dist), un cas
// par critère du lot, sur ce que voit l'utilisateur.
// Données : backend/seed (le contenu servi en production), par src/testing/dist-server.ts ; le nombre de pièces
// attendu est lu dans backend/seed/equipment.json, les adresses dans src/testing/routes-l236.ts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright-core';
import { distState, startDistServer } from '../../testing/dist-server';
import { ouvrirPage } from '../../testing/page-reglee';
import { ROUTES_L236 } from '../../testing/routes-l236';

const { built, stale } = distState([
  'src/app/features/lore-equipment/lore-equipment.component.ts',
  'src/app/features/lore-equipment/lore-equipment.component.scss',
  'src/app/features/lore-emperor/lore-emperor.component.ts',
  'src/app/features/lore-galaxy/lore-galaxy.component.ts',
  'src/app/features/lore-chaos-gods/lore-chaos-gods.component.ts',
  'src/app/features/lore-ships/lore-ships.component.ts',
  'src/app/features/lore-saints/lore-saints.component.ts',
  'src/app/features/lore-titans/lore-titans.component.ts',
  'src/app/features/primarch-detail/primarch-detail.component.ts',
  'src/app/features/timeline-event-detail/timeline-event-detail.component.ts',
  'src/app/core/utils/focus-au-plus-pres.ts',
  'src/app/features/series/series.component.ts',
  'src/app/features/videos/videos.component.ts',
  'src/app/features/gallery/gallery.component.ts',
]);
let chromium: typeof import('playwright-core').chromium | null = null;
try {
  chromium = (await import('playwright-core')).chromium;
} catch {
  chromium = null;
}

const TAILLES = [[390, 844], [1440, 900]] as const;
const PIECES = (JSON.parse(readFileSync(join(__dirname, '../../../../backend/seed/equipment.json'), 'utf8')) as unknown[]).length;
/** Une adresse et ce qui prouve que ses données sont à l'écran (les cartes portent des titres). */
const TITRES = [
  ['/romans', '.card-title'], ['/videos', '.channel-card'], ['/gallery', '.art-card'],
  ['/lore/galaxy', '.legend .seg-card'], ['/lore/equipment', '.card-toggle'],
] as const;

describe.skipIf(!built || !chromium)('États vides, titres et libellés de retour (navigateur, dist) — L236/t7', () => {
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

  async function nouvellePage(width: number, height: number): Promise<Page> {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height });
    return page;
  }

  it('application construite à jour (sinon : ng build)', () => {
    expect(stale).toBe(false);
  });

  it('critère 1 — /lore/equipment sans résultat : message annoncé, « Effacer les filtres » rend toutes les cartes et garde le focus', async () => {
    // 720 × 450 : 1440 × 900 zoomé à 200 %, filtres non collants (L236/t8) ; 720 × 500 : la fenêtre la plus basse où ils collent
    for (const [largeur, hauteur] of [...TAILLES, [720, 450], [720, 500]] as const) {
      const page = await nouvellePage(largeur, hauteur);
      await ouvrirPage(page, base + '/lore/equipment', '.card-toggle');
      const cartes = page.locator('main .card-toggle');
      const statut = page.locator('main [role="status"]');
      const effacer = page.getByRole('button', { name: 'Effacer les filtres' });
      expect(await cartes.count()).toBe(PIECES);
      // la région existe AVANT le message, vide : c'est son changement de contenu qui est annoncé (WCAG 4.1.3)
      expect(await statut.count(), `région de statut à ${largeur} px`).toBe(1);
      expect((await statut.innerText()).trim()).toBe('');
      const region = await statut.elementHandle();

      const message = () => region!.evaluate((e) => e.isConnected && e.querySelector('p')?.textContent?.trim());
      // sans recherche : aucune arme de mêlée de l'Adeptus Mechanicus dans le seed
      await page.getByRole('button', { name: /Armes de mêlée ·/ }).click();
      await page.getByLabel('Filtrer par faction').selectOption('adeptus-mechanicus');
      await effacer.waitFor();
      expect(await message()).toBe('Aucune pièce ne correspond au filtre Armes de mêlée et à la faction Adeptus Mechanicus.');

      await page.getByRole('button', { name: /^⛨?\s*Armures/ }).click();
      await page.getByLabel('Filtrer par faction').selectOption('space-marines');
      await page.getByLabel('Rechercher dans l\'arsenal').fill('zzzz');
      // l'état vide est déjà à l'écran (cas précédent) : attendre le nouveau message, pas le bouton
      await expect.poll(message, { timeout: 5000 })
        .toBe('Aucune pièce ne correspond à la recherche «\u202fzzzz\u202f», au filtre Armures et à la faction Space Marines.');
      expect(await cartes.count()).toBe(0);

      // départ le plus bas possible : la première carte revient au plus près des filtres collants
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await effacer.focus();
      await page.keyboard.press('Enter');
      await effacer.waitFor({ state: 'detached' });
      await page.waitForFunction(() => document.activeElement !== document.body, null, { timeout: 3000 }).catch(() => {});
      expect(await cartes.count()).toBe(PIECES);
      expect((await statut.innerText()).trim()).toBe('');
      expect(await page.getByLabel('Rechercher dans l\'arsenal').inputValue()).toBe('');
      expect(await page.getByLabel('Filtrer par faction').inputValue()).toBe('all');
      expect(await page.getByRole('button', { name: /^Tous ·/ }).getAttribute('aria-pressed')).toBe('true');
      const focus = await page.evaluate(() => {
        const a = document.activeElement as HTMLElement;
        const r = a.getBoundingClientRect();
        const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { premiere: a === document.querySelector('main .card-toggle'), visible: !!dessus && a.contains(dessus), balise: a.tagName };
      });
      expect(focus, `focus à ${largeur} px`).toEqual({ premiere: true, visible: true, balise: 'BUTTON' });

      // en panne, la liste vide n'est pas un « sans résultat » : l'alerte seule, même avec une recherche
      await page.route('**/api/lore/equipment', (r) => r.fulfill({ status: 500, body: '{}' }));
      await ouvrirPage(page, base + '/lore/equipment', 'main [role="alert"]');
      await page.getByLabel('Rechercher dans l\'arsenal').fill('zzzz');
      expect((await statut.innerText()).trim()).toBe('');
      await page.close();
    }
  }, 60_000);

  it('critère 2 — aucun niveau de titre sauté sur les cinq pages, à 390 et 1440 px', async () => {
    for (const [largeur, hauteur] of TAILLES) {
      const page = await nouvellePage(largeur, hauteur);
      for (const [route, pret] of TITRES) {
        await ouvrirPage(page, base + route, pret);
        const titres = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')]
          .filter((h) => h.checkVisibility({ visibilityProperty: true }))
          .map((h) => ({ niveau: Number(h.tagName[1]), texte: (h.textContent ?? '').trim() })));
        const ou = `${route} à ${largeur} px`;
        expect(titres.filter((t) => t.niveau === 1).length, `h1 de ${ou}`).toBe(1);
        expect(titres.length, `titres de ${ou}`).toBeGreaterThan(2);
        const sauts = titres.filter((t, i) => t.niveau > (titres[i - 1]?.niveau ?? 0) + 1).map((t) => `h${t.niveau} « ${t.texte} »`);
        expect(sauts, `niveaux sautés sur ${ou}`).toEqual([]);
      }
      await page.close();
    }
  }, 60_000);

  it('critère 3 — /lore/emperor, API en panne : un h1 « Empereur indisponible » ; API revenue : le vrai titre seul', async () => {
    const page = await nouvellePage(390, 844);
    await page.route('**/api/lore/emperor', (r) => r.fulfill({ status: 500, body: '{}' }));
    await ouvrirPage(page, base + '/lore/emperor', 'main [role="alert"]');
    expect(await page.getByRole('heading', { level: 1 }).allInnerTexts().then((t) => t.map((x) => x.toLowerCase()))).toEqual(['empereur indisponible']);
    await page.unroute('**/api/lore/emperor');
    await page.getByRole('button', { name: 'Réessayer' }).click();
    await page.getByRole('heading', { level: 1, name: "L'Empereur de l'Humanité" }).waitFor();
    expect(await page.locator('h1').count()).toBe(1);
    await page.close();
  });

  it('critère 4 — une même destination porte un même libellé de retour sur tout le lore', async () => {
    const page = await nouvellePage(1440, 900);
    const parDestination = new Map<string, Set<string>>();
    for (const route of ROUTES_L236.filter((r) => r.startsWith('/lore/'))) {
      await ouvrirPage(page, base + route, 'main h1');
      const retours = await page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')]
        .map((a) => ({ vers: a.getAttribute('href')!, texte: a.innerText.replace(/[←→]/g, '').replace(/\s+/g, ' ').trim().toUpperCase() }))
        .filter((a) => a.texte.startsWith('RETOUR')));
      expect(retours.length, `lien de retour de ${route}`).toBeGreaterThan(0);
      for (const { vers, texte } of retours) parDestination.set(vers, (parDestination.get(vers) ?? new Set()).add(texte));
    }
    const libelles = Object.fromEntries([...parDestination].map(([vers, t]) => [vers, [...t]]));
    expect(libelles).toEqual({
      '/lore': ['RETOUR AUX ARCHIVES LORE'],
      '/lore/primarchs': ['RETOUR AUX PRIMARQUES'],
      '/lore/equipment': ["RETOUR À L'ARSENAL"],
      '/lore/timeline': ['RETOUR À LA CHRONOLOGIE'],
      '/lore/ships': ['RETOUR AUX VAISSEAUX'],
      '/lore/titans': ['RETOUR AUX DIEUX-MACHINES'],
      '/lore/saints': ['RETOUR AUX SAINTS'],
    });
  }, 60_000);
});
