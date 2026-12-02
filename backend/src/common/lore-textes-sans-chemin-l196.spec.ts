import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

/**
 * L196 (revue L13 de /lore/concepts) : une carte « Liens inter-concepts » montrait au visiteur
 * « Lien vers la fiche Empereur (/lore/emperor) » — une route de l'application, pas un texte.
 * Aucune chaîne des données du lore ne contient de chemin brut : ni « /lore/ », ni un segment de
 * route (« /emperor », « /lore/chaos-gods ») en début de texte ou après une espace, une
 * parenthèse ou un guillemet, ni la formule « Lien vers ». Seules exceptions : les URL seules
 * (`https://…`, champ `sources` de la chronologie), qui ne s'affichent pas comme texte.
 */
const FICHIERS_LORE = [
  'lore-concepts', 'emperor', 'primarchs', 'chaos-gods', 'imperial-orgs', 'equipment',
  'legendary-ships', 'god-machines', 'living-saints', 'timeline-events', 'lore-feed',
];

const URL_SEULE = /^https?:\/\/\S+$/;
const CHEMIN_BRUT = /(^|[\s(«"'’])\/[A-Za-z0-9_-]/;

export function cheminsBruts(donnees: unknown): { chemin: string; valeur: string }[] {
  const out: { chemin: string; valeur: string }[] = [];
  const visiter = (v: unknown, chemin: string): void => {
    if (typeof v === 'string') {
      if (URL_SEULE.test(v.trim())) return;
      if (v.includes('/lore/') || CHEMIN_BRUT.test(v) || /\bLien vers\b/i.test(v)) out.push({ chemin, valeur: v });
    } else if (Array.isArray(v)) v.forEach((x, i) => visiter(x, `${chemin}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visiter(x, chemin ? `${chemin}.${k}` : k);
  };
  visiter(donnees, '');
  return out;
}

describe('Textes du lore sans chemin brut (L196)', () => {
  for (const f of FICHIERS_LORE) {
    it(`${f}.json : aucun texte ne contient « /lore/ » ni un chemin de l'application`, () => {
      const donnees = JSON.parse(fs.readFileSync(path.join(__dirname, `../../seed/${f}.json`), 'utf8')) as unknown;
      expect(cheminsBruts(donnees)).toEqual([]);
    });
  }

  it('le contrôle refuse les formes relevées et laisse passer le texte ordinaire', () => {
    const refuses = [
      'Lien vers la fiche Empereur (/lore/emperor)',
      'Lien vers /lore/chaos-gods',
      'Voir /factions/ultramarines',
      'Fiche « /units/guilliman »',
    ];
    for (const r of refuses) expect(cheminsBruts({ description: r })).toHaveLength(1);
    const admis = [
      'https://wh40k.lexicanum.com/wiki/Golden_Throne',
      'Les Quatre Dieux du Chaos, nés des émotions qui hantent le Warp',
      'Portée : ~50.000 années-lumière (1/2 galaxie)',
      'Khorne et/ou Slaanesh',
    ];
    for (const a of admis) expect(cheminsBruts({ description: a })).toEqual([]);
  });
});
