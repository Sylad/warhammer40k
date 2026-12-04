// L39 — liens écrits dans le CODE de l'application (gabarits Angular, objets de navigation, commandes du
// routeur, chaînes d'URL). Sorti de liens-lib.mjs par L286 (passe qualité, même comportement) : liens-lib.mjs
// le réexporte sous le nom `codeLinks`, avec la liste des fichiers sources par défaut.
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

export const lineOf = (src, index) => src.slice(0, index).split('\n').length;

/** Chaîne entre apostrophes seule (« 'x' ») → son contenu. */
const LITTERAL = /^\s*'([^']*)'\s*$/;

/** Balises ouvrantes d'un fichier : `{ tag, attrs, index }`. */
function tags(src) {
  const out = [];
  const re = /<([a-z][\w-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m;
  while ((m = re.exec(src))) out.push({ tag: m[1], attrs: m[2], index: m.index });
  return out;
}

const attr = (attrs, name) => {
  const esc = name.replace(/[[\]().]/g, (c) => '\\' + c);
  const m = new RegExp(`(?:^|\\s)${esc}\\s*=\\s*"([^"]*)"`).exec(attrs);
  return m ? m[1] : null;
};

/** Premier segment littéral d'un tableau de commandes de routeur : « ['/x', a.id] » → { base, params }. */
function parseCommands(expr) {
  const m = /^\s*\[\s*'([^']*)'\s*(?:,\s*([^\]]+))?\]\s*$/.exec(expr);
  if (!m) return null;
  const params = m[2] ? m[2].split(',').map((s) => s.trim()).filter(Boolean) : [];
  return { base: m[1], params };
}

/**
 * Chemin d'un tableau de commandes : segments littéraux (« 'orks' ») substitués — vérifiés contre
 * les données comme un lien écrit en dur —, segments calculés remplacés par « :param ».
 */
function commandsPath(c) {
  const segs = c.params.map((p) => /^'([^']*)'$/.exec(p)?.[1] ?? ':param');
  const dyn = c.params.filter((p) => !/^'[^']*'$/.test(p));
  return { path: c.base + segs.map((x) => '/' + x).join(''), dynamic: dyn.length ? dyn.join(', ') : null };
}

/**
 * L160 : directive sectionAnchor (shared/section-anchor.directive.ts) — son href réel est « page courante#id »,
 * l'ancre est donc vérifiée sur la page même (id littéral : section posée ; expression : déclarée dans DATA_LINKS).
 */
function lienSectionAnchor(t, src) {
  const sa = attr(t.attrs, 'sectionAnchor');
  const saB = attr(t.attrs, '[sectionAnchor]');
  if (t.tag !== 'a' || (sa == null && saB == null)) return null;
  const lit = sa ?? LITTERAL.exec(saB)?.[1] ?? null;
  if (lit != null) return { cls: 'anchor', target: `~#${lit}`, source: src };
  return { cls: 'anchor', target: `~#{${saB.trim()}}`, source: src, dynamic: saB.trim() };
}

/** Destination d'un `[routerLink]="…"` lié : chemin (« ~ » = page courante) ou expression calculée. */
function cibleLiee(bound) {
  const quoted = LITTERAL.exec(bound);
  const cmds = parseCommands(bound);
  if (quoted) return { path: quoted[1], dynamic: null };
  if (cmds && cmds.base === '' && cmds.params.length === 0) return { path: '~', dynamic: null };
  if (/^\s*\[\s*\]\s*$/.test(bound)) return { path: '~', dynamic: null };
  if (cmds) return commandsPath(cmds);
  return { path: null, dynamic: bound.trim() };
}

/** Liens d'une balise à `routerLink` (littéral ou lié) : son ancre éventuelle, puis sa route ; null sans routerLink. */
function liensRouterLink(t, src) {
  const lit = attr(t.attrs, 'routerLink');
  const bound = attr(t.attrs, '[routerLink]');
  let cible = { path: null, dynamic: null };
  if (lit != null) cible = { path: lit, dynamic: null };
  else if (bound != null) cible = cibleLiee(bound);
  const { path, dynamic } = cible;
  if (path == null && dynamic == null) return null;
  const frag = attr(t.attrs, 'fragment');
  const fragB = attr(t.attrs, '[fragment]');
  const p = path ?? '?';
  const routeExpr = path == null ? dynamic : null;
  const out = [];
  if (frag) out.push({ cls: 'anchor', target: `${p}#${frag}`, source: src, tag: t.tag, routeExpr });
  else if (fragB) out.push({ cls: 'anchor', target: `${p}#{${fragB.trim()}}`, source: src, tag: t.tag, dynamic: fragB.trim(), routeExpr });
  out.push({ cls: 'route', target: p, source: src, tag: t.tag, dynamic });
  return out;
}

/** Adresse d'un `href` / `[href]` / `[attr.href]` telle qu'écrite (expression entre accolades), ou null. */
function adresseHref(attrs) {
  const href = attr(attrs, 'href');
  if (href != null) return href;
  const hrefB = attr(attrs, '[href]') ?? attr(attrs, '[attr.href]');
  if (hrefB == null) return null;
  return LITTERAL.exec(hrefB)?.[1] ?? `{${hrefB.trim()}}`;
}

