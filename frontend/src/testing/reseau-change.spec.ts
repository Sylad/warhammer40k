// @vitest-environment node
// L276 — goto rechargé seulement quand une ressource LOCALE a été coupée par net::ERR_NETWORK_CHANGED.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DONNEES_MAX_MS, ESSAIS_MAX, PAGE_ERREUR, RESEAU_CHANGE, RETENUE_MS, gotoSansCoupureReseau, type PageNavigable } from './reseau-change';

type Echec = { url: string; erreur: string };
/** Requête encore en cours au retour de goto : partie à `depart` ms, terminée `duree` ms plus tard (coupée si `erreur`). */
type Tardive = { url: string; type?: string; depart?: number; duree: number; erreur?: string };
type FausseRequete = { url(): string; resourceType(): string; failure(): { errorText: string } | null };

/** Fausse page : chaque appel de goto émet les échecs prévus pour cet essai, puis répond ou lève. */
function fausse(essais: { echecs?: Echec[]; leve?: string; echecsApres?: Echec[]; tardives?: Tardive[]; occupee?: number }[]) {
  const ecouteurs = new Map<(r: FausseRequete) => void, string>();
  const dire = (evenement: string, r: FausseRequete) => {
    for (const [f, e] of ecouteurs) if (e === evenement) f(r);
  };
  const adresses: string[] = [];
  let n = 0;
  let libreA = 0;
  const page: PageNavigable & { appels: number } = {
    appels: 0,
    on: (e, f) => ecouteurs.set(f, e),
    // Fil principal de la page : occupé `occupee` ms après le retour de goto (exécution des morceaux reçus).
    evaluate: () => new Promise((r) => setTimeout(r, Math.max(0, libreA - Date.now()))),
    off: (_e, f) => ecouteurs.delete(f),
  };
  const original = async function (this: PageNavigable, url: string) {
    const essai = essais[Math.min(n++, essais.length - 1)];
    page.appels++;
    adresses.push(url);
    libreA = Date.now() + (essai.occupee ?? 0);
    const emettre = (echecs: Echec[]) => {
      for (const e of echecs) dire('requestfailed', { url: () => e.url, resourceType: () => 'script', failure: () => ({ errorText: e.erreur }) });
    };
    emettre(essai.echecs ?? []);
    // Échec du document émis APRÈS le rejet de goto (ordre relevé à la porte de L281).
    if (essai.echecsApres) setTimeout(() => emettre(essai.echecsApres!), 120);
    for (const t of essai.tardives ?? []) {
      const r: FausseRequete = { url: () => t.url, resourceType: () => t.type ?? 'xhr', failure: () => (t.erreur ? { errorText: t.erreur } : null) };
      const partir = () => {
        dire('request', r);
        setTimeout(() => dire(t.erreur ? 'requestfailed' : 'requestfinished', r), t.duree);
      };
      if (t.depart) setTimeout(partir, t.depart);
      else partir();
    }
    if (essai.leve) throw new Error(essai.leve);
    return `réponse ${url}`;
  };
  const journal: string[] = [];
  const goto = gotoSansCoupureReseau(original, (m) => journal.push(m));
  return { page, goto: (url: string) => goto.call(page, url), journal, ecouteurs, adresses };
}

const MAIN = 'http://127.0.0.1:4321/main-ABCDEFGH.js';

