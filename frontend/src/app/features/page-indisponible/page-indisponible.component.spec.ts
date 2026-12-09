// L291 r1 — « Page indisponible » : texte avec l'adresse visée (barre gardée par skipLocationChange) et texte de
// repli quand l'adresse est vide ou que l'on visite directement /page-indisponible.
import { setupTestBed } from '../../../testing/angular-testbed';
import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { PageIndisponibleComponent, adresseVisee } from './page-indisponible.component';

async function rendre(chemin: string): Promise<HTMLElement> {
  await setupTestBed([PageIndisponibleComponent], [{ provide: Location, useValue: { path: () => chemin } }]);
  const f = TestBed.createComponent(PageIndisponibleComponent);
  f.detectChanges();
  return f.nativeElement as HTMLElement;
}
const texte = (el: HTMLElement) => el.querySelector('[role="alert"]')!.textContent!.replace(/\s+/g, ' ').trim();

describe('page indisponible (L291)', () => {
  it('adresse visée : h1, alerte qui la cite, « Recharger la page » et lien vers l’accueil', async () => {
    const el = await rendre('/romans?tri=titre#x');
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Page indisponible');
    expect(texte(el)).toMatch(/^La page \/romans n’a pas pu se charger\./);
    expect(el.querySelector('button')!.textContent!.trim()).toBe('Recharger la page');
    expect([...el.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent!.trim()]))
      .toEqual([['/', 'Retour à l’accueil']]);
  });

  it('visite directe de /page-indisponible : texte de repli « Cette page n’a pas pu se charger », sans adresse', async () => {
    const el = await rendre('/page-indisponible');
    expect(texte(el)).toMatch(/^Cette page n’a pas pu se charger\. Une nouvelle version/);
    expect(el.querySelector('.adresse')).toBeNull();
  });

  it('adresseVisee : vide sur l’adresse interne (avec ou sans requête), « / » pour un chemin vide', () => {
    expect(adresseVisee('/page-indisponible')).toBe('');
    expect(adresseVisee('/page-indisponible?x=1')).toBe('');
    expect(adresseVisee('')).toBe('/');
    expect(adresseVisee('/units/x?y=1#z')).toBe('/units/x');
  });
});
