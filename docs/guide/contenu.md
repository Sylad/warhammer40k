# Contenu : seed, veille, jeux vidéo, lore

Détail des règles résumées dans [CLAUDE.md](../../CLAUDE.md). À lire avant de toucher à `backend/seed/`, à `jeux.json`, à `veille.json` ou au volume de prod. Les imports d'images sont dans [galerie-videos-romans.md](galerie-videos-romans.md).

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

## Sources de lore textuel (par ordre de préférence)

1. **Omnis Bibliotheca** (https://omnis-bibliotheca.com) — wiki MediaWiki **français**, scrapable, pas besoin de traduire. Préféré pour les fiches FR.
2. **Lexicanum** (https://wh40k.lexicanum.com) — wiki MediaWiki anglais exhaustif. Pas de Cloudflare. Couvre les personnages secondaires que Fandom rate (Makari, Colm Corbec). Voir `lexicanum_scraping_recipe.md` (mémoire user).
3. **Fluff Bible PDF** — `fluff/1400214179388.pdf` à la racine du dépôt local (non versionné, 822 KB, ~80 pages canoniques). Lecture via `pdftotext "$f" -`.
4. **2d4chan wiki** (https://2d4chan.org) — détails colorés et anecdotes.
5. **Wiki Fandom** — bloqué Cloudflare côté serveur pour le texte. Utilisable côté images via notre proxy `/api/wiki-image`. Référence visuelle UX uniquement.

Relevé du 2027-01-01 (L300) : 2d4chan.org ne répond pas (délai dépassé) ; Lexicanum répond 403 à `curl`, Omnis Bibliotheca 406.

## État verrouillé (ne pas relancer proactivement)

- **Galaxy map** : 65 markers calibrés + 5 Segmenta polygons Bézier livrés 2026-05-08. Chantier clos.
- **Sectors** : NON-go, abandonnés. Ne pas reproposer.
- **20/20 Primarques** avec `loreLong` complet, page détail refondue.

## Specs et mockups (où chercher)

- **Specs textuelles** : `~/projects/developpeur/UX/warhammer - *.md` / `.txt`
- **Mockups PNG haute résolution** : `~/projects/developpeur/UX/warhammer *.png` (souvent > 2000×2000 → resize avec `convert <src> -resize 1400x1400\> /tmp/...png` avant Read)
- **HTML interactifs** (référence CSS la plus précise) : `warhammer - Video.html`, `warhammer - maquette_*.html`
- **Tracker cross-session** : `WARHAMMER_PROGRESS.md` — état canonique, phases, décisions UX figées. **Toujours lire en début de session UX warhammer.**
