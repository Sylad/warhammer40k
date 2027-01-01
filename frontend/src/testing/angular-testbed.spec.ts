import { setupTestBed } from './angular-testbed';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { estTelephone, TELEPHONE_MAX_PX } from '../app/core/utils/densite';

// jsdom 31 a un `matchMedia` qui répond pour une fenêtre de 1024 px : « (max-width: 1100px) » et « (width < 84em) » y sont
// vraies, et les tests écrits pour le bureau pouvaient passer sans le dire dans la branche du téléphone ou de la colonne empilée.
describe('banc de test des composants : au bureau par défaut', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('aucune media query ne répond tant qu’un test n’en pose pas', async () => {
    await setupTestBed([]);
    expect(window.matchMedia).toBeUndefined();
    expect(TestBed.runInInjectionContext(() => estTelephone())()).toBe(false);
  });

  it('celle que pose un test est lue', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === `(max-width: ${TELEPHONE_MAX_PX}px)`, addEventListener() {}, removeEventListener() {} }));
    await setupTestBed([]);
    expect(TestBed.runInInjectionContext(() => estTelephone())()).toBe(true);
  });
});
