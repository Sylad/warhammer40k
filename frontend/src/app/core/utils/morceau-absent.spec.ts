import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { RedirectCommand, Router, UrlTree } from '@angular/router';
import {
  ATTENTE_RECHARGEMENT_MS, PAGE_INDISPONIBLE, RechargementEnCours, attendreLeRechargement, RECHARGEMENT_CLE, adresseDuMorceau, estMorceauAbsent, pageIndisponible, rechargerSiMorceauAbsent,
  surEchecDeNavigation,
} from './morceau-absent';

/** Lance `fn` dans un contexte d'injection dont le routeur a déjà navigué (`navigated`) ou non. */
function dansLeRouteur<T>(navigated: boolean, fn: () => T, etat = new RechargementEnCours()): T {
  const router = { navigated, parseUrl: () => new UrlTree() };
  return runInInjectionContext(Injector.create({
    providers: [{ provide: Router, useValue: router }, { provide: RechargementEnCours, useValue: etat }],
  }), fn);
}

/** La garde de « Page indisponible », avec l'état de rechargement donné. */
function garde(etat: RechargementEnCours) {
  return runInInjectionContext(Injector.create({ providers: [{ provide: RechargementEnCours, useValue: etat }] }),
    () => attendreLeRechargement(null as never, null as never));
}
/** Résolue avec la valeur de `p`, ou 'en attente' si `p` ne l'est pas après les micro-tâches en cours. */
async function etatDe(p: unknown): Promise<unknown> {
  return Promise.race([p, new Promise((r) => setTimeout(() => r('en attente'), 0))]);
}

const morceau = new TypeError('Failed to fetch dynamically imported module: https://x/chunk-ABCD2345.js');
const safari = new TypeError('Importing a module script failed.');
function stock(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}
/** Vérificateur HEAD bouchonné : le statut rendu pour chaque adresse, ou `rejette` (réseau coupé). */
function head(statuts: Record<string, number | 'rejette'>) {
  return vi.fn(async (url: string) => {
    const s = statuts[url];
    if (s === undefined) throw new Error(`HEAD inattendu : ${url}`);
    if (s === 'rejette') throw new TypeError('Failed to fetch');
    return s;
  });
}
const options = (extra: Partial<Parameters<typeof rechargerSiMorceauAbsent>[3]> = {}) => ({
  maintenant: 1000,
  storage: stock(),
  verifier: head({ 'https://x/chunk-ABCD2345.js': 404 }),
  enLigne: true,
  ...extra,
});

