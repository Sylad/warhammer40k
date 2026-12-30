// @vitest-environment node
// L266 — garde des fiches d'écran (docs/specs/<écran>/fiche.yaml), jouée par `npm test` sans cadence.
// La fiche unit-detail-datasheet est restée invalide un mois sur main (4e285d7, L161 → 1dc970f, L133) :
// des tests cités par une règle Rn n'étaient pas nommés « Rn — … », et rien ne rejouait
// `cadence spec check` hors d'un run. Ce test reprend cette règle de nommage et vérifie en plus
// que chaque test cité existe dans le code (titre d'un it/test du frontend ou du backend).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';

const RACINE = resolve(import.meta.dirname, '../..');
const SPECS = join(RACINE, 'docs/specs');

/** Fichiers de test du dépôt (frontend/src, frontend/scripts, backend/src). */
function fichiersDeTest(dir, acc = []) {
  for (const nom of readdirSync(dir)) {
    if (nom === 'node_modules' || nom === 'dist') continue;
    const p = join(dir, nom);
    if (statSync(p).isDirectory()) fichiersDeTest(p, acc);
    else if (/\.(spec\.ts|test\.mjs)$/.test(nom)) acc.push(p);
  }
  return acc;
}

const echapperRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Titres des it/test d'un source, en motifs : un titre en gabarit (`… ${width} px …`)
 * accepte n'importe quelle valeur à la place de chaque `${…}`.
 */
export function titresDeTests(source) {
  const motifs = [];
  const re = /\b(?:it|test)(?:\.(?:skip|only|todo|each\([^)]*\)))?\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/g;
  for (const m of source.matchAll(re)) {
    const brut = (m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, '$1');
    const morceaux = m[3] !== undefined ? brut.split(/\$\{[^}]*\}/) : [brut];
    motifs.push(new RegExp('^' + morceaux.map(echapperRe).join('.+?') + '$'));
  }
  return motifs;
}

/** Un nom cité par la fiche peut finir par « (fichier.spec.ts) » ou « (backend, chemin) ». */
export function nomSansFichier(nom) {
  return nom.replace(/\s*\((?:backend, )?[^()]*\.(?:spec\.ts|test\.mjs)\)$/, '');
}

export function ecartsDeFiche(fiche, motifs) {
  const ecarts = [];
  for (const regle of fiche.regles ?? []) {
    for (const nom of regle.tests ?? []) {
      if (!nom.startsWith(`${regle.id} — `)) {
        ecarts.push(`${regle.id} : le test « ${nom} » doit être nommé « ${regle.id} — … »`);
      }
      const nus = [nom, nomSansFichier(nom)];
      if (!motifs.some((m) => nus.some((n) => m.test(n)))) {
        ecarts.push(`${regle.id} : aucun test du code ne s'appelle « ${nom} »`);
      }
    }
  }
  return ecarts;
}

const fiches = readdirSync(SPECS)
  .filter((d) => statSync(join(SPECS, d, 'fiche.yaml'), { throwIfNoEntry: false })?.isFile())
  .sort();

const motifs = [
  ...fichiersDeTest(join(RACINE, 'frontend/src')),
  ...fichiersDeTest(join(RACINE, 'frontend/scripts')),
  ...fichiersDeTest(join(RACINE, 'backend/src')),
].flatMap((f) => titresDeTests(readFileSync(f, 'utf8')));

describe('fiches d\'écran (docs/specs/*/fiche.yaml) — L266', () => {
  it('le dépôt a des fiches et des titres de tests lus', () => {
    expect(fiches.length).toBeGreaterThan(0);
    expect(motifs.length).toBeGreaterThan(100);
  });

  for (const ecran of fiches) {
    it(`${ecran} : chaque test cité par une règle Rn s'appelle « Rn — … » et existe dans le code`, () => {
      const fiche = parse(readFileSync(join(SPECS, ecran, 'fiche.yaml'), 'utf8'));
      expect(ecartsDeFiche(fiche, motifs)).toEqual([]);
    });
  }

  it('repère un test mal nommé et un test absent (fiche de 4e285d7)', () => {
    const titres = titresDeTests(
      "it('R14 — portrait local : type portrait', () => {});\n" +
        'for (const w of [1440, 390]) it(`R7 — scan à ${w} px`, () => {});',
    );
    const fiche = {
      regles: [
        { id: 'R4', tests: ['R14 — portrait local : type portrait'] },
        { id: 'R7', tests: ['R7 — scan à 390 px (x.e2e.spec.ts)', 'R7 — disparu'] },
      ],
    };
    expect(ecartsDeFiche(fiche, titres)).toEqual([
      'R4 : le test « R14 — portrait local : type portrait » doit être nommé « R4 — … »',
      "R7 : aucun test du code ne s'appelle « R7 — disparu »",
    ]);
  });
});
