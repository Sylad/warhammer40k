// L39 — bibliothèque de l'audit des liens : inventaire STATIQUE de toutes les cibles de liens du site
// (gabarits Angular, code des composants, données d'amorçage) et vérification des liens internes
// contre la réalité (routes, identifiants des données, ancres, fichiers). Aucun réseau, aucun serveur.
//
// Utilisée par `scripts/liens.mjs` (rapport à la demande), `scripts/liens-crawl.mjs` (parcours de
// l'application en marche) et le test de garde `scripts/liens.test.mjs` (Vitest, porte).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lineOf, liensDuCode } from './liens-code.mjs';

export const FRONTEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = resolve(FRONTEND, '..');
/** L252 : rapports des scripts à la demande, dans le dépôt (dossier ignoré par git, `/tmp/` du `.gitignore`).
 *  Avant, `../../../tmp` visait le dossier parent du dépôt, absent dans un worktree : le script plantait
 *  à l'écriture, après tout le parcours. */
export const RAPPORTS = join(ROOT, 'tmp');
export const sortieParDefaut = (nom) => join(RAPPORTS, nom);
/** Écrit un rapport JSON en créant son dossier au besoin (sortie par défaut comme `--out`). */
export function ecrireRapport(chemin, donnees) {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, JSON.stringify(donnees, null, 1));
}
export const APP = join(FRONTEND, 'src/app');
export const SEED = join(ROOT, 'backend/seed');
export const PUBLIC = join(FRONTEND, 'public');
export const DATASHEETS = join(ROOT, 'backend/public/datasheets');

/** Classes de l'inventaire. */
export const CLASSES = {
  route: 'route interne',
  anchor: 'ancre interne',
  asset: 'fichier interne',
  api: 'ressource servie par l’API',
  external: 'URL externe',
};

// ---------------------------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------------------------

/**
 * Routes de l'application, lues dans `app.routes.ts` (toutes enfants de la mise en page) :
 * `{ path: '/x/:id', redirect, component }` — `component` = fichier du composant chargé.
 */
export function readRoutes(file = join(APP, 'app.routes.ts')) {
  const src = readFileSync(file, 'utf8');
  const out = [];
  const re = /\{\s*path:\s*'([^']*)'([^{}]*?(?:\{[^{}]*\}[^{}]*?)*)\}/g;
  let m;
  while ((m = re.exec(src))) {
    const [, path, body] = m;
    if (path === '' && /component:\s*MainLayoutComponent/.test(body)) continue;
    const redirect = /redirectTo:\s*'([^']*)'/.exec(body)?.[1] ?? (/redirectTo:/.test(body) ? '(fonction)' : null);
    const imp = /import\('\.\/([^']+)'\)/.exec(body)?.[1];
    out.push({ path: '/' + path, redirect, component: imp ? join(APP, imp + '.ts') : null });
  }
  return out;
}

