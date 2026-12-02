/**
 * L31/L32/L42 — serveur de test pour les specs navigateur (`*.e2e.spec.ts`, environnement node) :
 * sert l'application construite (dist) et une API bouchonnée tirée de `backend/seed` (lecture
 * seule, aucune requête externe ; `/api/wiki-image` répond « pas d'image »). L134 : les unités portent `imageLocale`
 * et les images locales de `backend/public` sont servies, comme par le backend.
 */
import { createServer, type Server } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

export const FRONTEND = resolve(__dirname, '../..');
export const DIST = join(FRONTEND, 'dist/frontend/browser');
const SEED = resolve(FRONTEND, '../backend/seed');
/** Images locales d'unités embarquées dans l'image backend (`backend/public/datasheets` et `portraits`). */
const PUBLIC = resolve(FRONTEND, '../backend/public');
type DossierImages = 'datasheets' | 'portraits';

/** Vrai si l'application est construite ET plus récente que chacune des sources données. */
export function distState(sources: string[]): { built: boolean; stale: boolean } {
  const index = join(DIST, 'index.html');
  const built = existsSync(index);
  const stale = built && sources.some((s) => statSync(join(FRONTEND, s)).mtimeMs > statSync(index).mtimeMs);
  return { built, stale };
}

const COLLECTIONS: Record<string, string> = {
  factions: 'factions.json',
  subfactions: 'subfactions.json',
  units: 'units.json',
  series: 'series.json',
  videos: 'videos.json',
  channels: 'channels.json',
  artworks: 'artworks.json',
  'artwork-collections': 'artwork-collections.json',
  'timeline-events': 'timeline-events.json',
  lore: 'lore-feed.json',
  'lore/all': 'lore-feed.json',
  'lore/emperor': 'emperor.json',
  'lore/primarchs': 'primarchs.json',
  'lore/chaos-gods': 'chaos-gods.json',
  'lore/imperial-orgs': 'imperial-orgs.json',
  'lore/concepts': 'lore-concepts.json',
  'lore/equipment': 'equipment.json',
  'lore/ships': 'legendary-ships.json',
  'lore/god-machines': 'god-machines.json',
  'lore/saints': 'living-saints.json',
};
const OBJECTS = ['demo', 'wiki-image', 'image-meta'];
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/** Les extensions de frontend/nginx.conf dont un fichier absent répond 404 (L51) et non le repli HTML. */
const RESSOURCE = /\.(?:js|mjs|css|map|json|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|eot)$/i;

const cache = new Map<string, unknown>();
function seed(file: string): unknown {
  if (!cache.has(file)) cache.set(file, JSON.parse(readFileSync(join(SEED, file), 'utf8')));
  return cache.get(file);
}

/** Options d'un serveur de test. */
export interface OptionsDistServer {
  /** L146 : artiste de chaque œuvre du catalogue (id → nom) à la place du seed, pour les e2e de mise en page. */
  artistes?: Readonly<Record<string, string>>;
}

/** Œuvres du catalogue, artistes remplacés par `artistes` (copies : le seed en cache n'est jamais modifié). */
function oeuvres(o: OptionsDistServer): { id: string; artist: string }[] {
  const liste = seed('artworks.json') as { id: string; artist: string }[];
  return o.artistes ? liste.map((a) => ({ ...a, artist: o.artistes![a.id] ?? a.artist })) : liste;
}

/** Artistes du catalogue, triés par nombre d'œuvres (copie de `ArtworksService.deriveArtists`). */
function artists(o: OptionsDistServer): { id: string; name: string; artworkCount: number }[] {
  const counts = new Map<string, number>();
  for (const a of oeuvres(o)) counts.set(a.artist, (counts.get(a.artist) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, artworkCount]) => ({ id: name.toLowerCase().replace(/\s+/g, '-'), name, artworkCount }))
    .sort((a, b) => b.artworkCount - a.artworkCount);
}

