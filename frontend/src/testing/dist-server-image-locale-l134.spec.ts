// @vitest-environment node
// L134 (revue, constat 2) — le serveur des e2e calcule `imageLocale` comme `UnitsController`, et le nom du champ est le
// même aux quatre endroits qui l'écrivent : modèle et contrôleur du backend, modèle du frontend, serveur des e2e.
// Renommer le champ d'un seul côté laissait tous les tests verts (le frontend retombait sur l'index + HEAD).
// N'a pas besoin de l'application construite : seule l'API bouchonnée est interrogée.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { FRONTEND, startDistServer } from './dist-server';

const BACKEND = resolve(FRONTEND, '../backend');
const lire = (p: string) => readFileSync(p, 'utf8');
const ids = (dir: string) => readdirSync(join(BACKEND, 'public', dir)).filter((n) => n.endsWith('.jpg')).map((n) => n.slice(0, -4));
const seed = JSON.parse(lire(join(BACKEND, 'seed/units.json'))) as { id: string; factionId: string; imageLocale?: unknown }[];

describe('contrat imageLocale (L134)', () => {
  it('même nom de champ dans le modèle et le contrôleur du backend, le modèle du frontend et le serveur des e2e', () => {
    const modeleBack = /(\w+)\?:\s*UnitImageKind;/.exec(lire(join(BACKEND, 'src/modules/units/unit.model.ts')))?.[1];
    const controleur = /\{\s*\.\.\.u,\s*(\w+):\s*kind\(u\.id\)\s*\}/.exec(lire(join(BACKEND, 'src/modules/units/units.controller.ts')))?.[1];
    const modeleFront = /(\w+)\?:\s*'fiche'\s*\|\s*'portrait'\s*\|\s*null;/.exec(lire(join(FRONTEND, 'src/app/core/models/models.ts')))?.[1];
    const serveur = /\(\{\s*\.\.\.u,\s*(\w+):\s*fiches\.has/.exec(lire(join(FRONTEND, 'src/testing/dist-server.ts')))?.[1];
    expect({ modeleBack, controleur, modeleFront, serveur }).toEqual({
      modeleBack: 'imageLocale', controleur: 'imageLocale', modeleFront: 'imageLocale', serveur: 'imageLocale',
    });
    expect(lire(join(BACKEND, 'src/modules/units/unit.model.ts'))).toMatch(/type UnitImageKind = 'fiche' \| 'portrait' \| null;/);
  });
});

describe('serveur des e2e — imageLocale et images locales comme le backend (L134)', () => {
  let base = '';
  let server: Server;
  beforeAll(async () => ({ base, server } = await startDistServer()));
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const attendu = (id: string) => (ids('datasheets').includes(id) ? 'fiche' : ids('portraits').includes(id) ? 'portrait' : null);

  it('GET /api/units : chaque unité porte la valeur que donneraient les dossiers (fiches et portraits présents)', async () => {
    const all = (await (await fetch(`${base}/api/units`)).json()) as { id: string; imageLocale: unknown }[];
    expect(all.length).toBe(seed.length);
    for (const u of all) expect([u.id, u.imageLocale]).toEqual([u.id, attendu(u.id)]);
    const valeurs = new Set(all.map((u) => u.imageLocale));
    expect(valeurs.has('fiche') && valeurs.has('portrait')).toBe(true);
    // Le seed reste brut : le champ est ajouté à la réponse, jamais écrit dans les données en cache.
    expect(seed.some((u) => 'imageLocale' in u)).toBe(false);
  });

  it('GET /api/units?factionId= et /api/units/:id portent aussi le champ ; id inconnu → 404', async () => {
    const csm = (await (await fetch(`${base}/api/units?factionId=chaos-space-marines`)).json()) as { id: string; factionId: string; imageLocale: unknown }[];
    expect(csm.length).toBeGreaterThan(0);
    expect(csm.every((u) => u.factionId === 'chaos-space-marines' && u.imageLocale === attendu(u.id))).toBe(true);
    expect((await (await fetch(`${base}/api/units/sm-tactique`)).json()).imageLocale).toBe('fiche');
    expect((await (await fetch(`${base}/api/units/csm-horus`)).json()).imageLocale).toBe('portrait');
    expect((await fetch(`${base}/api/units/absente`)).status).toBe(404);
    expect((await (await fetch(`${base}/api/factions/space-marines`)).json())).not.toHaveProperty('imageLocale');
  });

  it.each([
    ['datasheets', 'sm-tactique'],
    ['portraits', 'csm-horus'],
  ])('GET /api/images/%s/%s : le JPEG du dépôt ; HEAD : 200 sans corps', async (dir, id) => {
    const get = await fetch(`${base}/api/images/${dir}/${id}`);
    expect(get.status).toBe(200);
    expect(get.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await get.arrayBuffer()).equals(readFileSync(join(BACKEND, 'public', dir, `${id}.jpg`)))).toBe(true);
    const head = await fetch(`${base}/api/images/${dir}/${id}`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect((await head.arrayBuffer()).byteLength).toBe(0);
  });

  it.each([
    'datasheets/absente', 'portraits/absente', 'portraits/sm-tactique', 'datasheets/csm-horus', 'datasheets/sm-tactique.jpg',
  ])('GET /api/images/%s : 404 (aucun fichier de ce nom dans ce dossier)', async (p) => {
    expect((await fetch(`${base}/api/images/${p}`)).status).toBe(404);
  });

  it('GET /api/images/unit-images : l\'index L222 des deux dossiers', async () => {
    const idx = await (await fetch(`${base}/api/images/unit-images`)).json();
    expect(idx).toEqual({ datasheets: ids('datasheets').sort(), portraits: ids('portraits').sort() });
  });
});
