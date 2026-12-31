#!/usr/bin/env node
// L293 — médias morts du catalogue, vus par nous avant le visiteur : vidéos YouTube supprimées ou privées,
// requêtes d'image auxquelles le wiki ne rend rien.
//
//   node scripts/medias-morts.mjs [--videos] [--images]     (les deux par défaut ; aucun paquet npm)
//
// Lit le catalogue DU DÉPÔT (backend/seed et requêtes écrites dans le code du frontend), pas le volume de prod : une
// vidéo ajoutée en ligne par l'utilisateur n'y est pas. Joué chaque semaine par .github/workflows/medias-morts.yml,
// jamais par la porte (elle ne dépend pas du réseau) ; les règles sont testées sans réseau par
// frontend/scripts/medias-morts.test.mjs.
//
// Code 1 : au moins un média mort. Code 2 : aucun mort, mais plus d'un dixième des vidéos ou des images n'a pas pu être
// vérifié, le contrôle est donc incomplet. Code 0 sinon ; les « non vérifié » isolés sont listés, jamais comptés morts.
// Les lignes « … » disent l'avancement et chaque mort présumé dès qu'il est vu ; le bilan de la fin est la conclusion.
//
// Pas contrôlé, dit ici pour ne pas le laisser croire :
//  - les chaînes et les adresses de recherche YouTube (sans lecteur intégré) : `npm run liens:externes` ;
//  - les requêtes que le code fabrique (variantes « X art » d'une visionneuse, « <unité> warhammer » d'une fiche de
//    sous-faction, « <faction> battle warhammer » d'une fiche d'unité, noms de zones de la carte) : absentes, la vignette ne s'affiche pas ;
//  - le fichier d'image lui-même : le CDN de Fandom refuse les robots.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FANDOM_API, rechercherImageWiki, viderCacheWiki } from '../backend/src/modules/wiki-image/fandom-lookup.ts';

export const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------------------------------------ catalogue

const CLES_IMAGE = /^(wikiQuery|primarchWikiQuery|loreImageQuery|image|thumbnail|galleryQueries|galleryPages)$/;
// « File:… » est un titre de page du wiki : une requête, pas un fichier du site.
const URL_OU_FICHIER = /^https?:|^(?!File:).*\.(jpe?g|png|webp|svg)$/i;

/** Champs du seed qu'aucune page n'envoie au wiki (relevé du 2026-12-30). Tout autre champ d'image est contrôlé d'office. */
export const NON_DEMANDES = [
  /^artworks\./, // la galerie montre `image`, déjà vérifiée (L147)
  /^artwork-collections\./,
  /^subfactions\.galleryQueries$/,
  /^units\.equipment\./, // icônes de texte
];

/** Requêtes d'image des données → premier endroit qui les écrit. */
export function requetesDuSeed(donnees, aImageLocale = () => false) {
  const out = new Map();
  const visiter = (v, chemin, cle, source, sauter) => {
    if (Array.isArray(v)) v.forEach((x) => visiter(x, chemin, cle, source, sauter));
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) visiter(x, `${chemin}.${k}`, k, source, sauter);
    } else if (typeof v === 'string' && v.trim() && CLES_IMAGE.test(cle) && !URL_OU_FICHIER.test(v)) {
      if (NON_DEMANDES.some((r) => r.test(chemin)) || sauter(chemin) || out.has(v)) return;
      out.set(v, `${source} (${chemin.split('.').slice(1).join('.')})`);
    }
  };
  for (const [nom, liste] of Object.entries(donnees)) {
    (Array.isArray(liste) ? liste : [liste]).forEach((x, i) => {
      // Une unité qui a une image locale ne demande pas son portrait au wiki (`imageLocale`, L134).
      const locale = nom === 'units' && aImageLocale(x.id);
      visiter(x, nom, '', `backend/seed/${nom}.json#${x?.id ?? i}`, (chemin) => locale && chemin === 'units.wikiQuery');
      if (nom === 'units' && !locale && !x.wikiQuery && !out.has(x.nom)) out.set(x.nom, `backend/seed/units.json#${x.id} (nom)`);
    });
  }
  return out;
}

const CHAINE = `(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)")`;
const texte = (m, i) => (m[i] ?? m[i + 1]).replace(/\\(.)/g, '$1');

