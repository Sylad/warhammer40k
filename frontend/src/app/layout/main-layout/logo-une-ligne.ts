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
 */
export const LOGO_ECHELLE_MIN = 0.75;
export const LOGO_PAS = 0.05;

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

/**
 * Ajuste le logo `strong` : `actif` = zone où il peut passer à la ligne sans que ce soit voulu (tiroir, hors barre
 * étroite). Renvoie l'échelle posée (1 = aucune).
 */
export function ajusterLogo(strong: HTMLElement, actif: boolean, lignes: (el: HTMLElement) => number = lignesDuTexte): number {
  strong.style.removeProperty('--logo-echelle');
  if (!actif || lignes(strong) <= 1) return 1;
  let echelle = 1;
  while (echelle - LOGO_PAS >= LOGO_ECHELLE_MIN - 1e-9) {
    echelle = Math.round((echelle - LOGO_PAS) * 100) / 100;
    strong.style.setProperty('--logo-echelle', String(echelle));
    if (lignes(strong) <= 1) break;
  }
  return echelle;
}
