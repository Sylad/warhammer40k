import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * L229 — ce que les verrous installent, lu dans les deux package-lock.json du dépôt (champs `version` et
 * `deprecated`, écrits par npm d'après le registre). Décisions : docs/technos/2027-01-L229.md.
 */
const RACINE = resolve(import.meta.dirname, '../..');
const verrou = (paquet) => JSON.parse(readFileSync(resolve(RACINE, paquet, 'package-lock.json'), 'utf8')).packages;

/** Fin de support acceptée, avec sa raison : toute autre dépendance directe dépréciée fait échouer le test. */
const FIN_DE_SUPPORT_ACCEPTEE = {
  eslint: 'la 10 est une majeure et un outil de cadence analyse : lot à part (docs/technos/2027-01-L229.md)',
};

/** Plages vulnérables des avis fermés par L229 (npm audit du 2027-01-01), bornes comprises. */
const PLAGES_VULNERABLES = [
  { nom: 'parse5', de: '7.0.0', a: '8.1.0' }, // GHSA-wp8c-jm64-5g84, haute
  { nom: 'minimatch', de: '11.0.0', a: '11.0.24' }, // GHSA-p9q2-3w37-w9wr et trois autres, modérées sauf une faible
];

/** L'outil de chaque paquet qui demande le Node le plus récent : `engines.node` déclare la même plage que lui. */
const OUTIL_LE_PLUS_EXIGEANT = { backend: '@angular-devkit/schematics-cli', frontend: '@angular/build' };

const comparer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};
const vulnerable = ({ de, a }, version) => comparer(version, de) >= 0 && comparer(version, a) <= 0;

describe.each(['backend', 'frontend'])('verrou %s (L229)', (paquet) => {
  const paquets = verrou(paquet);

  it('aucune dépendance directe en fin de support, hors exception justifiée', () => {
    const { dependencies, devDependencies } = paquets[''];
    const depreciees = Object.keys({ ...dependencies, ...devDependencies })
      .filter((nom) => paquets[`node_modules/${nom}`].deprecated);
    // Égalité, pas inclusion : une exception devenue inutile doit partir de la liste.
    expect(depreciees).toEqual(Object.keys(FIN_DE_SUPPORT_ACCEPTEE));
  });

  it('le Node déclaré est celui que demandent les outils installés', () => {
    const exige = paquets[`node_modules/${OUTIL_LE_PLUS_EXIGEANT[paquet]}`].engines.node;
    const { engines } = JSON.parse(readFileSync(resolve(RACINE, paquet, 'package.json'), 'utf8'));
    expect({ paquet: engines.node, verrou: paquets[''].engines.node }).toEqual({ paquet: exige, verrou: exige });
  });

  it.each(PLAGES_VULNERABLES)('$nom : aucune copie installée entre $de et $a', (plage) => {
    const copies = Object.entries(paquets)
      .filter(([chemin]) => chemin.endsWith(`node_modules/${plage.nom}`))
      .filter(([, { version }]) => vulnerable(plage, version))
      .map(([chemin, { version }]) => `${chemin} ${version}`);
    expect(copies).toEqual([]);
  });
});

it('bornes de la plage vulnérable : comprises aux deux bouts, libres juste à côté', () => {
  const [parse5] = PLAGES_VULNERABLES;
  expect(['6.0.1', '7.0.0', '7.3.0', '8.1.0', '8.1.1'].map((v) => vulnerable(parse5, v))).toEqual([false, true, true, true, false]);
});
