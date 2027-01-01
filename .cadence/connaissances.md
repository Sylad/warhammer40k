# Connaissances du projet

- les tests du plan périmé exigent désormais les commits historiques 005f36030a et 2c2c336b2b, absents d’un clone de profondeur 1. (L296, 2026-12-30)
- les tests d’intégration de L299 supposent trois parts même lorsque Node détecte moins de douze cœurs. (VERSION, 2026-12-31)
- les titres wiki `File:…` sont contrôlés même lorsqu’ils se terminent par `.png` ou `.jpg`, contrairement aux fichiers locaux. (VERSION, 2026-12-31)
- la porte distante ne reçoit `origin/main` que si `porte.gate.refs` le déclare dans cadence.yaml. (VERSION, 2026-12-31)
- `npm --prefix frontend run plan -- --hidden` ignore les lots dépourvus de `visible: true`, même lorsqu’ils concernent une interface. (VERSION, 2026-12-31)
- `playedDry` de Cadence permet de tester les clôtures successives en mémoire sans enregistrer le plan. (VERSION, 2026-12-31)
- `playedDry` saute `Plan.save()` et donc `plan.onWrite`. Seule une clôture sur un plan temporaire permet de vérifier son annulation effective. (VERSION, 2026-12-31)
- `motifEchec` de cadence privilégie une ligne commençant par `Error` avant la première ligne non vide de stderr. (L306, 2027-01-01)
- Le second clic désactive une catégorie de la Galerie, contrairement aux puces à choix unique des Vidéos. (L300, 2027-01-01)
- les `node_modules` de la copie de revue pointent vers main, avec jsdom 25 alors que le verrou de L229 exige jsdom 31. (L229, 2027-01-01)
- sous Vitest, le JIT Angular ne reconnaît pas l’entrée-signal `state` de la visionneuse des Romans et émet NG0303, déjà reproductible sur le test L136. (L309, 2027-01-01)
