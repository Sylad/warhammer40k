# Images des unités

Détail des règles résumées dans [CLAUDE.md](../../CLAUDE.md). À lire avant de toucher à la fiche unité, à `imageLocale` ou à `backend/public/`.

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
