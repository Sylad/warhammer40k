# Polices du site (L278, D-53)

Servies par le site depuis `/polices/` (copiées telles quelles de `public/`), déclarées dans
`src/styles/_polices.scss` ; plus aucune requête vers Google Fonts. Fichiers de Google Fonts, inchangés
(Cinzel v26 et Inter v20, polices variables : un fichier par sous-ensemble couvre toutes les graisses déclarées),
récupérés le 2026-12-02 depuis
`fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&family=Inter:wght@300;400;500&display=swap`
(les fichiers latins sont ceux qu'utilisaient déjà les tests navigateur depuis L259, même empreinte).

| Fichiers | Police | Licence |
|---|---|---|
| `cinzel-latin.woff2`, `cinzel-latin-ext.woff2` | Cinzel v26 (variable 400–900) | SIL Open Font License 1.1 — Copyright 2020 The Cinzel Project Authors (https://github.com/NDISCOVER/Cinzel) |
| `inter-latin.woff2`, `inter-latin-ext.woff2`, `inter-greek.woff2`, `inter-greek-ext.woff2`, `inter-cyrillic.woff2`, `inter-cyrillic-ext.woff2`, `inter-vietnamese.woff2` | Inter v20 (variable) | SIL Open Font License 1.1 — Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter) |

Texte de la licence : https://openfontlicense.org/open-font-license-official-text/

Le navigateur ne télécharge un sous-ensemble que si la page a un caractère de sa plage (`unicode-range`) : en
pratique `cinzel-latin` (préchargé par `index.html`), `inter-latin`, et `inter-latin-ext` / `inter-greek` sur les
pages qui en ont besoin.

Les icônes Material (`fonts.googleapis.com/icon?family=Material+Icons`) ne sont plus chargées : aucune page ne
s'en servait (ni classe `material-icons`, ni `font-family` qui la nomme ; Angular Material est désinstallé). Les
icônes du site sont des caractères (⚔ ✦ ◈ ✸ …).

Changer de graisses ou de familles : reprendre la feuille de Google Fonts, déposer ses fichiers ici et réécrire
`_polices.scss` (adresses `/polices/<famille>-<sous-ensemble>.woff2`). `npm run build` vérifie le résultat
(`scripts/polices-dist.mjs`).