/** Route (hors « ** ») qui sert ce chemin, ou null. */
export function matchRoute(routes, path) {
  const segs = path.split('/').filter(Boolean);
  for (const r of routes) {
    if (r.path === '/**') continue;
    const rs = r.path.split('/').filter(Boolean);
    if (rs.length !== segs.length) continue;
    if (rs.every((s, i) => s.startsWith(':') || s === segs[i])) return r;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Données
// ---------------------------------------------------------------------------------------------

export function loadSeed(dir = SEED) {
  const data = {};
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    data[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  }
  return data;
}

const ids = (list) => new Set((Array.isArray(list) ? list : []).map((x) => x.id));

/**
 * Identifiants valides par route paramétrée : ce que le backend sait servir (une fiche dont
 * l'identifiant n'est pas dans ces données affiche une page vide ou en erreur).
 */
export function routeIds(data) {
  return {
    '/factions/:id': ids(data.factions),
    '/units/:id': ids(data.units),
    '/subfactions/:id': ids(data.subfactions),
    '/lore/primarchs/:id': ids(data.primarchs),
    '/lore/ships/:id': ids(data['legendary-ships']),
    '/lore/titans/:id': ids(data['god-machines']),
    '/lore/saints/:id': ids(data['living-saints']),
    '/lore/timeline/:id': ids(data['timeline-events']),
    '/lore/equipment/:id': ids(data.equipment),
  };
}

/**
 * Ancres construites à partir des données (`[id]="x.id"` dans le gabarit de la page) : page →
 * { ids, binding } ; `binding` = expression qui DOIT figurer dans le gabarit (garde-fou : si la
 * page cesse de poser ces ancres, les liens vers elles deviennent morts).
 */
export function dataAnchors(data, news) {
  return {
    '/lore/concepts': { ids: ids(data['lore-concepts']), binding: '[id]="c.id"' },
    '/lore/chaos-gods': { ids: ids(data['chaos-gods']), binding: '[id]="god.id"' },
    '/nouveautes': { ids: new Set((news?.entries ?? []).map((e) => e.slug)), binding: 'news-anchor' },
  };
}

const T = (file, expr) => `frontend/src/app/features/${file}|${expr}`;

/**
 * Références entre données que l'interface rend en LIEN — chaque entrée : fichier d'amorçage,
 * chemin du champ, route de destination, et `templates` : les liens du code (« fichier|expression »)
 * qui lisent CE champ. Couplage vérifié dans les deux sens par checkInternal / staleDeclarations :
 * un lien construit avec un segment non littéral doit être déclaré ici (ou dans SELF_LINKS), vers
 * la même route ; une déclaration dont le lien a disparu échoue aussi.
 */
export const DATA_LINKS = [
  { seed: 'factions', field: 'notableHeroes[].unitId', to: '/units/:id', templates: [T('faction-detail/faction-detail.component.ts', 'h.unitId')] },
  { seed: 'factions', field: 'notableHeroes[].primarchId', to: '/lore/primarchs/:id', templates: [T('faction-detail/faction-detail.component.ts', 'h.primarchId')] },
  { seed: 'primarchs', field: 'subFactionId', to: '/subfactions/:id', templates: [T('primarch-detail/primarch-detail.component.ts', 'p.subFactionId')] },
  // Les apparentés sont chargés un par un (`r` = fiche obtenue) : lien sur r.id, valeurs vérifiées ici.
  { seed: 'primarchs', field: 'relatedPrimarchIds[]', to: '/lore/primarchs/:id', templates: [T('primarch-detail/primarch-detail.component.ts', 'r.id')] },
  { seed: 'subfactions', field: 'factionId', to: '/factions/:id', templates: [T('subfaction-detail/subfaction-detail.component.ts', 'd.subfaction.factionId')] },
  { seed: 'subfactions', field: 'primarchId', to: '/lore/primarchs/:id', templates: [T('subfaction-detail/subfaction-detail.component.ts', 'd.subfaction.primarchId')] },
  { seed: 'subfactions', field: 'parentSubFactionId', to: '/subfactions/:id', templates: [T('subfaction-detail/subfaction-detail.component.ts', 'd.parent.id')] },
  { seed: 'subfactions', field: 'unitIds[]', to: '/units/:id', templates: [T('subfaction-detail/subfaction-detail.component.ts', 'u.id')] },
  { seed: 'units', field: 'factionId', to: '/factions/:id', templates: [T('unit-detail/unit-detail.component.ts', 'f.id')] },
  { seed: 'units', field: 'relatedUnitIds[]', to: '/units/:id', templates: [T('unit-detail/unit-detail.component.ts', 'r.id')] },
  // Trois Chevaliers impériaux → « imperial-knights » : fiche jamais écrite ; la page n'affiche le
  // lien que si la faction existe (sinon le nom en texte). Le garde-fou doit rester dans le gabarit.
  {
    seed: 'god-machines', field: 'factionId', to: '/factions/:id', templates: [T('titan-detail/titan-detail.component.ts', 'm.factionId')],
    guard: { file: 'features/titan-detail/titan-detail.component.ts', marker: 'factionIds().has(m.factionId)' },
  },
  { seed: 'legendary-ships', field: 'factionId', to: '/factions/:id', templates: [T('ship-detail/ship-detail.component.ts', 's.factionId')] },
  { seed: 'legendary-ships', field: 'relatedPrimarchId', to: '/lore/primarchs/:id', templates: [T('ship-detail/ship-detail.component.ts', 's.relatedPrimarchId')] },
  { seed: 'equipment', field: 'factionIds[]', to: '/factions/:id', templates: [T('equipment-detail/equipment-detail.component.ts', 'fid')] },
  { seed: 'chaos-gods', field: 'primarchsCorrupted[].primarchId', to: '/lore/primarchs/:id', templates: [T('lore-chaos-gods/lore-chaos-gods.component.ts', 'p.primarchId')] },
  { seed: 'lore-concepts', field: 'relatedConcepts[].conceptId', to: '/lore/concepts#:id', templates: [T('lore-concepts/lore-concepts.component.ts', 'r.conceptId')] },
];

/**
 * Liens construits sur l'identifiant d'une fiche de la collection même que sert la route (liste,
 * suite d'une liste, palette Ctrl+K…) : l'identifiant existe par construction. `to` = route(s)
 * admise(s) pour cette expression ; une autre route fait échouer la garde.
 */
export const SELF_LINKS = {
  [T('faction-detail/faction-detail.component.ts', 'sf.id')]: { to: ['/subfactions/:id'] },
  [T('faction-detail/faction-detail.component.ts', 'u.id')]: { to: ['/units/:id'] },
  [T('factions/factions.component.ts', 'f.id')]: { to: ['/factions/:id'] },
  [T('lore-equipment/lore-equipment.component.ts', 'item.id')]: { to: ['/lore/equipment/:id'] },
  [T('lore-primarchs/lore-primarchs.component.ts', 'p.id')]: { to: ['/lore/primarchs/:id'] },
  [T('lore-saints/lore-saints.component.ts', 's.id')]: { to: ['/lore/saints/:id'] },
  [T('lore-ships/lore-ships.component.ts', 's.id')]: { to: ['/lore/ships/:id'] },
  [T('lore-timeline/lore-timeline.component.html', 'ev.id')]: { to: ['/lore/timeline/:id'] },
  [T('lore-titans/lore-titans.component.ts', 'm.id')]: { to: ['/lore/titans/:id'] },
  [T('subfaction-detail/subfaction-detail.component.ts', 's.id')]: { to: ['/subfactions/:id'] },
  // Popups de la carte : `id` vient de data-link-id, écrit depuis les zones vérifiées par galaxyLinks.
  [T('lore-galaxy/lore-galaxy.component.ts', '/lore/primarchs/${id}')]: { to: ['/lore/primarchs/:id'] },
  [T('lore-galaxy/lore-galaxy.component.ts', '/lore/timeline/${id}')]: { to: ['/lore/timeline/:id'] },
  [T('lore-galaxy/lore-galaxy.component.ts', '/lore/saints/${id}')]: { to: ['/lore/saints/:id'] },
  [T('lore-galaxy/lore-galaxy.component.ts', '/lore/ships/${id}')]: { to: ['/lore/ships/:id'] },
  'frontend/src/app/shared/components/command-palette/command-palette.component.ts|f.id': { to: ['/factions/:id'] },
  'frontend/src/app/shared/components/command-palette/command-palette.component.ts|p.id': { to: ['/lore/primarchs/:id'] },
  'frontend/src/app/shared/components/command-palette/command-palette.component.ts|s.id': { to: ['/lore/saints/:id', '/lore/ships/:id', '/subfactions/:id'] },
  'frontend/src/app/shared/components/command-palette/command-palette.component.ts|t.id': { to: ['/lore/titans/:id'] },
  'frontend/src/app/shared/components/command-palette/command-palette.component.ts|e.id': { to: ['/lore/timeline/:id', '/lore/equipment/:id'] },
};

/** Valeurs d'un champ « a[].b » / « a[] » / « a » d'un enregistrement. */
export function fieldValues(rec, field) {
  const renseignee = (v) => v != null && v !== '';
  let cur = [rec];
  for (const part of field.split('.')) {
    const arr = part.endsWith('[]');
    const key = arr ? part.slice(0, -2) : part;
    cur = cur.map((c) => c?.[key]).filter(renseignee).flatMap((v) => (arr ? (Array.isArray(v) ? v : []) : [v]));
  }
  return cur.filter(renseignee);
}

// ---------------------------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------------------------

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** Fichiers sources de l'application (ni tests ni specs). */
export function sourceFiles(dir = APP) {
  return walk(dir).filter((f) => /\.(ts|html)$/.test(f) && !/\.spec\.ts$|\.test\./.test(f));
}

const rel = (f) => relative(ROOT, f);

/** Liens trouvés dans le code de l'application (extraction : liens-code.mjs). */
export function codeLinks(files = sourceFiles()) {
  return liensDuCode(files, ROOT);
}

/** Liens construits depuis les données d'amorçage (DATA_LINKS) : une entrée par valeur. */
export function dataLinks(data, defs = DATA_LINKS) {
  const out = [];
  for (const d of defs) {
    const list = data[d.seed];
    if (!Array.isArray(list)) continue;
    for (const rec of list) {
      for (const v of fieldValues(rec, d.field)) {
        const target = d.to.replace(':id', v);
        out.push({ cls: d.to.includes('#') ? 'anchor' : 'route', target, source: `backend/seed/${d.seed}.json#${rec.id}.${d.field}`, ref: d });
      }
    }
  }
  return out;
}

/** Zones cliquables de la carte galactique (données de lore-galaxy.data.ts). */
export function galaxyLinks(
  file = join(APP, 'features/lore-galaxy/lore-galaxy.data.ts'),
  utils = join(APP, 'features/lore-galaxy/lore-galaxy.utils.ts'),
) {
  const src = readFileSync(file, 'utf8');
  const out = [];
  const paths = linkToPaths(utils);
  for (const m of src.matchAll(/linkTo:\s*\{\s*type:\s*'(\w+)',\s*id:\s*'([^']+)'\s*\}/g)) {
    const prefix = paths[m[1]];
    const source = `${rel(file)}:${lineOf(src, m.index)}`;
    // Type sans chemin dans linkToPath : lien vers « ? », signalé comme cassé.
    out.push({ cls: 'route', target: prefix ? prefix + m[2] : `?type-inconnu-${m[1]}`, source, ...(prefix ? {} : { dynamic: `type « ${m[1]} » absent de linkToPath` }) });
  }
  for (const m of src.matchAll(/conceptId:\s*'([^']+)'/g)) {
    out.push({ cls: 'anchor', target: `/lore/concepts#${m[1]}`, source: `${rel(file)}:${lineOf(src, m.index)}` });
  }
  return out;
}

/** Chemins de linkToPath (lore-galaxy.utils.ts) : « case 'x': return `/chemin/${link.id}` ». */
export function linkToPaths(utils = join(APP, 'features/lore-galaxy/lore-galaxy.utils.ts')) {
  const src = readFileSync(utils, 'utf8');
  const body = /function linkToPath\([^)]*\)[^{]*\{([\s\S]*?)\n\}/.exec(src)?.[1] ?? '';
  const out = {};
  for (const m of body.matchAll(/case\s+'(\w+)':\s*return\s*`([^`$]*)\$\{link\.id\}`/g)) out[m[1]] = m[2];
  return out;
}

/** Liens du HTML des Nouveautés (rendu par [innerHTML] sur /nouveautes, donc lus sur le JSON construit). */
export function newsLinks(news = readNews()) {
  const out = [];
  for (const e of news?.entries ?? []) {
    const source = `frontend/public/nouveautes-data/nouveautes.json#${e.slug}`;
    for (const m of (e.html ?? '').matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) out.push(...liensDeNouveaute(m[1].replace(/&amp;/g, '&'), source));
  }
  return out;
}