/** Lien d'un `<a href>` selon la forme de son adresse. */
function lienHref(t, src) {
  const h = adresseHref(t.attrs);
  if (h == null || t.tag !== 'a') return null;
  if (/^https?:\/\//.test(h)) return { cls: 'external', target: h, source: src };
  // Adresse tirée d'une donnée (source d'un événement, URL d'une vidéo, galerie…) : relevée
  // à part, depuis les données (seedExternals) ; ici on note seulement l'emplacement.
  if (/^\{(?!'#')/.test(h) || h.startsWith('${')) return { cls: 'external', target: h, source: src, dynamic: h };
  if (/^#|^\{'#' \+/.test(h)) {
    // Ancre « nue » : avec <base href="/">, le navigateur la résout en « /#x » (accueil), pour un clic
    // du milieu, Ctrl+clic ou « copier l'adresse » même si un (click) l'intercepte au clic simple (L160) :
    // toujours cassée. Utiliser sectionAnchor (ancre de la page courante) ou [routerLink]="[]" [fragment].
    const calc = /^\{\s*'#'\s*\+\s*(.+?)\s*\}$/.exec(h)?.[1] ?? null;
    const click = attr(t.attrs, '(click)');
    return { cls: 'anchor', target: `~${h.startsWith('#') ? h : '#' + h}`, source: src, bare: true, click: click ?? null, dynamic: calc };
  }
  if (h.startsWith('/')) return { cls: /\.[a-z0-9]{2,5}$/i.test(h) ? 'asset' : 'route', target: h, source: src };
  return { cls: 'route', target: h, source: src, dynamic: h };
}

/** Liens d'une balise du gabarit : sectionAnchor, sinon routerLink, sinon href. */
function liensDeBalise(t, src) {
  const ancre = lienSectionAnchor(t, src);
  if (ancre) return [ancre];
  const routes = liensRouterLink(t, src);
  if (routes) return routes;
  const href = lienHref(t, src);
  return href ? [href] : [];
}

/** router.navigate([...]) : un élément (chaîne, gabarit `…${x}`, variable) ou plusieurs. */
function cibleNavigate(arr) {
  const tpl = /^\[\s*`([^`]*)`\s*\]$/.exec(arr)?.[1];
  if (tpl != null) return { target: tpl.replace(/\$\{[^}]+\}/g, ':param'), dynamic: tpl.includes('${') ? tpl : null };
  const c = parseCommands(arr);
  if (c) {
    const { path, dynamic } = commandsPath(c);
    return { target: path, dynamic };
  }
  return { target: '?', dynamic: arr.replace(/^\[\s*|\s*\]$/g, '') };
}

/** router.navigate(…) du code : sa route, et son ancre quand un `fragment` l'accompagne. */
function liensNavigate(src, source) {
  const out = [];
  for (const m of src.matchAll(/\.navigate\(\s*(\[[^\]]*\])(?:\s*,\s*\{\s*fragment:\s*([^}]+?)\s*\})?/g)) {
    const { target, dynamic } = cibleNavigate(m[1]);
    out.push({ cls: 'route', target, source: source(m.index), dynamic });
    if (m[2]) out.push({ cls: 'anchor', target: `${target}#{${m[2]}}`, source: source(m.index), dynamic: m[2], routeExpr: target === '?' ? dynamic : null });
  }
  return out;
}

/** URL externes écrites en chaîne dans le code (hors serveur local, hors adresse déjà relevée dans le gabarit). */
function urlsDuScript(src, source) {
  const out = [];
  for (const m of src.matchAll(/'(https?:\/\/[^'\s$]+)'/g)) {
    if (/localhost|127\.0\.0\.1/.test(m[1])) continue;
    if (/href=|\[href\]/.test(src.slice(Math.max(0, m.index - 10), m.index))) continue; // déjà relevé dans le gabarit
    out.push({ cls: 'external', target: m[1], source: source(m.index) });
  }
  return out;
}

/** Code TypeScript : objets de navigation, commandes du routeur, chaînes d'URL. */
function liensDuScript(src, source) {
  const out = [];
  for (const m of src.matchAll(/\b(?:route|link):\s*'(\/[^']*)'/g)) out.push({ cls: 'route', target: m[1], source: source(m.index) });
  // L97 : lien de retour littéral d'un <app-load-error> (rendu par le composant en routerLink).
  for (const m of src.matchAll(/\sbackLink="(\/[^"]*)"/g)) out.push({ cls: 'route', target: m[1], source: source(m.index) });
  for (const m of src.matchAll(/routerLink:\s*(\[[^\]]*\])/g)) {
    const c = parseCommands(m[1]);
    if (!c) continue;
    const { path, dynamic } = commandsPath(c);
    out.push({ cls: 'route', target: path, source: source(m.index), dynamic });
  }
  out.push(...liensNavigate(src, source));
  for (const m of src.matchAll(/\bfragment:\s*'([^']+)'/g)) out.push({ cls: 'anchor', target: `~#${m[1]}`, source: source(m.index) });
  out.push(...urlsDuScript(src, source));
  for (const m of src.matchAll(/'(\/[\w./-]+\.(?:jpe?g|png|webp|svg|gif|json))'/g)) out.push({ cls: 'asset', target: m[1], source: source(m.index) });
  return out;
}

/**
 * Liens trouvés dans le code de l'application (`root` : racine du dépôt, pour les sources « fichier:ligne »).
 * Chaque lien : { file, cls, target, source, ... }.
 * - route : `target` = chemin (gabarit « /x/:param » si construit depuis une donnée).
 * - anchor : `target` = « chemin#ancre » (« ~#ancre » = même page que le composant).
 * - asset / external : URL telle qu'écrite.
 */
export function liensDuCode(files, root) {
  const out = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    const source = (i) => `${relative(root, file)}:${lineOf(src, i)}`;
    const trouves = [...tags(src).flatMap((t) => liensDeBalise(t, source(t.index))), ...liensDuScript(src, source)];
    for (const l of trouves) out.push({ file, ...l });
  }
  // Doublons exacts (même cible, même ligne) : une balise relevée par deux motifs.
  const seen = new Set();
  return out.filter((l) => {
    const k = `${l.cls}|${l.target}|${l.source}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
