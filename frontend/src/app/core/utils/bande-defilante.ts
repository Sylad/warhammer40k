/**
 * L148 r1 (revue UX du 02-12) — bande de puces qui défile en largeur (catégories de la galerie).
 *
 * - `ramenerDansBande` (M1, critère C3) : une puce atteinte au clavier entre ENTIÈRE dans la bande, hors du fondu des
 *   bords (`marge`). Chromium ne fait défiler un conteneur au focus que si l'élément y est entièrement caché : une puce
 *   à moitié visible restait coupée, effectif sous le fondu. Seule la bande défile (jamais la page : pas de
 *   scrollIntoView, qui remuerait aussi la fenêtre).
 * - `butDePage` (M2, Nielsen 6) : boutons ‹ › — la page suivante commence à la première puce coupée ou cachée à droite,
 *   posée juste après le fondu de gauche ; la précédente finit à la dernière puce coupée ou cachée à gauche. Aucune
 *   puce sautée, même plus large que la bande.
 * - `ancrerBande` (m1) : un filtre qui retire des puces (artiste, collection) rabattait `scrollLeft` dans la nouvelle
 *   largeur, souvent au début ; la première puce visible avant le filtre reste à sa place s'il la garde.
 */

/** Largeur du fondu des bords qui ont une suite (`mask-image` de `_gallery-categories.scss`), à défaut de `--fondu-l`. */
export const FONDU_BANDE = 48;

/** Largeur du fondu de la bande : `--fondu-l` de sa feuille de style (24 px au téléphone, 48 au-delà). */
export function fonduDe(bande: HTMLElement): number {
  const v = parseFloat(getComputedStyle(bande).getPropertyValue('--fondu-l'));
  return Number.isFinite(v) ? v : FONDU_BANDE;
}

/**
 * r2 (revue UX du 02-12) : débord de l'anneau de focus de la puce (`outline-width` + `outline-offset`), 0 sans
 * contour. Il doit lui aussi rester hors du fondu : sinon il passait de 3 px sous le fondu, atténué.
 */
export function anneauDe(puce: HTMLElement): number {
  const st = getComputedStyle(puce);
  if (!st.outlineStyle || st.outlineStyle === 'none') return 0;
  const v = (parseFloat(st.outlineWidth) || 0) + (parseFloat(st.outlineOffset) || 0);
  return Math.max(0, v);
}

/** `scrollLeft` qui rend `puce` entière dans `bande`, hors du fondu des bords, ou null si elle l'est déjà. */
export function butPourPuce(bande: HTMLElement, puce: HTMLElement, marge = fonduDe(bande)): number | null {
  const b = bande.getBoundingClientRect(), p = puce.getBoundingClientRect();
  const s = bande.scrollLeft, w = bande.clientWidth;
  const max = Math.max(0, bande.scrollWidth - w);
  // le fondu ne couvre que les bords qui ont une suite (data-precede / data-suite)
  const fonduG = (t: number) => (t > 1 ? marge : 0);
  const fonduD = (t: number) => (t < max - 1 ? marge : 0);
  const gauche = s + p.left - b.left, droite = s + p.right - b.left; // dans le contenu de la bande
  if (gauche >= s + fonduG(s) - 1 && droite <= s + w - fonduD(s) + 1) return null;
  // plus large que la place : son début d'abord
  const but = droite > s + w - fonduD(s) && p.width <= w - 2 * marge ? droite - w + marge : gauche - marge;
  return Math.round(Math.max(0, Math.min(max, but)));
}

/** Fait défiler la bande (et elle seule) pour que `puce` y soit entière, anneau de focus compris ; vrai si la bande a bougé. */
export function ramenerDansBande(bande: HTMLElement, puce: HTMLElement, behavior: ScrollBehavior = 'auto', marge = fonduDe(bande) + anneauDe(puce)): boolean {
  const but = butPourPuce(bande, puce, marge);
  if (but === null) return false;
  bande.scrollTo({ left: but, behavior });
  return true;
}

/** `scrollLeft` de la page suivante (`sens` 1) ou précédente (-1) de la bande. */
export function butDePage(bande: HTMLElement, puces: HTMLElement[], sens: 1 | -1, marge = fonduDe(bande)): number {
  const b = bande.getBoundingClientRect();
  const max = Math.max(0, bande.scrollWidth - bande.clientWidth);
  const s = bande.scrollLeft;
  const pas = Math.max(1, bande.clientWidth - 2 * marge); // repli : une largeur de bande sans les fondus
  let but: number;
  if (sens === 1) {
    const coupee = puces.find((p) => p.getBoundingClientRect().right > b.right - marge + 1);
    but = coupee ? s + coupee.getBoundingClientRect().left - b.left - marge : s + pas;
    if (but <= s + 1) but = s + pas; // puce plus large que la bande : on avance quand même
  } else {
    const coupee = [...puces].reverse().find((p) => p.getBoundingClientRect().left < b.left + marge - 1);
    but = coupee ? s - (b.right - coupee.getBoundingClientRect().right - marge) : s - pas;
    if (but >= s - 1) but = s - pas;
  }
  // à un pixel du bout : le bout (sinon le bouton resterait actif pour un pixel, ou grisé à scrollLeft 1). Pas plus :
  // aller au bout de plus loin pousserait la puce visée sous le fondu (une page de plus y mène, sans rien sauter).
  but = Math.round(but);
  if (but <= 1) but = 0;
  if (but >= max - 1) but = max;
  return Math.max(0, Math.min(max, but));
}

/**
 * Note la première puce visible de la bande (par `cle`), rend la fonction qui, après le rendu, la remet au même
 * endroit si elle est encore là (sinon rien ne bouge).
 */
export function ancrerBande(bande: HTMLElement | null, cle: (puce: HTMLElement) => string | null): () => void {
  if (!bande || bande.scrollLeft <= 1) return () => {};
  const b = bande.getBoundingClientRect();
  const puces = Array.from(bande.children) as HTMLElement[];
  const ancre = puces.find((p) => p.getBoundingClientRect().right > b.left + 1);
  const k = ancre ? cle(ancre) : null;
  if (!ancre || k === null) return () => {};
  const decalage = ancre.getBoundingClientRect().left - b.left;
  return () => {
    if (!bande.isConnected) return;
    const meme = (Array.from(bande.children) as HTMLElement[]).find((p) => cle(p) === k);
    if (!meme) return;
    const ecart = meme.getBoundingClientRect().left - bande.getBoundingClientRect().left - decalage;
    if (Math.abs(ecart) >= 1) bande.scrollLeft += ecart;
  };
}
