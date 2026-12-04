// L40 — règles communes de densité des pages et leur vérification sur des mesures prises au
// navigateur (scripts/densite.mjs). Les seuils et leur source sont décrits dans
// docs/densite/regles.md ; ce fichier en est la version exécutable (testée par densite.test.mjs).

/** Largeurs de mesure : bureau et téléphone (captures de revue UX). */
export const LARGEURS = [
  { nom: 'bureau', w: 1440, h: 900 },
  { nom: 'téléphone', w: 390, h: 844 },
];

/**
 * Seuils des règles communes (D1 à D6, voir docs/densite/regles.md).
 * - D1 sommaire : au-delà de `ecransSansSommaire` écrans au téléphone, la page a un sommaire de
 *   page d'au moins `ancresMin` ancres.
 * - D2 repli : un texte replié montre `repli.lignes` lignes et le bouton (`repli.boutonPx`) ; il se
 *   replie si et seulement si la page y gagne au moins `repli.gainMinLignes` lignes, rangée de grille
 *   comprise (un encart voisin plus haut que le texte entier : gain nul). Mêmes valeurs que REPLI
 *   (src/app/core/utils/densite.ts), même calcul que gainDuRepli / hauteurVoisine.
 * - D3 largeur de lecture : au plus `caracteresParLigneMax` caractères par ligne de texte courant ;
 *   au bureau, au moins `caracteresParLigneMin` (colonnes trop étroites : blocs très hauts).
 * - D4 pagination : une liste montre au plus `listeMax[largeur]` éléments avant « Afficher plus »,
 *   `listeTolerance` de plus au besoin (pas de bouton pour cacher un ou deux éléments).
 * - D5 doublons : un même texte (au moins `doublonMin` caractères) n'apparaît qu'une fois.
 * - D6 titres : un seul h1, aucun niveau de titre sauté.
 */
export const SEUILS = {
  ecransSansSommaire: 3,
  ancresMin: 3,
  repli: { lignes: 6, boutonPx: 48, gainMinLignes: 3 },
  caracteresParLigneMax: 80,
  caracteresParLigneMin: 40,
  listeMax: { bureau: 12, 'téléphone': 6 },
  listeTolerance: 2,
  doublonMin: 60,
};

/** Gabarits et page mesurée pour chacun (même choix que l'audit des liens du 02-10). */
export const PAGES = [
  ['/', '/'],
  ['/factions', '/factions'],
  ['/factions/:id', '/factions/space-marines'],
  ['/units/:id', '/units/sm-calgar'],
  ['/subfactions/:id', '/subfactions/imperial-fists'],
  ['/romans', '/romans'],
  ['/videos', '/videos'],
  ['/jeux-video', '/jeux-video'],
  ['/gallery', '/gallery'],
  ['/lore', '/lore'],
  ['/lore/emperor', '/lore/emperor'],
  ['/lore/primarchs', '/lore/primarchs'],
  ['/lore/primarchs/:id', '/lore/primarchs/lion-eljonson'],
  ['/lore/chaos-gods', '/lore/chaos-gods'],
  ['/lore/civilians', '/lore/civilians'],
  ['/lore/concepts', '/lore/concepts'],
  ['/lore/equipment', '/lore/equipment'],
  ['/lore/equipment/:id', '/lore/equipment/bolt-pistol'],
  ['/lore/ships', '/lore/ships'],
  ['/lore/ships/:id', '/lore/ships/phalanx'],
  ['/lore/titans', '/lore/titans'],
  ['/lore/titans/:id', '/lore/titans/warhound-titan'],
  ['/lore/saints', '/lore/saints'],
  ['/lore/saints/:id', '/lore/saints/saint-drusus'],
  ['/lore/timeline', '/lore/timeline'],
  ['/lore/timeline/:id', '/lore/timeline/fall-of-cadia'],
  ['/lore/galaxy', '/lore/galaxy'],
  ['/nouveautes', '/nouveautes'],
  ['/plan', '/plan'],
  ['/about', '/about'],
];

/**
 * Mesure d'une page à une largeur, exécutée DANS le navigateur (page.evaluate). Ne lit que le
 * contenu de <main> visible au repos (rien n'est déplié).
 */
