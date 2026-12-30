// L293 — sans image, rien ne propose de l'agrandir. En ligne le 30-12, le concept « Le Warp » montrait son bouton ⛶ alors
// que `GET /api/wiki-image?q=Warp Immaterium Chaos` rendait `{"imageUrl":null,"pageTitle":null,"pageUrl":null}` : le clic
// n'ouvrait rien. Vraies données du seed ; UNE seule requête par page rend cette réponse, les autres une image.
import { setupTestBed } from '../../testing/angular-testbed';
import { fakeWarhammerService } from '../../testing/fake-warhammer-service';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TestBed } from '@angular/core/testing';
import type { Type } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { WarhammerService } from '../core/services/warhammer.service';
import { LoreConceptsComponent } from './lore-concepts/lore-concepts.component';
import { LoreChaosGodsComponent } from './lore-chaos-gods/lore-chaos-gods.component';
import { LoreCiviliansComponent } from './lore-civilians/lore-civilians.component';

const seed = (nom: string) => JSON.parse(readFileSync(join(process.cwd(), `../backend/seed/${nom}.json`), 'utf8'));
const RIEN = { imageUrl: null, pageTitle: null, pageUrl: null };

async function monter(composant: Type<unknown>, donnees: Record<string, unknown>, muette: string) {
  await setupTestBed([composant], [
    provideRouter([]),
    { provide: WarhammerService, useValue: fakeWarhammerService({
      ...donnees,
      getWikiImage: (q: string) => of(q === muette ? RIEN : { imageUrl: `data:image/svg+xml;base64,PHN2Zy8+#${q}`, pageTitle: q, pageUrl: null }),
    }) },
  ]);
  const f = TestBed.createComponent(composant);
  const settle = async () => { f.detectChanges(); await f.whenStable(); f.detectChanges(); };
  await settle();
  await settle();
  return { el: f.nativeElement as HTMLElement, settle };
}

describe('agrandir une image absente (L293)', () => {
  it('R1 — concepts : seul le concept sans image perd son bouton d\'image et son ⛶', async () => {
    const concepts = seed('lore-concepts') as { id: string; wikiQuery: string }[];
    const warp = concepts.find(c => c.id === 'warp')!;
    const { el } = await monter(LoreConceptsComponent, { loreConcepts$: of(concepts) }, warp.wikiQuery);
    expect(el.querySelector('#warp h2')).not.toBeNull();
    for (const c of concepts) {
      const n = c.id === 'warp' ? 0 : 1;
      expect(el.querySelectorAll(`#${c.id} .concept-zoom`), c.id).toHaveLength(n);
      expect(el.querySelectorAll(`#${c.id} button.concept-bg`), c.id).toHaveLength(n);
    }
  });

  it('R2 — dieux du Chaos : de même', async () => {
    const dieux = seed('chaos-gods') as { id: string; wikiQuery: string }[];
    const { el } = await monter(LoreChaosGodsComponent, { chaosGods$: of(dieux) }, dieux[1].wikiQuery);
    for (const [i, g] of dieux.entries()) {
      expect(el.querySelectorAll(`#${g.id} .god-zoom`), g.id).toHaveLength(i === 1 ? 0 : 1);
      expect(el.querySelectorAll(`#${g.id} button.god-bg`), g.id).toHaveLength(i === 1 ? 0 : 1);
    }
  });

  it('R3 — figures des civils : la carte sans image garde son texte, sans ⛶ ni clic ; les autres s\'ouvrent', async () => {
    const orgs = seed('imperial-orgs') as { notableFigures: { name: string; wikiQuery?: string }[] }[];
    const figures = orgs.flatMap(o => o.notableFigures);
    const muette = figures[0].wikiQuery ?? figures[0].name;
    const { el, settle } = await monter(LoreCiviliansComponent, { imperialOrgs$: of(orgs) }, muette);
    const cartes = [...el.querySelectorAll<HTMLButtonElement>('button.figure-card')];
    expect(cartes).toHaveLength(figures.length);
    cartes.forEach((c, i) => {
      const sans = (figures[i].wikiQuery ?? figures[i].name) === muette;
      expect(c.querySelectorAll('.figure-zoom'), figures[i].name).toHaveLength(sans ? 0 : 1);
      expect(c.disabled, figures[i].name).toBe(sans);
      expect(c.textContent).toContain(figures[i].name);
    });
    cartes[1].click();
    await settle();
    expect(el.querySelector('app-figure-lightbox')).not.toBeNull();
  });

  it('R4 — démons notables du Chaos : la carte sans image garde son texte, sans ⛶ ni clic ; les autres s\'ouvrent', async () => {
    const dieux = seed('chaos-gods') as { daemons: { notable: { name: string; wikiQuery?: string }[] } }[];
    const demons = dieux.flatMap(g => g.daemons.notable);
    const muette = demons[0].wikiQuery ?? demons[0].name;
    const { el, settle } = await monter(LoreChaosGodsComponent, { chaosGods$: of(dieux) }, muette);
    const cartes = [...el.querySelectorAll<HTMLButtonElement>('button.notable-card')];
    expect(cartes).toHaveLength(demons.length);
    cartes.forEach((c, i) => {
      const sans = (demons[i].wikiQuery ?? demons[i].name) === muette;
      expect(c.querySelectorAll('.notable-zoom'), demons[i].name).toHaveLength(sans ? 0 : 1);
      expect(c.disabled, demons[i].name).toBe(sans);
      expect(c.textContent).toContain(demons[i].name);
    });
    cartes[1].click();
    await settle();
    expect(el.querySelector('app-figure-lightbox')).not.toBeNull();
  });
});
