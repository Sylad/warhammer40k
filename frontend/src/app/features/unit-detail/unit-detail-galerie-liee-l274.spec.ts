// L274 — « Galerie liée » de la fiche unité, rejouée sur le vrai seed (`backend/seed/artworks.json`, images vérifiées
// par L146) : chaque vignette montre l'`image` de son œuvre, comme la galerie (L147), et aucune recherche wiki n'est
// faite pour une œuvre (ni `wikiQuery`, ni titre). Revue L147 du 02-12 : la fiche cherchait encore `wikiQuery` sur le wiki.
import { setupTestBed } from '../../../testing/angular-testbed';
import { fakeWarhammerService } from '../../../testing/fake-warhammer-service';
import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { WarhammerService } from '../../core/services/warhammer.service';
import { UnitDetailComponent } from './unit-detail.component';

type Oeuvre = { id: string; title: string; image: string; faction?: string; wikiQuery?: string };
const seedDir = path.resolve(__dirname, '../../../../../backend/seed');
const OEUVRES = JSON.parse(fs.readFileSync(path.join(seedDir, 'artworks.json'), 'utf-8')) as Oeuvre[];
const FACTIONS = [...new Set(OEUVRES.map(o => o.faction).filter((f): f is string => !!f))];

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

describe('fiche unité — « Galerie liée » montre l\'image vérifiée du seed (L274)', () => {
  it('le seed a des œuvres rattachées à des factions, chacune avec une image https', () => {
    expect(FACTIONS.length).toBeGreaterThan(5);
    for (const o of OEUVRES) expect(o.image, o.id).toMatch(/^https:\/\//);
  });

  it.each(FACTIONS)('faction %s : vignettes = image du seed, dans l\'ordre du catalogue, zéro recherche wiki', async (fid) => {
    const wiki: string[] = [];
    await setupTestBed([UnitDetailComponent], [
      provideRouter([]),
      {
        provide: WarhammerService,
        useValue: fakeWarhammerService({
          getUnit: () => of({ id: 'u', factionId: fid, nom: 'Unité', type: 'Infanterie', role: 'r', description: 'd', imageLocale: 'fiche' }),
          getFaction: () => of({ id: fid, nom: fid, alignement: 'Imperium', symbole: '✠', description: 'd', couleurThematique: '#224488' }),
          getUnits: () => of([]),
          artworks$: of(OEUVRES),
          datasheetUrl: (id: string) => `/api/images/datasheets/${id}`,
          getWikiImage: (q: string) => { wiki.push(q); return of({ imageUrl: `https://wiki.invalid/${encodeURIComponent(q)}.jpg`, pageTitle: null, pageUrl: null }); },
        }),
      },
      { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: 'u' })), snapshot: { fragment: null } } },
    ]);
    const f = TestBed.createComponent(UnitDetailComponent);
    document.body.appendChild(f.nativeElement);
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();

    const attendues = OEUVRES.filter(o => o.faction === fid).slice(0, 4);
    const vignettes = Array.from((f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.art-thumb'));
    expect(vignettes.map(v => v.getAttribute('aria-label'))).toEqual(attendues.map(o => o.title));
    vignettes.forEach((v, i) => expect(v.getAttribute('style'), attendues[i].id).toContain(attendues[i].image));
    for (const o of OEUVRES) {
      if (o.wikiQuery) expect(wiki, o.id).not.toContain(o.wikiQuery);
      expect(wiki, o.id).not.toContain(o.title);
    }
    expect((f.nativeElement as HTMLElement).querySelector('.art-grid')!.innerHTML).not.toContain('wiki.invalid');
  });
});
