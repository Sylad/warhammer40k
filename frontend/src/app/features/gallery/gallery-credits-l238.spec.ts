// L238 r1 — Galerie : la carte dit la source réelle de l'image, la visionneuse affiche le crédit réel en
// légende ; l'aperçu Reddit crédite l'auteur et le post connus.
// L147 : une œuvre du catalogue montre son image vérifiée du seed (`image`, L146), plus une image cherchée sur le
// wiki d'après le titre : l'artiste est donc celui de l'image (plus de « Catalogue : » ni d'écart à dire), et
// l'état « recherche / panne du wiki / Réessayer » de la visionneuse n'a plus de sujet.
import { setupTestBed, polyfillDialog } from '../../../testing/angular-testbed';
import { fakeWarhammerService } from '../../../testing/fake-warhammer-service';
import { afterEach, describe, expect, it } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, type Observable } from 'rxjs';
import { WarhammerService } from '../../core/services/warhammer.service';
import { GalleryComponent } from './gallery.component';
import { creditDeclare, creditImage } from '../../core/credits/credit-image';

const WIKI = 'https://static.wikia.nocookie.net/warhammer40k/images/3/36/Ultramarines_Art.jpg/revision/latest';
const ARTWORKS = [
  { id: 'aw-1', title: 'Ultramarines', artist: 'John Stone', image: WIKI, category: 'Space Marines', wikiQuery: 'Ultramarines',
    source: 'https://warhammer40k.fandom.com/wiki/Ultramarines', sourceFichier: 'https://warhammer40k.fandom.com/wiki/File:Ultramarines_Art.jpg' },
  { id: 'aw-2', title: 'Nécron', artist: 'Games Workshop', image: 'https://static.wikia.nocookie.net/warhammer40k/images/a/ab/Necron.png/revision/latest', category: 'Xénos', wikiQuery: 'Introuvable' },
];
const POST = { id: 'p', title: 'Mon Ultra', imageUrl: 'https://i.redd.it/abc.jpg', permalink: 'https://reddit.com/r/Warhammer40k/comments/p/x/', author: 'peintre', upvotes: 3, thumbnail: null, postedAt: 0 };

type Wiki = { imageUrl: string | null; pageTitle: null; pageUrl: null; erreur?: boolean };
const wikiParDefaut = (q: string): Observable<Wiki> => of({ imageUrl: q === 'Ultramarines' ? WIKI : null, pageTitle: null, pageUrl: null });

async function render(getWikiImage: (q: string) => Observable<Wiki> = wikiParDefaut): Promise<ComponentFixture<GalleryComponent>> {
  polyfillDialog();
  await setupTestBed([GalleryComponent], [
    provideRouter([]),
    {
      provide: WarhammerService,
      useValue: fakeWarhammerService({
        artworks$: of(ARTWORKS),
        images$: of(['perso.jpg', 'sans.jpg']),
        getImageMeta: () => of({ 'perso.jpg': { categories: ['Imperium'], artist: 'Moi-même' } }),
        getWikiImage,
        searchReddit: () => of([POST]),
        imageUrl: (f: string) => `/api/images/file/${f}`,
        getSuggestedCategories: () => of({ factions: [], subfactions: [], primarchs: [], characters: [], custom: [] }),
      }),
    },
    { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})), paramMap: of(convertToParamMap({})), snapshot: { fragment: null, queryParamMap: convertToParamMap({}) } } },
  ]);
  const f = TestBed.createComponent(GalleryComponent);
  document.body.appendChild(f.nativeElement);
  f.detectChanges();
  f.detectChanges();
  return f;
}

const cartes = (f: ComponentFixture<GalleryComponent>) =>
  Array.from((f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.art-card'));
const carteDe = (f: ComponentFixture<GalleryComponent>, titre: string) =>
  cartes(f).find((c) => c.querySelector('.art-open')!.textContent!.trim() === titre)!;
const ouvrir = (f: ComponentFixture<GalleryComponent>, titre: string) => {
  carteDe(f, titre).querySelector<HTMLButtonElement>('.art-open')!.click();
  f.detectChanges();
  return document.querySelector<HTMLDialogElement>('dialog.modal')!;
};

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  document.body.style.overflow = '';
});