export function mesurer() {
  // Copie de SEUILS.repli (la fonction est envoyée seule au navigateur ; densite.test.mjs les compare).
  // Ses aides sont donc déclarées ici, dans la fonction même (L286 : découpée sans changer la mesure).
  const REPLI_LIGNES = 6;
  const REPLI_BOUTON_PX = 48;
  const main = document.querySelector('main') || document.body;
  const visibleSelon = (s) => s.visibility !== 'hidden' && s.display !== 'none';
  const vis = (e) => e.getClientRects().length > 0 && visibleSelon(getComputedStyle(e));
  const texte = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim();
  const h = document.documentElement.scrollHeight;
  const vh = window.innerHeight;

  // Sommaire : liens d'un <nav> qui mènent à une ancre de la page.
  const versAncreDeLaPage = (a) => {
    const u = URL.canParse(a.href, location.href) ? new URL(a.href, location.href) : null;
    return u !== null && u.pathname === location.pathname && u.hash.length > 1;
  };
  // D2 : plus haut encart de la même rangée d'une grille ou d'une flexbox en ligne, non étiré (même
  // calcul que l'application). Cellule de la rangée : le composant de repli s'il y en a un, sinon le bloc.
  const enRangee = (sp) => /grid/.test(sp.display) || (/flex/.test(sp.display) && !sp.flexDirection.startsWith('column'));
  const hauteurVoisine = (v, haut, sp) => {
    const rv = v.getBoundingClientRect();
    if (!rv.height || Math.abs(rv.top - haut) > 2) return 0;
    const self = getComputedStyle(v).alignSelf;
    const align = self === 'auto' || !self ? sp.alignItems : self;
    return !align || align === 'normal' || align === 'stretch' ? 0 : rv.height;
  };
  const voisinDe = (cellule) => {
    const parent = cellule.parentElement;
    const sp = parent ? getComputedStyle(parent) : null;
    if (!sp || !enRangee(sp)) return 0;
    const haut = cellule.getBoundingClientRect().top;
    return [...parent.children].filter((v) => v !== cellule).reduce((m, v) => Math.max(m, hauteurVoisine(v, haut, sp)), 0);
  };
  // Bloc de texte courant : élément dont le texte propre dépasse 200 caractères (un conteneur : on mesure les enfants).
  const blocDeProse = (e) => {
    const t = texte(e);
    if (t.length < 200 || e.querySelector('p, li')) return null;
    const s = getComputedStyle(e);
    const lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2;
    const r = e.getBoundingClientRect();
    const [lignesAffichees, lignesTotales] = [r.height, e.scrollHeight].map((px) => Math.round(px / lh));
    // D2 : gain (en lignes) d'un repli de ce bloc, qu'il soit replié ou non.
    const voisin = voisinDe(e.closest('app-texte-repliable') || e);
    const gainPx = Math.max(0, Math.max(e.scrollHeight, voisin) - Math.max(REPLI_LIGNES * lh + REPLI_BOUTON_PX, voisin));
    const gainLignes = Math.round((gainPx / lh) * 10) / 10;
    // Caractères par ligne : texte / lignes du texte entier (scrollHeight : replié ou non).
    const cpl = lignesTotales > 1 ? Math.round(t.length / lignesTotales) : null;
    return { debut: t.slice(0, 40), caracteres: t.length, lignesAffichees, lignesTotales, cpl, replie: e.scrollHeight > r.height + 1, gainLignes };
  };
  // Listes : conteneurs de 4 éléments ou plus de même balise et même classe (cartes, entrées) ; hors
  // sommaires, barres de filtres (boutons courts : lettres, catégories) et marqueurs de carte.
  const cle = (k) => k.tagName + '.' + (k.classList[0] || '');
  const enfantsDeListe = (c) => {
    if (c.closest('nav, [role="toolbar"], [role="tablist"], .leaflet-container')) return null;
    const kids = [...c.children].filter(vis);
    if (kids.length < 4) return null;
    if (kids.reduce((n, k) => n + texte(k).length, 0) / kids.length < 20) return null;
    return kids.some((k) => k.querySelector('h2')) ? null : kids; // les sections de la page ne sont pas une liste
  };

  const plusGrandeListe = () => {
    let listeMax = { n: 0, ou: '' };
    for (const c of main.querySelectorAll('*')) {
      const freq = new Map();
      for (const k of enfantsDeListe(c) ?? []) freq.set(cle(k), (freq.get(cle(k)) || 0) + 1);
      for (const [k, n] of freq) if (n > listeMax.n) listeMax = { n, ou: (c.className || c.tagName).toString().split(' ')[0] + ' > ' + k };
    }
    return listeMax;
  };
  // Doublons : même texte (≥ 60 caractères) dans deux éléments feuilles visibles.
  const textesRepetes = () => {
    const feuilles = [...main.querySelectorAll('p, blockquote, h1, h2, h3, li')].filter((e) => vis(e) && !e.querySelector('p, li, blockquote'));
    const vus = new Map();
    for (const t of feuilles.map((e) => texte(e).replace(/^[«"\s]+|[»"\s]+$/g, '')).filter((t) => t.length >= 60)) vus.set(t, (vus.get(t) || 0) + 1);
    return [...vus].filter(([, n]) => n > 1).map(([t]) => t.slice(0, 50));
  };

  // Titres (hiérarchie).
  const titres = [...main.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis).map((e) => Number(e.tagName[1]));
  const sauts = titres.slice(1).flatMap((t, i) => (t > titres[i] + 1 ? [`h${titres[i]}→h${t}`] : []));
  // Sommaire : <nav> de <main> dont au moins 3 liens mènent à une ancre de la page.
  const ancres = [...main.querySelectorAll('nav')].reduce((m, nav) => Math.max(m, [...nav.querySelectorAll('a[href*="#"]')].filter(versAncreDeLaPage).length), 0);
  const prose = [...main.querySelectorAll('p, blockquote, li, dd')].filter(vis).map(blocDeProse).filter(Boolean);

  const liens = [...main.querySelectorAll('a[href], button')].filter(vis).length;
  return {
    hauteur: h, ecrans: Math.round((h / vh) * 10) / 10,
    titres: titres.length, sections: titres.filter((t) => t === 2).length, h1: titres.filter((t) => t === 1).length, sauts, ancres,
    liens, liensParEcran: Math.round((liens / (h / vh)) * 10) / 10,
    blocsTexte: prose.length,
    blocLePlusLong: prose.reduce((m, p) => Math.max(m, p.lignesAffichees), 0),
    cplMax: prose.reduce((m, p) => Math.max(m, p.cpl ?? 0), 0),
    // Plus petite largeur de lecture parmi les blocs d'au moins 4 lignes.
    cplMin: prose.filter((p) => p.cpl != null && p.lignesTotales >= 4).reduce((m, p) => Math.min(m, p.cpl), Infinity),
    prose, listeMax: plusGrandeListe(), doublons: textesRepetes(),
  };
}

