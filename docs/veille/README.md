# Veille du contenu (L44)

Consigne de Sylvain (02-10) : tenir le codex à jour — jeux vidéo et sorties à venir, romans et
séries, nouvelles éditions, actualités de l'univers —, chaque fait vérifié sur une source en ligne
citée et datée, et la date de la dernière revue affichée.

## Une seule date de revue

- `frontend/public/veille-data/veille.json` → `revueLe` : **la seule date de revue écrite à la
  main**. L'accueil l'affiche (« Contenu revu le … »), avec la prochaine revue au plus tard
  `revueLe + rythmeJours`. Passé ce jour, la section le dit (« Revue prévue le … : pas encore
  faite ») : une information ancienne n'est jamais présentée comme à jour.
- `frontend/public/jeux-data/jeux.json` → `verifieLe` est une **copie** de `revueLe`, écrite par
  `cd frontend && npm run veille` (la page Jeux vidéo l'affiche : « Informations vérifiées le … »).
- `scripts/veille-data.test.mjs` (Vitest, donc `npm test` et la porte de `cadence.yaml`) échoue si les
  deux divergent, ou si un autre fichier de `public/` porte sa propre date de revue.

## Aucun fait sans source https datée

Chaque fait publié porte `source` (adresse https) et `consulteLe` (AAAA-MM-JJ, jour où la page a
été lue) :

- chaque actualité de `veille.json` (`date` = date de l'événement à sa précision connue :
  `2026`, `2026-06` ou `2026-10-07`, jamais un jour inventé) ;
- chaque jeu de `jeux.json`, à venir comme déjà sorti ; comme la page dit « vérifiées le
  `revueLe` », un jeu doit avoir été consulté **ce jour-là**.

`node scripts/veille-data.mjs --check` (et le test ci-dessus) refuse un fait sans source, une
source en http ou qui n'est pas une adresse, une date de consultation absente, impossible ou
postérieure à la revue.

Règles de rédaction : n'écrire que ce que la source dit (date à sa précision, « aucune date
annoncée » plutôt qu'une estimation de presse) ; préférer la source primaire (éditeur, Steam,
Warhammer Community) ou Wikipédia ; une page lue seulement par un résumé n'est pas une
vérification.

## Rythme : une revue par mois (`rythmeJours: 30`)

À chaque revue :

1. Jeux vidéo : chaque jeu à venir (date, report, plateformes) ; un jeu sorti passe de `aVenir` à
   `existants` avec son année, son vrai résumé et ses plateformes (règle L35) ; les annonces
   nouvelles (Warhammer Skulls en mai, Game Awards en décembre).
2. Romans : annonces Black Library (Warhammer Community) ; une série du site qui reçoit un tome
   se corrige dans `backend/seed/series.json` (livraison normale, L74).
3. Éditions du jeu, séries et films, autres actualités de l'univers → `actualites`.
4. Retirer une actualité de plus d'un an, sauf si elle reste la plus récente de son sujet.
5. `revueLe` = jour de la revue, `consulteLe` = jour de lecture de chaque source revue,
   `npm run veille`, `npm test`, entrée Nouveautés si le contenu visible change.
6. Une ligne au « Journal des revues » et un tableau « Verdicts de la revue du … » : chaque fait
   publié avec `juste`, `dépassée, corrigée` ou `inexacte, corrigée`, et l'adresse lue. La date
   n'avance pas tant qu'une source reste illisible ; `scripts/veille-data.test.mjs` échoue s'il manque un verdict (L295).

## Images

Aucune image n'est mise en ligne sans validation de Sylvain. Une image candidate n'est retenue
que libre de droits (domaine public, CC0, CC BY, CC BY-SA, licence vérifiée sur la page du
fichier) ou créée pour le site ; les visuels des éditeurs (jaquettes, captures de presse,
illustrations Games Workshop) ne le sont pas.

Revue du 2026-11-22 : **aucune candidate**. Les actualités de cette revue (11e édition, romans
Black Library, série animée, jeux) n'ont d'illustration que des visuels d'éditeur, sous droits ;
les cartes restent sans image, comme les jeux à venir (`✠`).

