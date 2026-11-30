// L134 — une image d'unité sans HEAD (`imageLocale` de /api/units) et une seule résolution par unité et par visite ;
// une réponse du wiki demandée une fois par texte et par visite, jamais gardée en échec.
import { setupTestBed } from '../../../testing/angular-testbed';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { WarhammerService } from './warhammer.service';
import type { Unit } from '../models/models';

const unite = (id: string, imageLocale: Unit['imageLocale'], wikiQuery?: string): Unit =>
  ({ id, factionId: 'f', nom: `Nom ${id}`, type: 'Infanterie', est_hero: false, imageLocale, wikiQuery });
const estWiki = (q: string) => (r: { url: string }) => r.url.includes('/wiki-image?q=' + encodeURIComponent(q));

describe('WarhammerService.unitImage et getWikiImage (L134)', () => {
  let http: HttpTestingController;
  let service: WarhammerService;
  const realFetch = globalThis.fetch;
  let fetched: string[];

  beforeEach(async () => {
    fetched = [];
    globalThis.fetch = (async (url: RequestInfo | URL) => { fetched.push(String(url)); return { ok: false, status: 404 } as Response; }) as typeof fetch;
    await setupTestBed([], [provideHttpClient(), provideHttpClientTesting()]);
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(WarhammerService);
  });
  afterEach(() => { globalThis.fetch = realFetch; http.verify(); });

  it('fiche : URL de la fiche technique, aucune requête (ni HEAD, ni index, ni wiki)', async () => {
    expect(await firstValueFrom(service.unitImage(unite('sm-tactique', 'fiche')))).toEqual({ url: service.datasheetUrl('sm-tactique'), kind: 'fiche' });
    expect(fetched).toEqual([]);
    http.expectNone(() => true);
  });

  it('portrait : URL du portrait local, aucune requête — plus de HEAD 404 sur la fiche absente', async () => {
    expect(await firstValueFrom(service.unitImage(unite('inq-ravenor', 'portrait')))).toEqual({ url: service.portraitUrl('inq-ravenor'), kind: 'portrait' });
    expect(fetched).toEqual([]);
    http.expectNone(() => true);
  });

  it('null : le wiki directement (wikiQuery), une seule requête pour plusieurs cartes et visites de page', async () => {
    const u = unite('x', null, 'Ork Nobz');
    const a = firstValueFrom(service.unitImage(u));
    const b = firstValueFrom(service.unitImage({ ...u }));
    http.expectOne(estWiki('Ork Nobz')).flush({ imageUrl: 'https://w/nobz.jpg', pageTitle: null, pageUrl: null });
    expect(await a).toEqual({ url: 'https://w/nobz.jpg', kind: 'portrait' });
    expect(await b).toEqual({ url: 'https://w/nobz.jpg', kind: 'portrait' });
    expect(await firstValueFrom(service.unitImage(u))).toEqual({ url: 'https://w/nobz.jpg', kind: 'portrait' });
    http.expectNone(estWiki('Ork Nobz'));
    expect(fetched).toEqual([]);
  });

  it('null et wiki en échec (`erreur: true` puis 502) : pas d\'image, et l\'appel suivant redemande', async () => {
    const u = unite('x', null);
    const a = firstValueFrom(service.unitImage(u));
    http.expectOne(estWiki('Nom x')).flush({ imageUrl: null, pageTitle: null, pageUrl: null, erreur: true });
    expect(await a).toBeNull();
    const b = firstValueFrom(service.unitImage(u));
    http.expectOne(estWiki('Nom x')).flush('', { status: 502, statusText: 'Bad Gateway' });
    expect(await b).toBeNull();
    const c = firstValueFrom(service.unitImage(u));
    http.expectOne(estWiki('Nom x')).flush({ imageUrl: null, pageTitle: null, pageUrl: null });
    expect(await c).toBeNull();
    expect(await firstValueFrom(service.unitImage(u))).toBeNull(); // « le wiki n'a pas d'image » est gardé
    http.expectNone(estWiki('Nom x'));
  });

  it('getWikiImage : même texte demandé 8 fois → une requête ; `erreur: true` n\'est pas gardé (« Réessayer »)', async () => {
    const r = Array.from({ length: 8 }, () => firstValueFrom(service.getWikiImage('Sanguinius Primarch Blood Angels')));
    http.expectOne(estWiki('Sanguinius Primarch Blood Angels')).flush({ imageUrl: 'https://w/s.jpg', pageTitle: null, pageUrl: null });
    for (const p of r) expect((await p).imageUrl).toBe('https://w/s.jpg');
    const e = firstValueFrom(service.getWikiImage('Q'));
    http.expectOne(estWiki('Q')).flush({ imageUrl: null, pageTitle: null, pageUrl: null, erreur: true });
    expect((await e).erreur).toBe(true);
    const again = firstValueFrom(service.getWikiImage('Q'));
    http.expectOne(estWiki('Q')).flush({ imageUrl: 'https://w/q.jpg', pageTitle: null, pageUrl: null });
    expect((await again).imageUrl).toBe('https://w/q.jpg');
  });

  it('champ absent et index malformé (`[]`, serveur de test) : repli par HEAD comme sans index, jamais d\'exception', async () => {
    globalThis.fetch = (async (url: RequestInfo | URL) => { fetched.push(String(url)); return { ok: String(url).includes('/datasheets/'), status: 200 } as Response; }) as typeof fetch;
    const p = firstValueFrom(service.unitImage(unite('sm-tactique', undefined)));
    http.expectOne(r => r.url.endsWith('/images/unit-images')).flush([]);
    expect(await p).toEqual({ url: service.datasheetUrl('sm-tactique'), kind: 'fiche' });
    expect(fetched).toEqual([service.datasheetUrl('sm-tactique')]);
  });
});
