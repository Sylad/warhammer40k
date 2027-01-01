# Warhammer 40K Codex — guide Claude Code

Codex numérique fan Warhammer 40,000 : frontend Angular 22 (gothique noir/or), backend NestJS 11, JSON local. En production sur le
k3s de dark-blue (chart `developpeur-gitops/charts/warhammer40k`, namespace `preprod`) : https://warhammer.sladoire.dev.

**Ce fichier est lu à chaque session : il reste sous 15 000 octets** (garde `frontend/scripts/guide.test.mjs`). Il porte les règles ;
mesures, seuils, gardes et cas particuliers sont dans `docs/guide/`. **Avant de toucher à un sujet, lire sa page** ; une règle
nouvelle s'écrit ici en une ligne, son récit dans la page.

| Avant de toucher à… | Lire |
|---|---|
| un module ou endpoint du backend, une dépendance | [architecture.md](docs/guide/architecture.md) |
| une route, un titre de page, la barre, le tiroir, le logo | [navigation.md](docs/guide/navigation.md) |
| nginx, déploiement, variables d'env, PIN, démo | [livraison.md](docs/guide/livraison.md) |
| un style, une police, la longueur d'une page | [conventions.md](docs/guide/conventions.md) |
| une taille de texte, une cible, un survol ; un e2e rouge sans cause dans le code | [pieges.md](docs/guide/pieges.md) |
| Galerie, Vidéos, Romans : filtres, défilement, focus, imports | [galerie-videos-romans.md](docs/guide/galerie-videos-romans.md) |
| les images des unités, la fiche unité | [images-unites.md](docs/guide/images-unites.md) |
| `backend/seed/`, jeux vidéo, veille, textes de lore, maquettes | [contenu.md](docs/guide/contenu.md) |
| une Nouveauté, `/plan`, un test de composant | [nouveautes-plan.md](docs/guide/nouveautes-plan.md) |
| un lien, une ancre, une URL dans les données | [liens.md](docs/guide/liens.md) |
| `cadence.yaml`, un workflow, un lanceur de tests, un e2e | [porte.md](docs/guide/porte.md) |

## Commandes

- `npm run dev:backend` (:3001, préfixe `/api`) ; `npm run dev:frontend` (:4201), à la racine. Le contenu se lit dans `backend/seed/`, rien à copier.
- Livraison : push sur `main` → `build.yml` pousse les images → `cadence deliver` (`scripts/deploy.sh`, ArgoCD, contrôles).
- Node 22 (`.nvmrc`), Vitest 4 au front et au back. Env : `backend/.env` (`ANTHROPIC_API_KEY`, `APP_PIN`, `DEMO_FORCED_HOSTS`…).

## Backend, PIN et démo

- `APP_PIN` (vide = permissif) protège toute écriture, sans exemption par route ; seule la démo forcée le contourne, et toute
  écriture y répond 403.
- Démo forcée : `Host` exact ou sous-domaine de `DEMO_FORCED_HOSTS`, jamais en sous-chaîne, jamais `X-Forwarded-Host` ; ou `DEMO_FORCED=true`.
- `/api/wiki-image` répond toujours 200 : `imageUrl: null` = pas d'image (en cache) ; avec `erreur: true` = échec, jamais en cache.
- Supprimés, à ne pas recréer : flux SSE `/api/events`, suivi d'usage et de solde Claude.
- `import type` obligatoire pour un type utilisé dans un décorateur (`isolatedModules`).
- TypeScript 5.9 au back, 6.0 au front ; les `tsconfig` ne changent que dans un lot `config: true`. Override `minimatch` : condition de retrait dans architecture.md.

## Cache nginx

