// Données fixes de la page Romans (requêtes d'images, onglets, lettres, légende des badges), sorties du composant (L288).
import type { SerieBadge } from '../../core/models/models';

export const SERIES_WIKI: Record<string, string> = {
  'heresie-horus':    'Horus Heresy Warhammer 40k',
  'fantomes-gaunt':   "Gaunt's Ghosts Tanith First and Only",
  'eisenhorn':        'Eisenhorn Inquisitor Warhammer 40k',
  'ravenor':          'Ravenor Inquisitor Warhammer 40k',
  'bequin':           'Bequin Magos Inquisition Warhammer',
  'ciaphas-cain':     'Ciaphas Cain Commissar Warhammer',
  'night-lords':      'Night Lords Chaos Space Marines',
  'ahriman':          'Ahriman Thousand Sons Warhammer',
  'ultramarines':     'Ultramarines Space Marines Graham McNeill',
  'space-wolves':     'Space Wolves Fenris Warhammer',
  'mechanicum':       'Mechanicum Adeptus Mechanicus Warhammer',
};

export const HERO_QUERY = 'Black Library gothic warhammer 40k';

export const ALPHABET = ['#','A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z'];

export const TABS: { key: TabKey; label: string }[] = [
  { key: 'all',      label: 'Toutes les séries' },
  { key: 'library',  label: 'Ma bibliothèque' },
  { key: 'order',    label: 'Ordre de lecture' },
  { key: 'tbr',      label: 'À lire' },
];

export type TabKey = 'all' | 'library' | 'order' | 'tbr';
export type SortKey = 'az' | 'count' | 'progression';

export const BADGE_LABELS: Record<SerieBadge, string> = {
  'Fondamental':       'Essentiel pour comprendre le lore',
  'Inquisition':       'Intrigues, enquêtes et secrets',
  'Space Marines':     'Fils de l\'Empereur',
  'Garde Impériale':   'Soldats et batailles',
  'Adeptus Sororitas': 'Sœurs de Bataille',
  'Aventure':          'Aventures et explorations',
  'Papier':            'Disponible en édition papier',
  'Audible':           'Disponible en livre audio',
  'FR':                'Disponible en français',
  'EN':                'Disponible en anglais',
};

export const PAGE_SIZE = 8;
