# Revue UX L236 — l'application en production, page par page

- **Cible** : https://warhammer.sladoire.dev, en lecture seule. Rien n'a été soumis, aucun PIN saisi, aucune écriture.
- **Date** : 2026-12-05, entre 11 h et 13 h, sur la version alors en ligne.
- **Navigateur** : Chromium de Playwright (`playwright-core` 1.65.1), sans écran, `deviceScaleFactor` 1, langue `fr-FR`.
- **Tailles** : 1440×900, 390×844, 320×568 et 844×390 (téléphone en paysage).
- **Pages** : 30 adresses, soit les 12 pages, les 13 pages du lore et une fiche de chaque type (faction, unité,
  sous-faction, primarque, équipement, événement, vaisseau, titan, sainte). Se sont ajoutés 11 adresses
  inconnues, 16 pages avec l'API coupée (deux modes), 6 recherches sans résultat, le tiroir, la visionneuse et la palette.
- **Référentiels** : WCAG 2.2 AA, les 10 heuristiques de Nielsen et la skill interface-utilisable (texte ≥ 12 px en rem,
  cibles ≥ 24 px et 44 px visés, contrastes 4,5:1 et 3:1, focus visible, états vides et d'erreur, pas de
  défilement horizontal à 320 px). Les règles du projet servent aussi : D6 de `docs/densite/regles.md` et les titres bornés de L253.

## Méthode (rejouable)

Les scripts sont hors du dépôt, dans le dossier de captures de la session (`audit.mjs`, `etats.mjs`, `caps.mjs`). Ils lisent la prod et n'écrivent rien.