/** Requêtes écrites en toutes lettres dans un fichier du frontend : tables par identifiant, constantes, appels directs. */
export function requetesDuCode(source, contenu) {
  const out = new Map();
  const noter = (q, precision) => { if (q && !out.has(q)) out.set(q, `${source} (${precision})`); };
  for (const t of contenu.matchAll(/const (\w*(?:WIKI|IMG)\w*): Record<string, string> = \{([\s\S]*?)\n\};/g)) {
    for (const e of t[2].matchAll(new RegExp(`^\\s*(?:'([^']+)'|([\\w-]+)):\\s*${CHAINE}`, 'gm'))) noter(texte(e, 3), `${t[1]}.${e[1] ?? e[2]}`);
  }
  for (const m of contenu.matchAll(new RegExp(`const (\\w*QUERY\\w*) = ${CHAINE}`, 'g'))) noter(texte(m, 2), m[1]);
  for (const m of contenu.matchAll(new RegExp(`\\b(?:getWikiImage|resoudre)\\(${CHAINE}`, 'g'))) noter(texte(m, 1), 'appel direct');
  for (const m of contenu.matchAll(new RegExp(`\\b(wikiQuery|query): ${CHAINE}`, 'g'))) noter(texte(m, 2), m[1]);
  return out;
}

/** Vidéos et listes lues par le lecteur intégré ; `sources` : les fiches qui les proposent. */
export function videosDuCatalogue(videos) {
  const out = new Map();
  const ajouter = (id, liste, fiche) => {
    const url = liste ? `https://www.youtube.com/playlist?list=${id}` : `https://www.youtube.com/watch?v=${id}`;
    const deja = out.get(url);
    if (!deja) out.set(url, { url, fiches: [fiche] });
    else if (!deja.fiches.includes(fiche)) deja.fiches.push(fiche);
  };
  for (const v of videos) {
    const fiche = `${v.id} « ${v.titre} »`;
    if (v.embedId) ajouter(v.embedId, v.embedType === 'playlist', fiche);
    const liste = /[?&]list=([\w-]+)/.exec(v.url ?? '')?.[1];
    const video = /(?:youtu\.be\/|[?&]v=)([\w-]{11})(?![\w-])/.exec(v.url ?? '')?.[1];
    if (video) ajouter(video, false, fiche);
    else if (liste) ajouter(liste, true, fiche);
  }
  return [...out.values()];
}

function fichiersTs(dossier) {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return fichiersTs(chemin);
    return e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [chemin] : [];
  });
}

/** Tout ce que le site propose, lu dans le dépôt. */
export function catalogue(racine = RACINE) {
  const seed = join(racine, 'backend/seed');
  const donnees = Object.fromEntries(readdirSync(seed).filter((f) => f.endsWith('.json'))
    .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(seed, f), 'utf8'))]));
  const aImageLocale = (id) => ['datasheets', 'portraits'].some((d) => existsSync(join(racine, 'backend/public', d, `${id}.jpg`)));
  const images = requetesDuSeed(donnees, aImageLocale);
  const tables = {};
  for (const f of fichiersTs(join(racine, 'frontend/src/app'))) {
    const relatif = f.slice(racine.length + 1);
    for (const [q, source] of requetesDuCode(relatif, readFileSync(f, 'utf8'))) {
      if (!images.has(q)) images.set(q, source);
      const cle = /\((\w+)\.([\w-]+)\)$/.exec(source);
      if (cle) (tables[cle[1]] ??= new Set()).add(cle[2]);
    }
  }
  // Repli des pages quand la table n'a pas l'identifiant : le nom de la faction, le titre original de la série.
  const repli = (table, nom, liste, champ) => {
    for (const x of liste) if (!tables[table]?.has(x.id) && !images.has(x[champ])) images.set(x[champ], `backend/seed/${nom}.json#${x.id} (${champ})`);
  };
  repli('WIKI_SEARCH', 'factions', donnees.factions, 'nom');
  repli('SERIES_WIKI', 'series', donnees.series, 'titreVO');
  return { videos: videosDuCatalogue(donnees.videos), images: [...images].map(([requete, source]) => ({ requete, source })) };
}

// ------------------------------------------------------------------------------------------------ affichage

const MORTS = ['supprimée', 'privée', 'image nulle'];
const TOLERANCE = 0.1; // part de « non vérifié » au-delà de laquelle le contrôle est incomplet

const direVideo = (v) => `${v.url} — ${v.fiches.join(', ')}`;
const direImage = (i) => `« ${i.requete} » — ${i.source}`;