Revue du 2026-12-31 : **aucune candidate**, pour la même raison (couvertures et visuels d'éditeur).

| Sujet | Image candidate | Licence | Décision |
|---|---|---|---|
| — | aucune trouvée | — | — |

## Journal des revues

| Revue | Ce qui a changé | Sources lues |
|---|---|---|
| 2026-11-22 | Boltgun 2 sorti le 14 octobre, puis le 19 novembre sur Switch 2 (« Déjà sortis », titre corrigé : « Boltgun 2 ») ; Mechanicus II, sorti le 21 mai 2026, ajouté ; Space Marine 3 ajouté aux jeux à venir (sans date) ; Dawn of War IV confirmé au 3 décembre 2026 ; Total War: Warhammer 40,000 toujours sans date ; plateformes de Rogue Trader et Darktide complétées ; source et date pour chaque jeu ; 5 actualités (11e édition annoncée puis sortie, série animée Deathwatch, romans Black Library). | Steam, Wikipédia (EN), Gematsu, Warhammer Community, Wargamer, Variety |
| 2026-12-31 | Trois romans annoncés en septembre et octobre sont parus (« Crucible of Fire » et « Raptors: War and Shadow » le 7 novembre, « Throne Questoris » le 5 décembre) : actualités réécrites, une par roman ; Dawn of War IV sorti le 3 décembre (« Déjà sortis ») ; Total War: Warhammer 40,000 prévu en 2027 ; Dawn of War se passe sur Tartarus, pas Tarsis Ultra ; plateformes de six jeux complétées ; Boltgun 2, Mechanicus et Mechanicus II décrits d'après leur source. Rien de nouveau trouvé sur la série animée ni Space Marine 3 ; aucun jeu Warhammer 40 000 dans les listes d'annonces lues des Game Awards du 10 décembre 2026. | OverDrive, Warhammer Community, Wikipédia (EN), Variety, Wargamer, SEGA Sammy, Steam, Dexerto, Steam Deck HQ |

### Verdicts de la revue du 2026-12-31

Toutes les pages ont été ouvertes et lues le 2026-12-31 ; aucune n'était introuvable. « Dépassée » =
l'information était vraie et ne l'est plus ; « inexacte » = la source disait autre chose ou davantage.
Dans les deux cas, le texte du site a été corrigé.

| Fait | Verdict | Adresse lue | Constat |
|---|---|---|---|
| `throne-questoris` | dépassée, corrigée | https://www.overdrive.com/media/13818679 | « Précommandes pour bientôt » dépassé : en précommande le 21-11 ([Warhammer Community](https://www.warhammer-community.com/en-gb/articles/oilx3yjc/saturday-pre-orders-undead-invasions-and-goblins-on-the-pitch/)), paru le 05-12. L'ancienne source ([annonce du 07-10](https://www.warhammer-community.com/en-gb/articles/cz327wys/imperial-knights-star-in-a-new-black-library-novel/)) reste lisible |
| `crucible-of-fire` | dépassée, corrigée | https://www.overdrive.com/media/13759747/crucible-of-fire | « Sans date de sortie annoncée » dépassé : en précommande le 24-10 ([Warhammer Community](https://www.warhammer-community.com/en-gb/articles/2awa094v/saturday-pre-orders-tomb-kings-rise-da-red-gobbo-rides/)), paru le 07-11. Venait de l'actualité `crucible-of-fire-raptors` ([annonce du 09-09](https://www.warhammer-community.com/en-gb/articles/30qnykae/revealed-new-warhammer-40000-novels/), toujours lisible) |
| `raptors-war-and-shadow` | dépassée, corrigée | https://www.overdrive.com/media/13759752/raptors-war-and-shadow | Même actualité d'origine, mêmes dates : précommande le 24-10, paru le 07-11 |
| `serie-animee-deathwatch` | juste | https://variety.com/2026/tv/news/warhammer-40000-animated-series-amazon-henry-cavill-1236825210/ | Série toujours en développement ; aucune date trouvée ailleurs |
| `onzieme-edition-sortie` | juste | https://en.wikipedia.org/wiki/Warhammer_40,000 | « current edition », sortie en juin 2026 |
| `onzieme-edition-annonce` | juste | https://www.wargamer.com/warhammer-40k/11th-edition-revealed | Boîte Armageddon, Blood Angels contre Orks ; moins d'un an |
| `total-war-warhammer-40000` | dépassée, corrigée | https://en.wikipedia.org/wiki/Total_War:_Warhammer_40,000 | « Aucune date » dépassé : 2027, confirmé par le [calendrier de SEGA Sammy du 06-11-2026, p. 14](https://www.segasammy.co.jp/cms/wp-content/uploads/pdf/en/ir/20261106_q2_presentation_e.pdf) ; Steam dit encore « To be announced ». L'ancienne source (Wargamer) date du 15-12-2025 |
| `space-marine-3` | juste | https://www.warhammer-community.com/en-gb/articles/glahjvsr/space-marine-3-is-officially-in-development/ | Toujours en développement, sans date ni plateformes |
| `dawn-of-war-4` | dépassée, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Dawn_of_War_IV | Sorti le 03-12-2026 : passe de « À venir » à « Déjà sortis » |
| `boltgun-2` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Boltgun_2 | Le résumé promettait « une campagne à embranchements », absente de la page |
| `mechanicus-2` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Mechanicus_II | Le résumé promettait « deux campagnes » ; la page dit seulement que l'on choisit l'un des deux camps |
| `space-marine-2` | juste | https://en.wikipedia.org/wiki/Warhammer_40,000:_Space_Marine_2 | Dates, plateformes et résumé conformes |
| `rogue-trader` | juste | https://en.wikipedia.org/wiki/Warhammer_40,000:_Rogue_Trader_(video_game) | Dates, plateformes et résumé conformes |
| `boltgun` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Boltgun | Consoles, iOS et Android ajoutés |
| `darktide` | juste | https://en.wikipedia.org/wiki/Warhammer_40,000:_Darktide | Dates, plateformes et résumé conformes |
| `chaos-gate` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Chaos_Gate_%E2%80%93_Daemonhunters | Consoles ajoutées |
| `battlesector` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Battlesector | Consoles ajoutées |
| `mechanicus` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Mechanicus | macOS, Linux et consoles ajoutés ; le résumé citait un Techno-prêtre Dominus et les Nécrons, absents de la page |
| `dawn-of-war-2` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Dawn_of_War_II | macOS et Linux ajoutés |
| `space-marine` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Space_Marine | PlayStation 3, Xbox 360 et Xbox Series ajoutés |
| `dawn-of-war` | inexacte, corrigée | https://en.wikipedia.org/wiki/Warhammer_40,000:_Dawn_of_War | La campagne se passe sur Tartarus, pas Tarsis Ultra |
