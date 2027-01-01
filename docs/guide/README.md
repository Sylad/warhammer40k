# Guide détaillé

[CLAUDE.md](../../CLAUDE.md), lu à chaque session, porte les règles en une ligne. Ces pages en gardent le texte d'origine : mesures,
seuils, gardes, récits et cas particuliers. Une règle nouvelle s'écrit dans `CLAUDE.md`, son récit ici.

## Où est passée chaque section (L300, 2027-01-01)

Sections du `CLAUDE.md` du commit `49b76fdecf` (69 594 octets), déplacées mot pour mot, sous le même titre.

| Section d'origine | Page |
|---|---|
| Architecture | [architecture.md](architecture.md#architecture) |
| Modules backend | [architecture.md](architecture.md#modules-backend) |
| Frontend features (12 pages) | [navigation.md](navigation.md#frontend-features-12-pages) |
| Workflow dev | [livraison.md](livraison.md#workflow-dev) |
| Variables d'env requises (`backend/.env`) | [livraison.md](livraison.md#variables-denv-requises-backendenv) |
| PIN guard + mode démo verrouillé (Cloudflare) | [livraison.md](livraison.md#pin-guard--mode-démo-verrouillé-cloudflare) |
| Conventions code | [conventions.md](conventions.md#conventions-code) |
| Identité visuelle (anti-patterns) | [conventions.md](conventions.md#identité-visuelle-anti-patterns) |
| Pièges connus | [pieges.md](pieges.md#pièges-connus) |
| Densité des pages (L40) | [conventions.md](conventions.md#densité-des-pages-l40) |
| Galerie, édition derrière le PIN (L144) | [galerie-videos-romans.md](galerie-videos-romans.md#galerie-édition-derrière-le-pin-l144) |
| Galerie au bureau : Filtres et aside collants empilés (L108) | [galerie-videos-romans.md](galerie-videos-romans.md#galerie-au-bureau--filtres-et-aside-collants-empilés-l108) |
| Galerie, contenu d'abord (L148) | [galerie-videos-romans.md](galerie-videos-romans.md#galerie-contenu-dabord-l148) |
| Filtres de la Galerie et des Vidéos : pas de saut (L239) | [galerie-videos-romans.md](galerie-videos-romans.md#filtres-de-la-galerie-et-des-vidéos--pas-de-saut-l239) |
| Vidéos : barre au-dessus des résultats (L140) | [galerie-videos-romans.md](galerie-videos-romans.md#vidéos--barre-au-dessus-des-résultats-l140) |
| Romans : actions rapides sans bond (L288) | [galerie-videos-romans.md](galerie-videos-romans.md#romans--actions-rapides-sans-bond-l288) |
| Jeux vidéo (L35) | [contenu.md](contenu.md#jeux-vidéo-l35) |
| Veille du contenu (L44) | [contenu.md](contenu.md#veille-du-contenu-l44) |
| Données seed | [contenu.md](contenu.md#données-seed) |
| Préférence éditoriale : LORE > règles | [contenu.md](contenu.md#préférence-éditoriale--lore--règles) |
| Imagerie unit-detail : datasheet locale prioritaire | [images-unites.md](images-unites.md#imagerie-unit-detail--datasheet-locale-prioritaire) |
| Imagerie galerie : image-meta.json + import workflow | [galerie-videos-romans.md](galerie-videos-romans.md#imagerie-galerie--image-metajson--import-workflow) |
| Sources de lore textuel (par ordre de préférence) | [contenu.md](contenu.md#sources-de-lore-textuel-par-ordre-de-préférence) |
| État verrouillé (ne pas relancer proactivement) | [contenu.md](contenu.md#état-verrouillé-ne-pas-relancer-proactivement) |
| Specs et mockups (où chercher) | [contenu.md](contenu.md#specs-et-mockups-où-chercher) |
| Stack précise | [architecture.md](architecture.md#stack-précise) |
| Nouveautés (cadence news, L23) | [nouveautes-plan.md](nouveautes-plan.md#nouveautés-cadence-news-l23) |
| Plan de travail (L30) | [nouveautes-plan.md](nouveautes-plan.md#plan-de-travail-l30) |
| Liens du site (L39) | [liens.md](liens.md#liens-du-site-l39) |
| Étape spec et acceptation (L106) | [porte.md](porte.md#étape-spec-et-acceptation-l106) |
| Plan, sessions et revue UX (cadence) | [CLAUDE.md](../../CLAUDE.md#plan-sessions-et-revue-ux-cadence) |

Contrôle, à la racine du dépôt : chaque ligne d'origine qui ne se retrouve à l'identique ni dans ces pages ni dans `CLAUDE.md` est
imprimée. Au commit de L300, seule sort la ligne d'introduction, réécrite en tête de `CLAUDE.md` ; une page corrigée depuis en
fait sortir d'autres.

```bash
git show 49b76fdecf:CLAUDE.md | grep . | grep -vxFf <(cat CLAUDE.md docs/guide/*.md | grep .)
```

Ce contrôle est une preuve du déplacement, pas une garde : un test mot pour mot rougirait à chaque correction légitime d'une page.
`frontend/scripts/guide.test.mjs` garde la taille, les liens, les commandes citées et la présence de chaque page.
