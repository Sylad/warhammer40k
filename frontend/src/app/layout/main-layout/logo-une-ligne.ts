/**
 * L281 — le logo « WARHAMMER 40,000 » sur UNE ligne dans la barre, quelle que soit la police de secours.
 *
 * Dans la zone du tiroir (sous 84em/84rem), le logo a le droit de passer à la ligne (le bouton « Menu » doit
 * rester dans la barre). Les seuils et l'interlettrage de L219 r2 étaient réglés sur les polices de Chromium : avec
 * une police de secours plus large (Firefox, polices web bloquées, texte à 200 %), deux lignes de 47 px (94 px dans
 * une barre de 70) de 992 à 1050 px puis de 1088 à 1115 px. Aucune règle CSS ne connaît la largeur d'une police
 * inconnue : on MESURE. Tant que le texte du logo occupe plus d'une ligne, sa taille descend par pas de 5 %
 * (variable `--logo-echelle`, lue par `.brand strong`), au plus jusqu'à 75 % (1,4rem → 1,05rem, la taille du logo de
 * la barre étroite). Hors zone (bureau, ou barre étroite sous 31em/31rem, où deux lignes resserrées sont prévues),
 * la variable est retirée : le rendu normal ne change pas, et quand le logo tient, rien n'est posé.
 *
 * L282 (revues de L281, Codex) — on ne réduit que si la réduction sert :
 *  1. la plus grande échelle (1 → 0,75) où le logo tient sur UNE ligne et dans la barre ;
 *  2. sinon, deux lignes : la plus grande échelle où le logo tient dans la barre — en hauteur et en largeur (son mot
 *     le plus long ne pousse pas les boutons hors des marges). Taille entière quand elle tient : à 560 px (Firefox,
 *     « 9+ ») L281 passait de 22,4 à 16,8 px et restait sur deux lignes, lisibilité perdue pour rien. Plus étroit
 *     (496–502 px, police de secours large), « WARHAMMER » entier est trop large : la réduction y reste ;
 *  3. sinon (taille minimale de police du navigateur : la réduction ne descend plus, deux lignes de 42 px = 84 px dans
 *     une barre de 70 de 992 à 1120 px, 200 %, « 9+ »), repli : « 40,000 » masqué à l'écran (`data-court`, toujours lu
 *     par les lecteurs d'écran : nom du lien inchangé), plus grande échelle où « WARHAMMER » tient dans la barre ;
 *  4. rien ne tient : repli à 75 %, coupé d'une ellipse (`data-coupe`, L283 r2 ci-dessous).
 * Barre étroite : taille entière (deux lignes resserrées prévues), puis le repli 3 si le logo sort de la barre ; L283 r2 :
 * s'il en sort encore, la réduction y joue aussi (logo entier, puis repli), puis 4.
 *
 * L283 r2 (revue : à 320 px, police de secours large, le bouton Menu sortait de la barre de 1,8 px sur une machine, de
 * 6 px sur une autre) — le logo cède la place, jamais les boutons, et cela ne dépend plus du rendu des polices :
 * `.brand` peut rétrécir sous son mot le plus long (`min-width: 0`), les boutons restent donc dans les marges de la
 * barre PAR CONSTRUCTION ; le titre qui dépasse alors de `.brand` (il passerait sur les boutons) est mesuré comme un
 * débordement (`debordeDeLaBarre`) et traité par les étapes ci-dessus ; quand rien ne tient, le repli est coupé d'une
 * ellipse dans la place qui reste (`data-coupe`), au lieu de déborder.
 */
export const LOGO_ECHELLE_MIN = 0.75;
export const LOGO_PAS = 0.05;

/** Où est la barre : bureau (`hors`, logo sur une ligne par `nowrap`), tiroir, ou barre étroite (deux lignes prévues). */
export type ZoneLogo = 'hors' | 'tiroir' | 'etroite';

export interface MesuresLogo {
  lignes: (el: HTMLElement) => number;
  deborde: (el: HTMLElement) => boolean;
}

export interface AjustementLogo {
  /** Échelle posée (1 = aucune). */
  echelle: number;
  /** Repli : « 40,000 » masqué à l'écran. */
  court: boolean;
  /** Rien ne tient (4) : repli coupé d'une ellipse dans la place qui reste. Absent sinon. */
  coupe?: true;
}

