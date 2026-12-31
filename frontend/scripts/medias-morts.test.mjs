// L293 — scripts/medias-morts.mjs sans réseau. Les réponses ci-dessous sont celles que YouTube (oEmbed) et l'API
// MediaWiki de warhammer40k.fandom.com ont rendues le 2026-12-30, recopiées et réduites aux champs lus : titre et statut
// pour une vidéo, `query` pour une image. Seules les coupures (réseau, 429, 500) sont fabriquées, faute de les provoquer.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RACINE, catalogue, classerOembed, controlerImages, controlerVideos, rapport, requetesDuCode, requetesDuSeed, videosDuCatalogue,
} from '../../scripts/medias-morts.mjs';
import { viderCacheWiki } from '../../backend/src/modules/wiki-image/fandom-lookup.ts';

const VIVANTE = 'https://www.youtube.com/watch?v=AEGP8Vi6_k4';
const SUPPRIMEE = 'https://www.youtube.com/watch?v=JpK4fcFNKbM';
const PRIVEE = 'https://www.youtube.com/watch?v=yZIXLfi8CZQ';
const SANS_INTEGRATION = 'https://www.youtube.com/watch?v=MeJVWBSsPAY';
const OEMBED = {
  [VIVANTE]: [200, JSON.stringify({ title: 'Astartes II Final Trailer | Warhammer+', author_name: 'Warhammer 40,000', type: 'video' })],
  [SUPPRIMEE]: [404, 'Not Found'],
  [PRIVEE]: [403, 'Forbidden'],
  [SANS_INTEGRATION]: [401, 'Unauthorized'],
};

const page = (pageid, title, fichier) => ({ pageid, ns: 0, title, ...(fichier && { thumbnail: { source: `https://static.wikia.nocookie.net/warhammer40k/images/${fichier}` } }) });
const PAGES = {
  'Tyranid Warrior': page(1577, 'Tyranid Warrior', '6/6c/Kraken_Tyranid_Warrior.jpg'),
  Immaterium: page(36, 'Immaterium', '3/36/Waves_of_the_Warp.jpg'),
  Warp: page(46, 'Warp'),
  'House Malinax': page(69296, 'House Malinax', '1/13/House_Malinax_Icon_Fancy.png'),
  // Fichier du wiki demandé par son titre, réponse du 2026-12-31.
  'File:Knight Paladin.png': { ...page(63644, 'File:Knight Paladin.png', '6/6a/Knight_Paladin.png'), ns: 6 },
};
const REFUS_API = { error: { code: 'missingparam', info: 'The "srsearch" parameter must be set.' } };

/** L'API MediaWiki : pages par titre (première lettre mise en capitale, comme elle le fait), et résultats de recherche. */
function wiki(url, recherche = {}) {
  const p = new URL(url).searchParams;
  if (p.get('list') === 'search') {
    return { query: { search: (recherche[p.get('srsearch')] ?? []).map((title) => ({ ns: 0, title })) } };
  }
  const titres = p.get('titles').split('|');
  const normalized = titres.map((from) => ({ from, to: from[0].toUpperCase() + from.slice(1) })).filter((n) => n.from !== n.to);
  const pages = {};
  let absente = 0;
  for (const t of titres) {
    const titre = t[0].toUpperCase() + t.slice(1);
    const trouvee = PAGES[titre];
    pages[trouvee ? trouvee.pageid : --absente] = trouvee ?? { ns: 0, title: titre, missing: '' };
  }
  return { query: { ...(normalized.length && { normalized }), pages } };
}

const json = (corps) => new Response(JSON.stringify(corps), { status: 200 });
let demandes;
const reseau = (repondre) => {
  demandes = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    demandes.push(String(url));
    return repondre(String(url), demandes.length);
  }));
};
const oembed = (url) => {
  const [status, corps] = OEMBED[new URL(url).searchParams.get('url')];
  return new Response(corps, { status });
};

beforeEach(() => viderCacheWiki());
afterEach(() => vi.unstubAllGlobals());

