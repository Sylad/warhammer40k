// L134 — QA prod du 15-10 : sur /units/sm-tactique, wiki-image « Sanguinius » ×8 et HEAD répétés. Chaque image reçue
// relançait l'effet des œuvres liées / unités associées, qui redemandait les cartes encore en attente.
// Ici le faux service ne met rien en cache : c'est la page qui ne doit demander chaque carte qu'une fois.
import { setupTestBed } from '../../../testing/angular-testbed';
import { fakeWarhammerService } from '../../../testing/fake-warhammer-service';
import { afterEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { map, of, timer } from 'rxjs';
import { WarhammerService } from '../../core/services/warhammer.service';
import { UnitDetailComponent } from './unit-detail.component';

const UNITS: Record<string, unknown> = {
  u: { id: 'u', factionId: 'sm', nom: 'Tactiques', type: 'Infanterie', role: 'r', description: 'd', relatedUnitIds: ['r1', 'r2', 'r3'], imageLocale: 'fiche',
    variants: [{ id: 'v1', name: 'V1', image: 'Var 1' }, { id: 'v2', name: 'V2', image: 'Var 2' }] },
  r1: { id: 'r1', factionId: 'sm', nom: 'R1', type: 'Infanterie', role: 'r', description: 'd', imageLocale: 'portrait' },
  r2: { id: 'r2', factionId: 'sm', nom: 'R2', type: 'Infanterie', role: 'r', description: 'd', imageLocale: null, wikiQuery: 'Wiki R2' },
  r3: { id: 'r3', factionId: 'sm', nom: 'R3', type: 'Infanterie', role: 'r', description: 'd', imageLocale: null, wikiQuery: 'Wiki R3' },
};
// L274 : les œuvres montrent leur `image` du seed ; leur `wikiQuery` n'est plus jamais demandé.
const ARTS = [1, 2, 3, 4].map(i => ({ id: `a${i}`, faction: 'sm', title: `Œuvre ${i}`, image: `https://static.wikia.nocookie.net/a${i}.jpg`, wikiQuery: `Art ${i}` }));

describe('fiche unité — une résolution d\'image par carte et par visite (L134)', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  it('œuvres, unités associées et variantes : chaque texte du wiki demandé une fois, aucun HEAD', async () => {
    const fetched: string[] = [];
    globalThis.fetch = (async (url: RequestInfo | URL) => { fetched.push(String(url)); return { ok: false, status: 404 } as Response; }) as typeof fetch;
    const wiki: string[] = [];
    let delai = 0;
    const service = fakeWarhammerService({
      getUnit: (id: string) => of(UNITS[id]),
      getFaction: () => of({ id: 'sm', nom: 'Space Marines', alignement: 'Imperium', symbole: '✠', description: 'd', couleurThematique: '#24a' }),
      getUnits: () => of([]),
      artworks$: of(ARTS),
      datasheetUrl: (id: string) => `/api/images/datasheets/${id}`,
      portraitUrl: (id: string) => `/api/images/portraits/${id}`,
      // Réponses échelonnées : chacune arrive après la précédente, comme en prod.
      getWikiImage: (q: string) => { wiki.push(q); delai += 5; return timer(delai).pipe(map(() => ({ imageUrl: `https://w/${encodeURIComponent(q)}.jpg`, pageTitle: null, pageUrl: null }))); },
    });
    await setupTestBed([UnitDetailComponent], [
      provideRouter([]),
      { provide: WarhammerService, useValue: service },
      { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'u' })), snapshot: { fragment: null } } },
    ]);
    const f = TestBed.createComponent(UnitDetailComponent);
    f.detectChanges();
    for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 10)); f.detectChanges(); }
    const c = f.componentInstance;

    expect(fetched).toEqual([]);
    const compte = (q: string) => wiki.filter(x => x === q).length;
    for (const q of ['Art 1', 'Art 2', 'Art 3', 'Art 4']) expect(compte(q), q).toBe(0);
    for (const q of ['Wiki R2', 'Wiki R3', 'Var 1', 'Var 2']) expect(compte(q), q).toBe(1);
    expect(compte('Tactiques')).toBe(0); // fiche locale : jamais le wiki pour le héros
    expect(c.heroImage()).toBe('/api/images/datasheets/u');
    expect(c.relatedImages().get('r1')).toBe('/api/images/portraits/r1');
    expect(c.relatedImages().get('r3')).toBe('https://w/Wiki%20R3.jpg');
    for (const a of ARTS) expect(c.artworkBg(a as never)).toBe(`url('${a.image}')`);
    expect(c.variantImages().size).toBe(2);
  });
});
