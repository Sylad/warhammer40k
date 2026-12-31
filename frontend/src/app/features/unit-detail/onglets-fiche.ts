import { defilementSelonPreference } from '../../core/utils/section-anchor';

/** Onglets de la fiche unité (L294) : liste, touches du clavier et panneau amené à l'écran au téléphone. */
export type TabKey = 'apercu' | 'equipement' | 'lore' | 'variantes';

export const TABS: { key: TabKey; label: string }[] = [
  { key: 'apercu',     label: 'Aperçu' },
  { key: 'equipement', label: 'Équipement' },
  { key: 'lore',       label: 'Histoire & Lore' },
  { key: 'variantes',  label: 'Variantes' },
];

/** Ce qu'un défilement vers le panneau montre sous son titre (environ quatre lignes de texte). */
const APERCU_PANNEAU_PX = 96;

/** Motif « onglets » de l'APG : onglet visé par une flèche (en boucle), Début ou Fin ; `null` pour toute autre touche. */
export function ongletAuClavier(ev: KeyboardEvent, keys: TabKey[], actif: TabKey): TabKey | null {
  if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey) return null;
  const i = keys.indexOf(actif);
  switch (ev.key) {
    case 'ArrowRight': return keys[(i + 1) % keys.length];
    case 'ArrowLeft': return keys[(i - 1 + keys.length) % keys.length];
    case 'Home': return keys[0];
    case 'End': return keys[keys.length - 1];
    default: return null;
  }
}

/**
 * Le panneau suit directement les onglets ; reste le cas d'une barre d'onglets au ras du bas de l'écran, où son titre
 * tombe dessous. Défilement du strict nécessaire (titre et premières lignes), jamais au point de passer les onglets
 * sous la barre du haut ; rien si le titre est déjà en vue, ni au-dessus de 760 px.
 */
export function montrerPanneau(fiche: HTMLElement): void {
  if (typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 760px)').matches) return;
  const onglets = fiche.querySelector('.tabs');
  const titre = fiche.querySelector('.main .panel-title');
  if (!onglets || !titre) return;
  const bas = titre.getBoundingClientRect().bottom;
  if (bas <= window.innerHeight) return;
  const marge = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const top = Math.min(bas + APERCU_PANNEAU_PX - window.innerHeight, onglets.getBoundingClientRect().top - marge);
  if (top > 0) window.scrollBy({ top, behavior: defilementSelonPreference() });
}