/** Lien(s) d'une adresse du HTML des Nouveautés : une route écrite avec son ancre donne les deux. */
function liensDeNouveaute(h, source) {
  if (/^https?:\/\//.test(h)) return [{ cls: 'external', target: h, source }];
  if (h.startsWith('#')) return [{ cls: 'anchor', target: `/nouveautes${h}`, source, bare: true, click: null }];
  if (!h.startsWith('/')) return [{ cls: 'route', target: h, source, dynamic: `adresse relative « ${h} »` }];
  const [p, frag] = h.split('#');
  if (/\.[a-z0-9]{2,5}$/i.test(p)) return [{ cls: 'asset', target: p, source }];
  const route = p.split('?')[0];
  return frag ? [{ cls: 'route', target: route, source }, { cls: 'anchor', target: `${route}#${frag}`, source }] : [{ cls: 'route', target: route, source }];
}

/** URL externes des données d'amorçage (toute chaîne http(s) d'un enregistrement). */
export function seedExternals(data) {
  const out = [];
  const visit = (v, src) => {
    if (typeof v === 'string') {
      if (/^https?:\/\//.test(v)) out.push({ cls: 'external', target: v, source: src });
    } else if (Array.isArray(v)) v.forEach((x) => visit(x, src));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visit(x, src.includes('.') ? src : `${src}.${k}`);
  };
  for (const [name, list] of Object.entries(data)) {
    const arr = Array.isArray(list) ? list : [list];
    arr.forEach((rec, i) => {
      for (const [k, v] of Object.entries(rec ?? {})) visit(v, `backend/seed/${name}.json#${rec?.id ?? i}.${k}`);
    });
  }
  return out;
}

/**
 * L109 — la vidéo lue est-elle celle que la fiche annonce ? `auteur` = `author_name` rendu par
 * oEmbed pour l'URL de la fiche. Vrai si ni le créateur de la fiche ne contient l'auteur réel, ni
 * l'inverse (casse, accents, espaces et ponctuation ignorés) : « Syama Pedersen » contre « D_Play »
 * (ré-upload) diffère ; « D_Play (ré-upload de …) » contre « D_Play » ne diffère pas.
 */
export function auteurVideoDiffere(createur, auteur) {
  const n = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const a = n(createur);
  const b = n(auteur);
  if (!a || !b) return false;
  return !a.includes(b) && !b.includes(a);
}

/** Ressources servies par l'API : fiches techniques des unités, requêtes d'image du wiki. */
export function apiAssets(data) {
  const out = [];
  for (const u of data.units ?? []) {
    out.push({ cls: 'api', kind: 'datasheet', target: `/api/images/datasheets/${u.id}`, file: `backend/public/datasheets/${u.id}.jpg`, portraitFile: `backend/public/portraits/${u.id}.jpg`, source: `backend/seed/units.json#${u.id}` });
  }
  for (const [q, src] of requetesWiki(data)) out.push({ cls: 'api', kind: 'wiki-image', target: `/api/wiki-image?q=${encodeURIComponent(q)}`, query: q, source: src });
  return out;
}

/** Requêtes d'image du wiki des données (champs d'image qui ne sont ni une URL ni un fichier) → première source. */
function requetesWiki(data) {
  const queries = new Map();
  const cleImage = /^(wikiQuery|primarchWikiQuery|loreImageQuery|image|thumbnail)$/;
  const visit = (v, key, src) => {
    if (Array.isArray(v)) v.forEach((x) => visit(x, typeof x === 'string' && /Queries$/.test(key) ? 'wikiQuery' : key, src));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visit(x, k, src);
    else if (typeof v === 'string' && cleImage.test(key) && !/^https?:|\.(jpe?g|png|webp)$/i.test(v) && !queries.has(v)) queries.set(v, src);
  };
  for (const [name, list] of Object.entries(data)) {
    (Array.isArray(list) ? list : [list]).forEach((rec, i) => visit(rec, '', `backend/seed/${name}.json#${rec?.id ?? i}`));
  }
  return queries;
}

/** Inventaire complet. */
export function inventory({ data = loadSeed(), files = sourceFiles() } = {}) {
  return [...codeLinks(files), ...dataLinks(data), ...galaxyLinks(), ...newsLinks(), ...seedExternals(data), ...apiAssets(data)];
}

// ---------------------------------------------------------------------------------------------
// Vérification des liens internes
// ---------------------------------------------------------------------------------------------

/** Contenu des gabarits d'un composant (code + .html éventuel). */
function componentText(file) {
  if (!file || !existsSync(file)) return '';
  let src = readFileSync(file, 'utf8');
  const tu = /templateUrl:\s*'([^']+)'/.exec(src)?.[1];
  if (tu) src += readFileSync(join(dirname(file), tu), 'utf8');
  return src;
}