/** Nombre de lignes du texte de `el` (rectangles de ligne de son contenu, une ligne par sommet distinct). */
export function lignesDuTexte(el: HTMLElement): number {
  const range = document.createRange();
  // Sans mise en page (jsdom des tests de composants) : rien à mesurer, le logo est réputé tenir.
  if (typeof range.getClientRects !== 'function') return 1;
  range.selectNodeContents(el);
  const sommets = new Set<number>();
  for (const r of Array.from(range.getClientRects())) if (r.width > 0 && r.height > 0) sommets.add(Math.round(r.top));
  range.detach?.();
  return Math.max(1, sommets.size);
}

/** L283 r2 — le titre (boîte `l`) dépasse à droite de son lien `.brand`, rétréci pour laisser les boutons en place. */
function horsDuLien(el: HTMLElement, l: DOMRect): boolean {
  const lien = el.parentElement?.getBoundingClientRect();
  return !!lien && lien.height > 0 && l.right > lien.right + 0.5;
}

/**
 * Le logo sort-il de la barre (`.topbar`) ? En hauteur, ou en largeur : un enfant de la barre (logo, boutons) hors de
 * ses marges intérieures, ou (L283 r2) le titre hors de son lien `.brand`, qui a rétréci pour laisser les boutons en
 * place — le mot le plus long du logo, trop large, passerait sur eux. ½ px de tolérance, comme les gardes e2e.
 */
export function debordeDeLaBarre(el: HTMLElement): boolean {
  const barre = el.closest('.topbar');
  if (!barre) return false;
  const l = el.getBoundingClientRect();
  const b = barre.getBoundingClientRect();
  // Sans mise en page (jsdom) : boîtes vides, rien ne déborde.
  if (l.height === 0 || b.height === 0) return false;
  if (l.top < b.top - 0.5 || l.bottom > b.bottom + 0.5) return true;
  if (horsDuLien(el, l)) return true;
  const cs = getComputedStyle(barre);
  const gauche = b.left + (parseFloat(cs.paddingLeft) || 0) - 0.5;
  const droite = b.right - (parseFloat(cs.paddingRight) || 0) + 0.5;
  for (const enfant of Array.from(barre.children)) {
    const r = enfant.getBoundingClientRect();
    if (r.width > 0 && (r.left < gauche || r.right > droite)) return true;
  }
  return false;
}

const MESURES: MesuresLogo = { lignes: lignesDuTexte, deborde: debordeDeLaBarre };

const ECHELLES: readonly number[] = (() => {
  const e = [1];
  while (e[e.length - 1] - LOGO_PAS >= LOGO_ECHELLE_MIN - 1e-9) e.push(Math.round((e[e.length - 1] - LOGO_PAS) * 100) / 100);
  return e;
})();

function poser(strong: HTMLElement, echelle: number, court: boolean, coupe = false): void {
  if (echelle === 1) strong.style.removeProperty('--logo-echelle');
  else strong.style.setProperty('--logo-echelle', String(echelle));
  strong.toggleAttribute('data-court', court);
  strong.toggleAttribute('data-coupe', coupe);
}

/** Une étape de l'ajustement : logo entier ou replié, sur une ligne exigée ou non, aux échelles données. */
interface Etape {
  court: boolean;
  uneLigne: boolean;
  echelles: readonly number[];
}

const ETAPES: Record<Exclude<ZoneLogo, 'hors'>, readonly Etape[]> = {
  tiroir: [
    { court: false, uneLigne: true, echelles: ECHELLES },
    { court: false, uneLigne: false, echelles: ECHELLES },
    { court: true, uneLigne: false, echelles: ECHELLES },
  ],
  // Barre étroite : la taille entière d'abord, logo entier puis repli ; la réduction ne vient qu'après (L283 r2).
  etroite: [
    { court: false, uneLigne: false, echelles: [1] },
    { court: true, uneLigne: false, echelles: [1] },
    { court: false, uneLigne: false, echelles: ECHELLES.slice(1) },
    { court: true, uneLigne: false, echelles: ECHELLES.slice(1) },
  ],
};

/** Ajuste le logo `strong` selon la zone de la barre ; tout est remis à zéro puis remesuré à chaque appel. */
export function ajusterLogo(strong: HTMLElement, zone: ZoneLogo, mesures: MesuresLogo = MESURES): AjustementLogo {
  poser(strong, 1, false);
  if (zone === 'hors') return { echelle: 1, court: false };
  for (const { court, uneLigne, echelles } of ETAPES[zone]) {
    for (const echelle of echelles) {
      poser(strong, echelle, court);
      if ((!uneLigne || mesures.lignes(strong) <= 1) && !mesures.deborde(strong)) return { echelle, court };
    }
  }
  // Rien ne tient (4) : le repli à la plus petite échelle, coupé d'une ellipse dans la place qui reste.
  poser(strong, LOGO_ECHELLE_MIN, true, true);
  return { echelle: LOGO_ECHELLE_MIN, court: true, coupe: true };
}