/** Un mort présumé est dit tout de suite : un passage coupé avant le bilan l'a déjà nommé. */
function presumer(dire, x, nommer) {
  if (MORTS.includes(x.etat)) dire(`… ${x.etat.toUpperCase()} ? ${nommer(x)} (à confirmer)`);
}

// ------------------------------------------------------------------------------------------------ vidéos

/**
 * Ce que dit une réponse oEmbed de YouTube, d'après son seul code (jamais d'après un texte d'erreur). 401 : la vidéo
 * existe, son auteur refuse l'intégration. 403 est ambigu : vidéo privée, ou refus fait à tout le monde — `controlerVideos`
 * tranche avec une vidéo témoin.
 */
export function classerOembed(statut, corps) {
  if (statut === 200) return typeof corps?.title === 'string' ? 'vivante' : 'non vérifié';
  if (statut === 401) return 'vivante';
  if (statut === 404 || statut === 400) return 'supprimée';
  if (statut === 403) return 'privée';
  return 'non vérifié';
}

async function demanderOembed(url) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(15_000) });
    const corps = r.status === 200 ? await r.json().catch(() => null) : null;
    return { etat: classerOembed(r.status, corps), detail: `oEmbed ${r.status}${r.status === 200 && !corps ? ', réponse illisible' : ''}` };
  } catch (e) {
    return { etat: 'non vérifié', detail: `oEmbed sans réponse (${e?.cause?.code ?? e?.name ?? 'erreur'})` };
  }
}