describe('vidéos : réponse oEmbed', () => {
  const vite = { pause: 0 };
  const etats = async (urls) => (await controlerVideos(urls.map((url) => ({ url, fiches: ['x'] })), vite)).map((v) => v.etat);

  it('vivante, supprimée, privée, intégration refusée', async () => {
    reseau(oembed);
    expect(await etats([VIVANTE, SUPPRIMEE, PRIVEE, SANS_INTEGRATION])).toEqual(['vivante', 'supprimée', 'privée', 'vivante']);
  });

  it.each([
    ['réseau coupé', () => { throw new TypeError('fetch failed'); }],
    ['429', () => new Response('', { status: 429 })],
    ['500', () => new Response('', { status: 500 })],
    ['200 sans titre (page de blocage)', () => new Response('<html>', { status: 200 })],
  ])('%s : non vérifié, jamais mort', async (_, repondre) => {
    reseau(repondre);
    expect(await etats([VIVANTE, SUPPRIMEE])).toEqual(['non vérifié', 'non vérifié']);
  });

  it('un 403 ou un 404 rendu à tout le monde ne tue personne : aucune vidéo témoin ne répond', async () => {
    reseau(() => new Response('Forbidden', { status: 403 }));
    expect(await etats([VIVANTE, PRIVEE])).toEqual(['non vérifié', 'non vérifié']);
    reseau(() => new Response('Not Found', { status: 404 }));
    expect(await etats([VIVANTE, SUPPRIMEE])).toEqual(['non vérifié', 'non vérifié']);
  });

  it('le témoin cesse de répondre entre-temps : le mort du premier passage n’est plus sûr', async () => {
    reseau((url, n) => (n <= 2 ? oembed(url) : new Response('Not Found', { status: 404 })));
    expect(await etats([VIVANTE, SUPPRIMEE])).toEqual(['vivante', 'non vérifié']);
  });

  it('une panne passagère : la seconde réponse compte', async () => {
    reseau((url, n) => (n === 2 ? new Response('', { status: 503 }) : oembed(url)));
    expect(await etats([SANS_INTEGRATION, VIVANTE])).toEqual(['vivante', 'vivante']);
  });

  it('code seul : un statut inconnu reste non vérifié', () => {
    expect(classerOembed(302, null)).toBe('non vérifié');
    expect(classerOembed(400, null)).toBe('supprimée');
  });
});

describe('images : réponse du wiki', () => {
  const vite = { pause: 0, pauseRefus: 0 };
  const im = (...requetes) => requetes.map((requete) => ({ requete, source: 'x' }));
  const etats = async (liste) => Object.fromEntries((await controlerImages(liste, vite)).map((i) => [i.requete, i.etat]));

  it('page avec image, première lettre en minuscule, page sans image rattrapée par la recherche, image nulle', async () => {
    reseau((url) => json(wiki(url, { 'Warp warhammer 40k': ['Immaterium'], 'Tyranid Warrior hive warhammer 40k': ['Warp'] })));
    expect(await etats(im('Tyranid Warrior', 'immaterium', 'Warp', 'Tyranid Warrior hive'))).toEqual({
      'Tyranid Warrior': 'vivante', immaterium: 'vivante', Warp: 'vivante', 'Tyranid Warrior hive': 'image nulle',
    });
  });

  it('un fichier du wiki demandé par son titre « File:… » : vivant s’il existe, mort sinon', async () => {
    // Réponse du 2026-12-31 à ce titre de fichier absent : la recherche libre propose d'abord la page d'une autre Maison.
    const absent = 'File:HouseTaranisKnightPaladinOrksXX.png';
    reseau((url) => json(wiki(url, { [`${absent} warhammer 40k`]: ['House Malinax', 'Great Unclean One', 'House Donar'] })));
    expect(await etats(im('File:Knight Paladin.png', absent))).toEqual({ 'File:Knight Paladin.png': 'vivante', [absent]: 'image nulle' });
  });

  it('demande les pages par lots de 50, pas une par une', async () => {
    reseau((url) => json({ query: { pages: Object.fromEntries(new URL(url).searchParams.get('titles').split('|').map((t, i) => [i + 1, page(i + 1, t, 'x.jpg')])) } }));
    const r = await etats(im(...Array.from({ length: 120 }, (_, i) => `Page ${i}`)));
    expect(new Set(Object.values(r))).toEqual(new Set(['vivante']));
    expect(demandes).toHaveLength(3);
  });

  it('une requête avec « | » (séparateur de titres) est demandée seule, sans fausser le lot', async () => {
    reseau((url) => json(wiki(url)));
    const r = await etats(im('Tyranid Warrior', 'Tyranid Warrior|Immaterium'));
    expect(r['Tyranid Warrior']).toBe('vivante');
    expect(new URL(demandes[0]).searchParams.get('titles')).toBe('Tyranid Warrior');
  });

  it.each([
    ['réseau coupé', () => { throw new TypeError('fetch failed'); }],
    ['429', () => new Response('', { status: 429 })],
    ['refus rendu avec un statut 200', () => json(REFUS_API)],
  ])('%s : non vérifié, jamais nul, et on cesse vite d’insister', async (_, repondre) => {
    reseau(repondre);
    const r = await etats(im('Immaterium', 'Warp', ...Array.from({ length: 60 }, (_x, i) => `Page ${i}`)));
    expect(new Set(Object.values(r))).toEqual(new Set(['non vérifié']));
    expect(demandes.length).toBeLessThanOrEqual(5);
  });

  it('nulle une fois puis trouvée : vivante ; nulle une fois puis refusée : non vérifiée', async () => {
    let recherches = 0;
    reseau((url) => {
      const cherche = url.includes('list=search');
      return json(wiki(url, cherche && ++recherches > 1 ? { 'Warp warhammer 40k': ['Immaterium'] } : {}));
    });
    expect(await etats(im('Warp'))).toEqual({ Warp: 'vivante' });

    viderCacheWiki();
    recherches = 0;
    reseau((url) => {
      if (url.includes('list=search')) recherches++;
      return recherches > 1 ? new Response('', { status: 429 }) : json(wiki(url));
    });
    expect(await etats(im('Warp'))).toEqual({ Warp: 'non vérifié' });
  });
});

