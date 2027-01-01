# Architecture, modules et stack

Détail des règles résumées dans [CLAUDE.md](../../CLAUDE.md). Le backend et ses endpoints, les versions, les overrides npm.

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

## Stack précise

- Angular 22.3 (zone.js, sans zoneless ; L231 puis L280 : 20 → 21 → 22 par `ng update`, composants en `ChangeDetectionStrategy.Eager` posé par la migration de la 22 pour garder la détection d'avant, `provideHttpClient(withXhr(), …)` idem), TypeScript 6.0 au front (5.9 au back : les `tsconfig` sont des configurations d'outils de `cadence analyse`, inchangés hors d'un lot `config: true`), RxJS 7, Signals, SCSS, Cinzel + Inter
- NestJS 11 (CLI `@nestjs/cli` 12, L280 ; `@nestjs/schematics` 11 à la racine avec TypeScript 5.9 — la 12, aussi installée sous la CLI avec son TypeScript 6, exige TypeScript 6 en pair, qui refuse le `baseUrl` du `tsconfig.json`), Anthropic SDK 0.91
- Vitest 4 au front et au back (L264) ; `@angular/build` accepte vitest 4 depuis la 21 (override retiré par L280). jsdom (31 depuis L229 : style calculé vide hors du document, `url(…)` sans guillemets refusée si elle contient une espace) a un `matchMedia` qui répond pour 1024 px : `angular-testbed.ts` le retire (tests de composants au bureau par défaut ; garde `angular-testbed.spec.ts`). Un test qui veut une largeur pose le sien, et vitest 4 refuse `vi.spyOn` sur une propriété absente : `vi.stubGlobal('matchMedia', …)` + `vi.unstubAllGlobals()`.
- Overrides de sécurité : ceux de L279 (`glob`, `minimatch`, `tar`) sont retirés par L280 (la CLI Angular 22 ne dépend plus de `pacote` ni de `tar`, `@nestjs/cli` 12 plus de `glob`). Reste au back `"minimatch@>=11.0.0 <11.0.25": "^11.0.25"` (trois avis modérés, un faible ; `@nestjs/cli` 12.1.0 fige `minimatch` 11.0.10) — à retirer quand `npm view @nestjs/cli dependencies.minimatch` donne ≥ 11.0.25 (L229, `docs/technos/2027-01-L229.md`).
- Fin de support (L229) : `@angular/animations` et `@angular/platform-browser-dynamic` retirés, ne pas les remettre (`animate.enter` / `animate.leave` ; `@angular/platform-browser/testing`). `frontend/scripts/dependances.test.mjs` refuse une dépendance directe dépréciée dans un verrou, sauf `eslint` 9 (la 10 : lot à part).
- Docker multi-stage (`node:22-alpine` → `nginx:alpine`), Node 22 LTS partout (`.nvmrc` 22.23.5, `engines.node` = la plage des outils Angular installés, `^22.22.3 || ^24.15.0 || >=26.0.0`, garde `dependances.test.mjs`, CI `node-version-file: .nvmrc`), images sur GHCR, k3s dark-blue via ArgoCD
