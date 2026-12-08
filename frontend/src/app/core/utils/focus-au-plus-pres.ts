import { defilementSelonPreference } from './section-anchor';

/**
 * L269 (revue UX de L141, H2) — donner le focus à un élément sans faire sauter la page.
 *
 * `el.focus()` seul fait défiler Chromium jusqu'à CENTRER un élément hors de la fenêtre : à 390 px, « Charger plus
 * d'incontournables » (bouton au bas de l'écran, qui disparaît et passe le focus au premier ajout, WCAG 2.4.3) faisait
 * défiler la page de 506 à 531 px, « Charger plus de vidéos » de 522 px. Ici le focus est posé sans défilement, puis la
 * page défile du strict nécessaire pour que l'élément soit entier dans la fenêtre, sous la barre du haut
 * (`scroll-padding-top`) — WCAG 2.4.11 — et rien du tout s'il l'est déjà. Plus haut que la place : son haut sous la barre.
 */
export function focusAuPlusPres(el: HTMLElement | null | undefined): void {
  if (!el?.isConnected) return;
  el.focus({ preventScroll: true });
  const d = ecartAuPlusPres(el.getBoundingClientRect());
  if (d !== 0) window.scrollBy({ top: d, behavior: defilementSelonPreference() });
}

/**
 * Défilement minimal (px, positif vers le bas) qui met la boîte `r` entière dans la fenêtre, sous la barre du haut ;
 * 0 si elle y est déjà (±1 px). Une boîte plus haute que la place y est posée par son haut.
 */
export function ecartAuPlusPres(r: { top: number; bottom: number }): number {
  const marge = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const bas = window.innerHeight;
  if (r.top >= marge - 1 && r.bottom <= bas + 1) return 0;
  let d = r.bottom > bas ? r.bottom - bas : 0;
  if (r.top - d < marge) d = r.top - marge;
  return Math.round(d);
}
