// L147 — Galerie, rejouée sur le vrai seed (`backend/seed/artworks.json`, 34 œuvres vérifiées par L146) :
// sur chaque carte et dans la visionneuse, l'image, le titre, l'artiste et le lien « Source ↗ » viennent de la
// même entrée du seed ; la légende de la visionneuse mène à la page du fichier (`sourceFichier`) ; aucune
// recherche wiki pour une œuvre du seed ; aucun nombre de likes ; aucun « Œuvre #N » pour les images perso.
import { setupTestBed, polyfillDialog } from '../../../testing/angular-testbed';
import { fakeWarhammerService } from '../../../testing/fake-warhammer-service';
import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { WarhammerService } from '../../core/services/warhammer.service';
import { GalleryComponent, titreDepuisFichier } from './gallery.component';

type Oeuvre = { id: string; title: string; artist: string; image: string; source?: string; sourceFichier?: string; wikiQuery?: string };
const seedDir = path.resolve(__dirname, '../../../../../backend/seed');
const OEUVRES = JSON.parse(fs.readFileSync(path.join(seedDir, 'artworks.json'), 'utf-8')) as Oeuvre[];
const PERSO = ['ultramarines_heresy-01.jpg', '3fa9c2b1.png', 'IMG_2041.jpg', 'titre.jpg'];

async function rendre(demandesWiki: string[] = []): Promise<ComponentFixture<GalleryComponent>> {
  polyfillDialog();
  await setupTestBed([GalleryComponent], [
    provideRouter([]),
    {
      provide: WarhammerService,
      useValue: fakeWarhammerService({
        artworks$: of(OEUVRES),
        images$: of(PERSO),
        getImageMeta: () => of({ 'titre.jpg': { categories: ['Imperium'], title: 'Ma bannière' } }),
        getWikiImage: (q: string) => { demandesWiki.push(q); return of({ imageUrl: null, pageTitle: null, pageUrl: null }); },
        imageUrl: (f: string) => `/api/images/file/${f}`,
        getSuggestedCategories: () => of({ factions: [], subfactions: [], primarchs: [], characters: [], custom: [] }),
      }),
    },
    { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})), paramMap: of(convertToParamMap({})), snapshot: { fragment: null, queryParamMap: convertToParamMap({}) } } },
  ]);
  const f = TestBed.createComponent(GalleryComponent);
  document.body.appendChild(f.nativeElement);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  return f;
}

/** Toutes les cartes affichées, page après page. */
function toutesLesCartes(f: ComponentFixture<GalleryComponent>): HTMLElement[] {
  const el = f.nativeElement as HTMLElement;
  const cartes: HTMLElement[] = [];
  for (let p = 1; p <= f.componentInstance.totalPages(); p++) {
    f.componentInstance.goToPage(p);
    f.detectChanges();
    cartes.push(...Array.from(el.querySelectorAll<HTMLElement>('.art-card')).map((c) => c.cloneNode(true) as HTMLElement));
  }
  return cartes;
}

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  document.body.style.overflow = '';
});

