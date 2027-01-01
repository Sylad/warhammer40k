// Second clic sur un filtre à bouton déjà actif, mesuré sur chaque écran de la section « Galerie, Vidéos, Romans » de
// CLAUDE.md, puis comparé à la ligne qui le dit là : un écran qui change sans elle, ou elle sans lui, fait échouer ce test.
// Limite : une phrase contraire ajoutée ailleurs, en d'autres mots, n'est pas vue. Que la page ne défile pas au second
// clic sur une puce des Vidéos est gardé par filtres-defilement-l239.e2e.spec.ts.
// Données : le vrai contenu servi par l'API (`backend/seed/` : artworks, artwork-collections, videos, series).
import { setupTestBed } from '../../testing/angular-testbed';
import { fakeWarhammerService } from '../../testing/fake-warhammer-service';
import { renderGallery } from '../../testing/gallery-testbed';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { WarhammerService } from '../core/services/warhammer.service';
import { SeriesComponent } from './series/series.component';
import { VideosComponent } from './videos/videos.component';

const RACINE = resolve(__dirname, '../../../..');
const lire = (f: string) => readFileSync(resolve(RACINE, f), 'utf8');
const seed = <T>(f: string): T => JSON.parse(lire(`backend/seed/${f}`)) as T;

type Rendu = ComponentFixture<unknown>;

async function galerie(): Promise<Rendu> {
  const oeuvres = seed<{ collectionId?: string; artist: string }[]>('artworks.json');
  // Comme le serveur (`artworks.service.ts`) : artistes et effectifs des collections se déduisent des œuvres.
  const artistes = [...new Set(oeuvres.map((o) => o.artist))]
    .map((name) => ({ id: name, name, artworkCount: oeuvres.filter((o) => o.artist === name).length }));
  const collections = seed<{ id: string }[]>('artwork-collections.json')
    .map((c) => ({ ...c, count: oeuvres.filter((o) => o.collectionId === c.id).length }));
  return renderGallery({ artworks$: of(oeuvres), artworkCollections$: of(collections), artworkArtists$: of(artistes) });
}

async function page(composant: typeof VideosComponent | typeof SeriesComponent, flux: Record<string, unknown>): Promise<Rendu> {
  await setupTestBed([composant], [provideRouter([]), { provide: WarhammerService, useValue: fakeWarhammerService(flux) }]);
  return TestBed.createComponent<unknown>(composant);
}
const videos = () => page(VideosComponent, { videos$: of(seed('videos.json')) });
const romans = () => page(SeriesComponent, { series$: of(seed('series.json')) });

const maj = async (f: Rendu) => { f.detectChanges(); await f.whenStable(); f.detectChanges(); };

/** Issue du second clic pour chaque bouton de `boutons` : état du bouton ET liste affichée (`cartes`). */
async function secondClic(rendre: () => Promise<Rendu>, boutons: string, cartes: string): Promise<string> {
  const f = await rendre();
  await maj(f);
  const el = f.nativeElement as HTMLElement;
  const tous = () => Array.from(el.querySelectorAll<HTMLButtonElement>(boutons));
  const liste = () => Array.from(el.querySelectorAll(cartes), (c) => c.textContent).join('\n');
  const actif = (b: HTMLElement) => (b.getAttribute('aria-pressed') ?? b.getAttribute('aria-checked')) === 'true';
  const issues: string[] = [];
  let listeFiltree = false;
  for (let i = 0; i < tous().length; i++) {
    const avant = liste();
    const nom = tous()[i].textContent!.trim();
    const bouton = () => tous().find((b) => b.textContent!.replace('✕', '').trim() === nom.replace('✕', '').trim())!;
    bouton().click();
    await maj(f);
    expect(actif(bouton()), `${nom} : actif au premier clic`).toBe(true);
    const filtree = liste();
    listeFiltree ||= filtree !== avant;
    bouton().click();
    await maj(f);
    expect(liste(), `${nom} : liste après le second clic`).toBe(actif(bouton()) ? filtree : avant);
    issues.push(actif(bouton()) ? 'gardé' : 'retiré');
  }
  expect(listeFiltree, `${boutons} : au moins un filtre change la liste`).toBe(true);
  expect(new Set(issues).size, `${boutons} : même issue pour tous (${issues.join(', ')})`).toBe(1);
  return issues[0];
}

afterEach(() => TestBed.resetTestingModule());

describe('second clic sur un filtre actif : les écrans et la règle de CLAUDE.md', () => {
  it('CLAUDE.md dit ce que chaque écran fait', async () => {
    const mesures = {
      'catégorie de la Galerie': await secondClic(galerie, '.category-card', '.art-card'),
      'artiste de la Galerie': await secondClic(galerie, '.artist-row', '.art-card'),
      'collection de la Galerie': await secondClic(galerie, '.col-row', '.art-card'),
      'lettre des Romans': await secondClic(romans, '.letter:not([disabled])', '.serie-card'),
      'puce des Vidéos': await secondClic(videos, '.filters .filter', '[data-testid="liste-videos"] .card-link'),
      'onglet des Romans': await secondClic(romans, '.tabs .tab', '.serie-card'),
    };
    const noms = (issue: string) => Object.entries(mesures).filter(([, i]) => i === issue).map(([nom]) => nom).join(', ');
    const regle = `- Second clic sur un filtre actif : retiré (${noms('retiré')}) ou gardé (${noms('gardé')}). Une puce des Vidéos déjà active ne fait rien.`;
    const guide = lire('CLAUDE.md');
    expect(guide.includes('Une puce déjà active ne fait rien'), 'CLAUDE.md étend la règle des Vidéos à toutes les puces').toBe(false);
    expect(guide.split('\n').includes(regle), `CLAUDE.md porte la ligne « ${regle} »`).toBe(true);
  });

  it('la page du guide ne donne pas non plus la règle des Vidéos pour toutes les puces', () => {
    const detail = lire('docs/guide/galerie-videos-romans.md');
    expect(detail.includes('une puce déjà active ne fait rien'), 'règle sans son écran').toBe(false);
    expect(detail.includes('une puce des Vidéos déjà active ne fait rien (`choisirFiltre`)'), 'règle des Vidéos').toBe(true);
  });
});
