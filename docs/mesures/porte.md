# Durée de la porte (L292, D-130)

Point de départ, relevé du lead du 08 au 30-12 : 25 portes pour 13 lots, médiane **24,7 min**, 10,2 h en tout.

## Chaque étape, mesurée seule

Le 30-12 de 18 h 50 à 18 h 56, Big-Blue (32 cœurs, partagée), node 22.23.5, trois tirages, étapes l'une après l'autre.
Charge relevée au début de chaque étape : 7 à 24 au premier tirage, 32 à 38 aux deux suivants (machine occupée par ailleurs).

| Étape | Commande | Tirages (s) | Médiane |
|---|---|---|---|
| Plan publié | `node scripts/plan-data.mjs --check` | 0,1 · 0,2 · 0,2 | 0,2 s |
| Analyse | `cadence analyse --contre origin/main` (depuis L298 : `--contre "$(git rev-parse origin/main)"`, mêmes outils) | 9,5 · 15,2 · 14,0 | 14,0 s |
| Build backend | `npm run build` | 2,6 · 2,6 · 3,0 | 2,6 s |
| Build frontend | `npm run build` | 7,6 · 8,1 · 8,4 | 8,1 s |
| Tests backend | `npm test` (34 fichiers, 259 tests) | 1,4 · 2,1 · 2,1 | 2,1 s |
| Tests frontend | `npx vitest run --exclude '**/*.e2e.spec.ts'` (225 fichiers, 1894 tests) | 42,1 · 48,8 · 44,8 | 44,8 s |
| e2e | `npx vitest run -c ../vitest.e2e.config.ts` depuis `frontend/src` (mêmes fichiers que `npm run test:e2e`) | non remesuré ce jour | ~15 min |

Les e2e entiers n'ont **pas** été rejoués pour cette page (un seul passage dépasse le temps de mesure du lot). Relevés antérieurs :
880 s de bout en bout au repos le 07-12 (`frontend/scripts/e2e-durees.json`), 778 s à la porte le 03-12 ; avant, ~8 min 40 s pour
18 fichiers et ~12 min pour 37. À eux seuls ils font plus de neuf dixièmes de la porte.

## Avant et après, pour un run

| | Étapes | Total |
|---|---|---|
| Avant | plan, analyse, builds, tests, e2e | ~16 min au repos (somme) ; 24,7 min de médiane relevée |
| Après, lot de cinq fichiers | plan, analyse (deux fois dans un run, L297), builds, porte rapide | **~1 min 10 s** (somme des médianes) |

Porte rapide seule sur cinq fichiers : 33,0 · 36,0 · 31,9 s, médiane **33 s** (charge 22 · 27 · 29, vers 19 h 15). Objectif : 8 min ou moins.
Fichiers : `units.controller.ts`, `unit-detail.component.ts` et `.scss`, `series-constantes.ts`, `CLAUDE.md` ; 4 fichiers de test au
backend (19 tests), 157 au frontend (1398 tests).

Ce que ces chiffres disent, et ne disent pas :

- Le total « après » est une **somme d'étapes mesurées seules**, pas une porte de run chronométrée : à remplacer par la durée
  réelle des prochains runs.
- Le gain vient des **e2e**, pas de la sélection : pour ce lot, la porte rapide joue 157 des 225 fichiers du frontend et prend
  33 s, contre 47 s pour les deux suites Vitest entières (charge un peu plus haute). Toucher un composant de page tire la plupart des tests, `setupTestBed` important toutes les pages.
- Un lot qui modifie un e2e le joue aussi : compter sa durée en plus (`romans-actions-l288` : 21 s ; le plus long : voir la table).
- Un lot qui touche `cadence.yaml`, un fichier de `run.fastGate.full`, ou qui supprime ou déplace un fichier joue la suite
  entière, e2e compris : la durée d'avant.

## Ce que joue chaque porte

| | Pendant un run (`run.fastGate`) | Livraison (`cadence verify --gate`) |
|---|---|---|
| Plan, analyse, builds | oui | oui |
| Tests backend | touchés par le lot | tous |
| Tests frontend | touchés par le lot, plus tous ceux de `frontend/scripts` | tous |
| e2e | ceux que le lot modifie, et les tests qui surveillent les e2e | tous, dernière partie de `porte.test`, sur le `dist` de `porte.build` |

Preuve à relever : ce passage des e2e par la porte est déclaré et gardé (`ci-frontend-checks.test.mjs`), et la commande de rejeu a
joué deux e2e depuis `frontend/src` sur le `dist` construit (8 tests verts). Aucune porte entière n'a encore tourné sous cette forme : noter ici la
durée et le résultat de la première.

`run.fastGate` n'accepte qu'une commande : `scripts/porte-rapide.mjs`, lancée à la racine, couvre **backend et frontend**.
`node scripts/porte-rapide.mjs --liste <fichiers>` dit ce qu'elle jouerait.

Limites :

- La sélection suit les imports (`vitest related`), les tests qui citent le nom d'un fichier touché (ou ce nom sans
  extension, s'ils lisent des fichiers) et ceux qui parcourent un dossier. Un test qui bâtit un chemin autrement lui échappe jusqu'à la livraison.
- Un e2e que casse le code d'un lot sans que l'e2e soit modifié ne se voit qu'à la livraison.
- Un outil partagé par au moins dix e2e (`dist-server.ts`, `page-reglee.ts`…) est dans `full` : le toucher joue tout.
- cadence rejoue d'abord seul un rouge de porte rapide, par `testReplay`, un lanceur déduit ou la partie de même dossier. Lancée
  à la racine et sans `testReplay`, celle-ci n'a ni le premier ni le troisième ; que le deuxième marche ici n'est pas vérifié.

## L298 (31-12) — porte bloquée avant le build

- Cause : `cadence analyse --contre origin/main` refusée (1) avec 23 commits non poussés, donc `porte.build` arrêtée avant le build.
- `porte.build` corrigée, jouée en entier dans le worktree du lot : code 0. `cadence verify --gate` n'y a pas été jouée.
- Les trois e2e rouges de la même porte (`galerie-filtres-l49`, `unit-detail-datasheet-e2e-l120`, `videos-ouvrir-l47`) :
  après un build, 3 fichiers et 65 tests verts ; `dist` mis de côté, les 3 échouent sur « application non construite ».
  Cause : `dist` absent, pas un défaut d'écran ; rien n'y a été changé.
- Joués pendant le lot : `porte-analyse-l298`, `sans-git-herite`, `ci-frontend-checks`, `porte-rapide` et ces trois e2e. La suite
  entière reste à la porte de livraison.
- Relecture unique par un agent neuf (demande et diff, sans résumé) : un défaut, les tests écrivaient dans le dépôt désigné par un
  `GIT_DIR` hérité ; `sans-git-herite.test.mjs`, rouge avant, vert après.
