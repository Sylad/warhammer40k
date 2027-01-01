# Nouveautés, tests de composants et plan de travail

Détail des règles résumées dans [CLAUDE.md](../../CLAUDE.md). À lire avant d'écrire une Nouveauté, de toucher à `/plan` ou d'écrire un test de composant.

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