/**
 * L283 (D-2 de Sylvain : « un alignement vertical de type middle ») — centre OPTIQUE des capitales du titre `strong` :
 * milieu entre le haut des capitales de sa première ligne et la ligne de base de sa dernière ligne VISIBLE (« 40,000 »
 * masqué par le repli de L282 exclu). Ligne de base lue dans les rectangles de ligne du texte (ascendante et
 * descendante de la police rendue, au prorata : les rectangles sont arrondis), hauteur de capitale au canevas
 * (`H`). `null` sans mise en page (jsdom).
 */
export function centreDesCapitales(strong: HTMLElement): number | null {
  const range = document.createRange();
  if (typeof range.getClientRects !== 'function') return null;
  const rects: DOMRect[] = [];
  const court = strong.hasAttribute('data-court');
  const parcours = document.createTreeWalker(strong, NodeFilter.SHOW_TEXT);
  for (let n = parcours.nextNode(); n; n = parcours.nextNode()) {
    if (court && n.parentElement?.closest('.logo-nombre')) continue;
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) if (r.width > 0 && r.height > 0) rects.push(r);
  }
  range.detach?.();
  if (!rects.length) return null;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  const cs = getComputedStyle(strong);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const m = ctx.measureText('H');
  const asc = m.fontBoundingBoxAscent;
  const desc = m.fontBoundingBoxDescent;
  if (!(asc + desc > 0)) return null;
  const base = (r: DOMRect) => r.top + (r.height * asc) / (asc + desc);
  const haut = Math.min(...rects.map((r) => r.top));
  const bas = Math.max(...rects.map((r) => r.top));
  const premiere = rects.find((r) => Math.abs(r.top - haut) < 1)!;
  const derniere = rects.find((r) => Math.abs(r.top - bas) < 1)!;
  return (base(premiere) - m.actualBoundingBoxAscent + base(derniere)) / 2;
}

/** L283 r1 — garde (px) entre l'encre de l'icône et les bords de la barre. */
export const MARGE_ENCRE = 1;

/** Bornes verticales (px, coordonnées de la fenêtre) : haut et bas. */
export interface Bande {
  haut: number;
  bas: number;
}

/**
 * L283 r1 — décalage de l'icône : centre de son ENCRE sur `centre` (centre des capitales du titre), borné pour que
 * l'encre reste entière dans `barre` (intérieur de la barre, filet du bas exclu). À 200 % (police par défaut agrandie,
 * Firefox), l'icône de 1,6rem déborde de sa barre de 70 px et le décalage seul coupait le haut du glyphe : l'icône
 * entière passe avant l'alignement au pixel. Encre plus haute que la barre : centrée dans la barre.
 */
export function decalageAigle(centre: number, encre: Bande, barre: Bande): number {
  if (encre.bas - encre.haut > barre.bas - barre.haut) return (barre.haut + barre.bas) / 2 - (encre.haut + encre.bas) / 2;
  const dy = centre - (encre.haut + encre.bas) / 2;
  return Math.min(Math.max(dy, barre.haut - encre.haut), barre.bas - encre.bas);
}

/**
 * Encre du glyphe de `el` (haut et bas, px, fenêtre) : ligne de base lue par une sonde de hauteur nulle posée dans
 * `el` puis retirée (le rectangle de ligne du texte ne convient pas ici : le « ⚜ » vient d'une police de secours, dont
 * les métriques placent la ligne de base ailleurs que celles de la police principale), boîte d'encre au canevas
 * (`actualBoundingBox*` du glyphe, police de secours comprise). `null` sans mise en page.
 */
export function encreDuGlyphe(el: HTMLElement): Bande | null {
  const texte = el.textContent ?? '';
  if (!texte) return null;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  const cs = getComputedStyle(el);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const m = ctx.measureText(texte);
  if (!(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent > 0)) return null;
  const sonde = document.createElement('span');
  sonde.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
  el.append(sonde);
  const r = sonde.getBoundingClientRect();
  sonde.remove();
  // Sans mise en page (jsdom) : sonde sans position, rien à mesurer.
  if (r.top === 0 && r.bottom === 0 && r.left === 0) return null;
  // La sonde suit la translation de `el` (`translate`) : la retirer avant (centrerAigle la remet à zéro d'abord).
  return { haut: r.bottom - m.actualBoundingBoxAscent, bas: r.bottom + m.actualBoundingBoxDescent };
}

