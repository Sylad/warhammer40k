// @vitest-environment node
// L276 — garde : aucun e2e joué par `npm run test:e2e` (`E2E_FICHIERS` de vitest.e2e.config.ts) n'attend `networkidle`.
// En CI (réseau ouvert), `page.goto(…, { waitUntil: 'networkidle' })` sur /gallery a dépassé 30 s (02-12) : il attend
// aussi les images externes. Ouvrir la page par `ouvrirPage` (ou `suivreRequetes`) de `src/testing/page-reglee.ts`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const FRONTEND = resolve(__dirname, '../..');
const config = readFileSync(resolve(FRONTEND, 'vitest.e2e.config.ts'), 'utf8');
const fichiers = [...config.matchAll(/path\.resolve\(__dirname, '([^']+\.e2e\.spec\.ts)'\)/g)].map((m) => m[1]);

describe('e2e sans networkidle — L276', () => {
  it('la liste des e2e est lue', () => {
    expect(fichiers.length).toBeGreaterThan(20);
  });

  it('aucun appel n\'attend networkidle (commentaires exclus)', () => {
    const fautes = fichiers.flatMap((f) => readFileSync(resolve(FRONTEND, f), 'utf8').split('\n')
      .map((ligne, i) => ({ ligne: ligne.replace(/\/\/.*$/, ''), n: i + 1 }))
      .filter(({ ligne }) => /['"]networkidle['"]/.test(ligne))
      .map(({ n }) => `${f}:${n}`));
    expect(fautes).toEqual([]);
  });
});
