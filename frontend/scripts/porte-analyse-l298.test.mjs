// @vitest-environment node
// L298 — porte.build compare au SHA d'origin/main. Par le nom de la référence, `cadence analyse` refuse dès que main a des
// commits non poussés ; la garde d'envoi exigeant cette porte verte, rien ne pouvait plus partir.
// Données réelles : l'historique du dépôt au 31-12, quand la porte s'est bloquée — main à fb3c293567, origin/main 23 commits
// derrière (005f36030a) —, avec ses bases `.cadence/analyse/`. La commande est celle de cadence.yaml, jouée par le vrai cadence.
// Joué par la porte (`porte.test`, et `run.fastGate` qui prend tout frontend/scripts) : cadence y est, puisque porte.build
// l'appelle. Sauté là où il n'est pas installé (job Vitest de controles-complets.yml).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import './sans-git-herite.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const MAIN = 'fb3c293567';
const DISTANT = '005f36030a';
const cadenceInstalle = spawnSync('cadence', ['--version'], { stdio: 'ignore' }).status === 0;
const analyse = parse(readFileSync(`${root}/cadence.yaml`, 'utf8')).porte.build.split(' && ').find((e) => e.startsWith('cadence analyse'));

describe.skipIf(!cadenceInstalle)('porte.build — l’analyse quand main a des commits non poussés (L298)', () => {
  let dir;
  let depot;
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: depot, encoding: 'utf8', stdio: 'pipe' }).trim();
  const commit = (fichiers, message) => {
    for (const [f, texte] of Object.entries(fichiers)) writeFileSync(join(depot, f), texte);
    git('add', ...Object.keys(fichiers));
    git('commit', '-q', '-m', message);
  };
  const jouer = () => {
    const r = spawnSync('sh', ['-c', analyse], { cwd: depot, encoding: 'utf8', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH ?? '/usr/bin:/bin'}` } });
    return { code: r.status, sortie: r.stdout + r.stderr };
  };
  const VIOLATION = { 'backend/src/violation-l298.ts': "export const n: number = 'x';\n" };
  const BASE_RELEVEE = { '.cadence/analyse/tsc-backend.json': '{\n  "backend/src/violation-l298.ts|TS2322": 1\n}\n' };

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'l298-'));
    depot = join(dir, 'depot');
    execFileSync('git', ['clone', '-q', '--shared', '--no-checkout', root, depot], { stdio: 'pipe' });
    // Sans les images ni les documents (~170 Mo) : l'analyse ne les lit pas.
    git('sparse-checkout', 'set', '--no-cone', '/*', '!/backend/public', '!/frontend/public', '!/docs');
    // Les outils, sans node_modules : aucune violation, sauf l'erreur TS2322 si le fichier fautif est là (sortie relevée du
    // vrai tsc sur ce fichier, le 31-12).
    mkdirSync(join(dir, 'bin'));
    writeFileSync(join(dir, 'bin/npx'), `#!/bin/sh
case "$*" in
  eslint*) echo '[]' ;;
  *"-p tsconfig.json") if [ -f src/violation-l298.ts ]; then
    echo "src/violation-l298.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'."; exit 2; fi ;;
esac
`, { mode: 0o755 });
  });
  beforeEach(() => {
    git('checkout', '-q', '-f', '-B', 'main', MAIN);
    git('update-ref', 'refs/remotes/origin/main', DISTANT);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('23 commits à pousser, rien de neuf : l’analyse est jouée et passe', () => {
    expect(git('rev-list', '--count', 'origin/main..main')).toBe('23');
    const r = jouer();
    expect(r.code, r.sortie).toBe(0);
    expect(r.sortie).toContain('analyse : tsc-frontend-tests');
  });

  it('une violation neuve dans ces commits reste refusée, et nommée', () => {
    commit(VIOLATION, 'violation');
    const r = jouer();
    expect(r.code, r.sortie).toBe(1);
    expect(r.sortie).toContain('backend/src/violation-l298.ts|TS2322 : 0 → 1');
  });

  // Ce que ne verraient ni `cadence analyse` seul, ni `--contre main` ou `HEAD~1` : la base relevée avant le dernier commit.
  it('une violation cachée par une base relevée à la main reste refusée, même sous un commit propre', () => {
    commit({ ...VIOLATION, ...BASE_RELEVEE }, 'violation et base relevée');
    git('commit', '-q', '--allow-empty', '-m', 'propre');
    const r = jouer();
    expect(r.code, r.sortie).toBe(1);
    expect(r.sortie).toContain('remonte par rapport à');
  });

  it('tout est poussé (origin/main = le commit jugé) : passe si rien de neuf, refuse une base relevée par ce commit', () => {
    git('update-ref', 'refs/remotes/origin/main', 'main');
    expect(jouer().code).toBe(0);
    commit({ ...VIOLATION, ...BASE_RELEVEE }, 'violation et base relevée');
    git('update-ref', 'refs/remotes/origin/main', 'main');
    const r = jouer();
    expect(r.code, r.sortie).toBe(1);
    expect(r.sortie).toContain('désigne le commit jugé lui-même');
  });

  it('origin/main absent : l’analyse est empêchée (2), jamais jouée sans départ', () => {
    git('update-ref', '-d', 'refs/remotes/origin/main');
    expect(jouer().code).toBe(2);
  });
});
