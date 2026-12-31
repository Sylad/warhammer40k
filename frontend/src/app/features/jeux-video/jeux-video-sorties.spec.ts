import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { setupTestBed } from '../../../testing/angular-testbed';
import { JEUX_VIDEO_NOW, repartirJeux, type JeuxData } from './jeux-video.component';

const data = (sorties: (string | null)[]): JeuxData => ({
  verifieLe: '2026-10-11',
  aVenir: sorties.map((sortie, i) => ({
    id: `j${i}`, titre: `Jeu ${i}`, statut: 'Annoncé', sortie, genre: 'g', plateformes: ['PC'], resume: 'r', source: 'https://x.test',
  })),
  existants: [{ id: 'vieux', titre: 'Vieux', annee: 2020, resume: 'r', plateformes: ['PC'] }],
});

describe('L35 — jeux à venir dont la date est passée', () => {
  it('R1 — « À venir » ne garde que des jeux pas encore sortis : un jour complet passé bascule dans « Déjà sortis »', () => {
    const r = repartirJeux(data(['14 octobre 2026', '3 décembre 2026']), new Date(2026, 9, 14));
    expect(r.aVenir.map((j) => j.id)).toEqual(['j1']);
    expect(r.existants.map((j) => j.id)).toEqual(['j0', 'vieux']);
    expect(r.existants[0].annee).toBe(2026);
  });

  it('R1 — la veille de la sortie, le jeu reste à venir', () => {
    const r = repartirJeux(data(['14 octobre 2026']), new Date(2026, 9, 13));
    expect(r.aVenir.map((j) => j.id)).toEqual(['j0']);
  });

  it('R2 — une date imprécise ou absente n’est jamais devinée : le jeu reste à venir', () => {
    const r = repartirJeux(data(['Mars 2020', 'T3 2020', '2020', null]), new Date(2026, 9, 14));
    expect(r.aVenir).toHaveLength(4);
    expect(r.existants.map((j) => j.id)).toEqual(['vieux']);
  });
});

describe('L35 — une seule zone principale', () => {
  it('la page vit dans le <main> de la mise en page : son gabarit n’ouvre pas de second <main>', () => {
    const src = readFileSync(resolve(__dirname, 'jeux-video.component.ts'), 'utf8');
    expect(src).not.toMatch(/<main[\s>]/);
  });
});

describe('L35 — horloge de la page', () => {
  it('R1 — sous TestBed l’horloge est figée : les suites ne dépendent pas de la date du jour', async () => {
    await setupTestBed([]);
    const now = TestBed.inject(JEUX_VIDEO_NOW)();
    expect(now.getTime()).toBe(new Date(2026, 9, 12).getTime());
  });
});

// L295 — données réelles : public/jeux-data/jeux.json (Dawn of War IV, sorti le 3 décembre 2026, y restait « à venir »).
describe('L295 — le fichier du site ne garde pas « à venir » un jeu sorti avant la dernière vérification', () => {
  const reel = JSON.parse(readFileSync(resolve(__dirname, '../../../../public/jeux-data/jeux.json'), 'utf8')) as JeuxData;
  /** Jeux que la page doit déplacer elle-même, le jour où les informations ont été vérifiées. */
  const oublies = (d: JeuxData): string[] => {
    const [a, m, j] = d.verifieLe.split('-').map(Number);
    const restent = repartirJeux(d, new Date(a, m - 1, j)).aVenir.map((g) => g.id);
    return d.aVenir.map((g) => g.id).filter((id) => !restent.includes(id));
  };

  it('aucun jeu à venir n’a sa date de sortie atteinte au jour de la vérification', () => {
    expect(reel.aVenir.length).toBeGreaterThan(0);
    expect(oublies(reel)).toEqual([]);
  });

  it('la garde voit un jeu oublié, et laisse un jeu du lendemain', () => {
    const avec = (sortie: string): JeuxData => ({ ...reel, verifieLe: '2026-12-31', aVenir: [{ ...reel.aVenir[0], id: 'x', sortie }] });
    expect(oublies(avec('3 décembre 2026'))).toEqual(['x']);
    expect(oublies(avec('31 décembre 2026'))).toEqual(['x']);
    expect(oublies(avec('1 janvier 2027'))).toEqual([]);
  });

  // Relecture du 31-12-2026 : les pages Wikipédia citées par ces deux jeux ne parlent d'aucune campagne.
  it('Boltgun 2 et Mechanicus II ne promettent pas de campagne, absente de leur source', () => {
    const lus = reel.existants.filter((g) => ['boltgun-2', 'mechanicus-2'].includes(g.id));
    expect(lus.map((g) => g.id).sort()).toEqual(['boltgun-2', 'mechanicus-2']);
    for (const g of lus) expect(g.resume, g.id).not.toMatch(/campagne/i);
  });
});
