// @vitest-environment node
// L146 — `startDistServer({ artistes })` : les e2e de mise en page de la galerie gardent la répartition d'artistes
// d'avant L146 ; sans l'option, le serveur sert le seed tel quel (« Games Workshop » sauf artiste nommé par la source).
import { afterAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { startDistServer } from './dist-server';
import { ARTISTES_MISE_EN_PAGE } from './galerie-artistes-l146';

type Artiste = { name: string; artworkCount: number };
const serveurs: Server[] = [];
afterAll(() => Promise.all(serveurs.map((s) => new Promise<void>((r) => s.close(() => r())))));

async function lire(options?: Parameters<typeof startDistServer>[0]) {
  const { base, server } = await startDistServer(options);
  serveurs.push(server);
  const json = async <T>(p: string) => (await (await fetch(base + p)).json()) as T;
  return {
    artistes: await json<Artiste[]>('/api/artwork-artists'),
    oeuvres: await json<{ id: string; artist: string }[]>('/api/artworks'),
    une: await json<{ artist: string }>('/api/artworks/aw-004'),
  };
}

describe('dist-server — artistes des e2e de mise en page (L146)', () => {
  it('sans option : le seed, 4 artistes, « Games Workshop » en tête', async () => {
    const { artistes, oeuvres, une } = await lire();
    expect(artistes.map((a) => a.name)).toEqual(['Games Workshop', ...artistes.slice(1).map((a) => a.name)]);
    expect(artistes).toHaveLength(4);
    expect(oeuvres.find((o) => o.id === 'aw-004')!.artist).toBe('Games Workshop');
    expect(une.artist).toBe('Games Workshop');
  });

  it('avec `artistes` : chaque œuvre, la fiche et la liste des artistes suivent le jeu de test (au moins 6 artistes)', async () => {
    const { artistes, oeuvres, une } = await lire({ artistes: ARTISTES_MISE_EN_PAGE });
    for (const o of oeuvres) expect(o.artist).toBe(ARTISTES_MISE_EN_PAGE[o.id]);
    expect(une.artist).toBe('Wayne England');
    expect(artistes.length).toBeGreaterThanOrEqual(6);
    expect(artistes.reduce((t, a) => t + a.artworkCount, 0)).toBe(oeuvres.length);
  });
});
