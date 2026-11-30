/**
 * L39 — faux WarhammerService pour les tests de composants : chaque méthode non fournie renvoie
 * un flux vide de valeur neutre, chaque flux `xxx$` non fourni renvoie une liste vide.
 * L134 — `unitImage` non fourni : la vraie résolution (`resoudreImageUnite`, sans cache) sur les méthodes du faux
 * (`datasheetUrl`, `portraitUrl`, `getWikiImage`, `unitImageIndex`).
 */
import { map, of } from 'rxjs';
import { resoudreImageUnite, type ImageUniteDeps, type UniteImageable } from '../app/core/utils/local-unit-image';

export function fakeWarhammerService(overrides: Record<string, unknown> = {}): unknown {
  return new Proxy(overrides, {
    get(target, prop: string, receiver) {
      if (prop in target) return target[prop];
      if (prop.endsWith('$')) return of([]);
      if (prop === 'getWikiImage') return () => of({ imageUrl: null, pageTitle: null, pageUrl: null });
      if (prop === 'unitImage') return (u: UniteImageable) => resoudreImageUnite(u, receiver as ImageUniteDeps).pipe(map(r => r.image));
      return () => of(null);
    },
  });
}
