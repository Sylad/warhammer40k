# Conventions de code, identité visuelle et densité

Détail des règles résumées dans [CLAUDE.md](../../CLAUDE.md). À lire avant de toucher à un style, à une police ou à la longueur d'une page.

## Conventions code

- **Pure custom gothique** — Angular Material désinstallé (aucun composant Material), tokens CSS dans `frontend/src/styles.scss` (`--gold #c9a24a`, `--red #7b1113`, `--bg #050403`, polices Cinzel + Inter).
- **Polices servies par le site (L278)** — Cinzel et Inter dans `frontend/public/polices/` (fichiers de Google Fonts, OFL, `LISEZMOI.md`), `@font-face` dans `src/styles/_polices.scss`, Cinzel latin préchargée par `index.html` ; plus de Material Icons (inutilisées). Jamais de lien vers fonts.googleapis.com / fonts.gstatic.com : `npm run build` finit par `scripts/polices-dist.mjs` (code 1 sinon, ou si un `url()` de `@font-face` manque au dist), CSP `font-src 'self'`. Dans un e2e, couper les polices web = `bloquerPolicesWeb(page)` (`src/testing/polices-locales.ts`).
- Standalone components (zéro NgModule), Signals + RxJS interop.
- Routes flat : `/units/:id` (pas `/factions/:fid/units/:uid`, redirect en place).
- Sidebar 320px sticky sur les pages list/detail.
- Cards image-first toujours (jamais fond plat).

## Identité visuelle (anti-patterns)

❌ pas de fond blanc ❌ pas de Material `mat-select` pour filtres (tout custom) ❌ pas de stats bar `11/247/...` ailleurs que dashboard ❌ pas de single-screen forcé sur pages détail (elles scrollent) ❌ pas de hiérarchie Faction→SubFaction visible en v1 (flat avant tout).

## Densité des pages (L40)

Règles communes D1 à D6, seuils et sources : `docs/densite/regles.md` (sommaire de page au-delà de 3 écrans au
téléphone, texte replié à 6 lignes seulement si la page y gagne au moins 3 lignes, encart voisin de la rangée compris, 40 à 80 caractères par ligne, listes par 12 / 6 au téléphone,
pas de texte répété, titres sans niveau sauté). Briques : `<app-texte-repliable [texte] sujet><p>…</p></app-texte-repliable>`
(paragraphe projeté, styles dans `src/styles/_densite.scss`), `.lecture` (36em), `Pagination` (`core/utils/pagination.ts`)
avec `estTelephone()` / `LISTE_MAX` / `LISTE_TOLERANCE` et `REPLI` / `gainDuRepli` (`core/utils/densite.ts`, mêmes valeurs que
`scripts/densite-lib.mjs`, comparées par `densite.test.mjs`). Les libellés d'une liste paginée la nomment (« Afficher 6 chapitres de plus »). Mesure : `cd frontend && npm run densite [-- --page <adresse>]`
(appli lancée en local). Garde : `densite-pilotes-l40.e2e.spec.ts` (chaque faction et chaque primarque, 1440 et 390 px, dans `npm run test:e2e`).
Une revue page par page part de `docs/densite/mesures-2026-11-14.md`.
