# Dev local, livraison, cache HTTP, PIN et démo

Détail des règles résumées dans [CLAUDE.md](../../CLAUDE.md). À lire avant de toucher à `frontend/nginx.conf`, au déploiement, aux variables d'environnement, au PIN ou au mode démo.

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
