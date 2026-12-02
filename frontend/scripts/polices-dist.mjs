#!/usr/bin/env node
// L278 (D-53) — les polices du site sont servies par le site, jamais par Google Fonts.
//
//   node scripts/polices-dist.mjs dist/frontend/browser   (fin de npm run build, build Docker compris)
//
// Code 1, avec une ligne par écart, si dans l'application construite :
//   - un fichier texte nomme fonts.googleapis.com ou fonts.gstatic.com ;
//   - un url() d'un @font-face (feuilles .css, <style> de index.html) vise un fichier absent ou une autre origine ;
//   - Cinzel ou Inter n'a plus de @font-face ;
//   - le préchargement de police de index.html vise un fichier absent ou que aucun @font-face ne déclare.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOTES_INTERDITS = /fonts\.(?:googleapis|gstatic)\.com/;
export const FAMILLES = ['Cinzel', 'Inter'];
const TEXTE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.map', '.svg', '.txt', '.md', '.xml', '.webmanifest']);

function fichiers(dir) {
  return readdirSync(dir).flatMap((nom) => {
    const p = join(dir, nom);
    return statSync(p).isDirectory() ? fichiers(p) : [p];
  });
}

/** Blocs @font-face d'une feuille, avec leur famille et leurs url(). */
export function blocsFontFace(css) {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, corps]) => ({
    famille: /font-family:\s*['"]?([^;'"]+)['"]?\s*;/.exec(corps)?.[1].trim() ?? null,
    urls: [...corps.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)].map((m) => m[2]),
  }));
}

/** Chemin dans `racine` d'une adresse de police, relative à la feuille `depuis` ; null si elle vise une autre origine. */
function cible(racine, depuis, url) {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) || url.startsWith('data:')) return null;
  const chemin = url.split(/[?#]/)[0];
  return chemin.startsWith('/') ? join(racine, chemin) : resolve(dirname(depuis), chemin);
}

/** Feuilles d'une page : le fichier .css, ou les <style> de index.html (feuille de polices copiée par le build). */
function feuilleDe(f, texte) {
  if (extname(f) === '.css') return texte;
  if (extname(f) === '.html') return [...texte.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  return '';
}

/** Écarts des url() d'un bloc @font-face de `f` ; les fichiers trouvés vont dans `declarees`. */
function ecartsDuBloc(racine, f, bloc, declarees) {
  const rel = relative(racine, f);
  if (!bloc.urls.length) return [`${rel} : @font-face ${bloc.famille} sans url()`];
  const ecarts = [];
  for (const url of bloc.urls) {
    const p = cible(racine, f, url);
    if (!p) ecarts.push(`${rel} : @font-face ${bloc.famille} servi par une autre origine (${url})`);
    else if (!existsSync(p) || statSync(p).isDirectory()) ecarts.push(`${rel} : @font-face ${bloc.famille} → ${url} absent du build`);
    else declarees.add(resolve(p));
  }
  return ecarts;
}

/** Écarts des préchargements de police de index.html (fichier présent, déclaré, crossorigin). */
function ecartsPrechargement(racine, declarees) {
  const index = join(racine, 'index.html');
  if (!existsSync(index)) return ['index.html absent'];
  const liens = [...readFileSync(index, 'utf8').matchAll(/<link\b[^>]*\brel=["']?preload["']?[^>]*>/g)].map((m) => m[0]);
  return liens.filter((lien) => /\bas=["']?font\b/.test(lien)).flatMap((lien) => {
    const href = /\bhref=["']?([^"'\s>]+)/.exec(lien)?.[1] ?? '';
    const p = cible(racine, index, href);
    const ecarts = [];
    if (!p || !existsSync(p)) ecarts.push(`index.html : préchargement ${href} absent du build`);
    else if (!declarees.has(resolve(p))) ecarts.push(`index.html : préchargement ${href} qu'aucun @font-face ne déclare`);
    if (!/\bcrossorigin\b/.test(lien)) ecarts.push(`index.html : préchargement ${href} sans crossorigin (police demandée deux fois)`);
    return ecarts;
  });
}

/** Écarts du dossier construit `racine` (tableau vide : tout va bien). */
export function verifierPolices(racine) {
  const ecarts = [];
  const declarees = new Set();
  const familles = new Set();
  for (const f of fichiers(racine).filter((x) => TEXTE.has(extname(x).toLowerCase()))) {
    const texte = readFileSync(f, 'utf8');
    const hote = HOTES_INTERDITS.exec(texte);
    if (hote) ecarts.push(`${relative(racine, f)} : nomme ${hote[0]}`);
    for (const bloc of blocsFontFace(feuilleDe(f, texte))) {
      if (bloc.famille) familles.add(bloc.famille);
      ecarts.push(...ecartsDuBloc(racine, f, bloc, declarees));
    }
  }
  ecarts.push(...FAMILLES.filter((fam) => !familles.has(fam)).map((fam) => `aucun @font-face pour ${fam}`));
  return [...ecarts, ...ecartsPrechargement(racine, declarees)];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const racine = process.argv[2];
  if (!racine || !existsSync(racine)) {
    console.error(`polices-dist : dossier construit introuvable (${racine ?? 'aucun argument'})`);
    process.exit(1);
  }
  const ecarts = verifierPolices(racine);
  if (ecarts.length) {
    console.error(`polices-dist : ${ecarts.length} écart(s) dans ${racine}\n  ${ecarts.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`polices-dist : polices servies par le site, aucun appel à Google Fonts (${racine})`);
}