describe('Galerie — œuvres du seed : image, titre, artiste et source de la même entrée (L147)', () => {
  it('le seed compte 34 œuvres, chacune avec image, titre, artiste, source et page du fichier', () => {
    expect(OEUVRES).toHaveLength(34);
    for (const o of OEUVRES) {
      expect(o.image, o.id).toMatch(/^https:\/\/static\.wikia\.nocookie\.net\//);
      expect(o.title && o.artist && o.source && o.sourceFichier, o.id).toBeTruthy();
      expect(o, o.id).not.toHaveProperty('likes');
    }
  });

  it('chaque carte : image, titre et artiste de son entrée du seed ; aucun like', async () => {
    const f = await rendre();
    const cartes = toutesLesCartes(f);
    for (const o of OEUVRES) {
      const c = cartes.find((x) => x.querySelector('.art-open')!.getAttribute('data-art-id') === o.id);
      expect(c, o.id).toBeDefined();
      expect(c!.querySelector('.art-open')!.textContent!.trim(), o.id).toBe(o.title);
      expect(c!.querySelector('.art-artist')!.textContent!.trim(), o.id).toBe(o.artist);
      expect(c!.getAttribute('style'), o.id).toContain(`url('${o.image}')`);
      expect(c!.querySelector('[data-testid="source-image"]')!.textContent!.trim(), o.id).toBe('Image : Warhammer 40k Wiki');
    }
    for (const c of cartes) expect(c.textContent).not.toMatch(/♥|❤|j[’']aime|likes?\b/i);
  });

  it('chaque visionneuse : image, titre, artiste, lien « Source ↗ » (source) et page du fichier (sourceFichier) de la même entrée', async () => {
    const f = await rendre();
    const g = f.componentInstance;
    for (const o of OEUVRES) {
      const art = g.artworks().find((a) => a.id === o.id)!;
      g.openViewer(art, 0);
      f.detectChanges();
      const d = document.querySelector<HTMLDialogElement>('dialog.modal')!;
      expect(d.querySelector('#viewer-titre')!.textContent!.trim(), o.id).toBe(o.title);
      expect(d.querySelector('[data-testid="viewer-artiste"]')!.textContent!.trim(), o.id).toBe(o.artist);
      expect(d.querySelector('.viewer-img')!.getAttribute('style'), o.id).toContain(o.image);
      expect(d.querySelector('[data-testid="viewer-source"]')!.getAttribute('href'), o.id).toBe(o.source);
      expect(d.querySelector('[data-testid="credit-legende"] a')!.getAttribute('href'), o.id).toBe(o.sourceFichier);
      expect(d.textContent, o.id).not.toMatch(/♥|catalogue/i);
      g.closeViewer();
      f.detectChanges();
    }
  });

  it('aucune recherche wiki pour une œuvre du seed (ni par son wikiQuery, ni par son titre)', async () => {
    const demandes: string[] = [];
    const f = await rendre(demandes);
    toutesLesCartes(f);
    for (const o of OEUVRES) {
      if (o.wikiQuery) expect(demandes, o.id).not.toContain(o.wikiQuery);
      expect(demandes.some((q) => q.includes(o.title)), o.id).toBe(false);
    }
  });

  it('tri : plus de « Populaires » ; ordre du catalogue, titre ou artiste', async () => {
    const f = await rendre();
    const options = Array.from(document.querySelectorAll<HTMLOptionElement>('[data-testid="filtre-tri"] option')).map((o) => o.textContent!.trim());
    expect(options).toEqual(['Ordre du catalogue', 'Titre (A — Z)', 'Artiste (A — Z)']);
    f.componentInstance.onSortChange('artiste');
    const artistes = f.componentInstance.filteredArtworks().map((a) => a.artist);
    expect(artistes).toEqual([...artistes].sort((a, b) => a.localeCompare(b, 'fr')));
  });

  it('images perso : titre saisi, sinon nom du fichier lisible — jamais « Œuvre #N »', async () => {
    const f = await rendre();
    const titres = f.componentInstance.artworks().filter((a) => a.isLocal).map((a) => a.title);
    expect(titres).toEqual(['Ultramarines heresy 01', 'Image sans titre (3fa9c2b1.png)', 'IMG 2041', 'Ma bannière']);
    const textes = toutesLesCartes(f).map((c) => c.textContent!);
    expect(textes.some((t) => /Œuvre #\d/.test(t))).toBe(false);
  });

  it('« Catégoriser » d\'une image perso : titre pré-rempli depuis imageMeta, jamais depuis le nom de fichier', async () => {
    const f = await rendre();
    const g = f.componentInstance;
    const ouvrir = (fichier: string) => {
      const art = g.artworks().find((a) => a.isLocal && a.image === fichier)!;
      expect(art, fichier).toBeDefined();
      g.openViewer(art, 0);
      g.openCategorize();
      f.detectChanges();
      return art;
    };
    const sansTitre = ouvrir('ultramarines_heresy-01.jpg');
    expect(sansTitre.title).toBe('Ultramarines heresy 01');
    expect(g.catTitle()).toBe('');
    g.closeCategorize(); g.closeViewer(); f.detectChanges();
    ouvrir('titre.jpg');
    expect(g.catTitle()).toBe('Ma bannière');
  });
});

describe('titreDepuisFichier (L147)', () => {
  it.each([
    ['space_marine-01.jpg', 'Space marine 01'],
    ['Kh%C3%A2rn%20berserker.webp', 'Khârn berserker'],
    ['deadbeef1234.jpg', 'Deadbeef1234'], // 12 caractères hex : trop court pour une empreinte
    ['deadbeefcafe0123babe.png', 'Image sans titre (deadbeefcafe0123babe.png)'], // 20 caractères hex : empreinte
    ['decade.jpg', 'Decade'],
    ['facade_cafe.jpg', 'Facade cafe'],
    ['bad-face.png', 'Bad face'],
    ['20240101_1200.png', 'Image sans titre (20240101_1200.png)'],
    ['dossier/la.chute.de.cadia.jpeg', 'La chute de cadia'],
  ])('%s → %s', (fichier, titre) => {
    expect(titreDepuisFichier(fichier)).toBe(titre);
  });
});
