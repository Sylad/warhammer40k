# Liens du site

Détail des règles résumées dans [CLAUDE.md](../../CLAUDE.md). À lire avant d'ajouter un lien ou une route. « Mise à jour contenu en prod », cité plus bas, est dans [contenu.md](contenu.md#données-seed).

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
