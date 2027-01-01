# Warhammer 40K Codex — guide Claude Code

Codex numérique fan Warhammer 40,000. Frontend Angular 22 (custom gothique noir/or), backend NestJS, stockage JSON local. En production sur le k3s de dark-blue (namespace `preprod`, chart `developpeur-gitops/charts/warhammer40k`), public via le tunnel Cloudflare sur https://warhammer.sladoire.dev.

## Architecture

| | |
|---|---|
| Backend | NestJS 11 sur port `3001`, préfixe `/api` |
| Frontend | Angular 22 (zone.js), sans Angular Material (désinstallé), sur port `4201` (nginx) |
| Stockage | contenu éditorial : `backend/seed/*.json` (dans l'image) · données utilisateur : `data/` (volume) |
| AI | Anthropic SDK — descriptions narratives unités/séries (claude-sonnet-4-6, max 1024 tokens) |
| Wiki proxy | `/api/wiki-image?q=...` → Warhammer 40k Fandom + cache in-memory |

## Modules backend

`factions`, `units`, `series`, `videos`, `artworks`, `subfactions`, `images`, `image-import`, `image-meta`, `wiki-image`, `channels`, `lore-feed`, `timeline`, `demo`, `health`.

Le flux SSE `/api/events` (module `events`, `SseService` côté frontend, bloc nginx dédié et exemption dans `PinGuard`) a été **supprimé** le 2026-09-29 (L24) : il n'avait plus ni émetteur ni consommateur.

Le suivi d'usage / solde Claude (`claude-usage`, `/api/claude/usage`, `/api/claude/balance`, `claude-shared.json`) a été **supprimé** le 2026-09-28 (L22, décision de Sylvain) ; la génération de descriptions par Claude reste.

Endpoints clés :
- `GET /api/factions/:id`, `GET /api/units?factionId=X`, `GET /api/units/:id`
- `POST /api/units/:id/description` — génère une description Claude
- `GET /api/wiki-image?q=NAME` — proxy images Wiki avec cache. Toujours 200 : `imageUrl: null` seul = le wiki a répondu sans image (gardé en cache) ; avec `erreur: true` = la recherche a échoué chez Fandom (réseau, délai, 429, HTML ; jamais en cache) — L238, `wiki-image/fandom-lookup.ts`, module sans dépendance que l'e2e du frontend importe. Depuis L147 aucune page ne lit ce champ (la galerie montre l'image vérifiée du seed) : elles se passent d'image ; `getWikiImage` ne garde pas une réponse `erreur: true`.
- `GET /api/images?category=X` — galerie utilisateur (1468 images perso)
- `POST /api/image-import` — import depuis Reddit/URL externe

## Frontend features (12 pages)

`dashboard` (/), `factions` (/factions), `faction-detail` (/factions/:id), `unit-detail` (/units/:id), `subfaction-detail` (/subfactions/:id), `series` (/romans), `videos` (/videos), `jeux-video` (/jeux-video), `gallery` (/gallery), `nouveautes` (/nouveautes), `plan` (/plan, « Plan de travail »), `about` (/about). Redirect `/galerie` → `/gallery`. Adresse inconnue (`**`, L236/t4) : `page-introuvable` (h1 « Page introuvable », adresse gardée, titre posé par `PageTitleStrategy` via `data.introuvable`, liens accueil et factions ; garde `page-introuvable-l236.e2e.spec.ts`).

Titre de page (L36, `core/services/page-title.service.ts`) : « <page> — Warhammer 40 000 ». Page
fixe : libellé du fil d'Ariane (`STATIC_LABELS`) ; fiche : `title:` de sa route (« Faction »…) en
attendant, puis le nom de l'entité via l'opérateur `namedPage` (« … introuvable » sur erreur), repris
par le dernier élément du fil d'Ariane et annoncé dans la région live de la mise en page (sauf
quand le focus va au h1). Une nouvelle fiche : `title:` sur la route + `namedPage` sur son flux.

