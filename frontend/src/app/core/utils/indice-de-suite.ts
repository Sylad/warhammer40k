/**
 * L108 r1 (revue UX du 23-11, M2) — une liste qui défile seule doit le montrer : la coupure d'une colonne collée
 * ressemblait au pli de la page, et la barre de défilement en surimpression est invisible au repos.
 *
 * `suivreIndiceDeSuite(racine, selecteur)` pose `data-suite` sur chaque élément de `racine` qui correspond à
 * `selecteur`, déborde (contenu plus haut que sa boîte) et n'est pas au bout de son défilement ; la feuille de style
 * en tire un fondu en bas. L'attribut suit le défilement (écouteur en capture sur `racine`), les changements de taille
 * (ResizeObserver) et de contenu (MutationObserver : une liste qui arrive après coup). Rend la fonction qui arrête tout.
 *
 * L148 : `axe: 'x'` pour une bande qui défile en largeur (catégories de la galerie) : `data-suite` tant qu'il en
 * reste à droite, `data-precede` dès qu'elle n'est plus à son début (fondu à gauche).
 * L148 r1 : `apres(e)` est appelé après chaque mise à jour d'un élément (état des boutons ‹ › de la bande).
 */
export function suivreIndiceDeSuite(
  racine: HTMLElement,
  selecteur: string,
  axe: 'x' | 'y' = 'y',
  apres?: (e: HTMLElement) => void,
): () => void {
  const observes = new Set<Element>();
  const maj = () => {
    racine.querySelectorAll<HTMLElement>(selecteur).forEach((e) => {
      if (!observes.has(e)) {
        observes.add(e);
        ro?.observe(e);
      }
      const [plein, vu, pos] = axe === 'x' ? [e.scrollWidth, e.clientWidth, e.scrollLeft] : [e.scrollHeight, e.clientHeight, e.scrollTop];
      const suite = plein - vu > 1 && pos + vu < plein - 1;
      if (suite !== e.hasAttribute('data-suite')) e.toggleAttribute('data-suite', suite);
      if (axe === 'x' && (pos > 1) !== e.hasAttribute('data-precede')) e.toggleAttribute('data-precede', pos > 1);
      apres?.(e);
    });
  };
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(maj);
  const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(maj);
  ro?.observe(racine);
  mo?.observe(racine, { childList: true, subtree: true });
  racine.addEventListener('scroll', maj, { capture: true, passive: true });
  maj();
  return () => {
    ro?.disconnect();
    mo?.disconnect();
    racine.removeEventListener('scroll', maj, { capture: true });
  };
}
