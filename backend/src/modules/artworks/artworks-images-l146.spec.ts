import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

/**
 * L146 — règle validée par Sylvain le 01-12 pour les œuvres du seed (`seed/artworks.json`) :
 *  - chaque œuvre garde une image vérifiée de son sujet, avec sa source : `image` = fichier du wiki,
 *    `sourceFichier` = page de ce fichier, `source` = page (wiki ou Lexicanum) qui l'affiche avec une
 *    légende nommant le sujet ;
 *  - l'artiste n'est crédité que si la source le nomme, sinon « Games Workshop » ;
 *  - une œuvre sans image vérifiable est retirée (aw-034, « Bataille de la Cicatrix » : seule une carte
 *    du Grand Rift existe, aucune bataille).
 * Chaque image a été regardée (pas seulement son nom). Changer une image ou un auteur passe par une
 * nouvelle vérification : ce test fige la liste.
 */
const seedDir = path.resolve(__dirname, '../../../seed');
type Oeuvre = { id: string; artist: string; image: string; source?: string; sourceFichier?: string };
const oeuvres = JSON.parse(fs.readFileSync(path.join(seedDir, 'artworks.json'), 'utf-8')) as Oeuvre[];

/** id → [page source, fichier] (noms tels que le wiki les écrit dans l'adresse). */
const VERIFIE: Record<string, [string, string]> = {
  'aw-001': ['Ultramarines', 'UltramarinesversusBlack_legion.jpg'],
  'aw-002': ['Cadia', 'FallofCadia.jpg'],
  'aw-003': ['Saint_Celestine', 'SaintCelestine.jpg'],
  'aw-004': ['Tyranid_Warrior', 'Kraken_Tyranid_Warrior.jpg'],
  'aw-005': ['Eldrad_Ulthran', 'Eldrad_Ulthran-0.jpg'],
  'aw-006': ['Warlord-class_Titan', 'Kev_walker_imperius_dictatio.jpg'],
  'aw-007': ['Bloodthirster', 'Bloodthirster_charging.jpg'],
  'aw-008': ['Callidus_Temple', 'CallidusAssassin.jpg'],
  'aw-009': ['Roboute_Guilliman', 'Roboute_Guilliman_Avenging_Son.png'],
  'aw-010': ['Kh%C3%A2rn_the_Betrayer', 'Kh%C3%A2rn_the_Betrayer_Updated.jpeg'],
  'aw-011': ['Sanguinius', '994103FeartoTreadbyNeilRoberts.jpg'],
  'aw-012': ['Horus', 'Horus_Battle.png'],
  'aw-013': ['Emperor_of_Mankind', 'GoldenThroneSiegeofTerra.jpg'],
  'aw-014': ['Magnus_the_Red', 'Magnus-1.jpg'],
  'aw-015': ['Mortarion', 'Mortarion%2C_Prince_of_Decay.jpg'],
  'aw-016': ['Abaddon', 'Abaddon_Eternal_Crusade.jpg'],
  'aw-017': ['Lion_El%27Jonson', 'LionElJonson2.jpg'],
  'aw-018': ['Logan_Grimnar', 'Great_Wolf_Logan_Grimnar.jpg'],
  'aw-019': ['Dante', 'LC_Dante_colour.png'],
  'aw-020': ['Marneus_Calgar', 'MarneusCalgarVigilus.jpg'],
  'aw-021': ['Belisarius_Cawl', 'CawlSothaExpedition.jpg'],
  'aw-022': ['Ulthw%C3%A9', 'Eldrad_Ulthran_6th_Ed.jpg'],
  'aw-023': ['Ynnari', 'Yvraine_High_Priestess.jpg'],
  'aw-024': ['Drazhar', 'Drazhar2.jpg'],
  'aw-025': ['Ghazghkull_Mag_Uruk_Thraka', 'Ghazghkull2.png'],
  'aw-026': ['Trazyn', 'Trazyn.jpg'],
  'aw-027': ['Imotekh', 'Imotekh_the_Stormlord.png'],
  'aw-028': ['Commander_Farsight', 'Farsight4.jpg'],
  'aw-029': ['Swarmlord', 'Swarmlord.png'],
  'aw-030': ['Gregor_Eisenhorn', 'Gregor_Eisenhorn.jpg'],
  'aw-031': ['Trajann_Valoris', 'Cpt.-General_Trajann_Valoris.jpg'],
  'aw-032': ['Sister_Repentia', 'Repentia_battle_ready.jpg'],
  'aw-033': ['Sebastian_Yarrick', 'Commisar_Yarrick2.jpg'],
  'aw-035': ['Cerastus_Knight-Lancer', 'Pair_Lancers_Hermetika.png'],
};

/** Artistes nommés par la source, et où : toute autre œuvre est « Games Workshop ». */
const NOMMES: Record<string, string> = {
  'aw-006': 'Kev Walker', // nom du fichier : « Kev_walker_imperius_dictatio.jpg »
  'aw-011': 'Neil Roberts', // nom du fichier : « 994103FeartoTreadbyNeilRoberts.jpg » (couverture de Fear to Tread)
  'aw-016': 'Kai Lim', // page du fichier : « All rights reserved to Kai Lim » (art promotionnel d'Eternal Crusade)
};

const WIKI = 'https://warhammer40k.fandom.com/wiki/';
const IMAGES = /^https:\/\/static\.wikia\.nocookie\.net\/warhammer40k\/images\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)\/revision\/latest$/;

describe('seed artworks — images vérifiées, auteurs et sources (L146)', () => {
  it('exactement les 34 œuvres vérifiées ; aw-034 (sans image vérifiable) est retirée', () => {
    expect(oeuvres.map((o) => o.id)).toEqual(Object.keys(VERIFIE));
    expect(oeuvres.some((o) => o.id === 'aw-034')).toBe(false);
  });

  it.each(Object.entries(VERIFIE))('%s : image, page du fichier et page source concordent', (id, [page, fichier]) => {
    const o = oeuvres.find((x) => x.id === id)!;
    expect(o.image).toMatch(IMAGES);
    expect(IMAGES.exec(o.image)![1]).toBe(fichier);
    expect(decodeURIComponent(o.sourceFichier!)).toBe(decodeURIComponent(`${WIKI}File:${fichier}`));
    expect(o.source).toBe(WIKI + page);
  });

  it('artiste : nommé par la source, sinon « Games Workshop »', () => {
    for (const o of oeuvres) expect([o.id, o.artist]).toEqual([o.id, NOMMES[o.id] ?? 'Games Workshop']);
  });
});