/** Composant qui contient ce fichier source (le .ts du même dossier pour un .html). */
function ownerComponent(file) {
  if (file.endsWith('.html')) return file.replace(/\.html$/, '.ts');
  return file;
}

function literalIds(text) {
  return new Set([...text.matchAll(/\sid="([^"{}]+)"/g)].map((m) => m[1]));
}

/** Chemin réel d'un fichier en respectant la casse (la prod est sous Linux). */
export function existsCaseSensitive(base, relPath) {
  let dir = base;
  for (const part of relPath.split('/').filter(Boolean)) {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return false;
    if (!readdirSync(dir).includes(part)) return false;
    dir = join(dir, part);
  }
  return existsSync(dir);
}

/**
 * Liens dont la destination est une variable : chacun est vérifié AILLEURS, et dit où. Un nouveau
 * lien calculé fait échouer le test de garde tant qu'il n'est pas déclaré ici.
 */
export const COVERED = {
  'frontend/src/app/features/lore-galaxy/lore-galaxy.component.ts|path': 'linkToPath(hz.linkTo) : zones vérifiées par galaxyLinks, chemins lus dans linkToPath',
  'frontend/src/app/features/dashboard/dashboard.component.ts|s.route': 'littéraux « route: » du même fichier',
  'frontend/src/app/features/lore-hub/lore-hub.component.ts|c.route': 'littéraux « route: » du même fichier',
  'frontend/src/app/features/faction-detail/faction-detail.component.ts|l.route': 'littéraux « route: » de toQuickLink',
  'frontend/src/app/features/faction-detail/faction-detail.component.ts|r.route': 'littéraux « route: » de toResourceLink',
  'frontend/src/app/shared/components/breadcrumb/breadcrumb.component.ts|c.link': 'breadcrumb.utils.spec.ts : seuls les préfixes servis par une route sont liés',
  'frontend/src/app/shared/components/command-palette/command-palette.component.ts|r.routerLink': 'littéraux « routerLink: [...] » du même fichier (gabarits paramétrés)',
  'frontend/src/app/shared/components/load-error/load-error.component.ts|backLink': 'littéraux backLink="/…" des pages : inventoriés et vérifiés contre app.routes.ts comme des liens de gabarit (liens.test.mjs) ; h1 et lien de chaque fiche : fiche-introuvable-l97.spec.ts',
};

/**
 * Vérifie chaque lien interne de l'inventaire. Retourne la liste des liens cassés :
 * `{ ...lien, cause }`. Les liens dynamiques du code (« /units/:param ») sont vérifiés sur la
 * forme (une route paramétrée existe) ; leurs valeurs le sont par les liens de données.
 */
/**
 * Déclarations orphelines : un gabarit déclaré (DATA_LINKS.templates, SELF_LINKS, COVERED) qui ne
 * correspond plus à aucun lien du code — le lien a changé de champ ou a disparu.
 */
export function staleDeclarations(links, { defs = DATA_LINKS, self = SELF_LINKS, covered = COVERED } = {}) {
  const present = new Set();
  for (const l of links) {
    if (!l.file) continue;
    for (const e of [l.dynamic, l.routeExpr]) if (e) present.add(`${rel(l.file)}|${e}`);
  }
  const declared = [...defs.flatMap((d) => d.templates ?? []), ...Object.keys(self), ...Object.keys(covered)];
  return [...new Set(declared)].filter((k) => !present.has(k));
}

/** Liens de données gardés (cible absente → texte simple) : à lister dans le rapport. */
export function unlinkedData(links, data = loadSeed()) {
  const rids = routeIds(data);
  return links.filter((l) => {
    const g = l.ref?.guard;
    if (!g || rids[l.ref.to]?.has(l.target.split('/').at(-1))) return false;
    return readFileSync(join(APP, g.file), 'utf8').includes(g.marker);
  });
}

export function checkInternal(links, { routes = readRoutes(), data = loadSeed(), news = readNews(), defs = DATA_LINKS, self = SELF_LINKS } = {}) {
  const routeFor = (p) => matchRoute(routes, p);
  const isPage = (p) => {
    const r = routeFor(p);
    return r && (!r.redirect || r.redirect === '(fonction)' || routeFor('/' + r.redirect.replace(/^\//, ''))) ? r : null;
  };
  const ctx = { routes, rids: routeIds(data), anchors: dataAnchors(data, news), isPage, defs, self };
  const broken = [];
  for (const l of links) {
    const cause = causeDuLien(l, ctx);
    if (cause) broken.push({ ...l, cause });
  }
  return broken;
}

/** Cause de la casse d'un lien interne, ou null s'il est sain (les liens externes ne sont pas vérifiés ici). */
function causeDuLien(l, ctx) {
  if (l.cls === 'route') return causeRoute(l, ctx);
  if (l.cls === 'anchor') return causeAncre(l, ctx);
  if (l.cls === 'asset') {
    const path = decodeURIComponent(l.target.split(/[?#]/)[0]);
    return existsCaseSensitive(PUBLIC, path) ? null : `fichier ${path} absent de frontend/public (casse comprise)`;
  }
  // L120 : une unité a sa fiche technique (datasheets/) ou, à défaut, son portrait local (portraits/).
  if (l.cls === 'api' && l.kind === 'datasheet' && !existsCaseSensitive(ROOT, l.file) && !existsCaseSensitive(ROOT, l.portraitFile)) {
    return `fiche technique ${l.file} et portrait ${l.portraitFile} absents`;
  }
  return null;
}

function causeRoute(l, ctx) {
  if (l.target === '~') return null;
  if (l.dynamic && !l.target.startsWith('/')) {
    const key = `${l.file ? rel(l.file) : ''}|${l.dynamic}`;
    return COVERED[key] ? null : `destination calculée sans vérification déclarée (${l.dynamic}) : l'ajouter à COVERED avec ce qui la vérifie`;
  }
  const path = l.target.split(/[?#]/)[0];
  const r = ctx.isPage(path);
  if (!r) return `aucune route ne sert « ${path} » (le routeur afficherait la page introuvable)`;
  if (l.dynamic && l.file) return causeRouteConstruite(l, r, ctx);
  return l.dynamic ? null : causeIdentifiant(l, r, path, ctx);
}

/** Segment calculé : le lien doit dire quel champ de quelles données il lit, vers cette route. */
function causeRouteConstruite(l, r, ctx) {
  const key = `${rel(l.file)}|${l.dynamic}`;
  const decl = ctx.defs.filter((d) => (d.templates ?? []).includes(key));
  const routesOk = [...decl.map((d) => d.to.split('#')[0]), ...(ctx.self[key]?.to ?? [])];
  if (!decl.length && !ctx.self[key]) return `lien construit (${l.dynamic}) sans déclaration : l'ajouter à DATA_LINKS (champ lu) ou SELF_LINKS`;
  if (!routesOk.includes(r.path)) return `lien construit (${l.dynamic}) vers ${r.path}, mais déclaré vers ${routesOk.join(', ')}`;
  return null;
}

/** Identifiant écrit en dur (ou valeur d'une donnée) : présent dans les données de la route. */
function causeIdentifiant(l, r, path, ctx) {
  const set = ctx.rids[r.path];
  const id = path.split('/').filter(Boolean).at(-1);
  if (!set || set.has(id)) return null;
  const g = l.ref?.guard;
  if (g && readFileSync(join(APP, g.file), 'utf8').includes(g.marker)) return null; // affiché en texte
  return `identifiant « ${id} » absent des données (${r.path})${g ? ` et garde-fou « ${g.marker} » absent` : ''}`;
}

function causeAncre(l, ctx) {
  if (l.bare) {
    return 'ancre nue : avec <base href="/">, le navigateur va à « /#… » (accueil) pour un clic du milieu, Ctrl+clic ou « copier l\'adresse » — utiliser sectionAnchor ou [routerLink]="[]" [fragment]';
  }
  const [p, frag] = l.target.split('#');
  if (p === '?') {
    // Lien dont la route ET l'ancre sont des variables : couvert comme sa route.
    return COVERED[`${rel(l.file)}|${l.routeExpr}`] ? null : `destination calculée sans vérification déclarée (${l.routeExpr})`;
  }
  if (frag.startsWith('{')) return causeAncreCalculee(p, ctx);
  const page = pageDeLAncre(l, p, ctx);
  return page.cause ?? causeAncreEcrite(frag, page, ctx);
}

/**
 * Ancre calculée : sur la même page, ses valeurs sont les « fragment: '…' » du fichier (vérifiés un
 * par un) ; vers une autre page, celle-ci doit poser des ancres de données.
 */
function causeAncreCalculee(p, ctx) {
  if (p === '~' || p === '') return null;
  const r = ctx.isPage(p);
  if (!r) return `aucune route ne sert « ${p} »`;
  return ctx.anchors[r.path] ? null : `ancre calculée vers ${r.path}, qui ne pose aucune ancre tirée des données`;
}

/** Page visée par une ancre écrite : `{ comp, path }` (« ~ » = page du composant même), ou `{ cause }`. */
function pageDeLAncre(l, p, ctx) {
  if (p === '~' || p === '') {
    const comp = ownerComponent(l.file);
    return { comp, path: ctx.routes.find((r) => r.component === comp)?.path ?? '~' };
  }
  const r = ctx.isPage(p);
  return r ? { comp: r.component, path: r.path } : { cause: `aucune route ne sert « ${p} »` };
}

function causeAncreEcrite(frag, { comp, path }, ctx) {
  const text = componentText(comp);
  const dyn = ctx.anchors[path];
  if (literalIds(text).has(frag)) return null;
  if (dyn && dyn.ids.has(frag)) return text.includes(dyn.binding) ? null : `la page ${path} ne pose plus ses ancres (${dyn.binding} absent)`;
  return `ancre « #${frag} » absente de la page ${path}`;
}

export function readNews(file = join(PUBLIC, 'nouveautes-data/nouveautes.json')) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { entries: [] };
}

/** Fils d'Ariane : chaque préfixe lié d'une route doit être une page (breadcrumb.utils). */
export function breadcrumbPrefixes(routes = readRoutes()) {
  const out = [];
  for (const r of routes) {
    if (r.redirect || r.path === '/**') continue;
    const segs = r.path.split('/').filter(Boolean);
    for (let i = 1; i < segs.length; i++) out.push({ route: r.path, prefix: '/' + segs.slice(0, i).join('/') });
  }
  return out;
}
