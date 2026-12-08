// @vitest-environment node
// L277 (QA prod du 02-12) : docs/qa/expectations.md attendait « 39 œuvres et 20 artistes » sur /gallery
// alors que L146 avait ramené le catalogue à 34 œuvres et 4 artistes. Chaque nombre du catalogue écrit
// dans la section /gallery (et dans le compte « Œuvres » de l'accueil) est comparé ici au seed servi
// par l'API, avec la même dérivation que le backend : une attente qui dérive des données échoue ici,
// pas en QA. Les images personnelles (volume de prod) ne sont pas dans le dépôt : seul leur ajout au
// catalogue est vérifié (catalogue + perso = total écrit).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const racine = resolve(__dirname, '../../../../..');
const lire = (p: string) => readFileSync(resolve(racine, p), 'utf8');
const md = lire('docs/qa/expectations.md');

interface Oeuvre { artist: string; collectionId?: string; category?: string; extraCategories?: string[] }
const oeuvres: Oeuvre[] = JSON.parse(lire('backend/seed/artworks.json'));
const collections: { id: string; name: string }[] = JSON.parse(lire('backend/seed/artwork-collections.json'));

function section(titre: string): string {
  const start = md.indexOf(`\n## ${titre}\n`);
  if (start < 0) return '';
  const fin = md.indexOf('\n## ', start + 1);
  return md.slice(start, fin < 0 ? undefined : fin);
}

// Même dérivation que ArtworksService (deriveArtists, deriveCollections).
const artistes = [...new Set(oeuvres.map((o) => o.artist))];
const nonVides = collections
  .map((c) => ({ ...c, count: oeuvres.filter((o) => o.collectionId === c.id).length }))
  .filter((c) => c.count > 0);
const categoriesCatalogue = new Set(oeuvres.flatMap((o) => [o.category, ...(o.extraCategories ?? [])].filter(Boolean)));

describe('L277 — attendus QA de /gallery tirés du seed', () => {
  const s = section('/gallery');
  const ligneStats = s.split('\n').find((l) => l.startsWith('- shows: les statistiques Œuvres et Artistes')) ?? '';

  it('la section et la ligne des statistiques existent', () => {
    expect(s).not.toBe('');
    expect(ligneStats).not.toBe('');
  });

  it('Œuvres : catalogue du seed + images perso = total écrit, repris par la pagination et l’accueil', () => {
    const m = /\/api\/artworks \+ \/api\/images, catalogue du seed plus images personnelles \((\d+) \+ (\d+) = (\d+) le (\d\d-\d\d)/.exec(ligneStats);
    expect(m, 'forme « catalogue + perso = total le JJ-MM »').not.toBeNull();
    const [, catalogue, perso, total, date] = m!;
    expect(Number(catalogue)).toBe(oeuvres.length);
    expect(Number(catalogue) + Number(perso)).toBe(Number(total));
    expect(s).toContain(`« ${total} résultats » le ${date}`);
    expect(s).toContain(`« 1–24 sur ${total} »`);
    expect(s).toContain(`(${total} le ${date}) est égal au nombre d'œuvres du bandeau`);
    expect(section('/')).toContain(`/api/artworks + /api/images : ${catalogue} + ${perso} = ${total} le ${date}`);
  });

  it('Artistes : nombre et noms = artistes distincts du seed', () => {
    const m = /\((\d+) le \d\d-\d\d : ([^;]+);/.exec(ligneStats.slice(ligneStats.indexOf('Artistes =')));
    expect(m, 'forme « (N le JJ-MM : nom, nom…; »').not.toBeNull();
    expect(Number(m![1])).toBe(artistes.length);
    expect(m![2].split(/, /).map((n) => n.trim()).sort()).toEqual([...artistes].sort());
  });

  it('Collections : nombre et noms = collections non vides du seed, chacune avec son compte', () => {
    const m = /collections non vides de \/api\/artwork-collections \((\d+) le \d\d-\d\d : ([^;]+);/.exec(ligneStats);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(nonVides.length);
    expect(m![2].split(' et ').map((n) => n.trim()).sort()).toEqual(nonVides.map((c) => c.name).sort());
    expect(ligneStats).toContain(`Collections ${nonVides.length})`);
    for (const c of nonVides) expect(s).toContain(`${c.count} œuvres (${c.name})`);
  });

  it('Catégories : celles du catalogue sont comptées comme le seed', () => {
    expect(ligneStats).toMatch(new RegExp(`les ${categoriesCatalogue.size} du catalogue`));
  });

  it('plus de tri « Populaires » : la liste écrite = options du gabarit', () => {
    const gabarit = lire('frontend/src/app/features/gallery/gallery.component.ts');
    const options = [...(/data-testid="filtre-tri"[\s\S]*?<\/select>/.exec(gabarit)?.[0] ?? '').matchAll(/<option [^>]*>([^<]+)<\/option>/g)].map((o) => o[1]);
    expect(options).toEqual(['Ordre du catalogue', 'Titre (A — Z)', 'Artiste (A — Z)']);
    expect(s).toContain(`propose exactement ${options.map((o) => `« ${o} »`).join(', ').replace(/, (?=[^,]*$)/, ' et ')}`);
    expect(s).toMatch(/- never: un tri « Populaires »/);
    expect(s.replace(/- never: [^\n]*/g, '')).not.toMatch(/tri « Populaires »|Populaires »/);
  });

  it('plus aucun « 39 » ni « 20 » présenté comme le compte actuel', () => {
    expect(ligneStats).not.toMatch(/\(39 et 20 le 05-10\)/);
    expect(s).not.toContain('« 1–24 sur 39 »');
  });
});