| Mesure | Comment |
|---|---|
| Taille du texte | `getComputedStyle(parent du nœud texte).fontSize` de chaque nœud texte visible. Les glyphes seuls (⚜ ⚔ ▾ →…) sont exclus. |
| Contraste | On prend une capture de page entière avec le texte rendu transparent (`color` et `-webkit-text-fill-color: transparent`, sans `text-shadow`). Chaque pixel du rectangle du texte (`Range.getClientRects`) sert de fond : on y compose la couleur calculée du texte, opacité des ancêtres comprise, et on en tire le rapport WCAG. On retient le **10e centile** (p10, le décile le moins contrasté) et la **médiane**. Seuils : 4,5:1, ou 3:1 pour le grand texte (≥ 24 px, ou ≥ 18,66 px en gras). Sur un fond uni, p10 et médiane sont égales. Sur une image, p10 est pessimiste : ces cas sont marqués « sur image ». |
| Cibles | On mesure le `getBoundingClientRect` des liens, boutons, champs et `[tabindex]`. Une cible de moins de 24 px est en défaut au sens de WCAG 2.5.8 si le cercle de 24 px centré sur elle touche une autre cible (exception d'espacement). |
| Clavier | 45 Tab par page, à 1440 et 390. À chaque arrêt : contour, ombre, bordure et fond comparés à l'état de repos, `:focus-visible`, élément en vue, et `elementFromPoint` au centre pour voir si autre chose le couvre. |
| Débordement | `documentElement.scrollWidth − clientWidth`, puis recherche des éléments qui dépassent à droite. |
| Titres, noms | Niveaux de `h1` à `h6` visibles, `img` sans `alt`, contrôles sans nom accessible, `document.title`, `lang`. |
| Erreurs | Console `error`, réponses ≥ 400 et requêtes en échec, pour les 120 chargements. |

## Synthèse

| # | Gravité | Constat | Critère | Pages |
|---|---|---|---|---|
| C1 | **Majeur** | Carte galactique au téléphone : 57 des 69 marqueurs se chevauchent et les étiquettes de 10 px sont illisibles | 2.5.8, 1.4.3, skill (12 px), Nielsen 6 | `/lore/galaxy` |
| C2 | **Majeur** | Texte sous 12 px sur les 30 pages (≈ 1 800 éléments à 1440 px, jusqu'à 9 px) | skill interface-utilisable | toutes |
| C3 | **Majeur** | Défilement horizontal à 320 px : titre « Vaisseaux légendaires » (+22 px) et colonne de la fiche d'événement (+35 px) | 1.4.10 Redistribution, L253 | `/lore/ships`, `/lore/timeline/:id` |
| C4 | Moyen | Une adresse inconnue renvoie en silence vers `/factions`, sans page 404 | Nielsen 1 et 9 | toute adresse hors routes |
| C5 | Moyen | Texte sous 4,5:1 sur fond uni : noms des Segmenta (2,89 à 3,03:1), descriptions des chaînes (3,40:1), « terminé » (4,24:1) | 1.4.3 | `/lore/galaxy`, `/videos`, `/romans`, fiche faction, accueil (téléphone) |
| C6 | Moyen | Cibles en défaut au sens de WCAG : liens « Sources » empilés (20 px de haut), « Voir lore → » (12 px de haut) à 320 px. Beaucoup d'autres cibles font moins de 24 px (fil d'Ariane 15 px, liens de retour 14 à 17 px…) | 2.5.8, skill (≥ 24) | `/lore/timeline/:id`, `/lore/galaxy`, 29 pages pour le fil d'Ariane |
| C7 | Moyen | Équipement : l'état vide n'est pas annoncé et n'offre aucun moyen d'effacer, contrairement aux autres listes | 4.1.3, Nielsen 3 et 4 | `/lore/equipment` |
| C8 | Mineur | Niveaux de titre sautés (h1 → h3) | 1.3.1 (bonne pratique), D6 | `/romans`, `/videos`, `/gallery`, `/lore/galaxy`, `/lore/equipment` |
| C9 | Mineur | Focus du champ de recherche des Romans : bordure de 1 px à environ 3:1, plus faible que l'anneau de 2 px du reste du site | 2.4.7 (atteint), Nielsen 4 | `/romans` |
| C10 | Mineur | Paysage 844×390 : filtres collants et barre couvrent 230 px sur 390 (59 %) | Nielsen 8, skill | `/lore/equipment` |
| C11 | Mineur | Incohérences : erreur de l'Empereur sans h1, « Retour au codex » au lieu de « Retour aux archives lore », bouton « Retour Lore Hub » | Nielsen 4, 2.4.6 | `/lore/emperor`, `/lore/ships`, `/lore/chaos-gods` |

Aucun constat bloquant : toutes les pages se lisent et se parcourent au clavier, sur les quatre tailles.

## Ce qui est conforme (mesuré)

- **Lien d'évitement** : « Aller au contenu » est le premier arrêt de Tab sur les 30 pages, à 1440 et à 390 px.
- **Focus visible** : sur 2 700 arrêts de Tab (30 pages × 2 tailles × 45), chaque élément focalisé a un indicateur.
  Sur les cartes (Vidéos, Primarques, Dieux du Chaos, Concepts), l'anneau doré de 2 px est porté par la carte
  (`:focus-within`), vérifié sur capture. Aucun élément focalisé n'est caché par la barre collante, y compris en paysage
  (2.4.11 : 70 Tab sur `/lore/equipment` et sur une fiche faction à 844×390, aucun centre couvert).
- **Tiroir** à 390×844, 844×390 et 320×568 : le bouton Menu est atteint en 4 Tab. Entrée ouvre le tiroir, le focus va à
  « ✕ Fermer » et Tab boucle sur les 11 éléments du tiroir. Échap le ferme et rend le focus au bouton Menu. En paysage,
  le tiroir défile (585 px de contenu pour 390 px) jusqu'à « À propos ».
- **Visionneuse de la galerie** : à l'ouverture au clavier, le focus va à « Fermer » (cible de 40×40). Échap ferme et
  rend le focus à la carte d'origine. En paysage, la fenêtre défile (489 px pour 390 px) et chaque contrôle atteint au
  Tab défile jusqu'à être en vue.
- **Palette Ctrl K** : « horus » donne 4 résultats typés. Une recherche sans réponse affiche « Aucun résultat pour
  « … » », et la palette tient dans la fenêtre à 390 px comme en paysage.
- **Fiches inconnues** (10 types) : le h1 dit « Faction introuvable », « Unité introuvable »… Le titre de l'onglet suit,
  le message est en `role=alert` et un lien ramène à la liste.
- **API en panne** (requêtes coupées, puis 500, sur 16 pages) : chaque page dit ce qui manque, en `role=alert`, avec
  « Réessayer ». Exception : C11.
- **Recherches sans résultat** : Romans, Vidéos, Galerie et Factions ont un message en `role=status` et un bouton
  « Effacer les filtres » ou « Réinitialiser ». Exception : C7.
- **Structure** : un seul h1 par page. Chaque titre d'onglet est unique (« <page> — Warhammer 40 000 »), `lang="fr"`.
  Aucune `img` sans `alt`, aucun contrôle sans nom accessible.
- **Débordement** : aucun à 1440, 390 et 844×390. À 320 px, seulement les deux cas de C3.
- **Erreurs** : aucune erreur console, aucune réponse 4xx ou 5xx, aucune requête en échec sur les 120 chargements.

## Constats détaillés

### C1 — Carte galactique au téléphone (Majeur)

- **Où** : `/lore/galaxy`, `.leaflet-container`, marqueurs `.leaflet-marker-icon`, étiquettes `.lf-zone-label`.
- **Mesure à 390×844** :
  - Le conteneur fait 358×633 px, mais l'image de la carte n'y occupe que 331×203 px, ce qui laisse environ 430 px vides sous la carte.
  - Les 69 marqueurs sont focalisables. **57** d'entre eux ont leur centre à moins de 24 px du centre d'un autre (110 paires). Les marqueurs font de 31 à 58 px et se recouvrent, si bien que la part cliquable d'un marqueur couvert tombe sous 24 px.
  - À 1440×900 : 23 marqueurs, 22 paires.
- **Étiquettes** : 10 px, blanc sur la carte, p10 de 2,33:1 et médiane de 2,84:1 (« HOLY TERRA »). Au téléphone, elles se
  superposent en un bloc illisible (capture).
- **Consigne** : « Survolez les pastilles colorées, cliquez pour explorer le lore. » Le survol n'existe pas au toucher (Nielsen 6 et 2).
- **Captures** : [carte à 390 px](captures-L236/carte-galaxie-390.webp), [carte à 1440 px](captures-L236/carte-galaxie-1440.webp).

### C2 — Texte sous 12 px, sur tout le site (Majeur)

- **Mesure** : à 1440 px, environ 1 800 éléments de texte visibles font moins de 12 px, sur les 30 pages. Les tailles
  vont de 9 px (`.status` « Retourné », `.allegiance` « Loyaliste / Traître / Perdu » des Primarques, `.donut-sub` des
  Romans, `.sf-type` de la fiche faction) à 11,5 px. Les pages les plus touchées sont `/lore/equipment` (265),
  `/lore/primarchs` (204), `/lore/civilians` (177), `/lore/timeline` (169) et `/lore/concepts` (161).
- **Motifs récurrents** (nombre de pages) :
  - `nav.anchor-nav a` 11 px (6) ;
  - `.info-row strong` 11 px (6) ;
  - `.hero-content .badge` 11 px (6) ;
  - `.counter span` 10 px (5) ;
  - les filtres en puces `.filter` 11 px (5) ;
  - `.card-class`, `.size-badge`, `.side-title`, les `.eyebrow` et `sup` de « 41e » (10 px) ;
  - les badges `.ub` de la fiche unité (10 px) ;
  - les étiquettes de champ `label.t-label`, `#lettres-label` et `.search-label` (10 px) ;
  - les CTA en capitales `.cta`, `.back-btn` (11 px).
- **Source** : ce sont toutes des tailles en rem, donc la règle L253 est respectée, mais en dessous de 0,75rem. On compte
  dans `frontend/src` 99 × `0.6875rem` (11 px), 51 × `0.625rem` (10 px), 7 × `0.5625rem` (9 px), 7 × `0.65625rem`,
  13 × `0.71875rem` et 5 × `0.72rem`, répartis dans 42 fichiers.
- **Note** : `/gallery` a aussi des textes à 0 px (`.art-open`, le nom du bouton qui couvre la carte). Ils sont exclus : c'est une technique de masquage.
- **Captures** : [carte de primarque, 9 px](captures-L236/textes-9px-primarque-1440.webp), [Primarques à 1440 px](captures-L236/primarques-1440.webp), [à 390 px](captures-L236/primarques-390.webp).

### C3 — Défilement horizontal à 320 px (Majeur)

- **`/lore/ships`** : `scrollWidth` de 342 pour 320. Le h1 « VAISSEAUX LÉGENDAIRES » (36 px, interlettrage 1,44 px,
  capitales) a une 2e ligne « LÉGENDAIRES » de 59 à 342 px. Il sort de sa carte et de la page, alors que la règle des
  titres bornés (L253, `titres-ajustes.ts`) devrait l'empêcher.
  [Capture](captures-L236/vaisseaux-titre-320.webp).
- **`/lore/timeline/war-in-heaven`** : `scrollWidth` de 355 pour 320. La grille `section.layout` (260 px de large) a une
  colonne `grid-template-columns: 325px`. `.main` et `.panel` vont jusqu'à 355 px, et « warhammer40k.fandom.com → » est
  coupé au bord droit. [Capture](captures-L236/chrono-sources-320.webp).
- À 390 px et plus, aucune des 30 pages ne déborde.

### C4 — Pas de page 404 (Moyen)

- `/page-inconnue` aboutit sur `/factions` (h1 « Factions ✠ ») sans aucun message (`{ path: '**', redirectTo: 'factions' }`
  dans `app.routes.ts`). Le visiteur qui suit un lien périmé croit l'avoir ouvert, et l'adresse affichée a changé.
  Les fiches inconnues sont, elles, bien traitées (voir « Ce qui est conforme »).
- [Capture](captures-L236/adresse-inconnue-390.webp).

### C5 — Contrastes (Moyen)

Sur fond uni, où la mesure est exacte (p10 = médiane) :

| Sélecteur | Page | Texte | Couleur | Taille | Rapport |
|---|---|---|---|---|---|
| `.legend .seg-name` | `/lore/galaxy` | Obscurus | `#7e3d8e` | 12 px | **2,89:1** |
| `.legend .seg-name` | `/lore/galaxy` | Tempestus | `#a3322c` | 12 px | **3,00:1** |
| `.legend .seg-name` | `/lore/galaxy` | Ultima | `#3559a0` | 12 px | **3,03:1** |
| `.legend .seg-name` | `/lore/galaxy` | Pacificus | `#3c7d80` | 12 px | **4,36:1** |
| `span.ch-info > span` | `/videos` | « Lore FR détaillé · … » | `#8d8678` | 12 px | **3,40:1** |
| `.donut-label .donut-sub` | `/romans` | « terminé » | `rgba(232,222,202,.5)` | 9 px | **4,24:1** |
| `.sf-content .sf-type` | `/factions/space-marines` | « Chapitre » | `#c9a24a` | 10 px | 4,28 à 4,66:1 selon la carte |

Sur image, à confirmer à l'œil (la médiane est sous le seuil, ou p10 très bas) :

| Sélecteur | Page (taille) | p10 | Médiane |
|---|---|---|---|
| `.hero-content .eyebrow` « Codex numérique du 41e millénaire » 12 px | `/` (390) | 2,44 | **3,59** |
| `.hero-content p.lede` 16,5 px | `/` (390) | 3,06 | 5,18 |
| `.hero-text .hero-sub` « Adeptus Astartes » 16 px | `/factions/space-marines` (390) | 1,47 | 5,19 |
| `.hero-text .eyebrow` 12 px | `/subfactions/ultramarines` | 1,65 | 6,29 |

Icônes porteuses de sens, avec un seuil de 3:1 (1.4.11) : `.figure-zoom` « ⛶ » des Civils, en `rgba(128,101,43,.55)`, est à
**1,03 à 1,07:1**. C'est la seule marque visuelle qui dit que la carte s'agrandit. `.notable-zoom` du Panthéon est à 2,3:1.

Exclus : les 11 lettres désactivées de « Filtrer par lettre » (Romans, `disabled`, exemptées par 1.4.3) et les sigles
décoratifs (`.god-sigil`, `.org-sigil`, `.related-arrow`).

Captures : [Segmenta](captures-L236/segmenta-contraste-1440.webp), [types de chapitre](captures-L236/faction-sf-type-1440.webp), [accueil à 390 px](captures-L236/accueil-hero-390.webp).

### C6 — Cibles (Moyen)

**En défaut au sens de WCAG 2.5.8** (moins de 24 px, et le cercle de 24 px touche une autre cible) :
- `/lore/timeline/:id`, `article.panel ul.sources-list li > a` : 191×20 et 240×20 px, empilés, aux quatre tailles.
  [Capture](captures-L236/chrono-sources-cibles-1440.webp).
- `/lore/galaxy` à 320 px : `.rift-card.cicatrix a.rift-link` « Voir lore → », 85,8×12 px, touche `.cta-bottom a.cta-link`.

**Sous 24 px**, conformes à WCAG par l'exception d'espacement, mais sous le minimum de la skill :

| Sélecteur | Taille | Où |
|---|---|---|
| `li.bc-item > a.bc-link` (fil d'Ariane) | 15 px de haut | 29 pages |
| `a.back-link` « ← Retour aux archives lore » | 15 à 17 px | 8 pages du lore |
| `a.back-btn` « ← RETOUR AUX FACTIONS / UNITÉS » | 14 px | fiches faction et unité |
| `.bible-hero-links a` « Fiche Primarque → » | 15 px | fiche faction (×7) |
| `.primarch-link a.primarch-go` « Voir fiche → » | 12 px | `/lore/chaos-gods` (×4) |
| `h3 > button.card-toggle` | 21,6 px | `/lore/equipment` (×37) |
| `.card-head a.card-name-link` | 20,7 px | `/lore/primarchs` (×20) |
| `th.credit-nom > a` | 19 px | `/about` (×6) |
| `a.ki-link`, `a.dd-link`, `dd > a` | 17 px | `/subfactions/:id` |

**Sous 44 px (visé)** : par exemple 221 cibles sur 227 sur `/lore/equipment` et 23 sur 36 sur l'accueil (annexe).

### C7 — État vide de l'Équipement (Moyen)

- Avec `/lore/equipment` et la recherche « zzqxwv », la page affiche « Aucune pièce ne correspond aux filtres sélectionnés. »
  dans un `div` sans `role=status` ni `aria-live` : rien n'est annoncé (4.1.3). Il n'y a pas non plus de bouton
  « Effacer les filtres », alors que Romans, Vidéos, Galerie et Factions ont les deux (Nielsen 3 et 4).
- [Capture](captures-L236/equipement-vide-390.webp).

### C8 — Niveaux de titre sautés (Mineur)

Le h1 est suivi directement d'un h3 :
- `/romans` : titres des cartes « Aube de Feu »…, aux quatre tailles ;
- `/videos` : « Chaînes prioritaires » (`.hero-panel`), à 1440 et en paysage ;
- `/gallery` : « Filtres » (`.panel-head`), à 1440 et en paysage ;
- `/lore/galaxy` : « Les 5 Segmenta » (`aside.legend`) ;
- `/lore/equipment` : cartes, aux quatre tailles.

La règle D6 du projet dit : titres sans niveau sauté.

### C9 — Focus faible du champ de recherche des Romans (Mineur)

- Au repos, `.search-bar` a une bordure de 1 px en `rgba(201,162,74,.32)`. Au focus, elle passe à `rgba(240,210,118,.6)` avec une ombre de 3 px
  en `rgba(201,162,74,.12)`. L'`input` lui-même n'a ni `outline` ni ombre.
- Le changement de la bordure calculé sur le fond est d'environ 3:1, sur 1 px. Le reste du site utilise
  `outline: 2px solid #f0d276` décalé de 2 px.
- [Capture](captures-L236/romans-recherche-focus-1440.webp).

### C10 — Paysage : filtres collants de l'Équipement (Mineur)

- À 844×390, après défilement, la barre (0 à 70) et `section.filters` collée (70 à 230) occupent **230 px sur 390**. Il reste
  160 px pour les cartes. Le focus n'est jamais caché (voir « Ce qui est conforme »).
- Les fiches avec `nav.anchor-nav` (faction, primarque) occupent 130 px sur 390.
- [Capture](captures-L236/equipement-filtres-collants-844x390.webp).

### C11 — Incohérences de libellés et d'états (Mineur)

- `/lore/emperor` avec l'API en panne : le `main` ne contient que le lien de retour et l'alerte, **sans h1**. Les autres fiches
  affichent « … indisponible » en h1. [Capture](captures-L236/empereur-erreur-390.webp) ; à comparer à [Factions](captures-L236/factions-erreur-390.webp).
- `/lore/ships` : « ← RETOUR AU CODEX » mène à `/lore`, comme « ← Retour aux archives lore » des autres pages du lore.
- `/lore/chaos-gods` en erreur : bouton « Retour Lore Hub », un libellé en anglais et du jargon interne.

## Propositions de sous-lots (à créer par le lead)

Chaque sous-lot est `--visible` et passe en revue UX à 1440 et 390 px.

1. **L236-a — Carte galactique utilisable au téléphone** (C1). Au téléphone :
   - cadrer la carte sur la largeur sans le vide dessous ;
   - n'afficher les étiquettes qu'au zoom où elles ne se recouvrent pas, à 12 px au moins et à 4,5:1 (fond ou halo) ;
   - écarter ou regrouper les marqueurs pour qu'aucun centre ne soit à moins de 24 px d'un autre ;
   - remplacer « Survolez » par une consigne valable au toucher.

   Garde e2e : à 390 et 1440, 0 paire de marqueurs à moins de 24 px au zoom initial, aucune étiquette visible qui en recouvre une autre.
2. **L236-b — Plancher de 12 px pour le texte** (C2). Remonter les déclarations sous 0,75rem (≈ 180, 42 fichiers) à
   0,75rem au moins, page par page, en commençant par les pages du lore les plus touchées. Garde statique dans l'esprit de
   `tailles-texte-rem-l253.spec.ts` : refuser une `font-size` sous 0,75rem, sauf liste nommée (0 px de masquage).
   Contrôler le budget CSS (`component-styles.spec.ts`), la barre (`topbar.e2e`) et la densité L40.
3. **L236-c — Rien ne déborde à 320 px** (C3). Passer le h1 des Vaisseaux par `titres-ajustes`. Donner à la grille de la
   fiche d'événement une colonne `minmax(0, 1fr)` et casser les adresses (`overflow-wrap: anywhere`). Garde e2e : les 30
   adresses de cette revue à 320 px, `scrollWidth` égal à `clientWidth`.
4. **L236-d — Page « introuvable » pour les adresses inconnues** (C4) : remplacer `**` → `factions` par une page avec un h1
   « Page introuvable », un titre d'onglet, des liens vers l'accueil et les factions, et la même alerte que les fiches
   inconnues. Relire l'audit des liens (`npm run liens`), qui décrit ce repli vers /factions.
5. **L236-e — Contrastes** (C5) : couleurs des Segmenta et de `.ch-info`, `.donut-sub`, `.sf-type` et `.eyebrow` de l'accueil au téléphone
   (voile sous le texte) ; icônes ⛶ à 3:1. Garde : la mesure par pixels de cette revue, en e2e, sur les sélecteurs cités.
6. **L236-f — Cibles d'au moins 24 px** (C6) : marge verticale entre les liens « Sources » ; hauteur de 24 px au moins
   (remplissage vertical) pour le fil d'Ariane, les liens de retour, `.primarch-go`, `.rift-link`, `.card-toggle`,
   `.bible-hero-links a`, les liens de crédits et ceux des fiches de sous-faction. Garde e2e : aucune cible sous 24×24 hors liens en
   ligne dans une phrase.
7. **L236-g — Cohérence des états et des titres** (C7, C8, C11) : état vide de l'Équipement en `role=status` avec
   « Effacer les filtres » ; niveaux de titre (h2 intermédiaires ou h3 → h2) sur les 5 pages ; h1 « … indisponible »
   pour l'Empereur ; libellés de retour unifiés ; « Retour Lore Hub » renommé.
8. **L236-h — Focus et paysage** (C9, C10) : anneau de 2 px de la recherche des Romans, comme le reste du site ; filtres
   de l'Équipement non collants quand la fenêtre fait moins d'environ 500 px de haut.

## Non vérifié

- **Édition** : « Mode édition », « + Importer », « ✦ Catégoriser » (Galerie) et « + Ajouter » (Vidéos) demandent le PIN.
  Ils n'ont pas été ouverts (lecture seule, pas de connexion), et ces écrans n'ont donc pas été vus.
- **Lecteurs d'écran réels** (NVDA, VoiceOver) : non utilisés. Rôles, noms et régions live ont été lus dans le DOM.
- **Texte à 200 %, zoom, espacement de texte, mouvement réduit** : non rejoués ici. Les gardes e2e existantes les couvrent (L61, L250, L253, L270).
- **Autres navigateurs** : Firefox et Safari non testés, Chromium seulement.
- **Texte sur image** : la mesure par pixels (p10 et médiane) est indicative. Les cas « sur image » de C5 sont à confirmer à l'œil.
- **Tabulation** : 45 premiers arrêts par page. Les longues listes (Équipement, Nouveautés) n'ont pas été parcourues jusqu'au bout.
- **Fiches** : une seule fiche de chaque type.
- **Sans contrôle** : le contenu éditorial (exactitude du lore) et les liens externes.

## Annexe — mesures par page

Textes sous 12 px : glyphes seuls exclus. Cibles sous 24 px : avant l'exception d'espacement (voir C6 pour les vrais défauts).
Débordement : `scrollWidth − clientWidth` à 320×568.

| Page | Taille min. (px) | Textes < 12 px (1440) | Cibles < 24 px (1440 / 390) | Cibles < 44 px (1440) | Débord. 320 (px) | Titres sautés |
|---|---|---|---|---|---|---|
| `/` | 10 | 19 | 0 / 0 | 23 / 36 | 0 | — |
| `/factions` | 9,2 | 39 | 1 / 1 | 44 / 70 | 0 | — |
| `/factions/space-marines` | 9 | 67 | 10 / 10 | 65 / 107 | 0 | — |
| `/units/sm-tactique` | 10 | 25 | 2 / 1 | 29 / 54 | 0 | — |
| `/subfactions/ultramarines` | 10 | 21 | 5 / 5 | 25 / 58 | 0 | — |
| `/romans` | 9 | 79 | 1 / 1 | 40 / 60 | 0 | h1→h3 |
| `/videos` | 10 | 50 | 1 / 1 | 25 / 65 | 0 | h1→h3 |
| `/gallery` | 10 | ≈ 18 ¹ | 1 / 1 | 47 / 95 | 0 | h1→h3 |
| `/jeux-video` | 11,2 | 3 | 1 / 1 | 27 / 31 | 0 | — |
| `/lore` | 10 | 23 | 1 / 1 | 12 / 27 | 0 | — |
| `/lore/emperor` | 10 | 7 | 3 / 3 | 21 / 27 | 0 | — |
| `/lore/primarchs` | 9 | 204 | 23 / 23 | 58 / 64 | 0 | — |
| `/lore/primarchs/lion-eljonson` | 10 | 38 | 3 / 3 | 37 / 58 | 0 | — |
| `/lore/chaos-gods` | 10 | 34 | 7 / 7 | 28 / 46 | 0 | — |
| `/lore/civilians` | 10 | 177 | 3 / 3 | 59 / 94 | 0 | — |
| `/lore/concepts` | 9,2 | 161 | 3 / 3 | 35 / 82 | 0 | — |
| `/lore/galaxy` | 10 | 90 | 6 / 6 | 150 / 169 | 0 | h1→h3 |
| `/lore/equipment` | 9,5 | 265 | 59 / 63 | 221 / 227 | 0 | h1→h3 |
| `/lore/equipment/boltgun-astartes` | 11 | 8 | 3 / 3 | 24 / 30 | 0 | — |
| `/lore/timeline` | 9,5 | 169 | 3 / 3 | 88 / 103 | 0 | — |
| `/lore/timeline/war-in-heaven` | 9,5 | 7 | 5 / 4 | 19 / 25 | **35** | — |
| `/lore/ships` | 10 | 30 | 2 / 2 | 48 / 69 | **22** | — |
| `/lore/ships/phalanx` | 11 | 13 | 3 / 3 | 26 / 34 | 0 | — |
| `/lore/titans` | 10 | 20 | 2 / 2 | 37 / 53 | 0 | — |
| `/lore/titans/warhound-titan` | 11 | 9 | 3 / 3 | 24 / 34 | 0 | — |
| `/lore/saints` | 10 | 16 | 2 / 2 | 34 / 48 | 0 | — |
| `/lore/saints/saint-celestine` | 11 | 13 | 3 / 3 | 26 / 35 | 0 | — |
| `/nouveautes` | 11,5 | 145 | 1 / 1 | 152 / 412 | 0 | — |
| `/plan` | 11,5 | 50 | 3 / 2 | 14 / 42 | 0 | — |
| `/about` | 10 | 1 | 9 / 9 | 20 / 36 | 0 | — |

¹ Hors textes à 0 px de `.art-open` (masquage).

Captures complémentaires : [tiroir en paysage](captures-L236/tiroir-844x390.webp), [visionneuse en paysage](captures-L236/visionneuse-844x390.webp).
