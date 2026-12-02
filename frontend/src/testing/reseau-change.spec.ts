// @vitest-environment node
// L276 — goto rechargé seulement quand une ressource LOCALE a été coupée par net::ERR_NETWORK_CHANGED.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESSAIS_MAX, RESEAU_CHANGE, gotoSansCoupureReseau, type PageNavigable } from './reseau-change';

type Echec = { url: string; erreur: string };

/** Fausse page : chaque appel de goto émet les échecs prévus pour cet essai, puis répond ou lève. */
function fausse(essais: { echecs?: Echec[]; leve?: string }[]) {
  const ecouteurs = new Set<(r: { url(): string; failure(): { errorText: string } }) => void>();
  let n = 0;
  const page: PageNavigable & { appels: number } = {
    appels: 0,
    on: (_e, f) => ecouteurs.add(f),
    off: (_e, f) => ecouteurs.delete(f),
  };
  const original = async function (this: PageNavigable, url: string) {
    const essai = essais[Math.min(n++, essais.length - 1)];
    page.appels++;
    for (const e of essai.echecs ?? []) for (const f of ecouteurs) f({ url: () => e.url, failure: () => ({ errorText: e.erreur }) });
    if (essai.leve) throw new Error(essai.leve);
    return `réponse ${url}`;
  };
  const journal: string[] = [];
  const goto = gotoSansCoupureReseau(original, (m) => journal.push(m));
  return { page, goto: (url: string) => goto.call(page, url), journal, ecouteurs };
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

  it('branché sur les e2e et les acceptations (setupFiles)', () => {
    for (const c of ['vitest.e2e.config.ts', 'vitest.acceptation.config.ts']) {
      expect(readFileSync(resolve(__dirname, '../..', c), 'utf8'), c).toContain("src/testing/e2e-setup.ts");
    }
  });
});
