import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

/**
 * L293 : la fiche nomme chaque image de `galleryQueries` « Galerie — illustration N de Knight Paladin ». Les requêtes
 * « Knight Warden », « Knight Gallant » et « Knight Crusader » y montraient trois autres modèles de Chevalier.
 *
 * Source : page « Knight Paladin » du Warhammer 40k Wiki (révision 445478, lue le 2026-12-31 par l'API MediaWiki).
 * Ci-dessous, ses illustrations dont la légende nomme un Knight Paladin seul, légende recopiée. Le titre « File:… » rend
 * ce fichier-là : une recherche par nom de modèle rend l'image que le wiki a choisie pour une autre page.
 */
const PALADINS: Record<string, string> = {
  'File:Knight Paladin.png': 'A Knight Paladin of House Terryn strides into battle.',
  'File:HouseTaranisKnightPaladinOrks.png': 'A Knight Paladin of House Taranis makes quick work of a force of Orks.',
  'File:Questoris Knight Paladin Sorrowful Dawn.jpg': 'A Questoris Knight Paladin of House Orhlacc during the Horus Heresy.',
  'File:Knight Paladin Legacy of Honour.png': 'House Hawkshroud Imperial Knight Paladin, Legacy of Honour, piloted by Dunhand',
};

const machines: { id: string; galleryQueries: string[] }[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../seed/god-machines.json'), 'utf8'),
);
const galerie = machines.find((m) => m.id === 'knight-paladin')!.galleryQueries;

describe('Knight Paladin — la galerie montre des Knight Paladin (L293)', () => {
  it('chaque illustration est un fichier que le wiki légende « Knight Paladin »', () => {
    expect(galerie.filter((q) => !(q in PALADINS))).toEqual([]);
  });
  it('quatre illustrations, toutes différentes', () => {
    expect(new Set(galerie).size).toBe(4);
    expect(galerie).toHaveLength(4);
  });
});