describe('galerie — crédit réel de l’image affichée (L238 r1, L147)', () => {
  it('carte du catalogue : l’artiste de l’œuvre tel quel, la source de l’image dite dessous', async () => {
    const f = await render();
    const c = carteDe(f, 'Ultramarines');
    expect(c.querySelector('.art-artist')!.textContent!.trim()).toBe('John Stone');
    expect(c.querySelector('[data-testid="source-image"]')!.textContent!.trim()).toBe('Image : Warhammer 40k Wiki');
    expect(c.getAttribute('style')).toContain(WIKI);
  });

  it('aucune recherche wiki pour une œuvre du catalogue (ni par son wikiQuery, ni par son titre)', async () => {
    const demandes: string[] = [];
    await render((q) => { demandes.push(q); return wikiParDefaut(q); });
    for (const a of ARTWORKS) {
      expect(demandes).not.toContain(a.wikiQuery);
      expect(demandes.some((q) => q.includes(a.title))).toBe(false);
    }
  });

  it('visionneuse (catalogue) : artiste, crédit de l’image vérifiée, lien vers la page du fichier (sourceFichier) et Source ↗', async () => {
    const f = await render();
    const d = ouvrir(f, 'Ultramarines');
    expect(d.querySelector('[data-testid="viewer-artiste"]')!.textContent!.trim()).toBe('John Stone');
    expect(d.textContent).not.toContain('catalogue');
    expect(d.querySelector('[data-testid="viewer-ecart"]')).toBeNull();
    expect(d.querySelector<HTMLElement>('.viewer-img')!.getAttribute('style')).toContain(WIKI);
    const legende = d.querySelector('[data-testid="credit-legende"]')!;
    expect(legende.textContent).toContain('Illustration © Games Workshop — via le Warhammer 40k Wiki (Fandom), fichier « Ultramarines Art.jpg »');
    expect(legende.querySelector('a')!.getAttribute('href')).toBe(ARTWORKS[0].sourceFichier);
    const source = d.querySelector<HTMLAnchorElement>('[data-testid="viewer-source"]')!;
    expect(source.getAttribute('href')).toBe(ARTWORKS[0].source);
    expect(source.getAttribute('target')).toBe('_blank');
    expect(source.textContent).toContain('(nouvel onglet)');
  });

  it('visionneuse (catalogue sans source) : pas de lien « Source ↗ »', async () => {
    const f = await render();
    const d = ouvrir(f, 'Nécron');
    expect(d.querySelector('[data-testid="viewer-source"]')).toBeNull();
    expect(d.querySelector('[data-testid="viewer-artiste"]')!.textContent!.trim()).toBe('Games Workshop');
  });

  it('visionneuse (collection perso) : la légende nomme l’artiste indiqué, sinon « auteur d’origine non conservé »', async () => {
    const f = await render();
    let d = ouvrir(f, (f.componentInstance.artworks().find((a) => a.artist === 'Moi-même')!).title);
    expect(d.querySelector('[data-testid="credit-legende"]')!.textContent).toContain('Collection personnelle — artiste indiqué à la catégorisation : Moi-même');
    expect(d.querySelector('[data-testid="viewer-source"]')).toBeNull();
    f.componentInstance.closeViewer();
    f.detectChanges();
    d = ouvrir(f, (f.componentInstance.artworks().find((a) => a.isLocal && a.artist === 'Mes images')!).title);
    expect(d.querySelector('[data-testid="credit-legende"]')!.textContent).toContain('Collection personnelle — auteur d’origine non conservé');
  });
});

describe('galerie — aperçu d’import Reddit (L238 r1)', () => {
  it('l’aperçu déclare l’auteur et le lien du post (crédit Reddit, pas « source non identifiée »)', async () => {
    const f = await render();
    f.componentInstance.openImport();
    f.componentInstance.setImportTab('reddit');
    f.detectChanges();
    const thumb = document.querySelector<HTMLElement>('.reddit-thumb')!;
    expect(thumb.dataset['creditTexte']).toBe('Image publiée sur Reddit par u/peintre');
    expect(thumb.dataset['creditLien']).toBe(POST.permalink);
    expect(thumb.dataset['creditSource']).toBe('reddit');

    // Crédit retenu pour l'aperçu (celui que posent l'infobulle et la liste du pied, voir credits-page-l238.spec) :
    // Reddit, auteur et lien du post — jamais « source non identifiée ».
    const c = creditDeclare(thumb, creditImage(POST.imageUrl)!);
    expect(c).toEqual({ source: 'reddit', texte: 'Image publiée sur Reddit par u/peintre', detail: 'post de u/peintre', lien: POST.permalink });
  });
});
