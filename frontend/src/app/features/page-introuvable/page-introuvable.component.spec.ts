// L236/t4 (C4 de la revue L236) — une adresse inconnue montre une page « introuvable » (h1, alerte,
// liens vers l'accueil et les factions) au lieu du repli silencieux vers /factions.
import { setupTestBed } from '../../../testing/angular-testbed';
import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, UrlSegment, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { PageIntrouvableComponent } from './page-introuvable.component';

describe('page introuvable (L236/t4)', () => {
  it('h1, alerte qui cite l’adresse, liens vers / et /factions ; suit l’adresse suivante', async () => {
    const url = new BehaviorSubject([new UrlSegment('nimporte-quoi', {})]);
    await setupTestBed([PageIntrouvableComponent], [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { url } },
    ]);
    const f = TestBed.createComponent(PageIntrouvableComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Page introuvable');
    const alerte = el.querySelector('[role="alert"]')!;
    expect(alerte.textContent).toContain('/nimporte-quoi');
    const liens = [...el.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent!.trim()]);
    expect(liens).toEqual([['/', 'Retour à l’accueil'], ['/factions', 'Voir les factions']]);
    url.next([new UrlSegment('lore', {}), new UrlSegment('x', {})]);
    f.detectChanges();
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('/lore/x');
  });
});