/** État de chaque vidéo. Un « mort » est redemandé, et ne vaut que si YouTube répond pour une autre vidéo juste avant. */
export async function controlerVideos(videos, { pause = 1500, dire = () => {} } = {}) {
  const out = [];
  for (const v of videos) {
    out.push({ ...v, ...(await demanderOembed(v.url)) });
    presumer(dire, out.at(-1), direVideo);
    await attendre(pause);
  }
  const temoin = out.find((v) => v.etat === 'vivante');
  for (const v of out) {
    if (v.etat === 'vivante') continue;
    const attendu = v.etat;
    const repond = temoin && (await demanderOembed(temoin.url)).etat === 'vivante';
    await attendre(pause);
    const second = await demanderOembed(v.url);
    await attendre(pause);
    if (attendu === 'non vérifié' && second.etat === 'vivante') Object.assign(v, second);
    else if (attendu === 'non vérifié' || second.etat !== attendu) Object.assign(v, second.etat === 'vivante' ? second : { etat: 'non vérifié', detail: `${v.detail}, puis ${second.detail}` });
    else if (!repond) Object.assign(v, { etat: 'non vérifié', detail: `${v.detail}, mais YouTube ne répond pour aucune vidéo témoin` });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ images

const LOT = 50; // maximum de titres par requête de l'API MediaWiki
const REFUS_MAX = 5; // refus de suite au-delà desquels on n'insiste plus : le reste est « non vérifié »

/**
 * Titres d'un lot qui sont une page du wiki portant une image : c'est la première étape de la recherche de la prod, faite
 * pour 50 requêtes à la fois. Une par une, les 1 400 requêtes du catalogue font répondre 429 à Fandom (vu le 30-12).
 */
async function pagesAvecImage(titres) {
  const r = await fetch(`${FANDOM_API}?action=query&titles=${encodeURIComponent(titres.join('|'))}&prop=pageimages&format=json&pithumbsize=700`,
    { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const corps = await r.json();
  if (corps.error || !corps.query) throw new Error(`API ${corps.error?.code ?? 'sans réponse'}`);
  const illustrees = new Set(Object.values(corps.query.pages ?? {}).filter((p) => p.thumbnail?.source).map((p) => p.title));
  const normalises = new Map((corps.query.normalized ?? []).map((n) => [n.from, n.to]));
  return new Set(titres.filter((t) => illustrees.has(normalises.get(t) ?? t)));
}

/** La recherche de la prod elle-même (`rechercherImageWiki`) : `erreur` = pas de réponse, ce n'est pas « pas d'image ». */
async function demanderImage(requete) {
  let echec = '';
  const r = await rechercherImageWiki(requete, { surEchec: (m) => { echec = m; } });
  if (r.erreur) return { etat: 'non vérifié', detail: `le wiki n'a pas répondu (${echec})` };
  return r.imageUrl ? { etat: 'vivante', detail: r.pageTitle } : { etat: 'image nulle', detail: 'le wiki répond sans image' };
}

/** État de chaque requête d'image ; une image nulle est redemandée à la fin, et ne vaut que si la réponse est la même. */
export async function controlerImages(images, { pause = 1000, pauseRefus = 30_000, dire = () => {} } = {}) {
  const out = images.map((im) => ({ ...im, etat: 'non vérifié', detail: 'pas demandée : le wiki refuse les requêtes' }));
  let refus = 0;
  /** Joue une demande, une seconde fois après une longue pause si le wiki la refuse ; `null` quand on n'insiste plus. */
  const insister = async (demande) => {
    let r = null;
    for (let essai = 0; essai < 2 && refus < REFUS_MAX; essai++) {
      r = await demande();
      if (r.etat !== 'non vérifié') {
        refus = 0;
        await attendre(pause);
        return r;
      }
      refus++;
      await attendre(pauseRefus);
    }
    return r;
  };

  const parTitre = out.filter((im) => !im.requete.includes('|'));
  for (let i = 0; i < parTitre.length; i += LOT) {
    const lot = parTitre.slice(i, i + LOT);
    const r = await insister(async () => {
      try {
        return { etat: 'vu', avecImage: await pagesAvecImage(lot.map((im) => im.requete)) };
      } catch (e) {
        return { etat: 'non vérifié', detail: `le wiki n'a pas répondu (${e.message})` };
      }
    });
    for (const im of lot) {
      if (r?.avecImage?.has(im.requete)) Object.assign(im, { etat: 'vivante', detail: im.requete });
    }
  }

  const restantes = out.filter((x) => x.etat !== 'vivante');
  dire(`… images : ${out.length - restantes.length} trouvées par lots, ${restantes.length} à demander une à une`);
  for (const [n, im] of restantes.entries()) {
    Object.assign(im, await insister(() => demanderImage(im.requete)));
    presumer(dire, im, direImage);
    if ((n + 1) % 100 === 0) dire(`… images : ${n + 1} sur ${restantes.length}`);
  }

  viderCacheWiki(); // une réponse vide est gardée en cache : sans cela, la redemander ne demanderait rien
  for (const im of out.filter((x) => x.etat === 'image nulle')) {
    const r = await insister(() => demanderImage(im.requete));
    if (r?.etat !== 'image nulle') Object.assign(im, r ?? { etat: 'non vérifié', detail: 'sans image une fois, puis le wiki refuse les requêtes' });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ rapport

/** Lignes à afficher et code de sortie, d'après les seuls états. */
export function rapport({ videos = null, images = null }) {
  const lignes = [];
  let morts = 0;
  const incomplets = [];
  for (const [nom, liste, nommer] of [['vidéos', videos, direVideo], ['images', images, direImage]]) {
    if (!liste) continue;
    const mortes = liste.filter((x) => MORTS.includes(x.etat));
    const inconnues = liste.filter((x) => x.etat === 'non vérifié');
    morts += mortes.length;
    if (!liste.length || inconnues.length > liste.length * TOLERANCE) incomplets.push(nom);
    lignes.push(`${nom} : ${liste.length} au catalogue, ${liste.length - inconnues.length} vérifiées, dont ${mortes.length} mortes ; ${inconnues.length} non vérifiées`);
    for (const x of [...mortes, ...inconnues]) lignes.push(`  ${x.etat.toUpperCase()} ${nommer(x)} — ${x.detail}`);
  }
  if (incomplets.length) lignes.push(`Contrôle incomplet (plus d’un dixième non vérifié) : ${incomplets.join(', ')}. Ce n’est pas une preuve de mort ; relancer plus tard.`);
  return { lignes, code: morts ? 1 : incomplets.length ? 2 : 0 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const inconnu = args.find((a) => !['--videos', '--images'].includes(a));
  if (inconnu) {
    console.error(`Option inconnue : ${inconnu}. Usage : node scripts/medias-morts.mjs [--videos] [--images]`);
    process.exit(64);
  }
  const { videos, images } = catalogue();
  const tout = !args.length;
  const r = rapport({
    videos: tout || args.includes('--videos') ? await controlerVideos(videos, { dire: console.log }) : null,
    images: tout || args.includes('--images') ? await controlerImages(images, { dire: console.log }) : null,
  });
  console.log(r.lignes.join('\n'));
  process.exitCode = r.code;
}