describe('morceau absent (L52)', () => {
  it.each([
    ['Chromium', 'Failed to fetch dynamically imported module: https://x/chunk-A.js'],
    ['Firefox', 'error loading dynamically imported module: https://x/chunk-A.js'],
    ['Safari', 'Importing a module script failed.'],
  ])('R1 — reconnu : %s', (_n, msg) => expect(estMorceauAbsent(new TypeError(msg))).toBe(true));

  it.each([[new Error('HTTP 500')], [null], [undefined], [42], [{ message: 'Failed to fetch dynamically imported module' }]])(
    'R1 — une autre erreur (%o) n’est pas un morceau absent',
    (e) => expect(estMorceauAbsent(e)).toBe(false),
  );

  it('R1 — l’adresse du morceau est lue dans le message (Chromium, Firefox), absente chez Safari', () => {
    expect(adresseDuMorceau(morceau)).toBe('https://x/chunk-ABCD2345.js');
    expect(adresseDuMorceau(new TypeError('error loading dynamically imported module: http://h/chunk-Z.js'))).toBe('http://h/chunk-Z.js');
    expect(adresseDuMorceau(safari)).toBeNull();
    expect(adresseDuMorceau('pas une erreur')).toBeNull();
  });

  it('R2 — recharge sur l’adresse visée, et note l’heure', async () => {
    const recharger = vi.fn();
    const o = options();
    expect(await rechargerSiMorceauAbsent(morceau, '/units/x', recharger, o)).toBe(true);
    expect(recharger).toHaveBeenCalledWith('/units/x');
    expect(o.storage.getItem(RECHARGEMENT_CLE)).toBe('1000');
  });

  it('R3 — pas de boucle : un second échec dans la minute ne recharge pas (sans même interroger le serveur), une minute plus tard si', async () => {
    const recharger = vi.fn();
    const o = options({ storage: stock({ [RECHARGEMENT_CLE]: '1000' }), maintenant: 30_000 });
    expect(await rechargerSiMorceauAbsent(morceau, '/a', recharger, o)).toBe(false);
    expect(recharger).not.toHaveBeenCalled();
    expect(o.verifier).not.toHaveBeenCalled();
    expect(await rechargerSiMorceauAbsent(morceau, '/a', recharger, { ...o, maintenant: 61_001 })).toBe(true);
  });

  it('R3 — une valeur illisible dans le stockage n’empêche pas de recharger', async () => {
    const recharger = vi.fn();
    const o = options({ storage: stock({ [RECHARGEMENT_CLE]: 'abc' }), maintenant: 100_000 });
    expect(await rechargerSiMorceauAbsent(morceau, '/a', recharger, o)).toBe(true);
  });

  it('R4 — une autre erreur ne recharge pas, ni n’interroge le serveur', async () => {
    const recharger = vi.fn();
    const o = options();
    expect(await rechargerSiMorceauAbsent(new Error('boom'), '/a', recharger, o)).toBe(false);
    expect(recharger).not.toHaveBeenCalled();
    expect(o.verifier).not.toHaveBeenCalled();
  });

  it('R5 — sans stockage utilisable (absent ou qui lève), pas de rechargement : le risque de boucle prime', async () => {
    const recharger = vi.fn();
    expect(await rechargerSiMorceauAbsent(morceau, '/a', recharger, options({ storage: null }))).toBe(false);
    const casse = { getItem: () => { throw new Error('refusé'); }, setItem: () => undefined };
    expect(await rechargerSiMorceauAbsent(morceau, '/a', recharger, options({ storage: casse }))).toBe(false);
    expect(recharger).not.toHaveBeenCalled();
  });

  it('R6 — le routeur de l’application déclare ce gestionnaire', () => {
    const config = readFileSync(join(process.cwd(), 'src/app/app.config.ts'), 'utf8');
    expect(config).toMatch(/withNavigationErrorHandler\(surEchecDeNavigation\)/);
  });

  it('R6 — le gestionnaire ne lève pas pour une erreur sans rapport (stockage de la session de test)', () => {
    expect(() => dansLeRouteur(true, () => surEchecDeNavigation({ error: new Error('x'), url: '/a' }))).not.toThrow();
  });

  it('R7 — navigateur hors ligne : pas de rechargement, pas de requête, pas de marque dans le stockage', async () => {
    const recharger = vi.fn();
    const o = options({ enLigne: false });
    expect(await rechargerSiMorceauAbsent(morceau, '/a', recharger, o)).toBe(false);
    expect(recharger).not.toHaveBeenCalled();
    expect(o.verifier).not.toHaveBeenCalled();
    expect(o.storage.getItem(RECHARGEMENT_CLE)).toBeNull();
  });

  it('R8 — le 404 est confirmé par une requête HEAD sur le morceau : 404 → rechargement', async () => {
    const recharger = vi.fn();
    const o = options();
    expect(await rechargerSiMorceauAbsent(morceau, '/a', recharger, o)).toBe(true);
    expect(o.verifier).toHaveBeenCalledWith('https://x/chunk-ABCD2345.js');
  });

  it.each([
    ['200 (le morceau existe : autre cause)', 200],
    ['502 (passerelle en redémarrage)', 502],
    ['503', 503],
    ['requête rejetée (réseau coupé sans que le navigateur le sache)', 'rejette' as const],
  ])('R8 — HEAD sur le morceau : %s → pas de rechargement, pas de marque', async (_n, statut) => {
    const recharger = vi.fn();
    const o = options({ verifier: head({ 'https://x/chunk-ABCD2345.js': statut }) });
    expect(await rechargerSiMorceauAbsent(morceau, '/a', recharger, o)).toBe(false);
    expect(recharger).not.toHaveBeenCalled();
    expect(o.storage.getItem(RECHARGEMENT_CLE)).toBeNull();
  });

  it('R9 — message sans adresse (Safari) : c’est la page visée qui est interrogée ; elle répond → rechargement', async () => {
    const recharger = vi.fn();
    const o = options({ verifier: head({ '/romans': 200 }) });
    expect(await rechargerSiMorceauAbsent(safari, '/romans', recharger, o)).toBe(true);
    expect(o.verifier).toHaveBeenCalledWith('/romans');
    expect(recharger).toHaveBeenCalledWith('/romans');
  });

  it.each([['502', 502], ['requête rejetée', 'rejette' as const]])(
    'R9 — message sans adresse (Safari) : la page visée ne répond pas (%s) → pas de rechargement',
    async (_n, statut) => {
      const recharger = vi.fn();
      const o = options({ verifier: head({ '/romans': statut }) });
      expect(await rechargerSiMorceauAbsent(safari, '/romans', recharger, o)).toBe(false);
      expect(recharger).not.toHaveBeenCalled();
    },
  );

  describe('L291 — morceau encore absent à la première navigation : « Page indisponible », adresse gardée', () => {
    it('première navigation, morceau absent → page indisponible, adresse visée dans la barre', () => {
      expect(pageIndisponible({ error: morceau, url: '/romans' }, true)).toEqual({ vers: '/' + PAGE_INDISPONIBLE, adresse: '/romans' });
      expect(pageIndisponible({ error: safari, url: '/units/x?y=1' }, true)).toEqual({ vers: '/page-indisponible', adresse: '/units/x?y=1' });
    });

    it('navigation suivante (une page est affichée) : rien, le visiteur reste sur sa page', () => {
      expect(pageIndisponible({ error: morceau, url: '/romans' }, false)).toBeNull();
    });

    it('autre erreur, même à la première navigation : rien', () => {
      expect(pageIndisponible({ error: new Error('HTTP 500'), url: '/romans' }, true)).toBeNull();
    });

    it('le gestionnaire rend une RedirectCommand sans changement d’adresse à la première navigation, rien ensuite', () => {
      sessionStorage.setItem(RECHARGEMENT_CLE, String(Date.now())); // rechargement déjà fait : aucune requête HEAD
      const r = dansLeRouteur(false, () => surEchecDeNavigation({ error: morceau, url: '/romans' }));
      expect(r).toBeInstanceOf(RedirectCommand);
      expect((r as RedirectCommand).navigationBehaviorOptions).toEqual({ skipLocationChange: true });
      expect(dansLeRouteur(true, () => surEchecDeNavigation({ error: morceau, url: '/romans' }))).toBeUndefined();
      sessionStorage.removeItem(RECHARGEMENT_CLE);
    });
  });

  describe('L291 r1 — un rechargement lancé ne montre pas « Page indisponible » d’abord', () => {
    it('le gestionnaire range la décision de rechargement pour la garde', async () => {
      sessionStorage.setItem(RECHARGEMENT_CLE, String(Date.now())); // déjà rechargé : décision « pas de rechargement »
      const etat = new RechargementEnCours();
      dansLeRouteur(false, () => surEchecDeNavigation({ error: morceau, url: '/romans' }), etat);
      expect(etat.decision).toBeInstanceOf(Promise);
      expect(await etat.decision).toBe(false);
      sessionStorage.removeItem(RECHARGEMENT_CLE);
    });

    it('visite directe (aucune décision) : la page s’affiche tout de suite', () => {
      expect(garde(new RechargementEnCours())).toBe(true);
    });

    it('décision en cours : la page attend ; pas de rechargement → elle s’affiche', async () => {
      const etat = new RechargementEnCours();
      let decider!: (v: boolean) => void;
      etat.decision = new Promise((r) => (decider = r));
      const g = garde(etat);
      expect(await etatDe(g)).toBe('en attente');
      decider(false);
      expect(await g).toBe(true);
    });

    it('rechargement lancé : la page n’est jamais activée (ni titre, ni alerte), le navigateur s’en va', async () => {
      const etat = new RechargementEnCours();
      etat.decision = Promise.resolve(true);
      expect(await etatDe(garde(etat))).toBe('en attente');
    });

    it('requête HEAD qui ne répond pas : la page s’affiche au bout de ATTENTE_RECHARGEMENT_MS', async () => {
      vi.useFakeTimers();
      try {
        const etat = new RechargementEnCours();
        etat.decision = new Promise(() => undefined);
        const g = garde(etat) as Promise<boolean>;
        let fini: unknown = 'en attente';
        void g.then((v) => (fini = v));
        await vi.advanceTimersByTimeAsync(ATTENTE_RECHARGEMENT_MS - 1);
        expect(fini).toBe('en attente');
        await vi.advanceTimersByTimeAsync(1);
        expect(fini).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