describe('goto sans coupure réseau — L276', () => {
  it('page chargée du premier coup : un seul goto, écouteur retiré', async () => {
    const f = fausse([{}]);
    expect(await f.goto('/x')).toBe('réponse /x');
    expect(f.page.appels).toBe(1);
    expect(f.ecouteurs.size).toBe(0);
    expect(f.journal).toEqual([]);
  });

  it('main-*.js coupé par ERR_NETWORK_CHANGED : la page est rechargée, puis rendue', async () => {
    const f = fausse([{ echecs: [{ url: MAIN, erreur: RESEAU_CHANGE }] }, {}]);
    expect(await f.goto('/factions')).toBe('réponse /factions');
    expect(f.page.appels).toBe(2);
    expect(f.journal).toHaveLength(1);
    expect(f.journal[0]).toContain(MAIN);
  });

  it('document coupé (goto lève ERR_NETWORK_CHANGED) : rechargé', async () => {
    const f = fausse([{ leve: `page.goto: ${RESEAU_CHANGE} at /x` }, {}]);
    expect(await f.goto('/x')).toBe('réponse /x');
    expect(f.page.appels).toBe(2);
  });

  const DETOURNE = `page.goto: Navigation to "http://127.0.0.1:4321/gallery" is interrupted by another navigation to "${PAGE_ERREUR}"`;
  const DOC = 'http://127.0.0.1:4321/gallery';

  it('1er essai coupé, 2e interrompu par la page d’erreur du 1er (porte de L281) : rechargé encore, puis rendu', async () => {
    const f = fausse([{ echecs: [{ url: DOC, erreur: RESEAU_CHANGE }] }, { leve: DETOURNE }, {}]);
    expect(await f.goto('/gallery')).toBe('réponse /gallery');
    expect(f.page.appels).toBe(3);
    expect(f.journal[1]).toContain('page d’erreur de l’essai précédent');
    expect(f.ecouteurs.size).toBe(0);
  });

  it('détourné vers la page d’erreur, document coupé par ERR_NETWORK_CHANGED APRÈS le rejet de goto : rechargé', async () => {
    const f = fausse([{ leve: DETOURNE, echecsApres: [{ url: DOC, erreur: RESEAU_CHANGE }] }, {}]);
    expect(await f.goto('/gallery')).toBe('réponse /gallery');
    expect(f.page.appels).toBe(2);
  });

  it('détourné vers la page d’erreur au 1er essai pour une autre cause (serveur arrêté) : rien n’est rejoué', async () => {
    const f = fausse([{ leve: DETOURNE, echecsApres: [{ url: DOC, erreur: 'net::ERR_CONNECTION_REFUSED' }] }]);
    await expect(f.goto('/gallery')).rejects.toThrow(PAGE_ERREUR);
    expect(f.page.appels).toBe(1);
  });

  it(`détourné à chaque essai : au plus ${ESSAIS_MAX} essais, l'erreur est rendue`, async () => {
    const f = fausse([{ echecs: [{ url: DOC, erreur: RESEAU_CHANGE }] }, { leve: DETOURNE }]);
    await expect(f.goto('/gallery')).rejects.toThrow(PAGE_ERREUR);
    expect(f.page.appels).toBe(ESSAIS_MAX);
  });

  it(`au plus ${ESSAIS_MAX} essais : la dernière issue est rendue telle quelle`, async () => {
    const f = fausse([{ leve: `page.goto: ${RESEAU_CHANGE}` }]);
    await expect(f.goto('/x')).rejects.toThrow(RESEAU_CHANGE);
    expect(f.page.appels).toBe(ESSAIS_MAX);
    const g = fausse([{ echecs: [{ url: MAIN, erreur: RESEAU_CHANGE }] }]);
    expect(await g.goto('/x')).toBe('réponse /x');
    expect(g.page.appels).toBe(ESSAIS_MAX);
  });

  it('autres échecs : rien n\'est rejoué (404 simulé, hors ligne, avortée par une route, requête externe)', async () => {
    for (const echecs of [
      [{ url: MAIN, erreur: 'net::ERR_FAILED' }],
      [{ url: MAIN, erreur: 'net::ERR_INTERNET_DISCONNECTED' }],
      [{ url: MAIN, erreur: 'net::ERR_ABORTED' }],
      [{ url: 'https://static.wikia.nocookie.net/a.jpg', erreur: RESEAU_CHANGE }],
    ]) {
      const f = fausse([{ echecs }]);
      await f.goto('/x');
      expect(f.page.appels, JSON.stringify(echecs)).toBe(1);
    }
    const h = fausse([{ leve: 'page.goto: net::ERR_CONNECTION_REFUSED' }]);
    await expect(h.goto('/x')).rejects.toThrow('ERR_CONNECTION_REFUSED');
    expect(h.page.appels).toBe(1);
  });

  const FACTION = 'http://127.0.0.1:4321/api/factions/inquisition';

  it('donnée de la page coupée APRÈS le retour de goto (porte de L293) : rechargée, puis rendue', async () => {
    const f = fausse([{ tardives: [{ url: FACTION, duree: 120, erreur: RESEAU_CHANGE }] }, {}]);
    expect(await f.goto('/factions/inquisition')).toBe('réponse /factions/inquisition');
    expect(f.page.appels).toBe(2);
    expect(f.journal[0]).toContain(FACTION);
    expect(f.ecouteurs.size).toBe(0);
  });

  it('donnée demandée par un morceau arrivé après goto, puis coupée : rechargée', async () => {
    const f = fausse([{ tardives: [
      { url: 'http://127.0.0.1:4321/chunk-abcdefgh.js', type: 'script', duree: 100 },
      { url: FACTION, depart: 110, duree: 80, erreur: RESEAU_CHANGE },
    ] }, {}]);
    await f.goto('/factions/inquisition');
    expect(f.page.appels).toBe(2);
  });

  it('page occupée 300 ms à exécuter ses morceaux avant de demander ses données (/gallery) : coupure vue, rechargée', async () => {
    const f = fausse([{ occupee: 300, tardives: [
      { url: 'http://127.0.0.1:4321/chunk-abcdefgh.js', type: 'script', duree: 10 },
      { url: FACTION, depart: 295, duree: 40, erreur: RESEAU_CHANGE },
    ] }, {}]);
    await f.goto('/gallery');
    expect(f.page.appels).toBe(2);
  });

  it('adresse avec une ancre : la page est quittée avant d’être rechargée', async () => {
    const f = fausse([{ tardives: [{ url: FACTION, duree: 20, erreur: RESEAU_CHANGE }] }, {}]);
    await f.goto('/factions/x#iconographie');
    expect(f.adresses).toEqual(['/factions/x#iconographie', 'about:blank', '/factions/x#iconographie']);
  });

  it('donnée en échec après goto pour une autre cause : rien n’est rejoué', async () => {
    for (const erreur of ['net::ERR_FAILED', 'net::ERR_ABORTED', 'net::ERR_INTERNET_DISCONNECTED']) {
      const f = fausse([{ tardives: [{ url: FACTION, duree: 20, erreur }] }]);
      await f.goto('/x');
      expect(f.page.appels, erreur).toBe(1);
    }
  });

  it('réponse retenue exprès par un test : goto rend la main sans l’attendre ; police ou image retenue : pas d’attente', async () => {
    const chrono = async (type: string) => {
      const f = fausse([{ tardives: [{ url: FACTION, type, duree: 2 * DONNEES_MAX_MS }] }]);
      const debut = Date.now();
      await f.goto('/x');
      expect(f.page.appels).toBe(1);
      expect(f.ecouteurs.size).toBe(0);
      return Date.now() - debut;
    };
    expect(await chrono('xhr')).toBeLessThan(DONNEES_MAX_MS);
    for (const type of ['font', 'image']) expect(await chrono(type), type).toBeLessThan(RETENUE_MS);
  });

  it('branché sur les e2e et les acceptations (setupFiles)', () => {
    for (const c of ['vitest.e2e.config.ts', 'vitest.acceptation.config.ts']) {
      expect(readFileSync(resolve(__dirname, '../..', c), 'utf8'), c).toContain("src/testing/e2e-setup.ts");
    }
  });
});