describe('au fil de l’eau : un passage coupé a déjà nommé ce qu’il a vu', () => {
  it('une vidéo morte est dite avant que la suivante soit demandée', async () => {
    const vu = [];
    reseau((url) => { vu.push(new URL(url).searchParams.get('url')); return oembed(url); });
    const dire = (l) => vu.push(l);
    await controlerVideos([SUPPRIMEE, VIVANTE].map((url) => ({ url, fiches: ['x'] })), { pause: 0, dire });
    expect(vu.slice(0, 3)).toEqual([SUPPRIMEE, `… SUPPRIMÉE ? ${SUPPRIMEE} — x (à confirmer)`, VIVANTE]);
  });

  it('une image nulle est dite avant que la suivante soit demandée, et l’avancement est donné', async () => {
    const vu = [];
    reseau((url) => { vu.push(url); return json(wiki(url)); });
    await controlerImages([{ requete: 'Warp', source: 'x' }, { requete: 'Autre', source: 'y' }], { pause: 0, pauseRefus: 0, dire: (l) => vu.push(l) });
    const dite = vu.indexOf('… IMAGE NULLE ? « Warp » — x (à confirmer)');
    expect(dite).toBeGreaterThan(0);
    expect(vu.findIndex((l) => l.includes('Autre+warhammer') || l.includes('Autre%20warhammer'))).toBeGreaterThan(dite);
    expect(vu).toContain('… images : 0 trouvées par lots, 2 à demander une à une');
  });
});

describe('rapport et code de sortie', () => {
  const v = (etat) => ({ url: 'u', fiches: ['f'], etat, detail: 'd' });
  const i = (etat) => ({ requete: 'q', source: 's', etat, detail: 'd' });
  const fois = (n, x) => Array.from({ length: n }, () => x);

  it.each([
    ['tout vivant', [v('vivante')], [i('vivante')], 0],
    ['vidéo supprimée', [v('vivante'), v('supprimée')], [i('vivante')], 1],
    ['vidéo privée', [v('vivante'), v('privée')], [i('vivante')], 1],
    ['image nulle', [v('vivante')], [i('vivante'), i('image nulle')], 1],
    ['un dixième non vérifié : isolé, toléré', [v('vivante')], [...fois(18, i('vivante')), ...fois(2, i('non vérifié'))], 0],
    ['plus d’un dixième non vérifié : contrôle incomplet', [v('vivante')], [...fois(17, i('vivante')), ...fois(3, i('non vérifié'))], 2],
    ['de même pour les vidéos', [...fois(8, v('vivante')), ...fois(2, v('non vérifié'))], [i('vivante')], 2],
    ['une mort l’emporte sur un contrôle incomplet', [v('vivante')], [i('image nulle'), i('vivante'), i('non vérifié')], 1],
    ['aucune image vérifiée : le contrôle n’a rien vu', [v('vivante')], [i('non vérifié')], 2],
    ['une mort l’emporte sur une famille aveugle', [v('supprimée')], [i('non vérifié')], 1],
    ['catalogue vide : rien vu non plus', [], [i('vivante')], 2],
  ])('%s', (_, videos, images, code) => expect(rapport({ videos, images }).code).toBe(code));

  it('dit chaque mort et chaque non vérifié, avec la fiche qui le porte', () => {
    const { lignes } = rapport({ videos: [v('vivante'), v('privée')], images: [{ ...i('image nulle'), requete: 'Warp' }, i('non vérifié')] });
    expect(lignes).toEqual([
      'vidéos : 2 au catalogue, 2 vérifiées, dont 1 mortes ; 0 non vérifiées', '  PRIVÉE u — f — d',
      'images : 2 au catalogue, 1 vérifiées, dont 1 mortes ; 1 non vérifiées', '  IMAGE NULLE « Warp » — s — d', '  NON VÉRIFIÉ « q » — s — d',
      'Contrôle incomplet (plus d’un dixième non vérifié) : images. Ce n’est pas une preuve de mort ; relancer plus tard.',
    ]);
  });

  it('une option inconnue est refusée sans rien demander', () => {
    const r = spawnSync(process.execPath, [join(RACINE, 'scripts/medias-morts.mjs'), '--video'], { encoding: 'utf8' });
    expect(r.status).toBe(64);
    expect(r.stderr).toContain('--video');
  });
});