- `index.html` et les copies de `public/` en `no-cache` ; les fichiers à empreinte du build en `immutable`.
- Aucune route ne finit par une extension de fichier (script, style, police, image, JSON) : elle répondrait 404.
- Ne rien déposer dans `public/` nommé `x-XXXXXXXX.ext` ni `chunk-xxxxxxxx.js` : gardé un an.
- Tout `add_header` d'un `location` y repose la CSP (`$wh_csp`). Pas de service worker.
- Preuve : `cd frontend && npm run build`, puis `DOCKER_API_VERSION=1.44 scripts/test-nginx-cache.sh`.
- Morceau 404 d'une ancienne version : rechargement seulement si en ligne et 404 confirmé ; `page-indisponible` n'use jamais de `browserUrl`.

## Frontend : code et style

- Composants standalone, signaux + interop RxJS, zone.js ; composants en `ChangeDetectionStrategy.Eager`. Routes à plat (`/units/:id`).
- Ne pas remettre `@angular/animations` ni `@angular/platform-browser-dynamic` (fin de support) : `animate.enter` / `animate.leave`, `@angular/platform-browser/testing`.
- Gothique entièrement maison, sans Angular Material ; tokens dans `frontend/src/styles.scss` ; Cinzel + Inter.
- Polices servies par le site : jamais de lien vers Google Fonts. Dans un e2e, les couper par `bloquerPolicesWeb(page)`.
- Cartes image d'abord, jamais de fond plat ; colonne latérale de 320 px collante sur les pages liste et détail.
- ❌ fond blanc ❌ `mat-select` ❌ barre de statistiques hors de l'accueil ❌ page détail forcée sur un écran ❌ hiérarchie Faction→SubFaction visible.
- Budget CSS par composant : 17,5 kB avertissement, 28 kB erreur ; factoriser dans `src/styles/` avant de le relever.
- Pas d'accent grave dans un commentaire des styles en ligne d'un composant : il ferme le gabarit.
- Un effet qui remplit une Map d'images la lit en `untracked` et note la carte demandée.

## Frontend : barre et pages

- Une nouvelle page s'ajoute au tiroir ET à la barre (ou à « Lore ▾ » / « À propos ▾ ») de `main-layout.component.ts`, avec
  `[ariaCurrentWhenActive]="true"`. Une nouvelle fiche : `title:` sur sa route + `namedPage` sur son flux.
- Un seuil de la barre se pose aux DEUX endroits : media query en em et classe `:host(.barre-…)` en rem (`seuils-barre.ts`).
- Le logo cède la place, jamais les boutons. Le premier élément focalisable reste « Aller au contenu ».
- Après tout changement de la barre : `cd frontend && npm run build`, puis `npx vitest run src/app/layout/main-layout/topbar.e2e.spec.ts` (hors de la porte).

## Frontend : accessibilité et lisibilité

- Tailles de texte, interlignes et interlettrages en rem, jamais en px ; un clamp en vw porte `+ Brem - Bpx`. Le texte agrandi
  se rattrape dans `_texte-agrandi.scss`, jamais en changeant le rendu à 16 px.
- Une media query en px d'une page et sa copie `contenu-<px>` changent ensemble.
- Un titre ne descend jamais sous la taille du texte qu'il introduit ; il se coupe à une syllabe avec un trait, jamais sans.
  Un titre de données avec guillemets français passe par `mots-colles.ts`.
- Aucun texte sous 12 px (0,75rem), sauf exception nommée dans `EXCEPTIONS`.
- Pas d'ellipse sans le texte entier ailleurs à l'écran ; l'infobulle ne compte pas.
- Rien ne déborde à 320 px : colonne de grille à texte en `minmax(0, 1fr)`, h1 de bandeau long en `fit-title`.
- Cibles d'au moins 24 × 24 px, sauf lien en ligne dans une phrase.
- Un contrôle qui suit une barre collante prend sa hauteur en `scroll-margin-top`.
- Carte qui monte ou image qui zoome au survol : l'ajouter à `_survol-sans-mouvement.scss` et à `pastille-survol-l270.e2e.spec.ts`.
  La pastille des nouveautés n'est jamais sous une `opacity` < 1.
