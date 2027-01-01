# Carte du projet — écrans, workflows, décisions

## Attentes QA (`docs/qa/expectations.md`)

- Lu par l'agent qa-reviewer après chaque livraison : par route, `shows:` / `never:` / `api:` / `404`.
- L235 (17-11) : ajout de /lore/emperor et /lore/timeline/:id, /lore, /nouveautes et /about précisés,
  filtres des listes du lore (primarques, équipement, chronologie, vaisseaux, titans, saints) avec
  leurs comptes et leurs appels API.
- Id de fiche chronologie à visiter : `siege-of-terra`. La liste /lore/timeline n'a de lien vers une
  fiche que dans une carte dépliée (« Lire la fiche complète → ») : la QA doit déplier ou visiter l'id.
- Garde : `frontend/src/app/features/attentes-qa-l235.spec.ts` compare chaque compte et libellé écrit
  au seed (`backend/seed`), aux gabarits des composants, à `lore-hub.counts.ts` et au journal
  `nouveautes.json`. Un changement de données qui change un compte de ces pages fait échouer ce test :
  mettre à jour l'attente dans le même commit. Pour /nouveautes, les nombres sont des minimums.

## Galerie — changement de page (L71)

- `goToPage` : focus sur la grille (`tabindex=-1`), « Page N sur M » dans la région `pagination-annonce`,
  puis défilement vers la grille.
- Suite de la revue UX (18-11) : ce défilement suit `prefers-reduced-motion` — instantané (`auto`) si
  « reduce », doux sinon. Préférence lue par `defilementSelonPreference()` (`core/utils/section-anchor.ts`),
  aussi utilisée par `revealSection` : tout nouveau `scrollIntoView` programmé passe par elle.
- Gardes : `gallery-pagination-l71.spec.ts` (R5, R6) et `gallery-pagination-l71.e2e.spec.ts` (390 px, reduce /
  no-preference, scrollY mesuré juste après Entrée).

## Plan de travail — ancre d'un lot (L67)

- `/plan#<lot>` amène la carte visée à 90 px (sous la barre), même la dernière : l'espace qui manque au
  défilement est posé en `padding-bottom` de `section.plan`, seulement tant qu'une ancre vise un lot.
- L'ancre est relue sur `hashchange` ET sur chaque `NavigationEnd` du routeur (dans un `setTimeout`, après le
  défilement du routeur) : un lien interne vers /plan (pied de page, « À propos ▾ », Ctrl+K) passe par
  `pushState`, réutilise le composant et ne déclenche pas `hashchange`. Le routeur REMPLACE l'entrée
  d'historique quand seul le fragment change.
- Redimensionnement / polices tardives : `realign()` recale l'espace puis le défilement, seulement si la carte
  a le focus et que le visiteur n'a pas fait défiler depuis (`pinned`, levé par wheel/touchstart/keydown/
  pointerdown : la barre d'adresse d'un téléphone émet `resize` pendant un défilement au doigt).
- Garde : `plan.e2e.spec.ts`, joué par `npm run test:e2e` (porte ; CI à la main depuis L296) (include de `vitest.e2e.config.ts`).
- Nouveautés écrites à la main sans cadence : ajouter l'entrée en tête de `nouveautes.json` (même forme que
  `cadence news build`, `<p>` par paragraphe), copier les captures, `node scripts/nouveautes-tailles.mjs` ;
  `nouveautes-data.spec.ts` compare au rendu de cadence quand il est installé (légendes `alts` : espaces simples,
  U+202F remplacées ; le `html` les garde).

## Texte agrandi — contenu en rem (L253)

- Tailles de texte (font-size, line-height, letter-spacing, arguments de `fit-title`) en **rem** partout
  (valeur px / 16 : rendu identique à 16 px). Un `clamp(A, Xvw, B)` devient `clamp(Arem, Xvw + Brem - Bpx, Brem)` :
  le terme ajouté vaut 0 à 16 px et suit la police au-delà. Suivent aussi le texte : boîtes d'icônes à glyphe et leur
  colonne de grille, pistes `repeat(auto-fill|auto-fit, minmax(min(Xrem, 100%), 1fr))` (sans `min(…, 100%)` une piste
  de 440 px poussait la page à 320 px), largeurs de lecture `max-width` de 500 à 1840 px des pages (pas les images,
  les visionneuses, les infobulles, la mise en page générale). Boutons et champs : 0.833333375rem global
  (`styles.scss`, la taille « small-control » du navigateur ne suit pas le rem).
- Classe d'hôte `texte-plus-grand` (`seuils-barre.ts`, `REM_REFERENCE`) dès que 1rem > 16 px, que la source soit
  la page (`html { font-size: 200% }`) ou la police par défaut du NAVIGATEUR (`texte-agrandi` de L250, relatif à
  celle-ci, n'est pas posé dans ce cas). Règles de reflux dans `src/styles/_texte-agrandi.scss` (sélecteurs par
  `#contenu` pour passer devant les feuilles des composants) ; règles de la barre sous `texte-plus-grand` dans
  `main-layout.component.ts`, la variante étroite dans une media query de 31em placée APRÈS la règle générale du
  tiroir (86vw), qu'elle doit emporter (`seuils-barre.spec.ts` dédoublonne les seuils ; R3 de L250 retire les
  classes en rem mais pas les media queries).
- Titres de fiche faction / unité sans figure : la colonne du texte devient conteneur et `fit-title` s'y mesure
  sous `texte-plus-grand` seulement.