/** Identifiants des images d'un dossier (copie de `ImagesService.listUnitImageIds`, relu à chaque requête comme lui). */
function idsImages(dir: DossierImages): string[] {
  try {
    return readdirSync(join(PUBLIC, dir)).filter((n) => n.endsWith('.jpg')).map((n) => n.slice(0, -4)).sort();
  } catch {
    return [];
  }
}

/**
 * L134 : `imageLocale` de chaque unité, calculé comme `UnitsController` (fiche, sinon portrait, sinon null) ; copie de
 * l'unité, le seed en cache n'est jamais modifié. Sans ce champ, les e2e passaient par le repli index + HEAD.
 */
function avecImagesLocales(data: unknown): unknown {
  const fiches = new Set(idsImages('datasheets'));
  const portraits = new Set(idsImages('portraits'));
  const un = (u: { id: string }) => ({ ...u, imageLocale: fiches.has(u.id) ? 'fiche' : portraits.has(u.id) ? 'portrait' : null });
  return Array.isArray(data) ? data.map(un) : un(data as { id: string });
}

/** Fichier JPEG d'une image locale d'unité (`GET|HEAD /api/images/<dossier>/:id`, comme `ImagesController`), sinon null. */
function imageLocale(p: string): string | null {
  const m = /^images\/(datasheets|portraits)\/([\w-]+)$/.exec(p);
  if (!m) return null;
  const file = join(PUBLIC, m[1], `${m[2]}.jpg`);
  return existsSync(file) ? file : null;
}

function api(path: string, query: URLSearchParams, o: OptionsDistServer): [number, unknown] {
  const p = path.replace(/^\/api\//, '').replace(/\/$/, '');
  // Image locale absente : 404 comme le backend (le fichier présent est servi avant, par `startDistServer`).
  if (/^images\/(datasheets|portraits)\//.test(p)) return [404, { statusCode: 404 }];
  if (p === 'images/unit-images') return [200, { datasheets: idsImages('datasheets'), portraits: idsImages('portraits') }]; // L222
  if (OBJECTS.some((o) => p === o || p.startsWith(o + '/'))) return [200, p.startsWith('wiki-image') ? { imageUrl: null } : {}];
  if (p === 'artwork-artists') return [200, artists(o)]; // L239 : même dérivation que ArtworksService (backend)
  if (COLLECTIONS[p]) {
    let data = p === 'artworks' ? oeuvres(o) : seed(COLLECTIONS[p]);
    const fid = query.get('factionId');
    if (fid && Array.isArray(data)) data = data.filter((x: { factionId?: string }) => x.factionId === fid);
    return [200, p === 'units' ? avecImagesLocales(data) : data];
  }
  const m = /^(.*)\/([^/]+)$/.exec(p);
  if (m && COLLECTIONS[m[1]]) {
    const item = ((m[1] === 'artworks' ? oeuvres(o) : seed(COLLECTIONS[m[1]])) as { id: string }[]).find((x) => x.id === m[2]);
    if (!item) return [404, { statusCode: 404 }];
    return [200, m[1] === 'units' ? avecImagesLocales(item) : item];
  }
  return [200, []];
}

export async function startDistServer(options: OptionsDistServer = {}): Promise<{ base: string; server: Server }> {
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    const path = normalize(decodeURIComponent(url.pathname));
    const jpeg = path.startsWith('/api/') ? imageLocale(path.slice('/api/'.length)) : null;
    if (jpeg) {
      res.writeHead(200, { 'content-type': 'image/jpeg' }).end(req.method === 'HEAD' ? undefined : readFileSync(jpeg));
      return;
    }
    if (path.startsWith('/api/')) {
      const [status, body] = api(path, url.searchParams, options);
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      return;
    }
    let file = join(DIST, path);
    if (path.includes('..') || !existsSync(file) || statSync(file).isDirectory()) {
      if (RESSOURCE.test(path)) {
        res.writeHead(404, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end('Not found');
        return;
      }
      file = join(DIST, 'index.html');
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return { base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, server };
}