/** Écarts aux règles D1 à D6 d'une mesure prise à une largeur (`nom` de LARGEURS). */
export function ecarts(m, largeur, seuils = SEUILS) {
  return [...ecartsD1D2(m, largeur, seuils), ...ecartsD3(m, largeur, seuils), ...ecartsD4aD6(m, largeur, seuils)];
}

function ecartsD1D2(m, largeur, seuils) {
  const out = [];
  // D1 vise les pages faites de sections (au moins 3 titres h2) : une liste se pagine (D4).
  if (largeur === 'téléphone' && m.ecrans > seuils.ecransSansSommaire && m.sections >= 3 && m.ancres < seuils.ancresMin) {
    out.push({ regle: 'D1', detail: `${m.ecrans} écrans sans sommaire (${m.ancres} ancre(s))` });
  }
  const gainMin = seuils.repli.gainMinLignes;
  const aReplier = m.prose.filter((p) => !p.replie && p.gainLignes >= gainMin);
  if (aReplier.length) {
    out.push({ regle: 'D2', detail: `${aReplier.length} bloc(s) affiché(s) en entier dont le repli gagnerait ${gainMin} lignes ou plus (max ${Math.max(...aReplier.map((p) => p.gainLignes))})` });
  }
  const sansGain = m.prose.filter((p) => p.replie && p.gainLignes < gainMin);
  if (sansGain.length) {
    out.push({ regle: 'D2', detail: `${sansGain.length} bloc(s) replié(s) pour moins de ${gainMin} lignes gagnées (${sansGain.map((p) => `« ${p.debut}… » ${p.gainLignes}`).join(', ')})` });
  }
  return out;
}

function ecartsD3(m, largeur, seuils) {
  const out = [];
  if (m.cplMax > seuils.caracteresParLigneMax) {
    out.push({ regle: 'D3', detail: `${m.cplMax} caractères par ligne` });
  }
  if (largeur === 'bureau' && m.cplMin != null && m.cplMin < seuils.caracteresParLigneMin) {
    out.push({ regle: 'D3', detail: `colonne de ${m.cplMin} caractères par ligne` });
  }
  return out;
}

function ecartsD4aD6(m, largeur, seuils) {
  const out = [];
  const max = seuils.listeMax[largeur];
  if (max && m.listeMax.n > max + seuils.listeTolerance) out.push({ regle: 'D4', detail: `liste de ${m.listeMax.n} éléments (${m.listeMax.ou})` });
  if (m.doublons.length) out.push({ regle: 'D5', detail: `texte répété : ${m.doublons.map((d) => `« ${d}… »`).join(', ')}` });
  if (m.h1 !== 1 || m.sauts.length) {
    out.push({ regle: 'D6', detail: [m.h1 !== 1 ? `${m.h1} h1` : '', ...m.sauts].filter(Boolean).join(', ') });
  }
  return out;
}

/** Tableau Markdown des mesures : une ligne par gabarit, écarts aux deux largeurs. */
export function tableau(resultats) {
  const lignes = [
    '| Gabarit | Écrans 1440 / 390 | Liens par écran 390 | Titres | Bloc le plus long (lignes, 390) | Car./ligne max (1440) | Plus longue liste 1440 / 390 | Écarts |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const r of resultats) {
    const b = r.mesures['bureau'];
    const t = r.mesures['téléphone'];
    if (!b || !t) {
      lignes.push(`| \`${r.gabarit}\` | — | — | — | — | — | — | mesure impossible : ${r.erreur ?? '?'} |`);
      continue;
    }
    const ec = [...ecarts(b, 'bureau').map((e) => `${e.regle} (1440) ${e.detail}`), ...ecarts(t, 'téléphone').map((e) => `${e.regle} (390) ${e.detail}`)];
    lignes.push(`| \`${r.gabarit}\` | ${b.ecrans} / ${t.ecrans} | ${t.liensParEcran} | ${t.titres} | ${t.blocLePlusLong} | ${b.cplMax || '—'} | ${b.listeMax.n} / ${t.listeMax.n} | ${ec.join(' ; ') || 'aucun'} |`);
  }
  return lignes.join('\n');
}