Navigation (L23, L30 option b) — seuils en **em** (suivent la taille de police par défaut du
navigateur) : sous `84em` (1344 px à 16 px), bouton **Menu** → tiroir `#menu-telephone` (inerte
quand il est fermé, Échap le ferme, Tab y boucle), liens à plat ; dès `84em`, barre compacte :
Accueil · Factions · Romans · Vidéos · Jeux vidéo · Galerie · **« Lore ▾ »** (L37 : bouton à divulgation, `layout/lore-menu/`, 12 liens dont « Vue d'ensemble » → /lore, hors tabulation tant qu'il est fermé, plus de survol) · **« À propos ▾ »**, bouton à divulgation
(`layout/about-menu/`, pas un `role=menu`) qui montre Nouveautés (pastille), Plan de travail et
À propos du codex ; dès `106.25em` (1700 px), barre complète (icônes, sous-titre du logo). Le pied
de page porte « Nouveautés · Plan de travail · À propos » sur chaque page. Une nouvelle page
s'ajoute au tiroir ET à la barre (ou au panneau « À propos ▾ ») de `main-layout.component.ts`.
Le premier élément focalisable est le lien « Aller au contenu » (L21, `.skip-link` → `<main id="contenu">`) ; les liens de navigation portent `[ariaCurrentWhenActive]="true"` (une nouvelle entrée de la barre, du tiroir ou du panneau « À propos ▾ » aussi).
`topbar.e2e.spec.ts` mesure chaque seuil ±1 px avec la pastille « 9+ » dans quatre configurations
(polices web, polices bloquées, police par défaut 18 et 20 px) : relancer `ng build` puis ce test
après tout changement de la barre (hors de `npm run test:e2e` : `npx vitest run src/app/layout/main-layout/topbar.e2e.spec.ts`). L61 : `espacement-texte.e2e.spec.ts` rejoue la barre de 320 à 400 px avec l'espacement de texte WCAG 1.4.12 injecté (interligne 1,5, lettres 0,12em, mots 0,16em ; 16 et 20 px, polices web bloquées) : ni défilement horizontal ni contenu du bouton « Menu » coupé ; il échoue si le mot « Menu » n'est plus masqué sous 20.5em. L46 : `search-hint.e2e.spec.ts` balaie 320–1800 px à 16, 18 et 20 px, barre de défilement visible (mot « Menu » masqué sous 21.5em depuis L219 r2, aigle sous 19em, bascule compacte à 31em, marges et écarts resserrés sous 34em) ; chaque largeur : ni défilement ni barre hors de ses marges, logo dans la hauteur de la barre ; loupe mesurée sur son tracé, cible ≥ 24 × 24. Joué par `npm run test:e2e` depuis L219 r2 (~7 min).
L250 : les media queries en em ne suivent pas la police de la PAGE (`html { font-size: 200% }`) ; les mêmes seuils comptés en rem (`seuils-barre.ts`, sonde de 1rem observée) posent sur l'hôte `barre-compacte`, `barre-tiroir`, `barre-serree` (L219 r2, 34rem ; en texte plus grand, interlettrage du logo à 0,06em), `barre-etroite`, `barre-sans-mot`, `barre-sans-aigle` (+ `texte-agrandi` dès 125 % de la police par défaut : logo resserré au téléphone, tiroir en 20rem), dont les règles `:host(.…)` doublent celles des media queries — un nouveau seuil ou une nouvelle règle de seuil se pose aux DEUX endroits (`seuils-barre.spec.ts` compare les valeurs). Garde : `texte-200-l250.e2e.spec.ts` (/, /gallery, fiche unité, 320 à 1440 px, 100 et 200 % ; tiroir au clavier ; barre identique avec et sans les classes à 100 % ; R4 : à 200 % avec « 9+ », de 960 à 1120 px, logo sur une ligne dès 992 px et dans la hauteur de la barre, avec Cinzel, polices bloquées et une police de secours large forcée — `policeDeSecoursLarge`, `src/testing/polices-locales.ts`). L281 : dans la zone du tiroir hors barre étroite, le logo qui passerait sur deux lignes est MESURÉ et réduit par pas de 5 % jusqu'à tenir (`logo-une-ligne.ts`, variable `--logo-echelle`, au plus 75 %) — quelle que soit la police de secours (Firefox, polices web bloquées). L282 : réduit seulement si cela sert — une ligne au bout, sinon taille entière sur deux lignes dès qu'elle tient dans la barre (hauteur et marges), sinon la plus grande échelle qui y tient ; si rien n'y tient (taille minimale de police du navigateur), repli `data-court` : « 40,000 » masqué à l'écran (lu par les lecteurs d'écran), « WARHAMMER » seul, aussi en barre étroite. Garde : R5 de `texte-200-l250` (taille minimale simulée : Chromium n'a pas le `font.minimum-size` de Firefox) ; L284 : nom accessible du lien lu par `getByRole` au repli) et R6 (Cinzel arrivée après le premier rendu : le logo réduit ou replié pour la police de secours revient à 100 % par `loadingdone`, sans autre déclencheur). L283 : la fleur de lys est centrée sur les capitales du titre (haut des capitales de la 1re ligne → ligne de base de la dernière visible) par un décalage MESURÉ après l'ajustement du logo (`centrerAigle`, variable `--aigle-dy` lue par `translate`) ; L283 r1 : c'est l'ENCRE du glyphe qui est centrée (sonde de ligne de base + boîte d'encre au canevas, `encreDuGlyphe`), et elle ne sort jamais de la barre (`decalageAigle`, 1 px de garde) : l'icône entière passe avant l'alignement (police par défaut 20 px × 200 %, l'écart y monte à ~10 px, voulu) ; garde `logo-alignement-l283.e2e.spec.ts` (écart d'encre ≤ 1 px, 390 à 1800 px, 100 et 200 %, logo réduit, deux lignes, repli, Cinzel arrivée tard ; encre dans la barre à 768 px / 20 px / 200 % ; barre de 70 px, ni défilement ni titre sur deux lignes hors barre étroite). L283 r2 : le logo cède la place, jamais les boutons — `.brand` en `min-width: 0` (les boutons restent dans les marges quelle que soit la police), le titre qui dépasse de `.brand` compte comme un débordement (`debordeDeLaBarre`) : réduit aussi en barre étroite (après la taille entière et le repli), et quand rien ne tient, repli à 75 % coupé d'une ellipse (`data-coupe`) ; garde A6 (320 et 390 px, 100 et 200 %, polices de secours jusqu'à 200 % de large : bouton Menu à sa marge, logo jamais sur les boutons).

## Workflow dev

En local sur Big-Blue (rien à copier : le contenu est lu dans `backend/seed/`, `backend/data/` se crée tout seul) :

```bash
npm run dev:backend    # NestJS --watch sur :3001 (données dans backend/data/)
npm run dev:frontend   # ng serve sur :4201
```

Livraison : commit + push sur `main` → la CI (`.github/workflows/build.yml`) construit et pousse
`ghcr.io/sylad/warhammer40k-{backend,frontend}:sha-<7>` → `cadence deliver` (voir `cadence.yaml`)
lance `scripts/deploy.sh` (bump du tag dans `developpeur-gitops/charts/warhammer40k/values.yaml`,
ArgoCD synchronise) puis `scripts/verify-rollout.sh`, les URL de santé et `scripts/verify-cache.sh`.

**Cache HTTP du frontend (L51)** — `frontend/nginx.conf` : `index.html` (`/`, `/index.html`, repli
des routes) et ce qui est copié tel quel de `public/` (`favicon.svg`, `galaxy-map.jpg`,
`nouveautes-data/`, `plan-data/`) partent en `Cache-Control: no-cache` (revalidés à chaque visite,
304 possible) ; les fichiers à empreinte du build Angular (`main-`, `polyfills-`,
`styles-XXXXXXXX.*` à la racine, `media/` ; `chunk-xxxxxxxx.js` en base64url depuis Angular 22, L280 :
minuscules, `-` et `_`) en `public, max-age=31536000, immutable`. Une adresse hors
`/api/` qui finit par une extension de script, feuille de style, police, image ou JSON répond 404
`no-store` si le fichier est absent, jamais le repli HTML : ne pas créer de route qui finisse par
une de ces extensions, ni déposer dans `public/` un fichier nommé `x-XXXXXXXX.ext` (8 majuscules ou
chiffres) ni `chunk-xxxxxxxx.js` (8 caractères base64url) : il serait gardé un an. Tout `add_header` ajouté dans un `location` doit y reposer la
politique de sécurité de contenu (`$wh_csp`). Pas de service worker. Preuve rejouable :
`cd frontend && npm run build`, puis `DOCKER_API_VERSION=1.44 scripts/test-nginx-cache.sh`. L52 : `max_ranges 0` dans ce bloc (`add_header` passe avant le filtre des plages, avec le statut 200 : un 416 répondait avec `immutable` en double, un 206 n'existe pas) ; le script est joué par « Contrôles frontend » ; `src/testing/dist-server.ts` répond 404 sur la même liste d'extensions ; un morceau 404 d'une ancienne version fait recharger la page (`withNavigationErrorHandler`, une fois par minute, garde `sessionStorage['wh40k.morceau-absent']`) — seulement navigateur en ligne et 404 confirmé par un HEAD sur le morceau (sans adresse dans le message, Safari, HEAD sur la page visée, qui doit répondre) : le même message vient d'un réseau coupé ou d'un 502, recharger mènerait à la page d'erreur du navigateur ; `morceau-absent.e2e.spec.ts` (hors ligne, 404, 404 puis nouvelle version servie, 502) tourne dans `npm run test:e2e`. L291 : si c'est la PREMIÈRE navigation qui échoue ainsi (morceau encore absent après le rechargement), le gestionnaire rend une `RedirectCommand` vers `page-indisponible` (composant chargé avec l'application, `skipLocationChange` : l'adresse visée reste dans la barre, qu'Angular 22 remettait sinon à « / » sans rien afficher ; jamais `browserUrl`, que le routeur restaure depuis `history.state` au rechargement), qui le dit et offre « Recharger la page ». L291 r1 : la garde `attendreLeRechargement` de cette route attend la décision de rechargement (HEAD en cours, au plus 4 s) — si la page part se recharger, « Page indisponible » n'est jamais activée (ni alerte, ni titre annoncé) ; garde R9 de `morceau-absent.e2e.spec.ts`. La page est dans `routes-l236.ts` (gardes 320 px, cibles 24 px, plancher 12 px).

## Variables d'env requises (`backend/.env`)

```
ANTHROPIC_API_KEY=sk-ant-...
CORS_ORIGIN=http://localhost:4201
PORT=3001
APP_PIN=                     # vide → permissif (lecture+écriture sans auth)
DEMO_FORCED_HOSTS=trycloudflare.com,cfargotunnel.com
DEMO_FORCED=                 # true → toute l'instance en démo verrouillée (off par défaut)
```

`IMAGES_DIR` est défini dans le `values.yaml` du chart (`/app/public` en prod : datasheets embarquées dans l'image) ; en local il vaut par défaut `data/images`.

### PIN guard + mode démo verrouillé (Cloudflare)
- `APP_PIN` (vide → permissif) protège les endpoints write : `POST /units/:id/description`, `POST /series/:id/description`, `POST /image-import/save`, `POST /image-meta`, `POST /videos/import`, `DELETE /videos/:id`. Plus aucune exemption par route (seule la démo forcée ci-dessous contourne le PIN).
- `DEMO_FORCED_HOSTS` (default `trycloudflare.com,cfargotunnel.com`) : si le `Host` est l'un de ces noms ou un de leurs sous-domaines (appariement exact ou suffixe précédé d'un point, port et point final ignorés — jamais en sous-chaîne ; jamais `X-Forwarded-Host`, que le client forge librement — L22, `modules/demo/forced-demo.ts`), le PIN est bypassé MAIS les écritures retournent 403 (`DemoWriteGuard`). Le frontend affiche la bannière "Mode démo verrouillée" via `/api/demo/status` (`DemoStatusService` + `<app-demo-banner>`).
- `DEMO_FORCED=true` : toute l'instance est en démo verrouillée, sans dépendre d'aucun en-tête (même décision partagée par `DemoModeMiddleware` et `PinGuard`).
- La prod est publique via le tunnel Cloudflare (chart `cloudflared` de `developpeur-gitops`). Pour une démo ponctuelle depuis Big-Blue : `cloudflared tunnel --url http://localhost:4201` → URL random `https://*.trycloudflare.com` automatiquement en mode démo verrouillée. Pour forcer un autre domaine en démo : l'ajouter à `DEMO_FORCED_HOSTS` dans le `values.yaml` du chart (prod) ou dans `backend/.env` (local).
- Voir `forced_demo_host_pattern.md` (mémoire user) pour le pattern complet, partagé avec finance-tracker et ol-companion.

## Conventions code

- **Pure custom gothique** — Angular Material désinstallé (aucun composant Material), tokens CSS dans `frontend/src/styles.scss` (`--gold #c9a24a`, `--red #7b1113`, `--bg #050403`, polices Cinzel + Inter).
- **Polices servies par le site (L278)** — Cinzel et Inter dans `frontend/public/polices/` (fichiers de Google Fonts, OFL, `LISEZMOI.md`), `@font-face` dans `src/styles/_polices.scss`, Cinzel latin préchargée par `index.html` ; plus de Material Icons (inutilisées). Jamais de lien vers fonts.googleapis.com / fonts.gstatic.com : `npm run build` finit par `scripts/polices-dist.mjs` (code 1 sinon, ou si un `url()` de `@font-face` manque au dist), CSP `font-src 'self'`. Dans un e2e, couper les polices web = `bloquerPolicesWeb(page)` (`src/testing/polices-locales.ts`).
- Standalone components (zéro NgModule), Signals + RxJS interop.
- Routes flat : `/units/:id` (pas `/factions/:fid/units/:uid`, redirect en place).
- Sidebar 320px sticky sur les pages list/detail.
- Cards image-first toujours (jamais fond plat).

## Identité visuelle (anti-patterns)

❌ pas de fond blanc ❌ pas de Material `mat-select` pour filtres (tout custom) ❌ pas de stats bar `11/247/...` ailleurs que dashboard ❌ pas de single-screen forcé sur pages détail (elles scrollent) ❌ pas de hiérarchie Faction→SubFaction visible en v1 (flat avant tout).

## Pièges connus

- **Contenu lu dans `seed/`, pas dans `data/`** (L74) : un fichier copié dans `backend/data/` (ou dans le volume) est ignoré s'il fait partie du contenu. `seed/` doit rester dans l'image (`Dockerfile` : `COPY … /app/seed`, gardé par `common/content.spec.ts`).
- **Budget CSS Angular** : `anyComponentStyle` à 17.5kB warning / 28kB error dans `angular.json` (L29). La galerie est la plus lourde (15,89 kB depuis L148 : page + trois modales visionneuse / catégoriser / importer ; la bande des catégories vit dans `src/styles/_gallery-categories.scss`). L49 : les règles du panneau Filtres, du bouton « Filtres » et des états chargement/erreur/vide vivent dans le partiel global `src/styles/_gallery-filtres.scss` (préfixé `.gallery-page`, déclaré dans `component-styles.spec.ts`) pour tenir le budget. Avant de relever encore : factoriser (la barre d'ancres des pages détail vit dans `src/styles/_anchor-nav.scss`), le test `src/styles/component-styles.spec.ts` mesure chaque feuille comme `ng build` et garde un instantané des déclarations effectives.
- **Tailles de texte en rem (L253)** : jamais de font-size, line-height, letter-spacing ni argument de `fit-title` en px (`tailles-texte-rem-l253.spec.ts` refuse) ; un clamp en vw prend le terme `+ Brem - Bpx` (nul à 16 px). Ce que le texte agrandi fait déborder se rattrape dans `src/styles/_texte-agrandi.scss` (classe `texte-plus-grand`, 1rem > 16 px, quelle que soit la source ; bascules des media queries en px des pages sous les classes `contenu-<px>`, césure `hyphens: auto` hors des titres, titres bornés par `core/utils/titres-ajustes.ts` — jamais sous leur taille à 16 px ni sous l'échelle du texte qui les suit tant que leur mot le plus long y tient ; sinon ils descendent jusqu'à ce qu'il tienne, **jamais sous la taille du texte qu'ils introduisent** (L262 r1, règle du lead ; un titre-étiquette déjà plus petit que ce texte à 16 px garde ce rapport) ; plus étroit encore, le titre est marqué `data-titre-cesure` et se coupe à une syllabe AVEC un trait, jamais sans (les autres titres sont en `hyphens: manual`) ; la place se rend d'abord en CSS (marges des pages du lore à 12 px, emblème au-dessus du titre, interlettrage 0 sous `contenu-600`) — gardes `texte-200-reflux-l253.e2e.spec.ts` (cas « vraie police Cinzel », /lore* à 320 et 390 px) et `texte-200-contenu-l253.e2e.spec.ts`), jamais en changeant le rendu à 16 px. Une media query en px d'une page et sa copie `contenu-<px>` changent ensemble (`texte-agrandi-miroirs-l253.spec.ts` compare). Un titre de données avec des guillemets français (espaces fines) passe par `core/utils/mots-colles.ts`, sinon Chromium le coupe sans trait. Pas d'accent grave dans un commentaire des styles en ligne d'un composant (tableau `styles` du décorateur) (il ferme le gabarit). Détail : `.cadence/carte.md`.
- **Plancher de 12 px (L236/t2)** : aucune `font-size` (ni taille d'un raccourci `font:`) sous 0,75rem, ni em / % sous 0,75 sans plancher (`max(0.75rem, 0.83em)`, règle globale de `sup, sub, small`) — garde `src/styles/plancher-texte-l236.spec.ts`, exceptions nommées et justifiées dans `EXCEPTIONS` (masquage à 0 de `.art-open`, glyphes décoratifs dont les ▾ de la barre) ; mesure au navigateur : `plancher-texte-l236.e2e.spec.ts` (30 pages de la revue L236, 390 et 1440 px : aucun texte sous 12 px, coupé ni chevauché).
- **Pas d'ellipse sans le texte entier ailleurs (L287)** : un titre coupé par `text-overflow: ellipsis` doit être lisible en entier ailleurs à l'écran (l'infobulle `title` des vignettes est le crédit de l'image, pas le titre) ; sinon il passe à la ligne. Titres de la « Galerie liée » de la fiche unité (`.art-thumb-title`, fondu de 14 px au-dessus du texte : toute ligne sur le fond sombre) et des « Vidéos récentes » (`.rr-title`). Gardes : `titres-vignettes-l287.e2e.spec.ts` (1440, 390, 320 px, 100 et 200 %, vidéo au titre long injectée) et la galerie liée dans `contrastes-l236.e2e.spec.ts` (≥ 4,5:1 sur image blanche).
- **Rien ne déborde à 320 px (L236/t3, WCAG 1.4.10)** : `redistribution-320-l236.e2e.spec.ts` ouvre les 30 adresses de la revue (`src/testing/routes-l236.ts`) à 320 px — ni défilement horizontal, ni texte qui sort de la boîte d'un ancêtre de bloc (coupe à ellipse et défilement voulu exceptés). Un h1 de bandeau dont le mot le plus long peut dépasser passe par `fit-title` (`--longest-word` posé par le gabarit, conteneur `container-type: inline-size` sur le bandeau : Vaisseaux, Titans, Saints, Chronologie et les cinq fiches de `ship-detail.component.scss`) ; une colonne de grille qui porte du texte est en `minmax(0, 1fr)`, jamais `1fr`.
- **Cibles d'au moins 24 × 24 px (L236/t6, WCAG 2.5.8)** : un lien ou bouton seul dans sa ligne (fil d'Ariane, liens de retour, « Voir fiche → », sources, crédits…) prend `display: inline-flex; align-items: center; min-height: 24px` (ou `inline-block` + `min-height` + `padding-block` quand son texte doit se couper) ; seul le lien EN LIGNE dans une phrase en est dispensé. Garde : `cibles-24-l236.e2e.spec.ts` (30 adresses de la revue, 1440, 390 et 320 px).
- **Barre collante et focus (L236/t8, WCAG 2.4.11)** : une barre de page collée sous celle du haut couvre le contrôle atteint par Maj+Tab ; les contrôles qui la suivent prennent sa hauteur mesurée en `scroll-margin-top` (`--filtres-h` de `/lore/equipment`, dont les filtres ne collent plus sous 500 px de haut). Garde : `focus-paysage-l236.e2e.spec.ts`.
- **e2e rouges par `net::ERR_NETWORK_CHANGED`** (relevé du 30-11 après la panne de dark-blue) : Chromium coupe les requêtes en cours, même vers `127.0.0.1`, quand une adresse d'interface change sur la machine — pod k3s créé puis détruit (`veth…` sur `cni0`), adresse IPv6 réannoncée. Si cela tombe sur `main-*.js`, la page reste vide (`<app-root>` seul) et un e2e expire sur sa première attente (`main h1`, `#iconographie h2`…), sans rapport avec le code. Diagnostic : `page.on('requestfailed')` (`q.failure().errorText`) et `ip -ts monitor address link` ; rejouer le fichier seul quand les pods ne tournent plus. Ne pas relever le délai ni affaiblir le test. Relevé du 02-12 (porte de L147, charge ~12 sur 12 cœurs, rafales de `veth` chaque minute ou deux) : un fichier différent rouge à chaque porte (densité L40 à 1440 puis à 390, titres L225 à 1440), verts seuls ; une boucle de 2701 fiches a donné une page vide, `main-*.js` en `net::ERR_NETWORK_CHANGED`. Parade (L276, `src/testing/reseau-change.ts`, branchée sur tous les e2e) : `goto` recharge la page quand cette erreur coupe une ressource locale ; depuis L293 il écoute aussi après l'événement load, jusqu'à l'arrivée des scripts et données demandés (`/api/factions/:id` coupée affichait « Faction indisponible », dont le h1 trompait la première attente). Non couvert : une coupure après un clic du test.
- **e2e rouges par « Executable doesn't exist at …/ms-playwright/… »** (relevé du 30-12, porte de L296) : le navigateur que veut le `playwright-core` du dépôt n'est plus dans `~/.cache/ms-playwright`, partagé par tous les projets de la machine. Une installation de Playwright faite par un AUTRE projet y supprime les versions que plus aucune installation existante ne référence (`.links/` ; un worktree supprimé ne compte plus). Réparer, sans rien ôter aux autres : `cd frontend && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright-core install chromium-headless-shell`. Ne pas toucher aux tests.
- **Survol et mouvement réduit (L270)** : une carte qui monte au survol (`transform: translateY(…)`) s'ajoute à la liste de `src/styles/_survol-sans-mouvement.scss` (immobile sous `prefers-reduced-motion: reduce`, jamais une classe qui porte un transform au repos) et à `pastille-survol-l270.e2e.spec.ts`. L272 : de même pour ce qui zoome ou monte DANS une carte (image de fond `::before` ou calque, médaillon) ou seul (vignettes, boutons ⛶, boutons d'appel) — second bloc du même fichier, cas M3 de cet e2e (transforms de la carte, de ses descendants et pseudo-éléments, identiques avant et après le survol). La pastille des nouveautés ne doit jamais être sous une `opacity` < 1 (le bouton « À propos ▾ » atténue sa couleur, pas son opacité) : même garde, ≥ 4,5:1 avec blanc ou noir sous la barre translucide.
- **`isolatedModules` TS** : `import type` obligatoire pour types utilisés dans décorateurs (`@Body() body: MonType` → `import type { MonType }`).

## Densité des pages (L40)

Règles communes D1 à D6, seuils et sources : `docs/densite/regles.md` (sommaire de page au-delà de 3 écrans au
téléphone, texte replié à 6 lignes seulement si la page y gagne au moins 3 lignes, encart voisin de la rangée compris, 40 à 80 caractères par ligne, listes par 12 / 6 au téléphone,
pas de texte répété, titres sans niveau sauté). Briques : `<app-texte-repliable [texte] sujet><p>…</p></app-texte-repliable>`
(paragraphe projeté, styles dans `src/styles/_densite.scss`), `.lecture` (36em), `Pagination` (`core/utils/pagination.ts`)
avec `estTelephone()` / `LISTE_MAX` / `LISTE_TOLERANCE` et `REPLI` / `gainDuRepli` (`core/utils/densite.ts`, mêmes valeurs que
`scripts/densite-lib.mjs`, comparées par `densite.test.mjs`). Les libellés d'une liste paginée la nomment (« Afficher 6 chapitres de plus »). Mesure : `cd frontend && npm run densite [-- --page <adresse>]`
(appli lancée en local). Garde : `densite-pilotes-l40.e2e.spec.ts` (chaque faction et chaque primarque, 1440 et 390 px, dans `npm run test:e2e`).
Une revue page par page part de `docs/densite/mesures-2026-11-14.md`.

## Galerie, édition derrière le PIN (L144)

Comme Vidéos : « + Importer » et « ✦ Catégoriser » n'existent qu'une fois le PIN saisi (`editMode = !!PinService.pin()`), bouton « Mode édition » (`aria-pressed`) en pied de page ; un « Enregistrer » refusé affiche son échec (`catError`, `role=alert`). Un test navigateur qui vise « + Importer » doit poser `sessionStorage['wh40k.pin']` avant `goto`.

## Galerie au bureau : Filtres et aside collants empilés (L108)

Au-dessus de 1024 px, le panneau Filtres (avant la grille dans le DOM, L49) et l'aside Artistes / Collections (après) sont dans la même case de la colonne de droite (`src/styles/_gallery-filtres.scss`) : Filtres `sticky` à 96 px, aside dessous (`margin-top` et `top` = `--filtres-h` + 24 px), au plus jusqu'au bas de la fenêtre (`max-height`). La marge basse des Filtres vaut `--aside-h` + 24 px : en bas de la grille les deux remontent ensemble, jamais de recouvrement. Les deux hauteurs sont mesurées par un `ResizeObserver` du composant. Règles de l'aside sous `.layout .sidebar` (le `.sidebar` du composant, chargé après, gagnerait à spécificité égale). Garde : `gallery-filtres-collants-l108.e2e.spec.ts` (1440×900/700, 1300×1000, 1024, 390 px ; chaque bouton de l'aside atteint au clavier, visible et non recouvert). L108 r1 (revue UX du 23-11) : au bureau, **4 artistes** (`.artist-row:nth-of-type(n + 5)` masqué dès 1024.02px ; 6 en dessous) — la pile tient à 1440×900, rien n'y défile ni n'est coupé ; plus bas (1440×700, zoom 125 %), l'aside est en flex et chaque liste (`.side-list`, titre hors liste, panneau ≥ 8rem) défile seule, gouttière stable, fondu en bas tant qu'elle n'est pas au bout (`data-suite`, `core/utils/indice-de-suite.ts`). L248 : l'artiste du filtre actif n'est jamais masqué (`:not(.active)`, 5 rangées alors) — choisi 5e ou 6e sous 1024 px puis fenêtre élargie, il reste affiché, pressé et retirable, et quand la colonne change de taille sa liste défile juste assez pour le montrer (`ramenerArtisteActif`, dans le `ResizeObserver`) ; garde `gallery-artiste-actif-l248.e2e.spec.ts` (5e et 6e, 1440×900/700, texte 100 et 200 %). **Jamais `overscroll-behavior: contain`** sur l'aside ni ses listes : la molette en butée doit repasser à la page. Un clic sur un artiste ou une collection passe le bouton à `avantFiltre(controle)` (colonne collée, comme « Filtres avancés » des Vidéos, L240 r2) : la colonne et les Filtres restent en place, sous le pointeur ; `relacherColonneTenue()` à la destruction de la page. Cas M1 à M4 dans le même e2e (molette, colonne entière à 1440×900, titres et fondu à 1440×700 / 1152×720 / 1025×800, clic ±1 px au clic et au second clic, bas de page non coupé).

## Galerie, contenu d'abord (L148)

Les catégories sont une bande de puces de 44 px (vignette, nom, effectif ; `data-testid="bande-categories"`, styles dans `src/styles/_gallery-categories.scss`) sur une seule rangée, qui défile en largeur quand elles ne tiennent pas (catégories des images perso en prod), fondu au bord où des puces sont hors de vue (`suivreIndiceDeSuite(…, 'x')` : `data-suite` / `data-precede`). Bandeau à la hauteur de son contenu, phrase sans le nombre d'œuvres (pastille « Œuvres »). Un clic sur une puce passe `avantFiltre(null, { premier: '.art-card' })` : rien ne bouge si l'en-tête des résultats ET la première œuvre sont entiers dans la fenêtre, sinon défilement vers les résultats. Garde : `gallery-contenu-d-abord-l148.e2e.spec.ts` (première œuvre ≤ 650 px à 1440×900, ≤ 820 px à 390×844, seed et galerie de 16 catégories ; une rangée, puces ≥ 44 px, rien à défiler en largeur à 320 ; clic → grille en vue ; contrastes ≥ 4,5:1). L148 r1 (revue UX du 02-12) : une puce atteinte au clavier entre entière dans la bande, hors du fondu (`ramenerDansBande` au `focusin` en `:focus-visible`, `core/utils/bande-defilante.ts` ; seule la bande défile, jamais la page) ; fondu `--fondu-l` de 48 px, 24 px sous 600 px de bande (lu par le code) ; quand la bande déborde et fait ≥ 600 px (requête de conteneur `bande-categories` sur la section, qui est la grille titre / ‹ bande › — pas de boîte autour de la bande, R2 de L49 mesure son parent), boutons ‹ › de 44 px (« Catégories précédentes / suivantes ») qui avancent d'une page sans sauter de puce (`butDePage`), `aria-disabled` au bout (le focus reste) ; un filtre qui retire des puces garde la première puce visible à sa place (`ancrerBande` dans `filtrer()`). Le même e2e parcourt toutes les puces au Tab et Maj+Tab à 390 et 1440, et chaque page des boutons. L148 r2 (revue UX r2 du 02-12) : une puce ne dépasse jamais la place entre les deux fondus (`max-width` de `.category-card`, % de la bande moins 2 × `--fondu-l`) ; quand elle y manque de place, l'effectif passe sous le nom (`.cat-texte` en flex qui passe à la ligne), puis le nom se coupe à ses espaces, avec un trait en dernier recours (`hyphens: auto`) ; `ramenerDansBande` compte l'anneau de focus (`anneauDe`) en plus du fondu. Garde : cas « C3 r2 » de l'e2e (320, 390, 1440, deux jeux, anneau compris sans tolérance, nom et effectif entiers, ≥ 44 px).

## Filtres de la Galerie et des Vidéos : pas de saut (L239)

Trois sauts mesurés : au téléphone, « Artistes à découvrir » / « Collections populaires » (galerie) et « Filtres avancés » (vidéos) sont sous la liste, filtrer raccourcit le document et le navigateur rabattait `scrollY` au nouveau bas (309 à 858 px) ; au bureau, l'ancrage de défilement de Chromium (`overflow-anchor`) sautait de ~520 px et sortait de l'écran le bouton pressé, qui gardait le focus ; après un filtre au-dessus de la liste (carte de catégorie, puces des Vidéos), titre et compte restaient sous la fenêtre. Chaque filtre appelé par un bouton passe par `filtrer()` du composant : `avantFiltre()` (`core/utils/resultats-en-vue.ts`) AVANT de changer l'état (ancrage coupé, hauteur du document gardée), puis la fonction rendue, après le rendu (`afterNextRender`) : en-tête des résultats (`<header>` enfant de la section) entièrement en vue → rien ne bouge ; sinon, au-dessus OU en dessous → un seul défilement qui le pose sous `scroll-padding-top` (borné par la fin de la page filtrée ; instantané avec reduce, glissé sans image de rabattement sinon) et le focus va à la liste (`tabindex="-1"`). La hauteur gardée est rendue au `scrollend` (au plus tard `GEL_MAX_MS`). Les listes déroulantes (Faction, Catégorie, Tri) n'y passent pas : un choix dans une liste ne déplace ni le focus ni la page (WCAG 3.2.2) ; au téléphone, le compte est sous les listes (`resultats-panneau`). Un nouveau filtre à bouton de ces pages fait de même. L240 : une puce déjà active ne fait rien (`choisirFiltre`) ; un contrôle d'une colonne collée (« Filtres avancés » au bureau) se passe à `avantFiltre(controle)`, qui borne le défilement pour garder la colonne à son propre `top` collé (96 px, pas le `scroll-padding-top` : la rangée sauterait sous le pointeur) — le contrôle seul sous la barre si l'en-tête des résultats n'y tiendrait plus, `limiteCollee` — et garde la hauteur du conteneur de la colonne pendant le glissé (sinon elle remonte sous la barre dès la première image) ; le rappel du compte de la galerie au téléphone est en tête du panneau Filtres, au-dessus de Faction. L241 : aux Vidéos entre 761 et 1220 px (« Filtres avancés » sous la liste, pas de colonne collée), `avantFiltre(controle, { sousLePointeur: true })` fait défiler la page d'exactement ce dont la liste a changé, instantanément avant la peinture : la rangée pressée reste sous le pointeur, focus dessus, l'en-tête des résultats n'est pas ramené ; le téléphone (≤ 760 px) garde le défilement de L239. Garde : cas 768×1024 et 1024×768 de `filtres-defilement-l239.e2e.spec.ts`. L240 r2 : une colonne collée (à son `top` ou déjà repoussée par le bas de son conteneur, fin de page) reste là où elle était avant le clic — son conteneur garde la hauteur qui l'y laisse (`min-height`, jusqu'au filtre suivant ou à un redimensionnement), le défilement vers les résultats s'arrête là où elle devrait bouger (l'en-tête peut alors rester hors de vue, focus laissé sur la rangée), et pendant un glissé son `top` collé est posé à sa place. Garde : `resultats-en-vue.spec.ts` balaie chaque départ de 1300 à la fin de page, au pixel, sur le vrai `avantFiltre` et une mise en page modèle de /videos (géométrie mesurée, 1440 × 900/768/700, reduce et glissé, au filtre et au second clic) ; le balayage rend la main au worker toutes les 100 positions et y remplace le `getComputedStyle` de jsdom (70 % du temps) par le style en ligne, vérifié égal pour chaque propriété lue — d'un bloc, il bloquait le worker et la CI tombait sur « Timeout calling onTaskUpdate » sans test rouge : ne relever aucun délai, garder le fichier sous ~5 s en local. `filtres-defilement-l239.e2e.spec.ts` n'en garde que les départs limites calculés sur la page (bande de l'en-tête, début de la poussée par le conteneur, dernier départ cliquable, fin de page), une page par configuration réutilisée par la navigation de l'application, état neuf vérifié (une page neuve par départ faisait dépasser 7 min à l'étape e2e de la CI) ; il vérifie chaque filtre avancé, reduce et no-preference : rangée à ±4 px, second clic qui défait ; à 390 et 1440 px, titre et compte en vue, focus en vue, `scrollY` immobile s'ils l'étaient ; les départs juste au-dessus de la barre à 1440 ; la trace image par image du glissé à 390.

L242 : « Effacer les filtres » de l'état vide de la liste des Vidéos (`effacerDepuisEtatVide`) disparaît avec l'état vide ; le focus va au premier résultat revenu (jamais `body`, WCAG 2.4.3), le compte `role=status` annonce la liste. Garde : `videos-effacer-l242.e2e.spec.ts` (390 et 1440 px, clavier et souris). Un bouton qui disparaît à son propre clic pose le focus ailleurs, explicitement.

L269 (revue UX de L141, H2) : un contrôle DANS l'en-tête des résultats (puces des Vidéos) passé à `avantFiltre` ne défile plus jusqu'au haut des résultats (« Lore » sautait de 463 à 619 px à 390 px) : défilement minimal qui rend l'en-tête entier (`butDansEntete`), focus laissé sur la puce. Un focus donné par le code à un élément peut-être hors de la fenêtre passe par `focusAuPlusPres` (`core/utils/focus-au-plus-pres.ts`) : `focus()` seul le CENTRE (« Charger plus » des Vidéos : 506 à 531 px). Garde : `videos-sauts-l269.e2e.spec.ts`.

L273 (revue UX de L270, H1) : « Charger plus » (incontournables, chaînes, vidéos) ne fait plus défiler la page du tout — il restait 27 à 171 px, et 183 px bouton juste sous la barre (ancrage de défilement de Chromium). `revealMore` coupe `overflow-anchor` le temps du rendu et donne le focus au premier ajout, que le bouton disparaisse ou non, par `focusSurPlace(lien, carte)` : sans défilement tant que la CARTE (qui dessine le focus par `:focus-within`) montre ≥ 24 px sous la barre — elle prend la place du bouton. Garde : S2 de `videos-sauts-l269.e2e.spec.ts` (bouton à 2 px du bas, au milieu, sous la barre ; 390 reduce / no-preference, 1440 ; scrollY à ±1 px image par image).

## Vidéos : barre au-dessus des résultats (L140)

« Filtres avancés » des Vidéos **supprimés** (les cas Vidéos de L240/L241 ci-dessus, colonne collée et rangée sous le pointeur, n'ont plus de sujet sur cette page ; `avantFiltre` les garde pour la galerie). L'en-tête de « Toutes les vidéos » (`<header>` de la section, celui que lit `avantFiltre`) porte le h2 (« + Ajouter » à sa droite, mode édition), puis la barre `data-testid="barre-videos"` : recherche, puces à choix unique Tous · Lore · Animations · Officiel · FR · EN · Courte (< 10 min) · Long format (≥ 30 min) — groupe radio APG (`role=radiogroup` « Filtrer les vidéos », `role=radio` + `aria-checked`, un seul arrêt de tabulation, flèches / Début / Fin cochent et déplacent le focus, `avantFiltre(…, { sousLePointeur: true })`), deux rangées de 4 quand la barre fait 23 à 44rem (requête de conteneur `barre-videos`, L140 r1) —, tri, « N résultats » (`role=status`) ; la grille suit directement. Colonne latérale = « Vidéos récentes » seule, collante au bureau. Téléphone (≤ 760 px) : héros réduit (sans « Chaînes prioritaires »), incontournables, chaînes repliées à 3 (`PAGE_CHANNELS_TELEPHONE`), puis la barre. Garde : `videos-barre-l140.e2e.spec.ts` (premier résultat ≤ 120 px sous la barre à 1440 et 390, libellés sans chevauchement, cibles ≥ 44 px de haut, rien à défiler à 320 ; r1 : anneau doré 2 px au clavier sur recherche, puces et tri, groupe radio aux flèches, deux rangées de 4 à 768 et 800).
L141 : les chaînes (`.channel-mini` du héros, `.channel-card` de « Chaînes recommandées », 3 colonnes au bureau) sont des liens `target="_blank"` (flèche ↗ décorative, « (nouvel onglet) » en `.sr-only`), nom et description entiers (styles dans `src/styles/_videos-chaines.scss`) ; une durée inconnue (absente, « — ») n'est pas affichée (`dureeAffichee`) ; langue « Sans dialogue » étiquetée telle. Garde : `videos-lisibilite-l141.e2e.spec.ts` ; catégories et langues du seed : `backend/src/modules/videos/seed-videos-l141.spec.ts`.

## Romans : actions rapides sans bond (L288)

Quand la colonne latérale passe sous la liste (≤ 1100 px, ou `contenu-1100` en texte agrandi), « Voir l'ordre de lecture » et « Continuer ma lecture » sont rendus au-dessus de la liste (`.actions-haut`, même `ng-template` que le panneau « Actions rapides », masqué alors) : avant, le panneau était sous la liste et le clic ramenait la page de 3253 px (QA de L236/t5). Le clic met le focus au bloc `#bloc-series` sans défilement ; seulement si ce bloc commence dans le dernier tiers de la fenêtre, la page le pose à mi-hauteur. La note de l'ordre (`.sort-note`, `aria-describedby` du tri) est en tête du bloc, comme celle de « Continuer » : dans la barre d'outils elle décalait la colonne de 42 px à 1440 px. Ancrage de défilement coupé le temps du rendu (`couperAncrage`). Constantes de la page dans `series-constantes.ts`. Garde : `romans-actions-l288.e2e.spec.ts` (390, 768, 1280 à 200 %, 1440 ; suite ordre → continuer → ordre, ni défilement ni saut du bouton à ±1 px).

## Jeux vidéo (L35)

`/jeux-video` lit `frontend/public/jeux-data/jeux.json` (versionné, `verifieLe` = date de vérification en ligne). `aVenir[].sortie` est affichée telle quelle (jour, mois, trimestre, année) suivie de « annoncée », `null` → « Date non communiquée » : **jamais de date devinée**. Bascule automatique : `repartirJeux` (`jeux-video.component.ts`) fait passer un jeu à venir dont le **jour complet** annoncé est atteint (horloge `JEUX_VIDEO_NOW`, horloge réelle par défaut, figée au 2026-10-12 sous TestBed) en tête de « Déjà sortis » (année seule, résumé d'annonce) ; une date imprécise (mois, trimestre, année) ne bascule jamais. Quand un jeu est sorti, le déplacer de `aVenir` vers `existants` dans `jeux.json` avec son vrai résumé et ses plateformes, à partir de sources en ligne, et changer `verifieLe`.

## Veille du contenu (L44)

Revue mensuelle des faits datés (jeux vidéo, romans, éditions, actualités de l'univers) : méthode, rythme, images et journal dans `docs/veille/README.md`. **Une seule date de revue** : `frontend/public/veille-data/veille.json` → `revueLe` (+ `rythmeJours`, `actualites`) ; `jeux.json` → `verifieLe` n'en est qu'une copie (`cd frontend && npm run veille`). Chaque actualité et chaque jeu porte `source` (https) et `consulteLe` ; `scripts/veille-data.test.mjs` refuse un fait sans source https datée, une copie de date divergente ou un autre fichier de `public/` avec sa propre date de revue. L'accueil affiche la section « Actualités de l'univers » (`features/dashboard/actualites/`, chargement par `VEILLE_CHARGEMENT`, en attente par défaut sous TestBed) avec la date de revue et la prochaine ; une revue dépassée y est signalée. Aucune image sans validation de Sylvain (candidates listées avec leur licence dans `docs/veille/README.md`).

## Données seed

`backend/seed/` : `factions.json`, `units.json`, `series.json`, `videos.json`, `subfactions.json` (**182 entrées** dont **71 successors Space Marines** lore-ifiés via Lexicanum scraping 2026-05-06), `channels.json` (6 chaînes YouTube), `artworks.json`, `lore-feed.json`. Voir `WARHAMMER_PROGRESS.md` et `WARHAMMER_ROADMAP.md` pour l'état des phases UX et le plan d'enrichissement futur.

**Contenu vs données utilisateur (L74, 2026-10-06)** — `common/content.ts` (`contentPath`, `readContent`, `userDataPath`) :

- **Contenu éditorial** = aucun endpoint ne l'écrit : `factions`, `subfactions`, `units`, `series`, `artworks`, `artwork-collections`, `timeline-events`, `lore-feed`, `emperor`, `primarchs`, `chaos-gods`, `imperial-orgs`, `lore-concepts`, `equipment`, `legendary-ships`, `god-machines`, `living-saints`. Lu dans `backend/seed/` (`/app/seed` dans l'image, `CONTENT_DIR` pour le déplacer). Les fichiers de ce type encore présents dans le volume sont ignorés.
- **Données utilisateur** = tout ce qu'un POST/DELETE écrit, seules à vivre dans `data/` (PVC `warhammer-backend-data`) : `image-meta.json`, `imported/`, et les ajouts / retraits de vidéos et de chaînes (`POST /videos/import`, `DELETE /videos/:id`). **Vidéos et chaînes (L76, `common/surcouche-utilisateur.ts`)** : la référence est `seed/videos.json` / `seed/channels.json` (dans l'image, **une correction du seed atteint la prod** à la livraison) ; le volume ne garde que `data/videos-utilisateur.json` / `data/channels-utilisateur.json` = `{ version: 1, ajouts, retraits }`, fusionnés au seed à la lecture (seed moins `retraits`, puis `ajouts` ; à identifiant égal, le seed gagne). Au premier démarrage sans ce fichier, l'ancien `data/videos.json` / `data/channels.json` (copie complète d'avant L76) est migré une fois — entrées hors seed → `ajouts` (sauf celles ôtées du seed, `common/retires-du-seed.ts`), vidéos du seed absentes → `retraits` (pas pour les chaînes, sans DELETE) — puis laissé intact et n'est plus lu. Fichier illisible → seed seul, écritures refusées (500) pour ne rien écraser. Exception (L41, `common/chaines-retirees.ts`) : les six chaînes YouTube retirées sur décision de Sylvain (30-10, `@Indomitus40k`, `@Astartes40k`, `@SireLambert`, `@LaVoxObscura`, `@BaldermortGW`, `@WarFo40k`) sont **filtrées à la lecture** du volume par `ChannelsService` et `VideosService` (toute entrée dont l'URL finit par `/@<handle>`, R6) — une chaîne présente dans le volume peut donc ne pas apparaître sur `/videos` ; elle reste dans la surcouche (L76), seulement masquée. `POST /videos/import` **refuse** (400, message explicite) une chaîne ou une vidéo dont l'URL est l'un de ces handles (R7, R8) : sinon l'import réussirait puis disparaîtrait au redémarrage. Pour faire revenir une chaîne retrouvée en ligne : la sortir de `HANDLES_RETIRES` (nouveau lot), puis la réimporter. Même mécanisme pour les **vidéos supprimées de YouTube** (L232, `common/videos-retirees.ts`, `IDS_RETIRES` par identifiant YouTube) : filtrées à la lecture par `VideosService`, refusées à l'import ; seule une vérification en ligne les détecte (`npm run liens:externes`, oEmbed, sur le seed seulement — le volume de prod se vérifie par `/api/videos`).

**Mise à jour contenu en prod** : modifier `backend/seed/*.json`, commit + push, livraison normale (CI → image → bump du tag). **Plus de `kubectl cp` ni de redémarrage manuel pour du contenu** : le déploiement suffit, le volume n'est pas touché. Contrôle après livraison : comparer l'API publique (`/api/factions`, `/api/units`, `/api/artworks/…`) au fichier du dépôt.

## Préférence éditoriale : LORE > règles

Sylvain est fan du **lore narratif** (Primarques, Saints, Phaerons, scènes épiques), pas du jeu de plateau et de ses statlines. Cette préférence vaut pour toute l'app.

- **Équipement** : icônes texte (⚔ ✦ ◈ ✸), PAS d'images d'armes via `wikiQuery`. Exception unique = relique cosmique iconique (Anaris).
- **Galerie sidebar** : queries de personnages/scènes/factions, pas de poses produit ou fiches techniques. ✅ "Kharn the Betrayer" / "Khorne champion" — ❌ "Gorechild axe" / "Combat-knife".
- **Lore image inline** : query orientée scène épique > armure générique.
- **Lore feed/chronicles STATIQUES** : `data/lore-feed.json` avec ~10 entrées hardcodées. Ne JAMAIS appeler Claude pour des phrases d'ambiance — Sylvain l'a explicitement dit, ça mange des crédits pour rien.

## Imagerie unit-detail : datasheet locale prioritaire

**L134 : plus de sonde HEAD.** `GET /api/units` et `/api/units/:id` portent `imageLocale` (`'fiche'` si
`public/datasheets/<id>.jpg`, sinon `'portrait'` si `public/portraits/<id>.jpg`, sinon `null`), calculé par
`UnitsController` à chaque requête (jamais écrit dans le seed). Le frontend passe par `WarhammerService.unitImage(u)`
(`resoudreImageUnite`, `core/utils/local-unit-image.ts`) : `fiche` → `datasheetUrl`, `portrait` → `portraitUrl`,
`null` → wiki (`wikiQuery ?? nom`, présenté comme portrait) ; une résolution par unité et par visite (échec du wiki
non gardé). `getWikiImage` garde de même chaque réponse par texte pendant la visite, sauf `erreur: true` ou une
erreur HTTP (« Réessayer » redemande). Champ absent (API antérieure) : repli index L222 puis HEAD (`localUnitImage`).
Le serveur des e2e (`src/testing/dist-server.ts`) calcule `imageLocale` comme le contrôleur et sert les JPEG de
`backend/public` ; `unit-image-locale-l134.e2e.spec.ts` compte zéro HEAD, zéro index, zéro 404 d'image (fiche unité et
fiche faction) et `dist-server-image-locale-l134.spec.ts` compare le nom du champ aux quatre endroits qui l'écrivent. Dans un effet qui remplit une Map d'images, lire la Map en `untracked` et
noter la carte demandée : sinon chaque image reçue relance l'effet, qui redemande les cartes en attente (QA du 15-10,
wiki « Sanguinius » ×8). Le faux service des tests (`fakeWarhammerService`) fournit `unitImage` par la vraie résolution.

