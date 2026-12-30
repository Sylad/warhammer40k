import { defilementSelonPreference } from './section-anchor';

/**
 * L269 (revue UX de L141, H2) — donner le focus à un élément sans faire sauter la page.
 *
 * `el.focus()` seul fait défiler Chromium jusqu'à CENTRER un élément hors de la fenêtre : à 390 px, « Charger plus
 * d'incontournables » (bouton au bas de l'écran, qui disparaît et passe le focus au premier ajout, WCAG 2.4.3) faisait
 * défiler la page de 506 à 531 px, « Charger plus de vidéos » de 522 px. Ici le focus est posé sans défilement, puis la
 * page défile du strict nécessaire pour que l'élément soit entier dans la fenêtre, sous la barre du haut
 * (`scroll-padding-top`) — WCAG 2.4.11 — et rien du tout s'il l'est déjà. Plus haut que la place : son haut sous la barre.
 * `collant` (L236/t7) : barre de la page qui reste collée sous celle du haut et couvrirait l'élément.
 */
export function focusAuPlusPres(el: HTMLElement | null | undefined, collant?: HTMLElement | null): void {
  if (!el?.isConnected) return;
  el.focus({ preventScroll: true });
  const d = ecartAuPlusPres(el.getBoundingClientRect(), Math.max(margeHaute(), basCollant(collant)));
  if (d !== 0) window.scrollBy({ top: d, behavior: defilementSelonPreference() });
}

/** Bas de la barre du haut (`scroll-padding-top`). */
function margeHaute(): number {
  return parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
}

/** Bas (px dans la fenêtre) d'un élément `position: sticky` une fois collé, plus 8 px ; 0 s'il ne colle pas (téléphone). */
function basCollant(el: HTMLElement | null | undefined): number {
  if (!el) return 0;
  const { position, top } = getComputedStyle(el);
  return position === 'sticky' ? (parseFloat(top) || 0) + el.offsetHeight + 8 : 0;
}

/**
 * Défilement minimal (px, positif vers le bas) qui met la boîte `r` entière dans la fenêtre, sous la barre du haut ;
 * 0 si elle y est déjà (±1 px). Une boîte plus haute que la place y est posée par son haut.
 */
export function ecartAuPlusPres(r: { top: number; bottom: number }, marge = margeHaute()): number {
  const bas = window.innerHeight;
  if (r.top >= marge - 1 && r.bottom <= bas + 1) return 0;
  let d = r.bottom > bas ? r.bottom - bas : 0;
  if (r.top - d < marge) d = r.top - marge;
  return Math.round(d);
}

/** Part visible minimale (px) d'une boîte pour la tenir pour vue : la cible minimale de WCAG 2.5.8. */
export const PART_VISIBLE_MIN = 24;

/**
 * L273 (revue UX de L270, H1) — « Charger plus » sans défilement subi.
 *
 * Après L269, le premier ajout était encore amené ENTIER dans la fenêtre : « Charger plus de chaînes » défilait de 27 à
 * 31 px, « Charger plus d'incontournables » / « de vidéos » de 155 à 171 px (le lien focalisé est le titre, sous la
 * vignette de la carte). Or ce qui porte le focus à l'écran est la CARTE (contour par :focus-within, lien étiré sur la
 * carte) et la carte ajoutée prend la place du bouton pressé : elle est déjà en vue. Ici le focus va à `el` sans
 * défilement ; la page ne bouge que si sa boîte `carte` (sélecteur d'un ancêtre, `el` lui-même sans lui) montre moins
 * de `PART_VISIBLE_MIN` px sous la barre du haut (WCAG 2.4.11 : jamais entièrement masqué) — alors défilement minimal,
 * comme `focusAuPlusPres`.
 */
export function focusSurPlace(el: HTMLElement | null | undefined, carte?: string): void {
  if (!el?.isConnected) return;
  el.focus({ preventScroll: true });
  const r = ((carte && el.closest<HTMLElement>(carte)) || el).getBoundingClientRect();
  const marge = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const vue = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, marge);
  if (vue >= Math.min(PART_VISIBLE_MIN, r.bottom - r.top)) return;
  const d = ecartAuPlusPres(r);
  if (d !== 0) window.scrollBy({ top: d, behavior: defilementSelonPreference() });
}

/** Coupe l'ancrage de défilement du navigateur (`overflow-anchor`) ; rend la fonction qui le remet tel qu'il était. */
export function couperAncrage(): () => void {
  const html = document.documentElement;
  const avant = html.style.overflowAnchor;
  html.style.overflowAnchor = 'none';
  return () => { html.style.overflowAnchor = avant; };
}