- Densité (`docs/densite/regles.md`) : sommaire au-delà de 3 écrans au téléphone, repli à 6 lignes s'il en fait gagner 3, 40 à
  80 caractères par ligne, listes par 12 (6 au téléphone), pas de texte répété, pas de niveau de titre sauté.

## Galerie, Vidéos, Romans

- Un filtre à bouton passe par `filtrer()` / `avantFiltre()` avant de changer l'état ; une liste déroulante, jamais.
- Second clic sur un filtre actif : retiré (catégorie de la Galerie, artiste de la Galerie, collection de la Galerie, lettre des Romans) ou gardé (puce des Vidéos, onglet des Romans). Une puce des Vidéos déjà active ne fait rien.
- Contrôle d'une colonne collée : `avantFiltre(controle)`. Il reste sous le pointeur.
- Un bouton qui disparaît à son propre clic pose le focus ailleurs, explicitement. Focus donné par le code : `focusAuPlusPres`, pas `focus()` seul.
- « Charger plus » et les actions rapides des Romans ne font pas sauter la page (ancrage coupé le temps du rendu).
- Jamais `overscroll-behavior: contain` sur la colonne de la galerie. L'artiste du filtre actif n'est jamais masqué.
- Édition (importer, catégoriser, ajouter) : seulement une fois le PIN saisi ; un e2e pose `sessionStorage['wh40k.pin']` avant `goto`.
- Œuvre du seed : montrer son `image` vérifiée, jamais une recherche wiki ; pas de « likes » inventés. Image perso sans titre : nom du fichier lisible.
- Avant d'ajouter une image à la galerie, vérifier `image-meta.json`.
- Durée de vidéo inconnue : non affichée. Une chaîne est un lien `target="_blank"` annoncé « (nouvel onglet) ».

## Images des unités

- Scan 898×596 → `backend/public/datasheets/<id>.jpg` ; tout le reste → `portraits/`, jamais l'inverse. Aucun code à toucher (détection : `imageLocale`).
- Passer par `WarhammerService.unitImage(u)` (fiche, puis portrait, puis wiki) ; ignorer une réponse tardive d'une fiche précédente.
- Image en échec : tout disparaît, sans repli sur le wiki. Taille de la fenêtre d'agrandissement : CSS seul, garder `align-items: flex-start`.
- `wikiQuery` toujours en anglais.

## Contenu

- Contenu éditorial = `backend/seed/*.json`, dans l'image ; un fichier copié dans `data/` est ignoré. `data/` (volume) ne garde que
  ce que l'utilisateur écrit (`image-meta.json`, `imported/`, surcouches vidéos et chaînes).
- Mise à jour en prod : modifier le seed, commit, livraison normale, comparer l'API publique au fichier. Jamais de `kubectl cp`.
  `seed/` reste dans l'image (`Dockerfile`).
- Chaîne ou vidéo retirée : `HANDLES_RETIRES` / `IDS_RETIRES` ; l'en sortir avant de réimporter.
- **Lore avant règles** (préférence de Sylvain) : Primarques, scènes épiques ; ni statlines, ni images d'armes (icônes texte ; exception Anaris),
  ni poses produit. Requêtes d'image orientées personnage ou scène.
- Lore feed et chroniques statiques : ne JAMAIS appeler Claude pour des phrases d'ambiance.
- Jeux vidéo : jamais de date devinée (`null` → « Date non communiquée »). Jeu sorti : le passer de `aVenir` à `existants`, sources en ligne ; `verifieLe` est une copie de `revueLe`.
- Une seule date de revue : `veille.json` → `revueLe`. Chaque fait daté porte une `source` https et `consulteLe` ; puis `cd frontend && npm run veille`. Méthode : `docs/veille/README.md`.
- Aucune image de veille sans validation de Sylvain.
- Sources de lore, dans l'ordre : Omnis Bibliotheca (FR), Lexicanum, Fluff Bible, 2d4chan, Fandom (images seulement).
- **Ne pas relancer** : carte galactique close, Sectors abandonnés, 20 Primarques complets.
- Session UX : lire `WARHAMMER_PROGRESS.md` d'abord ; maquettes dans `~/projects/developpeur/UX/`.