- Gardes : `tailles-texte-rem-l253.spec.ts` (aucune taille de texte en px, terme vw nul à 16 px),
  `texte-200-contenu-l253.e2e.spec.ts` (11 routes, 320 à 1440 px : p ×2, titres et libellés ≥ ×1,9 sauf titre
  borné, aucun défilement ; R5 police du navigateur à 32 px), instantané de `component-styles.spec.ts` comparé au
  réglage normal (`auReglageNormal`). Utilitaire de test : `src/testing/taille-px.ts`.
- Passe 2 (revue UX r1, WCAG 1.4.4 : du texte une lettre par ligne, des mots coupés sans trait) :
  - **classes `contenu-<px>`** (`SEUILS_CONTENU` 1280, 1220, 1100, 1024, 900, 760, 600 de `seuils-barre.ts`) : posées
    seulement en texte plus grand, quand la fenêtre ≤ px × rem / 16 (à 200 %, 1440 px se met en page comme 720 px),
    jamais à 16 px. Les media queries max-width en px des pages y sont doublées dans `_texte-agrandi.scss`
    (`app-main-layout.contenu-760 #contenu app-videos …`). Une page qui bascule à une largeur en px : même règle sous
    la classe du seuil le plus proche ; un nouveau seuil s'ajoute à `SEUILS_CONTENU`, à la liaison d'hôte et à une
    règle (`seuils-barre.spec.ts`) ;
  - **césure** : `hyphens: auto` sur `#contenu` en texte plus grand (`lang="fr"`) — un mot trop long se coupe à une
    syllabe, avec un trait ; `overflow-wrap: anywhere` ne reste qu'en dernier recours. L262 : les titres h1-h6 sont en
    `hyphens: manual` (ils ne se coupent qu'entre leurs mots), sauf celui que l'ajusteur marque `data-titre-cesure`
    (son mot ne tient pas même à son plancher ultime, ci-dessous) ;
  - **ajusteur des titres** (`core/utils/titres-ajustes.ts`, piloté par la mise en page : MutationObserver de
    `<main>`, chargement des polices) : h1-h6 et textes en Cinzel dont le mot le plus long dépasse leur boîte reçoivent
    une `font-size` en ligne et `data-titre-borne` (plancher 1rem pour un titre, la taille à 16 px pour un autre
    texte) ; tout est retiré à 16 px ;
  - garde **`texte-200-reflux-l253.e2e.spec.ts`** (14 routes, 320 à 1440 px, page 200 % et navigateur 32 px ; sonde
    `testing/reflux-texte-200.ts`) : aucun mot coupé sans trait (une coupure de césure est reconnue en recoupant le
    mot seul dans une boîte de même largeur), aucun bloc de moins de 3 em, aucun texte rogné — seulement ce qui
    n'était pas déjà là au réglage normal.
- Passe 3 (revue UX r2 et revue de code r2) :
  - **plancher des titres relatif** (`titres-ajustes.ts`) : un titre borné ne descend jamais sous sa taille au réglage
    normal (lue en passant un instant la page à 16 px, `taillesNormales`) ni sous `ECHELLE` × le texte qui le suit
    (`texteQuiSuit` : h1 1,25, h2 1,1, autres 1, au moins 1rem) ; le h1 dépasse aussi de `SOUS_TITRES` (1,1) les
    sous-titres plus petits que lui à 16 px, et un h1 figé plus bas par `fit-title` (accueil, fiche unité) est relevé.
    Ni glyphe seul ni élément tourné / mis à l'échelle (flèches « › », « ▾ ») ;
  - **L262 r1, règle du lead (25-11) — un titre ne descend jamais sous la taille du texte qu'il introduit** : quand son
    mot le plus long ne tient pas à ces planchers (à 320-390 px et 200 %), le titre descend jusqu'à ce qu'il tienne,
    jusqu'à son **plancher ultime** (`plancherUltime` : la taille du premier paragraphe qui le suit, `paragrapheQuiSuit`,
    1rem s'il n'y en a pas ; un titre-étiquette déjà plus petit que ce texte au réglage normal garde ce rapport) et
    jamais plus bas (l'ancien plancher de 0,6 × la taille normale est retiré : h1 de /lore/ships sous le corps, h2 des
    cartes de /lore/civilians sous leur sous-titre). Sous ce plancher, `data-titre-cesure` : le mot se coupe à une
    syllabe AVEC un trait, jamais sans. Avant de réduire, la place est rendue en texte agrandi étroit (`contenu-600`,
    `_texte-agrandi.scss`) sur les pages du lore : marges latérales des hôtes, bandeaux, panneaux et cartes à 12 px,
    emblème des cartes de /lore/civilians au-dessus du titre, interlettrage des titres à 0. Recalcul à la largeur du
    `<main>` et défilements internes rendus : `core/utils/suivi-titres.ts` (test `suivi-titres.spec.ts`). Garde : cas
    « vraie police Cinzel » de `texte-200-reflux-l253.e2e.spec.ts` (18 pages /lore*, Cinzel du dépôt, 320 et 390 px à
    32 px : aucun h1-h3 sous son texte, aucune coupure sans trait ; 16 px : rien de coupé ni de borné) ;
  - **mots collés à une espace insécable** (`core/utils/mots-colles.ts`) : Chromium ne césure pas « «\u202FArmageddon\u202F» »
    (coupé n'importe où, sans trait) ; le mot dans son propre `<span>` se césure. Actualités de l'accueil
    (`morceauxMotsColles`, gabarit) et Nouveautés (`htmlMotsColles` dans `news.service.ts`). Un texte de données
    affiché en grand (titre, Cinzel) avec des guillemets français passe par là ;
  - **résumés des romans** : `line-clamp` levé en texte agrandi (27 % visible à 200 % et 390 px) ;
  - **sonde de reflux** : la tolérance des mots plus larges que 80 % du contenu ne vaut plus que pour un mot sans
    coupure de césure possible (« ARMAGEDD|ON » y passait) ; un `line-clamp` qui cache du texte est signalé, sauf dans
    un lien (qui mène au texte entier) ou le texte repliable ;
  - **tailles** (`texte-200-contenu-l253.e2e.spec.ts`) : R2 refuse un titre borné sous sa taille à 100 % (sauf si son
    mot n'y tiendrait pas, même marge `MARGE` que l'ajusteur) et tout titre sous son plancher ultime (L262 r1), R6 un h1
    à moins de 1,2 fois le texte qui le suit ou de 1,05 fois un sous-titre (sauf mot qui n'y tiendrait pas et
    sous-titre déjà à son plancher ultime), R7 un glyphe ou un élément tourné borné ;
  - **copies des media queries** (`src/styles/texte-agrandi-miroirs-l253.spec.ts`, lecteur `src/styles/scss-regles.ts`) :
    chaque règle `contenu-<px>` d'une page doit retrouver la media query `max-width: <px>` de la page, avec les mêmes
    valeurs, et toute règle de mise en page de cette media query doit être copiée. Une media query de page et sa
    copie changent ensemble ; une paire sans media query (règles propres au téléphone à 200 %) est déclarée `PROPRES`.

## Analyse statique — cliquet `cadence analyse` (L254, D-31)

- `analyse:` de `cadence.yaml` : quatre outils, un par paquet et par outil — `eslint-backend`, `tsc-backend`
  (`tsconfig.json`), `eslint-frontend`, `tsc-frontend` (`tsconfig.app.json` : l'appli, pas les tests). Bases figées dans
  `.cadence/analyse/<name>.json` ; la porte de `cadence run` échoue sur toute violation NOUVELLE (fichier neuf compris).
- Seuils dans `backend/eslint.config.mjs` et `frontend/eslint.config.mjs` (400 lignes par fichier, 80 par fonction,
  profondeur 4, 5 paramètres, complexité 15, `sonarjs/cognitive-complexity` 15) ; tests (`*.spec.ts`, `*.test.*`,
  `src/testing`, `src/__test-utils__`) non mesurés ; frontend : `src/**/*.ts` + `scripts/**/*.mjs`. `noInlineConfig` :
  un `eslint-disable` ne masque rien et compte comme violation.
- Ces fichiers de config et les tsconfig cités sont dans `configs:` : les changer demande un lot `config: true`. Une
  nouvelle fonction trop longue se découpe, on ne relève pas le seuil.
- État figé le 25-11 (bases de `cadence analyse --init`) : eslint-backend 4 (3 complexity, 1 cognitive) ; eslint-frontend 65
  = 57 dépassements (20 cognitive, 13 complexity, 10 max-lines, 8 max-lines-per-function, 5 max-depth, 1 max-params)
  + les 4 `// eslint-disable-next-line no-console` de lore-galaxy comptés deux fois (`directive:eslint-disable` lu dans le
  source, et `analyse` = l'avertissement « has no effect » d'ESLint sous `noInlineConfig`) ; tsc-backend 0 ; tsc-frontend
  2 = aucune erreur tsc, deux `@ts-expect-error` de fichiers de test (breadcrumb.utils.spec.ts, densite-pilotes-l40.e2e.spec.ts)
  comptés comme directives (cadence lit tous les fichiers suivis sous `dir`, pas seulement ceux du tsconfig). Retirer un
  de ces commentaires fait baisser la base. Temps ajouté à la porte ≈ 12 s.
- L261 : cinquième outil `tsc-frontend-tests` (`tsconfig.spec.json`, ex-config jasmine inutilisée) — `tsconfig.app.json` ne
  suit que le graphe de `main.ts` : une erreur de type dans un `*.spec.ts`, `src/testing` ou un `.ts` non importé passait
  (sonde du 07-12 : `tsc-frontend` vert, `tsc-frontend-tests` rouge). Couvre `src/**/*.ts` + `vitest.*.config.ts`, types
  `node`, `dom.iterable` (NodeList de jsdom). Base figée le 07-12 : 71 (47 TS4111 `process.env.X` / index, 6 TS7016 des
  `.mjs` importés par les configs, le reste éparpillé dans les tests). `allowJs` écarté : il typait les `.mjs` mais rendait
  inutiles les `@ts-expect-error` existants. Temps ≈ 4 s.

## Images d'unité — `imageLocale` de bout en bout (L134, suite de revue)

- `/api/units` et `/api/units/:id` portent `imageLocale` (`'fiche'` | `'portrait'` | `null`), calculé par `UnitsController`
  depuis `backend/public/{datasheets,portraits}` ; le frontend n'envoie plus de HEAD ni ne lit l'index L222 (repli réservé à
  une API sans le champ). README à jour (images locales, fiche unité L120, index L222).
- Le serveur des e2e (`frontend/src/testing/dist-server.ts`) calcule le même champ et sert les vrais JPEG de `backend/public`
  (GET et HEAD, 404 si absent) ainsi que l'index réel ; les e2e de la fiche unité et des fiches faction passent donc par le
  chemin de prod. Les e2e qui interceptent `**/api/images/datasheets/**` gardent la main sur l'image.
- Gardes : `unit-image-locale-l134.e2e.spec.ts` (fiche sm-tactique, portrait csm-horus, `null` forcé → wiki, fiche faction
  space-marines : zéro HEAD, zéro index, zéro 404 d'image, requêtes externes coupées) ; `dist-server-image-locale-l134.spec.ts`
  (hors e2e, dans la porte) : même nom de champ dans modèle et contrôleur backend, modèle frontend et serveur des e2e, et
  valeur de chaque unité égale à celle des dossiers.
- Porte du 30-11 rouge (délai dépassé) : Chromium, même sans fenêtre, ne produisait plus aucune image avec `DISPLAY=:0`
  (WSLg) dans l'environnement — ni rAF ni capture, chaque clic attendait 30 s un élément « stable », sur toutes les pages.
  `frontend/scripts/navigateur-sans-ecran.mjs` (`sansEcran`) retire `DISPLAY` et `WAYLAND_DISPLAY` au chargement de
  `vitest.e2e.config.ts` et `vitest.acceptation.config.ts` (les processus de test et Chromium en héritent), comme en CI.
  Garde `scripts/navigateur-sans-ecran.test.mjs`. Un script qui lance Chromium hors de ces configs (liens:crawl, densite)
  n'est pas couvert.

## Barre du haut — loupe dessinée et seuils (L219, 2e passe 03-12)

- Loupe du bouton de recherche : SVG de 1,25rem (cercle + manche), plus le glyphe ⌕. `search-hint.e2e.spec.ts` mesure le
  TRACÉ (boîtes des `circle`/`path`, ≥ 70 % de 1,25rem) et la cible (≥ 24 × 24, 44 de haut sous 84em). Ce fichier est
  désormais dans `E2E_FICHIERS` (~424 s) : la CI passe à trois parties e2e (`E2E_PARTIE=k/3`, matrice [1, 2, 3]).
  L260 : son balayage px par px est dans `search-hint-balayage.ts`, un fichier `search-hint-balayage-<config>.e2e.spec.ts`
  par configuration (web, bloquees, police-18, police-20, mac) ; la CI est à six parties (`k/6`).
- Nouveau seuil `barre-serree` (34em / 34rem, `seuils-barre.ts` + media query + `:host(.barre-serree)`) : marges et écarts
  de la barre resserrés de 31 à 34em (polices bloquées + « 9+ », le bouton Menu mangeait la marge droite de 496 à 513 px).
  En texte plus grand, interlettrage du logo à 0,06em sous 34rem (sauf étroite) : à 200 % et « 9+ », le logo tient sur une
  ligne dès 992 px (deux lignes de 94 px dans 70 avant, 992–1037). Garde : `texte-200-l250` R4 (960–1120 px, Cinzel et
  polices bloquées, hauteur mesurée).
- `barre-sans-mot` passe de 20,5 à 21,5em : sans pastille, de 328 à 336 px, « ☰ Menu » mangeait la marge droite.
- Le balayage de search-hint vérifie à chaque largeur que la barre reste dans ses marges (bord droit des actions ≤ bord
  de la boîte de contenu) : une police de secours plus large (machine du relecteur, simulée avec `FONTCONFIG_FILE` qui
  préfère DejaVu) fait sinon défiler la page sans que le balayage local ne le voie.

## Barre du haut — fleur de lys centrée sur le titre (L283, 2e passe 04-12)

- `centrerAigle` (`logo-une-ligne.ts`) centre l'ENCRE de « ⚜ » (ligne de base par une sonde de hauteur nulle posée puis
  retirée — le rectangle de ligne ne convient pas, le glyphe vient d'une police de secours —, boîte d'encre au canevas)
  sur le centre optique des capitales du titre, puis BORNE le décalage (`decalageAigle`) : encre entière dans la barre,
  1 px de garde (`MARGE_ENCRE`), filet du bas exclu. Décision du lead : l'icône entière prime ; à 20 px × 200 % (Firefox
  ou Chromium), l'écart au titre y vaut ~9 à 11 px.
- Garde `logo-alignement-l283.e2e.spec.ts` (/plan, A1 à A5) : critère = écart d'ENCRE ; A4 = confinement à 768 px, police
  par défaut 20 px (CDP), 200 % ; A5 = Cinzel seule retenue (seul `loadingdone` signale le changement) ; gardes L282 à
  chaque mesure. Firefox vérifié à la main (playwright firefox installé localement, pas en CI).
- 3e passe (revue r2, 04-12) — **le logo cède la place, jamais les boutons** : à 320 px, police de secours large, le
  bouton Menu sortait de la barre (1,8 px sur dark-blue, 6 px sur Big-Blue : la marge dépendait du rendu des polices).
  `.brand` est en `min-width: 0` : il rétrécit sous son mot le plus long, les boutons gardent leur marge par
  construction. Le titre qui dépasse alors de `.brand` est un débordement pour `debordeDeLaBarre` ; `ajusterLogo` en
  barre étroite : taille entière, repli « WARHAMMER », puis (nouveau) logo entier réduit de 95 à 75 %, repli réduit ;
  quand rien ne tient (toute zone), repli à 75 % coupé d'une ellipse (`data-coupe`, `text-overflow`). La taille du logo
  étroit lit donc `--logo-echelle` (4 règles). Polices du site à 100 % : rien ne change (vérifié par A6).
- A2 n'a plus de tolérance de défilement. A6 : 320 et 390 px, 100 et 200 %, Cinzel, polices bloquées, polices de secours
  à 125, 140 et 200 % (`policeDeSecoursLarge(page, agrandissement)`) : bouton Menu à sa marge, aucun défilement, logo
  jamais sur les boutons, cibles ≥ 44 px, ellipse seulement avec le repli. À 200 % de texte et police à 200 %, les lignes
  du logo se chevauchent (artefact de `size-adjust`, police qui n'existe sur aucun poste) : non corrigé.
- À 20 px × 200 %, la BOÎTE du titre dépasse la barre (repli de L282 à toute largeur), pas son encre.

## Piège — Chromium des e2e purgé par un autre projet (04-12)

- Porte de L283 rouge sur 34 fichiers e2e : `browserType.launch: Executable doesn't exist …/chromium_headless_shell-1255`.
  Sans rapport avec le code : un `playwright install` lancé à 11 h 08 par une autre session de la machine (autre projet,
  autre version de Playwright) a purgé de `~/.cache/ms-playwright` les navigateurs qu'aucune installation inscrite dans
  `.links/` ne réclamait — ce dépôt n'y était pas inscrit.
- Remède : `cd frontend && PLAYWRIGHT_SKIP_BROWSER_GC=1 node node_modules/playwright-core/cli.js install
  chromium-headless-shell` (sans cette variable, l'installation purge à son tour les navigateurs des autres projets ; retélécharge la
  révision attendue et inscrit ce `node_modules` dans `.links/`), puis rejouer la porte. L'inscription vaut pour le
  dossier d'où la commande est lancée : un worktree supprimé ne protège plus le navigateur, le dépôt principal doit
  être inscrit de la même façon.
- Revu le 30-12 (porte de L236/t7) : même cause, dépôt principal toujours pas inscrit. Un navigateur installé ailleurs
  par `PLAYWRIGHT_BROWSERS_PATH` ne sert qu'à la session qui pose la variable, pas à la porte.

## Passe qualité de décembre (L286, D-31)

- Mesure `cadence analyse` du 04-12 : 69 violations mesurées (eslint-backend 4, tsc-backend 0, eslint-frontend 63,
  tsc-frontend 2) pour 71 gelées ; après la passe : 41 (eslint-frontend 35). La base n'est PAS abaissée dans ce lot :
  `cadence analyse --ecrire` est réservé au lead (37 mesures en baisse à figer).
- Trois pires fichiers nettoyés, comportement inchangé (sorties comparées avant/après) :
  - `frontend/scripts/liens-lib.mjs` (10 → 0) : extraction des liens du code sortie dans `scripts/liens-code.mjs`
    (`liensDuCode`, réexporté par `codeLinks` avec la liste des sources par défaut) ; `checkInternal` découpé en
    `causeRoute` / `causeAncre` / … (une cause ou null par lien) ; `newsLinks`, `fieldValues` simplifiés.
  - `frontend/scripts/densite-lib.mjs` (7 → 0) : `mesurer` reste UNE fonction autonome (envoyée seule au navigateur par
    `page.evaluate`) : ses aides sont déclarées dedans ; `ecarts` découpé par règle.
  - `lore-galaxy.component.ts` (11 → 0) : code mort retiré (`buildWedge`, `clipPolylineToRect`, enveloppes de
    `sampleArc` / `clipToRect`, constantes Terra), polygones des Segmenta déplacés dans `lore-galaxy.data.ts`
    (`SEGMENTA`), `ngAfterViewInit` découpé (plein écran, Segmenta, zone, popup, CTA), 4 `eslint-disable` sans effet
    retirés. Les `navigate([\`/lore/…/${id}\`])` du CTA restent écrits tels quels : `SELF_LINKS` de l'audit des liens les lit.
- Preuve d'équivalence (hors dépôt) : instantané JSON de `inventory` / `checkInternal` sur le dépôt et ~11 000 liens
  mutés ; `mesurer` + `ecarts` sur 5 pages synthétiques à 1440 et 390 px ; sonde Playwright de /lore/galaxy sur le dist
  (69 zones, tracés, popups et CTA de chaque zone, plein écran, filtres, calibration, journaux console) — identiques.

## CI — ce qui part à chaque push, ce qui part à la main (L296, D-135)

- `.github/workflows/frontend-checks.yml` (« Contrôles frontend », push / PR) : `plan-data.mjs --check`, build (fuites, dist),
  `scripts/test-nginx-cache.sh`. Rien d'autre : le reste est dans
  la porte de `cadence.yaml` (`cadence verify --gate` ; un run n'en joue qu'une part, L292), qu'un simple push ne joue pas.
- `.github/workflows/controles-complets.yml` (workflow_dispatch seul) : Vitest, `analyse`, e2e en six parties.
- `porte.build` commence par le contrôle du plan : plan périmé → porte rouge avant les builds (`plan-data.test.mjs`, dans
  `porte.test`, le voyait déjà). La CI le garde quand même,
  un commit de plan (`raf done`) pouvant partir après la porte (rouge du 09-12, `005f36030a`).
- Garde : `ci-frontend-checks.test.mjs` (bloc L296 : ce plan du 09-12 rejoué par l'étape de CI et par `porte.build` ; chaque
  commande retirée de la CI retrouvée dans la porte). `cadence spec check` et `cadence analyse` ne valident pas la clé `porte`.
- L297 : `porte.build` joue ensuite `cadence analyse --contre "$(git rev-parse origin/main)"` (~16 s) — `cadence verify --gate` ne lit que
  `porte` (étapes « build » puis « tests »), pas la clé `analyse:` ; dans un run, l'analyse passe donc deux fois.
- L298 : au SHA d'origin/main, jamais à son nom — par le nom, cadence refuse dès que main a des commits non poussés, et la
  porte se bloquait elle-même avant tout envoi. Garde : `porte-analyse-l298.test.mjs` (vrai cadence, dépôt du 31-12).
- Test qui crée un dépôt git jetable : importer `frontend/scripts/sans-git-herite.mjs` (L298 ; un `GIT_DIR` hérité d'un hook l'emporte sur `cwd` et les références du vrai dépôt bougent). Garde : `sans-git-herite.test.mjs`.
- Trois acceptations (galerie-filtres-l49, unit-detail-datasheet-e2e-l120, videos-ouvrir-l47) échouent sans `dist`, les autres
  e2e se sautent : ces trois rouges seuls à la porte = `porte.build` arrêtée avant le build, pas un défaut d'écran.
- La porte de livraison est seule à jouer tous les e2e : sans Chromium sur la machine, elle est rouge (cache partagé vidé par un autre projet ;
  réparation : `docs/guide/pieges.md`, « Executable doesn't exist »).

## CI — analyse statique (L289)

- Job `analyse` de `.github/workflows/controles-complets.yml` (à la main depuis L296) : `npm ci` backend et frontend, puis
  `npx --yes --package="@sylad/cadence@$CADENCE_VERSION" cadence analyse --contre "$AVANT"`, AVANT = entrée `contre`
  (introuvable, ou le commit jugé ou un postérieur, L297 : rouge) ; vide : `HEAD~1` si le commit jugé est déjà sur main, sinon `origin/main`.
- Version de cadence épinglée (3.1.1 au 09-12) : la monter dans le workflow quand Big-Blue change de version.
- Preuve du 09-12 (copie jetable) : spec avec `const n: number = 'x'` → `tsc-frontend-tests … TS2322 : 0 → 1`, code 1 ;
  même erreur + base relevée dans le commit suivant → « remonte par rapport à 671e1ac », code 1.
- Garde : bloc L289 de `frontend/scripts/ci-frontend-checks.test.mjs` (structure, et script de l'étape joué avec un faux
  `npx` dans des dépôts jetables : chaque branche du choix du départ, code de sortie propagé).

## États vides, niveaux de titres, libellés de retour (L236/t7)

- Garde : `features/etats-titres-l236.e2e.spec.ts` (un cas par critère, seed réel, dist).
- `/lore/equipment` : le `role=status` est TOUJOURS dans le DOM, vide tant qu'il y a des cartes (une région insérée déjà
  remplie n'est pas annoncée) ; « Effacer les filtres » disparaît à son clic, le focus va à la première carte :
  `focusAuPlusPres(carte, filtres)`, le 2e argument étant la barre collante qui la couvrirait sur une fenêtre basse.
- Titres : sous le h1 de Romans, Vidéos, Galerie, Galaxie, Équipement, le premier titre de section ou de carte est un h2 ;
  leurs styles visent `h2` (ou `:is(h2, h3)` dans `.side-panel` de la galerie, où l'aside reste en h3).
- Retours du lore, un libellé par destination : « Retour aux archives lore » (/lore), « Retour aux Primarques »,
  « Retour à la chronologie ». Une nouvelle page reprend le libellé existant.

## Focus des Romans, filtres de l'Équipement en paysage (L236/t8)

- `/romans` : l'anneau du site est sur `.search-bar` (`:has(input:focus-visible)`), pas sur le champ ; ni halo ni bordure changée.
- `/lore/equipment` : `.filters` collante sauf à 600 px de large et moins, ou sous 500 px de haut (`max-height: 499.98px`).
- La revue disait le focus jamais caché : faux, Maj+Tab à 1440 px posait la carte sous les filtres collés. `--filtres-h`
  (`ResizeObserver` du composant) sert de `scroll-margin-top` aux boutons et liens qui suivent les filtres, 0 quand ils ne
  collent pas. Sur les contrôles, pas en `scroll-padding-top` de la page : un filtre collé focalisé la ferait défiler.
- Garde : `features/focus-paysage-l236.e2e.spec.ts` (un cas par critère ; Tab jusqu'au bout puis Maj+Tab, quatre fenêtres).
- Laissé : la recherche et la liste de l'Équipement n'ont au focus qu'une bordure de 1 px (même défaut que C9, hors critères).

## Médias morts (L293)

- `scripts/medias-morts.mjs` (`--videos`, `--images`, sans option : tout) : lit le catalogue du dépôt (vidéos du seed,
  requêtes d'image du seed et du code) et interroge oEmbed et le wiki. Code 1 = au moins un mort, 2 = plus d'un dixième
  non vérifié (contrôle incomplet), 0 sinon. Panne ou refus = « non vérifié », jamais « mort ». Joué le lundi par `.github/workflows/medias-morts.yml`,
  hors de la porte. Tests : `frontend/scripts/medias-morts.test.mjs` (réponses enregistrées).
- Fandom refuse (429) une requête par image : lots de 50 titres, puis la vraie recherche de la prod
  (`rechercherImageWiki`) pour ce qui reste. Un refus de l'API en HTTP 200 (`{"error": …}`) est une panne, pas une absence.
- Une requête d'image peut être un titre de fichier du wiki, « File:<nom> » : `pageimages` rend ce fichier-là, pas l'image de tête
  d'un article. À prendre pour une galerie dont chaque vignette dit « … de <sujet> » : galerie du Knight Paladin (`god-machines.json`),
  légendes relevées sur le wiki dans `backend/src/common/knight-paladin-galerie-l293.spec.ts`.
  Fichier absent du wiki : aucune image, jamais la recherche libre (`fandom-lookup.ts`), donc « image nulle » au contrôle du lundi.
  Même défaut encore présent, non traité : galeries du Knight Errant et du Knight Castellan (symbole de la Garde, icône de faction).
- Une vidéo morte : `IDS_RETIRES` (`backend/src/common/videos-retirees.ts`), puis la fiche du seed.
- L301 : une Nouveauté qui dit « avant » décrit ce que la PROD servait (API publique, dernière entrée de son `nouveautes.json`), pas
  un commit de `main` : poussé n'est pas livré. Le 31-12 la prod en était au 09-12, et la galerie du Knight Paladin y était absente
  (quatre requêtes sans image), jamais Warden / Gallant / Crusader. Garde : cas L301 de `nouveautes-data.spec.ts`.
- Le ⛶ de Concepts, Panthéon du Chaos (dieux et démons notables) et Civils n'existe que si l'image est là : elle est
  demandée au chargement de la page, jamais au clic (`agrandir-sans-image-l293.spec.ts`).

## Onglets de la fiche unité (L294)

- Au téléphone (≤ 760 px), `.corps` range tout sur une colonne : « Informations clés » (`order: -1`), les onglets, leur panneau
  (`.layout` et `.sidebar` en `display: contents`). Au-dessus de 760 px, `.corps` est un bloc sans style : rien n'y change.
- L'ordre des blocs suffit, sauf quand la barre est au ras du bas de l'écran : `montrerPanneau()` (`onglets-fiche.ts`) défile alors du strict
  nécessaire (titre et 96 px), jamais au point de passer les onglets sous la barre du haut, ni si le titre est déjà en vue.
- Barre au motif « onglets » : `role=tablist` / `tab` / `tabpanel`, `aria-selected` (plus `aria-current`), un seul arrêt de
  tabulation, flèches, Début et Fin. Le clic ou la touche passe par `choisirOnglet()`, jamais par `chosenTab.set` seul.
- Garde : `unit-detail-onglets-l294.e2e.spec.ts`, joué par `npm run test:e2e` (dernière partie de `porte.test`, à la livraison ;
  dans un run, seulement si le lot le modifie). Articles de la chronologie : `backend/src/modules/timeline/timeline.service.spec.ts`.
  `unit-detail-l120-mesures.e2e.spec.ts` (écart bandeau → Informations clés) est dans la même liste depuis L294 : hors
  d'elle, la porte ne le jouait jamais.
- Relevé du 31-12 : e2e rouge sur le dist d'avant (titre 396 à 522 px sous l'écran), vert après ; à 840, 1280 et 1440 px,
  39 vues (quatre unités, chaque onglet), 5949 boîtes comparées avant et après, aucune différence. Relecture par un
  sous-agent neuf : 3 défauts corrigés. Laissé : l'onglet Aperçu défile en largeur à 320 px sur quelques unités (2 à
  25 px, `inq-vindicare` le pire), antérieur à L294.

## Porte rapide d'un run (L292)

- `cadence.yaml` : `run.fastGate` = `node scripts/porte-rapide.mjs {files}`, lancé à la racine (une seule commande permise ; un
  fichier hors de son `dir` ferait jouer la suite entière, or presque chaque lot touche `CLAUDE.md` ou `.cadence/`).
- Les e2e sont la dernière partie de `porte.test`, plus dans `porte.build` (rejoué à chaque porte d'un run) : le run ne joue que
  l'e2e que le lot modifie, la porte de livraison les joue tous après le build.
- Leur `dir` est `frontend/src` (`-c ../vitest.e2e.config.ts`) : cadence refuse `cadence.yaml` si deux parties ont le même `dir`.
  Un e2e se lance donc de `frontend/src` comme de `frontend` : ses chemins partent de `__dirname`, jamais de `process.cwd()` (gardé).
- `vitest related` ne suit que les imports : le lanceur ajoute les tests qui citent un fichier touché ou parcourent un dossier.
  Un test qui bâtit un chemin autrement lui échappe, la porte de livraison le joue. « No test files found » dans sa sortie fait
  jouer la suite entière : il ne l'imprime que si rien n'est lié.
- Tests : `porte-rapide.test.mjs` et bloc L296 de `ci-frontend-checks.test.mjs`. Durées : `docs/mesures/porte.md`.
- L299 : la partie e2e de `porte.test` est `frontend/scripts/e2e-parallele.mjs` (parts `E2E_PARTIE=k/N`, N ≤ 3, un quart des cœurs,
  `CADENCE_TEST_WORKERS`). Verdict tiré du rapport JSON de chaque part ; une part morte met TOUS ses fichiers en `FAIL`, sinon le rejeu
  des autres rouges rendrait vert. `replay` passe par le même script (un vitest simple rend vert
  un fichier tout sauté). Processus d'une part reconnus par la variable `E2E_PARALLELE_PART` : occupés, ils survivent à leur vitest.
  Un test du lanceur ne suppose jamais trois parts : 4 cœurs en font 1, 8 cœurs 2 ; il calcule les fichiers attendus par `partager`
  et se joue avec 1, 2 et 3 parts au plus (`partDuRouge`, `e2e-parallele.test.mjs`).
  `e2e-durees.json` est à trois parts parallèles : `facteurCi` 1,37 va avec (les changer ensemble).

## Lot d'écran dans le plan (L304)

- Un lot qui corrige un écran porte `visible: true` ET `public:` dès son ajout à `raf.yaml` (oubli de L302 et L303, repris par L304).
  Sans `visible`, /plan ne le montre pas, `--hidden` l'ignore et rien n'exige d'avis UX à sa clôture ; sans `public` seul, il est
  masqué aussi, mais `--hidden` le liste (« sans titre public »).
- Garde : `plan-data.test.mjs`, bloc L304 — aucun lot visible clos sans `ux.verdict` ; L302 et L303 pas clos sans Nouveauté ; un lot
  qui porte `screen:` est visible. Non détecté : un lot d'écran ajouté sans `visible` NI `screen` (le cas de L302 et L303).
- Non vérifié : le refus de `raf done` lui-même et `raf show` (`raf` interdit pendant un run) ; la garde est à la porte.
- Tests ciblés seulement. Relecture unique par un sous-agent neuf, avec la demande et le diff, chaque défaut avec sa commande :
  4 défauts, 4 corrigés (Nouveauté non gardée, `screen:` oublié, phrase de cette section, « titans » pour les dieux-machines).
- L305 : `npm run plan` (joué par `plan.onWrite` à chaque écriture du plan) et `--check` sortent en code 1, sans rien écrire, tant
  qu'un lot visible clos n'a pas sa Nouveauté : `/plan` le garde ouvert, la porte et la CI rougissent. Exception : L43 (30-10).
  Ordre d'une clôture : avis UX, Nouveauté rédigée et `npm run news`, puis clôture. Une sous-tâche ouverte ne retient pas la clôture (L240 clos avec t1 ouverte, `2d8f2370b2`).
  Relecture de L305 : 4 défauts mineurs, 4 corrigés.
- L306 : le refus tient sur UNE ligne (cadence ne relaie que la première de stderr), nomme tous les lots et la commande qui débloque ;
  `nouveautes.json` absent ou illisible : il le dit, sans accuser de lot. Le brouillon de `cadence news new` non rédigé ne compte pas
  (`CORPS_DU_BROUILLON`, comparé au corps exact ; si cadence change son gabarit, le test rougit).
  Annulation vérifiée le 01-01 par `Plan.save()` de cadence sur une copie jetable du plan : news oublié, brouillon, fichier illisible →
  « écriture refusée, plan inchangé », `raf.yaml` et `plan.json` identiques ; rédigée → acceptée. La commande `raf done` : pas jouée.
  Un lot est annoncé dès qu'UNE de ses entrées est rédigée ; son titre reste celui de la première, comme le lien de /plan.
  Relecture de L306 (sous-agent neuf, demande et diff) : 4 défauts mineurs, 4 corrigés, chacun vu rouge puis vert (texte sous le
  gabarit refusé, corps vide accepté, titre et lien de deux entrées, test lié aux lots des dernières Nouveautés).
  Joués : `plan-data`, `ci-frontend-checks`, `sans-git-herite`, specs de `features/plan`, et `cadence analyse` ; pas la suite entière.

## Revue du contenu daté (L44, L295)

- `veille.json` → `revueLe` n'avance qu'avec la preuve de la relecture : `docs/veille/README.md` porte une ligne de journal et un
  tableau « Verdicts de la revue du <jour> » avec un verdict et l'adresse exacte de chaque actualité et de chaque jeu publiés.
  `veille-data.test.mjs` le compare au JSON ; « introuvable » n'est pas un verdict admis pour un fait publié.
- `jeux-video-sorties.spec.ts` (L295) refuse un jeu « à venir » dont le jour annoncé est passé à la date `verifieLe`.
- Les deux tests tournent à la porte (rapide et de livraison), pas dans la CI à chaque push (L296).
- Sources lisibles sans navigateur : Wikipédia, Warhammer Community, OverDrive (dates de parution des romans Black Library).
  Illisibles : boutique warhammer.com, Lexicanum, totalwar.com.
- Relecture par un sous-agent neuf, avec la demande et le diff : 2 défauts, corrigés (résumés de Boltgun 2 et Mechanicus II jugés
  « justes » alors que leur page ne parle d'aucune campagne ; test vu rouge puis vert). Laissé, antérieur à L295 : la bascule de
  `repartirJeux` ne lit pas « 1er janvier 2027 » (écrire « 1 janvier 2027 » dans `jeux.json`, ou corriger l'expression).

## Guide de session (L300)

- `CLAUDE.md` (lu à chaque session, moins de 15 000 octets) porte les règles ; `docs/guide/` leur détail, page par sujet. Table des
  sections déplacées et commande de contrôle : `docs/guide/README.md`.
- Garde : `frontend/scripts/guide.test.mjs` (taille, liens et ancres, `npm run` cités, chaque page liée, aucun import `@fichier` qui
  rechargerait une page à chaque session).
- Second clic sur un filtre actif (L309) : retiré en Galerie et pour la lettre des Romans, gardé pour les puces des Vidéos et les
  onglets des Romans. `frontend/src/app/features/second-clic-filtres.spec.ts` le mesure sur le vrai seed et exige la ligne de
  `CLAUDE.md` qui le dit : changer l'un des écrans, c'est changer cette ligne dans le même commit.

## Dépendances (L229, 01-01)

- Aucun écran changé. Détail, raisons et régressions : `docs/technos/2027-01-L229.md`.
- `npm audit` à 0 dans les deux paquets. `jsdom` 31 (tests) ferme la faille haute de `parse5` ; override `minimatch` du back élargi.
- `@angular/animations` et `@angular/platform-browser-dynamic` retirés (fin de support, inutilisés par l'application).
- Garde : `frontend/scripts/dependances.test.mjs` lit les deux verrous (dépendance directe dépréciée, versions vulnérables).
- `jsdom` 31 a un `matchMedia` (fenêtre de 1024 px) : `src/testing/angular-testbed.ts` le retire, les tests de composants sont au bureau ; une autre largeur se pose par `vi.stubGlobal`.
- `engines.node` suit la plage des outils Angular installés, même garde.
- Majeures laissées à des lots à part, `eslint` 10 en premier (fin de support de la 9).
