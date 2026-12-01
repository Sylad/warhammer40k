/**
 * L146 — jeu d'artistes des e2e de MISE EN PAGE de la galerie (colonne « Artistes à découvrir » : 5e et 6e rangées,
 * listes qui défilent, filtre par artiste qui raccourcit la grille ; L108, L239, L248).
 *
 * Depuis L146, le seed ne crédite un artiste que si la source de l'image le nomme (sinon « Games Workshop ») : il
 * ne reste que 4 artistes, trop peu pour ces cas. Ces e2e gardent donc, par `startDistServer({ artistes })`, la
 * répartition d'avant L146 (œuvre par œuvre, aw-034 retirée). Ce sont des données de test : ces noms ne sont
 * plus affichés aux visiteurs et ne doivent pas revenir dans `backend/seed/artworks.json`.
 */
export const ARTISTES_MISE_EN_PAGE: Readonly<Record<string, string>> = {
  'aw-001': 'John Stone',
  'aw-002': 'Nicolas Giacondino',
  'aw-003': 'Bastien Lecouffe Deharme',
  'aw-004': 'Wayne England',
  'aw-005': 'Daarken',
  'aw-006': 'Jonas De Ro',
  'aw-007': 'Chris Cold',
  'aw-008': 'Ben Wootten',
  'aw-009': 'John Blanche',
  'aw-010': 'Mark Gibbons',
  'aw-011': 'Adrian Smith',
  'aw-012': 'Neil Roberts',
  'aw-013': 'John Blanche',
  'aw-014': 'Karl Kopinski',
  'aw-015': 'Mikhail Savier',
  'aw-016': 'David Sondered',
  'aw-017': 'Karl Kopinski',
  'aw-018': 'Paul Dainton',
  'aw-019': 'Wayne England',
  'aw-020': 'Karl Kopinski',
  'aw-021': 'David Gallagher',
  'aw-022': 'David Gallagher',
  'aw-023': 'Mikhail Savier',
  'aw-024': 'Adrian Smith',
  'aw-025': 'Paul Dainton',
  'aw-026': 'Pascal Quidault',
  'aw-027': 'Karl Kopinski',
  'aw-028': 'Hardy Fowler',
  'aw-029': 'Wayne England',
  'aw-030': 'Karl Richardson',
  'aw-031': 'Mikhail Savier',
  'aw-032': 'David Gallagher',
  'aw-033': 'Karl Kopinski',
  'aw-035': 'Mark Gibbons',
};