/**
 * L283 — la fleur de lys (`.brand .aigle`) centrée sur les capitales du titre : décalage vertical MESURÉ (variable
 * `--aigle-dy`, lue par `translate`, sans effet sur la mise en page : pas de boucle d'observation). La boîte de la
 * ligne ne convient pas : l'interligne et la descendante de Cinzel (ou d'une police de secours) la décentrent — 1,5 px
 * à 100 %, 10 à 15 px à 200 % avant L283. r1 : on centre l'ENCRE du glyphe, pas sa boîte (1,5 px d'écart au repli de
 * L282 sinon), et l'encre ne sort jamais de la barre (`decalageAigle`). Icône masquée : rien n'est posé.
 */
export function centrerAigle(strong: HTMLElement, aigle: HTMLElement): void {
  aigle.style.removeProperty('--aigle-dy');
  const r = aigle.getBoundingClientRect();
  if (r.height === 0) return;
  const centre = centreDesCapitales(strong);
  if (centre === null) return;
  const encre = encreDuGlyphe(aigle) ?? { haut: r.top, bas: r.bottom };
  const topbar = aigle.closest('.topbar');
  let dy = centre - (encre.haut + encre.bas) / 2;
  if (topbar) {
    const b = topbar.getBoundingClientRect();
    const filet = parseFloat(getComputedStyle(topbar).borderBottomWidth) || 0;
    // 1 px de garde de chaque côté : la ligne de base est lue au prorata d'un rectangle arrondi.
    if (b.height > 0) dy = decalageAigle(centre, encre, { haut: b.top + MARGE_ENCRE, bas: b.bottom - filet - MARGE_ENCRE });
  }
  dy = Math.round(dy * 100) / 100;
  if (dy !== 0) aigle.style.setProperty('--aigle-dy', `${dy}px`);
}

/**
 * Suit le logo de la barre (`.brand strong` de `host` = `app-main-layout`, qui porte les classes de seuil ; `sondeRem` =
 * sonde de 1rem).
 * Réajusté quand la barre change de largeur ou de police (barre observée, sonde de 1rem), quand les boutons de droite
 * changent (pastille « 9+ »), quand une police arrive, et à chaque changement des classes de l'hôte (MutationObserver :
 * sans lui, sous charge, 1088 px — sortie de barre-serree — restait mesuré avec les marges serrées). La barre, ses
 * boutons et les classes ne dépendent pas de la taille du logo : pas de boucle d'observation. Renvoie l'arrêt du suivi.
 */
export function suivreLogo(host: HTMLElement, sondeRem?: HTMLElement): () => void {
  const logo = host.querySelector<HTMLElement>('.brand strong');
  if (!logo) return () => {};
  const aigle = host.querySelector<HTMLElement>('.brand .aigle');
  const ajuster = () => {
    const tiroir = host.classList.contains('barre-tiroir') || !!window.matchMedia?.('(width < 84em)')?.matches;
    const etroite = host.classList.contains('barre-etroite') || !!window.matchMedia?.('(width < 31em)')?.matches;
    ajusterLogo(logo, !tiroir ? 'hors' : etroite ? 'etroite' : 'tiroir');
    // L283 : APRÈS l'ajustement (taille, lignes et repli du titre arrêtés).
    if (aigle) centrerAigle(logo, aigle);
  };
  const arrets: (() => void)[] = [];
  ajuster();
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(ajuster);
    for (const el of [host.querySelector('.topbar'), host.querySelector('.topbar-actions'), sondeRem]) if (el) observer.observe(el);
    arrets.push(() => observer.disconnect());
  }
  if (typeof MutationObserver === 'function') {
    const classes = new MutationObserver(ajuster);
    classes.observe(host, { attributes: true, attributeFilter: ['class'] });
    arrets.push(() => classes.disconnect());
  }
  const fonts = document.fonts;
  if (fonts?.addEventListener) {
    fonts.addEventListener('loadingdone', ajuster);
    arrets.push(() => fonts.removeEventListener('loadingdone', ajuster));
  }
  return () => arrets.forEach((arret) => arret());
}