```ts
const run = ++this.imageRun;               // garde : une réponse tardive d'une fiche précédente est ignorée
this.service.unitImage(u).subscribe(img => {
  if (run === this.imageRun && img) this.setHero(img.url, img.kind);   // kind : 'fiche' | 'portrait'
});
```

Fenêtre d'agrandissement (`unit-datasheet-dialog.component.*`) : l'`<img class="ds-img">` est dans un conteneur défilable `.ds-scroll`. Sa taille se règle **en CSS seul** avec `max-width`/`min-width` (le min l'emporte sur le max) : au-dessus de 760 px `max-*: 100 %` et `min-width/height: var(--ds-min-w/h)` (taille de l'image dans la figure, mesurée à l'ouverture par `openZoom`) ; jusqu'à 760 px `max-width: 898px`, `min-width: max(100%, …)`. Garder `align-items: flex-start` sur le conteneur (sinon l'image s'étire à sa hauteur et s'affiche à 898 px) et ne pas remettre `max-width/max-height: 100 %` partout : c'est ce qui rétrécissait l'image.

Une image qui ne se charge pas (`(error)`) appelle `imageFailed()` : figure, panneau et fenêtre d'agrandissement disparaissent, sans repli sur le wiki.

Images locales d'unités, dans l'image Docker (`backend/public/`, copié en entier par le `Dockerfile`) :

- `datasheets/<unit-id>.jpg` — **119 fiches techniques**, scans 898×596 (profil, armes, aptitudes), servis par `GET|HEAD /api/images/datasheets/:unitId`. Seul un scan va là : la fiche unité les présente « Fiche technique de … » avec le panneau Aperçu. Un test backend (`images/datasheets-l120.spec.ts`) refuse tout fichier hors du rapport [1,4 ; 1,6] ou de moins de 800 px de large.
- `portraits/<unit-id>.jpg` — **14 portraits et insignes locaux** (800×800, 350×260, …), servis par `GET|HEAD /api/images/portraits/:unitId` ; la fiche les présente « Illustration de … » (type `portrait`, pas de panneau Aperçu).

**Index (L222)** : `GET /api/images/unit-images` → `{ datasheets: [id…], portraits: [id…] }` (contenu des deux dossiers). Depuis L134 il ne sert plus qu'au repli quand une unité ne porte pas `imageLocale` (seules les images listées sont sondées par HEAD ; index indisponible → sondage des deux).

**Pour ajouter une image locale** : un scan 898×596 → `datasheets/`, tout le reste (portrait, insigne, illustration) → `portraits/`, puis rebuild image backend. Pas de code à toucher, détection auto (`imageLocale` de l'API : fiche, sinon portrait local, sinon wiki). Ne jamais déposer un portrait dans `datasheets/`.

**`wikiQuery` toujours en EN** dans les seeds — le scrape MediaWiki en FR (em-dash, accents) renvoie NULL.

## Imagerie galerie : image-meta.json + import workflow

**Œuvres du seed (L147)** : carte et visionneuse montrent `image` (image vérifiée par L146), jamais une recherche wiki d'après `wikiQuery` ou le titre ; artiste = `artist` du seed (nommé par la source, sinon « Games Workshop ») ; « Source ↗ » → `source`, lien « Page du fichier » du crédit → `sourceFichier`. Plus de `likes` (inventés) ni de tri « Populaires » : ordre du catalogue, titre, artiste. Image perso sans titre saisi : nom du fichier rendu lisible (`titreDepuisFichier`), jamais « Œuvre #N ». Garde : `gallery-oeuvres-seed-l147.spec.ts` (les 34 œuvres du seed). La « Galerie liée » de la fiche unité fait de même (L274) : vignette = `image` du seed, aucune recherche wiki pour une œuvre ; garde `unit-detail-galerie-liee-l274.spec.ts` (chaque faction du seed).

Avant d'ajouter manuellement une image à la galerie, vérifier `image-meta.json` (`data/image-meta.json` : PVC en prod, `backend/data/` en local) — c'est le store des catégorisations user (1468 fichiers user + imports). Endpoints :

- `GET /api/image-meta` → map filename → `{categories, title, artist, faction}`
- `POST /api/image-meta` → upsert
- `GET /api/image-meta/categories` → catégories custom

Modal "Importer une image" (frontend) supporte 3 modes : Wiki Fandom, Reddit r/Warhammer40k (`/api/image-import/reddit`), URL directe. Imports stockés dans `data/imported/{sha1prefix}.{ext}`.

## Sources de lore textuel (par ordre de préférence)

1. **Omnis Bibliotheca** (https://omnis-bibliotheca.com) — wiki MediaWiki **français**, scrapable, pas besoin de traduire. Préféré pour les fiches FR.
2. **Lexicanum** (https://wh40k.lexicanum.com) — wiki MediaWiki anglais exhaustif. Pas de Cloudflare. Couvre les personnages secondaires que Fandom rate (Makari, Colm Corbec). Voir `lexicanum_scraping_recipe.md` (mémoire user).
3. **Fluff Bible PDF** — `fluff/1400214179388.pdf` à la racine du dépôt local (non versionné, 822 KB, ~80 pages canoniques). Lecture via `pdftotext "$f" -`.
4. **2d4chan wiki** (https://2d4chan.org) — détails colorés et anecdotes.
5. **Wiki Fandom** — bloqué Cloudflare côté serveur pour le texte. Utilisable côté images via notre proxy `/api/wiki-image`. Référence visuelle UX uniquement.

## État verrouillé (ne pas relancer proactivement)

- **Galaxy map** : 65 markers calibrés + 5 Segmenta polygons Bézier livrés 2026-05-08. Chantier clos.
- **Sectors** : NON-go, abandonnés. Ne pas reproposer.
- **20/20 Primarques** avec `loreLong` complet, page détail refondue.

## Specs et mockups (où chercher)

- **Specs textuelles** : `~/projects/developpeur/UX/warhammer - *.md` / `.txt`
- **Mockups PNG haute résolution** : `~/projects/developpeur/UX/warhammer *.png` (souvent > 2000×2000 → resize avec `convert <src> -resize 1400x1400\> /tmp/...png` avant Read)
- **HTML interactifs** (référence CSS la plus précise) : `warhammer - Video.html`, `warhammer - maquette_*.html`
- **Tracker cross-session** : `WARHAMMER_PROGRESS.md` — état canonique, phases, décisions UX figées. **Toujours lire en début de session UX warhammer.**

## Stack précise

- Angular 22.3 (zone.js, sans zoneless ; L231 puis L280 : 20 → 21 → 22 par `ng update`, composants en `ChangeDetectionStrategy.Eager` posé par la migration de la 22 pour garder la détection d'avant, `provideHttpClient(withXhr(), …)` idem), TypeScript 6.0 au front (5.9 au back : les `tsconfig` sont des configurations d'outils de `cadence analyse`, inchangés hors d'un lot `config: true`), RxJS 7, Signals, SCSS, Cinzel + Inter
- NestJS 11 (CLI `@nestjs/cli` 12, L280 ; `@nestjs/schematics` 11 à la racine avec TypeScript 5.9 — la 12, aussi installée sous la CLI avec son TypeScript 6, exige TypeScript 6 en pair, qui refuse le `baseUrl` du `tsconfig.json`), Anthropic SDK 0.91
- Vitest 4 au front et au back (L264) ; `@angular/build` accepte vitest 4 depuis la 21 (override retiré par L280). jsdom n'a pas `matchMedia` et vitest 4 refuse `vi.spyOn` sur une propriété absente : `vi.stubGlobal('matchMedia', …)` + `vi.unstubAllGlobals()`.
- Overrides de sécurité : ceux de L279 (`glob`, `minimatch`, `tar`) sont retirés par L280 (la CLI Angular 22 ne dépend plus de `pacote` ni de `tar`, `@nestjs/cli` 12 plus de `glob`). Reste au back `"minimatch@>=11.0.6 <11.0.10": "^11.0.11"` (avis GHSA-3924-r96c-gp9w, faible, paru après L279 : `@nestjs/cli` 12.0.15 fige `minimatch` 11.0.9) — à retirer quand `npm view @nestjs/cli dependencies.minimatch` donne ≥ 11.0.10 (`docs/technos/2026-12-L280.md`).
- Docker multi-stage (`node:22-alpine` → `nginx:alpine`), Node 22 LTS partout (`.nvmrc` 22.23.5, `engines.node >=22.12.0`, CI `node-version-file: .nvmrc`), images sur GHCR, k3s dark-blue via ArgoCD

## Nouveautés (cadence news, L23)

Chaque lot `--visible` a une entrée dans `docs/nouveautes/` (`cadence news new <lot>`, texte pour
le visiteur, guillemets « … » avec U+202F, au moins une capture ; téléphone à 390 px,
jamais plus de 6:1). Puis `cd frontend && npm run news` régénère `frontend/public/nouveautes-data/`
(JSON + captures + `tailles.json`, sans l'`index.html` de cadence), **versionné** : la CI construit
l'image sans cadence. La page `/nouveautes` lit ce JSON (ordre de cadence : la plus récente en haut) ;
pastille des nouveautés non vues (localStorage `wh40k.news.seen-v1`) et lien permanent
`/nouveautes#<slug>`. `nouveautes-data.spec.ts` échoue si le JSON n'est plus à jour.

Tests de composants : `src/testing/angular-testbed.ts` (TestBed JIT sous Vitest/jsdom, `styleUrl`
résolues à vide, `<dialog>` simulé). Les requêtes-signaux `viewChild()` n'y marchent pas (transformation
AOT absente) : `@ViewChild` dans les composants testés ainsi.

## Plan de travail (L30)

La page `/plan` montre ce qui est en cours, prévu et livré ces 30 derniers jours, depuis
`frontend/public/plan-data/plan.json`, **versionné** (le build Docker n'a pas `docs/`) et généré
par `cd frontend && npm run plan` (`scripts/plan-data.mjs`) depuis `.cadence/raf.yaml` et le
journal compilé `public/nouveautes-data/nouveautes.json` (même entrée que le lien « Voir la
nouveauté » : `npm run news` AVANT `npm run plan`). **Après toute commande `raf` qui touche un lot `visible`** (start, done, drop,
add, sous-tâche…) ou toute nouvelle entrée Nouveautés : `npm run plan`, puis commiter `plan.json`
dans le même commit. Sinon `scripts/plan-data.test.mjs` et le workflow « Contrôles frontend »
(`.github/workflows/frontend-checks.yml`, à chaque push, séparé de `build.yml` que lit `deploy.sh`)
passent au rouge — et `cadence deliver` attend tous les runs du sha.

Un lot visible clos (`done`) sans entrée rédigée dans `nouveautes.json` fait échouer `npm run plan` et `--check` (L305) : rien
n'est écrit, `/plan` garde l'état d'avant, et cadence annule la clôture. Écrire la Nouveauté puis `npm run news` AVANT de clore
le lot (seule exception, ancienne : L43) ; le brouillon de `cadence news new` laissé tel quel, ou vidé, ne compte pas (L306).

Liste d'autorisation : id, titre public, état, dates, avancement `{ done, total }` (sous-tâches
abandonnées exclues) — jamais les notes, verdicts UX, raisons, titres bruts ni titres de
sous-tâches. Titre public = champ `public:` du lot (texte pour le visiteur, ≤ 80 caractères,
ni chemin, ni fichier, ni identifiant de lot, ni vocabulaire de sécurité ; vérifié à la
génération), sinon titre de sa Nouveauté, sinon le lot est masqué (`node scripts/plan-data.mjs
--hidden` les liste). Les revues UX exigent un `public:`. `npm run build` se termine par
`plan-data.mjs --leaks dist/frontend/browser` (code 1 si un texte privé du plan est dans
l'application construite ; sauté dans le build Docker, sans `docs/`).

## Liens du site (L39)

Audit outillé de TOUS les liens (rapport du 2026-10-02 : `docs/liens/audit-2026-10-02.md`), dans
`frontend/scripts/` autour de `liens-lib.mjs` :

- `npm run liens` (statique, sans réseau) : inventaire (gabarits, code, données d'amorçage, carte
  galactique) et vérification des liens internes — route servie par `app.routes.ts` (sinon le
  `**` montre la page « Page introuvable » depuis L236/t4, `features/page-introuvable/`), identifiant présent dans `backend/seed`, ancre posée par
  la page cible, **pas d'ancre nue** `href="#x"`, avec ou sans `(click)` (avec `<base href="/">` elle mène à
  l'accueil au clic du milieu, au Ctrl+clic et à « copier l'adresse » : utiliser l'attribut `sectionAnchor`
  de `shared/section-anchor.directive.ts` pour une section de la page courante — l'audit le vérifie sur
  la page même —, ou `[routerLink]="[]" [fragment]`), fichier présent (casse comprise), fiche
  technique de chaque unité. Code 1 s'il y a un lien cassé.
- **Garde en CI** : `scripts/liens.test.mjs` (Vitest, donc `npm test` et la porte de `cadence.yaml` ; plus à chaque push depuis L296).
  Ce qu'elle vérifie, sans réseau : chaque lien interne écrit dans le code (gabarits, `route:`,
  `routerLink: [...]`, `router.navigate([...])`, identifiants littéraux compris), les liens du HTML
  des Nouveautés (`nouveautes.json` construit), les zones de la carte (chemins lus dans
  `linkToPath`), les fiches techniques. **Tout lien construit sur un segment calculé** (`['/units',
  h.unitId]`, `` `/lore/x/${id}` ``) doit être déclaré : dans `DATA_LINKS` (`templates` : le
  champ de données qu'il lit, dont chaque valeur est vérifiée contre la collection cible), dans
  `SELF_LINKS` (identifiant d'une fiche de la collection même) ou, si la route entière est une
  variable, dans `COVERED` avec ce qui la vérifie ; sinon, ou si la déclaration vise une autre route
  ou ne correspond plus à aucun lien, le test échoue. Les identifiants sont vérifiés contre
  `backend/seed`, pas contre le volume de prod. Le fil d'Ariane ne lie que les préfixes qui sont des
  pages (`breadcrumb.utils.ts`, testé à part). **Pas vérifié en CI** : les liens externes (à la
  demande seulement, ci-dessous) et les images du wiki.
- `npm run liens:crawl` (backend :3001 + `npm run dev:frontend` :4201 lancés) : parcours de
  l'application en marche depuis `/` et toutes les adresses de l'inventaire — redirections `**`,
  API en erreur, pages restées en chargement, images en échec (y compris une « image » servie en
  HTML par le repli), erreurs console, ancres ; mesure de densité par gabarit (1440×900, 390×844).
  Aucune requête externe (coupées), `/api/wiki-image` bouchonné.
- `npm run liens:externes [-- --wiki http://localhost:3001]` : **à la demande seulement, jamais
  en CI** — 2 requêtes simultanées, 1,5 s par hôte, une reprise ; pages Fandom via l'API MediaWiki,
  vidéos YouTube via oEmbed ; 403/429 de Cloudflare = « invérifiable », pas « mort ».
  Rapports de `liens:externes` et `liens:crawl` dans `tmp/` à la racine du dépôt (ignoré, dossier créé au
  besoin, worktree compris — L252, `sortieParDefaut` / `ecrireRapport` de `liens-lib.mjs`). Une URL des
  données est une URL seule : son libellé va dans un champ voisin (`sourceFactionLibelle`), garde
  `backend/src/modules/units/units-urls-l252.spec.ts`.

- **Médias morts (L293)** : `node scripts/medias-morts.mjs [--videos] [--images]` dit chaque vidéo supprimée ou privée et chaque
  requête d'image sans image (code 1) ; panne ou refus de débit = « non vérifié » (code 2 au-delà d'un dixième). Joué le lundi par `medias-morts.yml`, hors de la porte.

Les corrections de **contenu** (`backend/seed/*.json`) atteignent la prod avec l'image (L74, voir
« Mise à jour contenu en prod ») ; les pages tolèrent quand même les identifiants absents. Vidéos et
chaînes aussi depuis L76 : seuls les ajouts et retraits de l'utilisateur restent sur le volume.

## Étape spec et acceptation (L106)

`cadence.yaml` : `orchestrate.spec: { dir: docs/specs }` et `orchestrate.accept` (lanceur `frontend/vitest.acceptation.config.ts`, fichiers donnés par `CADENCE_ACCEPTATION`). `frontend/vitest.config.ts` (suite et CI) exclut les fichiers des `docs/specs/*/acceptation-<lot>.json` à `vert: false` via `frontend/scripts/acceptation-runner.mjs` (testé : `acceptation-runner.test.mjs`). Nommer les tests d'acceptation `*.acceptation.spec.ts` sous `frontend/src/`.

**Porte de la vague (L203)** : `porte.test` = suite backend (`npm test`), suite frontend
(`npx vitest run --exclude '**/*.e2e.spec.ts'` : les e2e Chromium n'y sont pas), puis les e2e, dernière partie depuis L292, en parts parallèles depuis L299 (`scripts/e2e-parallele.mjs`, trois au plus, 7 à 8 min ; un fichier à la fois dépassait les 30 min de cadence ; une part tuée ou sans résultat est rouge), sur le `dist` que `porte.build` vient de construire (là comme dans la CI à la main, `npm run test:e2e` ne lance que les acceptations de navigateur,
`espacement-texte.e2e.spec.ts` (L61), `search-hint.e2e.spec.ts` et ses `search-hint-balayage-*.e2e.spec.ts` (L46, depuis L219 r2 ; L260), `texte-200-l250.e2e.spec.ts` (L250), `morceau-absent.e2e.spec.ts` (L52), `densite-pilotes-l40.e2e.spec.ts` (L40) et `plan.e2e.spec.ts` (L67) — la liste complète est `E2E_FICHIERS` de `vitest.e2e.config.ts` —, pas `topbar`, à lancer à la main après un changement de la barre) ; `porte.build` = contrôle du plan, `cadence analyse --contre "$(git rev-parse origin/main)"` (L297 ; le sha, pas le nom : par le nom, cadence refuse dès que main a des commits non poussés, L298, garde `porte-analyse-l298.test.mjs`), `nest build` puis
`npm run build` du frontend. **Pendant un run (L292, D-130)**, `run.fastGate` remplace `porte.test` : `scripts/porte-rapide.mjs` joue les tests touchés par le lot, backend et frontend (imports par `vitest related`, tests qui citent un fichier touché, tests qui parcourent un dossier, tous ceux de `frontend/scripts`, et l'e2e que le lot modifie lui-même) ; `--liste` dit la sélection. La suite entière et tous les e2e se jouent à la porte de livraison (`cadence verify --gate`) ; un fichier de `full` ou `cadence.yaml` touché, un fichier supprimé ou déplacé la font jouer dès le run. Un e2e que casse le CODE d'un lot ne se voit donc qu'à la livraison : jouer à la main ceux de l'écran modifié. Mesures : `docs/mesures/porte.md`. **L296 (D-135) : la CI ne rejoue plus la porte** — « Contrôles frontend » (`frontend-checks.yml`), à chaque push, ne joue que `plan-data.mjs --check`, le build et nginx ; Vitest, e2e en parties et analyse sont dans `controles-complets.yml`, à la main (`gh workflow run controles-complets.yml [--ref <branche>] [-f contre=<sha>]`). Ne rien retirer de la porte sans le remettre dans `frontend-checks.yml` ; un commit poussé hors d'un run et une demande de fusion ne sont plus testés tout seuls : lancer ce workflow à la main. `porte.build` commence par le contrôle du plan. L256 : dans ce workflow à la main, les e2e sont partagés entre des jobs parallèles (`E2E_PARTIE=k/n`, partage par durées de `frontend/scripts/e2e-durees.json`, `scripts/e2e-parties.mjs`) ; un nouveau fichier e2e prend sa durée mesurée dans cette table (`cd frontend/src && node ../scripts/e2e-parallele.mjs --durees` ; garde `e2e-parties.test.mjs`), et `ci-frontend-checks.test.mjs` refuse un délai d'étape sous ×1,5 la partie la plus longue. L260 (cible ≤ 7 min par job) : table remesurée au repos (durées LOCALES, 869 s le 07-12), `budget` de la table (`cibleSecondes` 420, `facteurCi` 1,6, `surcoutJobSecondes` 120 ; L299 : table à trois parts parallèles, 1288 s, `facteurCi` 1,37, même estimation) ; **six** jobs e2e (`k/6`, ~7 min chacun estimés) ; `ci-frontend-checks.test.mjs` (bloc L260) refuse un job e2e estimé au-delà de 7 min (installation + facteurCi × sa partie) → ajouter une partie, et un fichier seul qui dépasserait → le couper (le balayage de la barre de `search-hint.e2e.spec.ts` est dans `search-hint-balayage.ts`, un fichier `search-hint-balayage-<config>.e2e.spec.ts` par configuration). Le job `tests` joue `npx vitest run --exclude '**/*.e2e.spec.ts'` (les tests navigateur ne tournent que dans les jobs e2e). Les acceptations rouges restent hors de la porte (exclues par `vitest.config.ts`,
lancées seules par `accept:`). `orchestrate.precheck: true` (Sonnet), plus `local` (cadence L328). Toute
commande déclarée se vérifie verte sur main avant d'être écrite.
**Analyse statique en CI (L289)** : le job `analyse` de `controles-complets.yml` (à la main depuis L296 ; avant l'envoi, `porte.build` joue `cadence analyse --contre "$(git rev-parse origin/main)"`, L297 et L298, donc `cadence verify --gate` aussi) joue `cadence analyse --contre <départ>` (entrée `contre` ; vide : parent si le commit jugé est déjà sur main, sinon `origin/main` ; introuvable, égale au commit jugé ou postérieure : rouge) (5 outils de `analyse:`, dont `tsc-frontend-tests`), `@sylad/cadence` à la version exacte `CADENCE_VERSION` du workflow ; garde : bloc L289 de `ci-frontend-checks.test.mjs`. Un outil ajouté sous `analyse:` dans un nouveau `dir` exige son `npm ci` dans ce job (R4).
Les configs `vitest.e2e.config.ts` et `vitest.acceptation.config.ts` retirent `DISPLAY` / `WAYLAND_DISPLAY` (`scripts/navigateur-sans-ecran.mjs`, L134) : avec l'écran WSLg, Chromium sans fenêtre ne peignait plus rien (clics jamais « stables », porte hors délai).
Une acceptation qui importe `playwright-core` (navigateur réel, `dist` requis) tourne par `npm run test:e2e` (`vitest.e2e.config.ts`, 30 s par cas, après `npm run build`, Chromium installé) : `vitest.config.ts` l'exclut quel que soit `vert`.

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