## Liens

- `cd frontend && npm run liens` : tout lien construit sur un segment calculé se déclare dans `DATA_LINKS`, `SELF_LINKS` ou `COVERED`.
- Pas d'ancre nue `href="#x"` : `sectionAnchor`, ou `[routerLink]="[]" [fragment]`.
- Une URL des données est une URL seule, son libellé dans un champ voisin.
- `cd frontend && npm run liens:externes` : à la demande, jamais en CI ; 403/429 = invérifiable, pas mort.

## Nouveautés et plan publié

- Chaque lot visible a son entrée dans `docs/nouveautes/` (texte pour le visiteur, « … » avec U+202F, au moins une capture ; téléphone à
  390 px, jamais plus de 6:1). Puis `cd frontend && npm run news` ; commiter `frontend/public/nouveautes-data/`.
- La Nouveauté est rédigée AVANT de clore le lot, sinon `cd frontend && npm run plan` échoue et la clôture est annulée.
- Après toute commande `raf` sur un lot visible ou toute Nouveauté : `cd frontend && npm run news`, puis `cd frontend && npm run plan`, et `plan.json` dans le même commit.
- `public:` d'un lot : texte pour le visiteur, 80 caractères au plus, ni chemin, ni fichier, ni identifiant de lot, ni vocabulaire de sécurité.
  Les notes, verdicts et titres bruts ne sortent jamais.

## Tests et porte

- Tests de composants : `src/testing/angular-testbed.ts` (JIT : `@ViewChild`, pas `viewChild()`).
- `matchMedia` sous jsdom : `vi.stubGlobal`, pas `vi.spyOn`.
- Pendant un run : `node scripts/porte-rapide.mjs <fichiers>`. La suite entière et les e2e se jouent à la livraison (`cadence verify --gate`) :
  jouer à la main les e2e de l'écran modifié.
- La CI ne rejoue pas la porte : ne rien retirer de `porte` sans le remettre dans `frontend-checks.yml`. Commit poussé hors d'un run :
  `gh workflow run controles-complets.yml`.
- Analyse contre le sha d'`origin/main`, jamais son nom. Toute commande déclarée dans `cadence.yaml` est d'abord vue verte sur main.
- Nouvel e2e : l'ajouter à `E2E_FICHIERS` et sa durée à `e2e-durees.json`. Un job e2e reste sous 7 min : ajouter une partie ou couper le fichier.
- Acceptations : `*.acceptation.spec.ts` sous `frontend/src/`. Un outil ajouté sous `analyse:` dans un nouveau `dir` exige son `npm ci` dans le job.
- e2e rouge par `net::ERR_NETWORK_CHANGED` ou « Executable doesn't exist » : panne de la machine ([pieges.md](docs/guide/pieges.md)) ; ne toucher ni au test ni à son délai.

## Plan, sessions et revue UX (cadence)

Le reste à faire vit dans `.cadence/raf.yaml`, tenu par `raf`
([cadence](https://github.com/Sylad/cadence)) : chaque commit cite son lot dans le
message (`fix(L4): …`, `L2/t1`), `raf now` dit la suite, `raf check` repère les
écarts. Début et fin de session : skills `/cadence:session-start` et
`/cadence:session-close`.

**Revue UX obligatoire** (règle de Sylvain du 2026-09-28, tous les projets perso) : toute nouvelle
page ou modification d'écran est un lot `--visible`, revu par l'agent `cadence:ux-reviewer` (captures
1440 et 390 px, écarts fondés sur une règle nommée ou une mesure) avant `raf done`. Le verdict
s'enregistre avec `raf ux <lot> "…"`, sinon `raf done` refuse. Les lots « Revue UX — … » planifient
la revue de chaque écran existant ; les écarts trouvés deviennent des sous-tâches du lot.