describe('catalogue lu dans le dépôt', () => {
  const { videos, images } = catalogue();
  const requetes = new Map(images.map((i) => [i.requete, i.source]));

  it('toutes les vidéos du seed, par leur lecteur et par leur lien', () => {
    const seed = JSON.parse(readFileSync(join(RACINE, 'backend/seed/videos.json'), 'utf8'));
    const lues = videos.flatMap((x) => x.fiches).join('\n');
    for (const x of seed.filter((s) => s.embedId)) expect(lues, x.id).toContain(`${x.id} «`);
    expect(videos.map((x) => x.url)).toContain('https://www.youtube.com/playlist?list=PLSWAxTw0FAGxkkqmuroxMwN5LviaBosJ5');
    // Le lien et le lecteur d'une fiche peuvent viser deux vidéos : les deux sont contrôlées.
    expect(videosDuCatalogue([{ id: 'a', titre: 't', embedId: 'AEGP8Vi6_k4', url: 'https://youtu.be/JpK4fcFNKbM' }])).toHaveLength(2);
  });

  it.each([
    ['Knight Paladin', 'backend/seed/god-machines.json#knight-paladin'],
    ['File:Knight Paladin.png', 'backend/seed/god-machines.json#knight-paladin'],
    ['Immaterium', 'backend/seed/lore-concepts.json#warp'],
    ['Tyranid Warrior', 'frontend/src/app/features/faction'],
    ['Imperium of Man Adeptus Terra Holy Terra', 'lore-civilians.component.ts'],
    ['Space Marine warhammer 40k', 'gallery.component.ts'],
  ])('« %s » vient de %s', (q, source) => expect(requetes.get(q)).toContain(source));

  it('ni fichier local, ni adresse, ni champ qu’aucune page ne demande', () => {
    expect([...requetes.keys()].filter((q) => /^https?:|^(?!File:).*\.(jpg|png|svg)$/.test(q))).toEqual([]);
    // « File:… » est un titre de page du wiki, pas un fichier du site : il est contrôlé comme les autres.
    const titans = [{ id: 'a', galleryQueries: ['File:A.png', 'a.png', 'images/b.JPG', 'https://x.org/File:c.png'] }];
    expect([...requetesDuSeed({ titans }).keys()]).toEqual(['File:A.png']);
    expect([...requetes.values()].filter((s) => /artworks\.json|artwork-collections/.test(s))).toEqual([]);
  });

  it('une unité qui a son image locale ne demande rien au wiki, une autre demande sa requête ou son nom', () => {
    const units = [{ id: 'a', nom: 'Alpha', wikiQuery: 'Page A' }, { id: 'b', nom: 'Bêta', wikiQuery: 'Page B' }, { id: 'c', nom: 'Gamma' }];
    expect([...requetesDuSeed({ units }, (id) => id === 'a').keys()]).toEqual(['Page B', 'Gamma']);
  });

  it('le code : tables par identifiant, constantes et appels directs, apostrophes comprises', () => {
    const code = `const FACTION_WIKI: Record<string, string> = {\n  'tau': "T'au Empire",\n  orks: 'Ork Warboss',\n};\nconst HERO_QUERY = 'Terra';\nthis.s.getWikiImage('Khorne');\nx = { wikiQuery: 'O\\'Shovah' };`;
    expect([...requetesDuCode('f.ts', code).keys()]).toEqual(["T'au Empire", 'Ork Warboss', 'Terra', 'Khorne', "O'Shovah"]);
  });
});

describe('workflow hebdomadaire', () => {
  const yml = readFileSync(join(RACINE, '.github/workflows/medias-morts.yml'), 'utf8');

  it('une fois par semaine ou à la main, jamais sur un push ni une PR', () => {
    const on = /^on:\n((?: .*\n)+)/m.exec(yml)[1];
    expect(on.match(/^ {2}\w+/gm).map((x) => x.trim())).toEqual(['schedule', 'workflow_dispatch']);
    expect(on.match(/cron: '(.*)'/g)).toHaveLength(1);
    expect(on).toMatch(/cron: '\d+ \d+ \* \* [0-6]'/); // un seul jour de la semaine
  });

  it('joue le script, et son code de sortie décide', () => {
    expect(yml).toMatch(/^ {8}run: node scripts\/medias-morts\.mjs$/m);
    expect(yml).not.toMatch(/continue-on-error|\|\| true/);
  });
});
