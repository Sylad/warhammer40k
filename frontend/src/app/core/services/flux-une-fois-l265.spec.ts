// L265 — même défaut que subFactions$ avant L119 : l'accueil lit factions$, series$, videos$, artworks$ et
// images$ en `take(1)`, qui se désabonne à la valeur, AVANT la fin de la réponse HTTP. Avec
// `shareReplay({ refCount: true })` le cache était alors jeté : la page suivante (Romans, Vidéos, Galerie,
// fiche faction…) retéléchargeait la liste. videos$ et channels$ ne se terminent jamais (rafraîchissables) :
// avec refCount, chaque page quittée jetait leur cache, revenir les redemandait.
import { setupTestBed } from '../../../testing/angular-testbed';
import { afterEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom, take, type Observable } from 'rxjs';
import { WarhammerService } from './warhammer.service';
import { DashboardComponent } from '../../features/dashboard/dashboard.component';

type Cle = 'factions$' | 'series$' | 'videos$' | 'artworks$' | 'images$' | 'subFactions$' | 'channels$' | 'channelsPriority$';
const FLUX: Array<[Cle, RegExp]> = [
  ['factions$', /\/factions$/],
  ['series$', /\/series$/],
  ['videos$', /\/videos$/],
  ['artworks$', /\/artworks$/],
  ['images$', /\/images$/],
  ['subFactions$', /\/subfactions$/],
  ['channels$', /\/channels$/],
  ['channelsPriority$', /\/channels\?priority=true$/],
];
const LISTE = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

async function service() {
  await setupTestBed([], [provideHttpClient(), provideHttpClientTesting()]);
  return { http: TestBed.inject(HttpTestingController), svc: TestBed.inject(WarhammerService) };
}
const flux = (svc: WarhammerService, cle: Cle) => svc[cle] as Observable<unknown[]>;

describe('Listes de l\'API au plus une fois par visite (L265)', () => {
  afterEach(() => TestBed.resetTestingModule());

  for (const [cle, url] of FLUX) {
    it(`${cle} : lu en take(1) puis par une autre page, une seule requête`, async () => {
      const { http, svc } = await service();
      const premier = firstValueFrom(flux(svc, cle).pipe(take(1)));
      http.expectOne((r) => url.test(r.urlWithParams)).flush(LISTE);
      expect(await premier).toEqual(LISTE);
      const recu: unknown[] = [];
      flux(svc, cle).pipe(take(1)).subscribe((v) => recu.push(v));
      http.expectNone((r) => url.test(r.urlWithParams));
      expect(recu).toEqual([LISTE]);
    });

    it(`${cle} : page quittée (désabonnement) puis revenue, pas de nouvelle requête`, async () => {
      const { http, svc } = await service();
      const valeurs: unknown[] = [];
      const abo = flux(svc, cle).subscribe((v) => valeurs.push(v));
      http.expectOne((r) => url.test(r.urlWithParams)).flush(LISTE);
      abo.unsubscribe();
      const retour = flux(svc, cle).subscribe((v) => valeurs.push(v));
      http.expectNone((r) => url.test(r.urlWithParams));
      retour.unsubscribe();
      expect(valeurs).toEqual([LISTE, LISTE]);
    });

    it(`${cle} : une erreur n'est pas gardée, le réessai redemande`, async () => {
      const { http, svc } = await service();
      const echec = firstValueFrom(flux(svc, cle)).catch((e: unknown) => e);
      http.expectOne((r) => url.test(r.urlWithParams)).flush('', { status: 502, statusText: 'Bad Gateway' });
      expect(await echec).toBeTruthy();
      const reprise = firstValueFrom(flux(svc, cle));
      http.expectOne((r) => url.test(r.urlWithParams)).flush(LISTE);
      expect(await reprise).toEqual(LISTE);
      http.expectNone((r) => url.test(r.urlWithParams));
    });
  }

  it('videos$ et channels$ restent rafraîchissables après un import (refreshVideos / refreshChannels)', async () => {
    const { http, svc } = await service();
    const vues: unknown[] = [];
    const abo = svc.videos$.subscribe((v) => vues.push(v));
    http.expectOne((r) => /\/videos$/.test(r.url)).flush(LISTE);
    svc.refreshVideos();
    http.expectOne((r) => /\/videos$/.test(r.url)).flush([...LISTE, { id: 'd' }]);
    expect(vues).toHaveLength(2);
    abo.unsubscribe();
    const chaines = svc.channels$.subscribe();
    http.expectOne((r) => /\/channels$/.test(r.urlWithParams)).flush(LISTE);
    svc.refreshChannels();
    http.expectOne((r) => /\/channels$/.test(r.urlWithParams)).flush(LISTE);
    chaines.unsubscribe();
  });

  it('accueil puis autre page : aucune liste des compteurs redemandée', async () => {
    await setupTestBed([DashboardComponent], [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]);
    const http = TestBed.inject(HttpTestingController);
    const svc = TestBed.inject(WarhammerService);
    const accueil = TestBed.createComponent(DashboardComponent);
    accueil.detectChanges();
    const comptees = FLUX.filter(([c]) => !c.startsWith('channels'));
    for (const [, url] of comptees) http.expectOne((r) => url.test(r.urlWithParams)).flush(LISTE);
    for (const r of http.match(() => true)) if (!r.cancelled) r.flush([]);
    accueil.detectChanges();
    await accueil.whenStable();
    accueil.destroy();

    const recu: unknown[] = [];
    for (const [cle] of comptees) flux(svc, cle).pipe(take(1)).subscribe((v) => recu.push(v));
    for (const [, url] of comptees) http.expectNone((r) => url.test(r.urlWithParams));
    expect(recu).toEqual(comptees.map(() => LISTE));
  });
});
