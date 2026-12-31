// @vitest-environment node
// L298 (relecture) — GIT_DIR, que git pose pour ses hooks et `rebase --exec`, l'emporte sur le dossier courant : les dépôts
// jetables de ces tests déplaçaient alors main et origin/main du dépôt appelant, sans rougir. Ici, ils sont joués pour de vrai
// sous le GIT_DIR d'un clone de ce dépôt, dont rien ne doit bouger. Joué par la porte (`porte.test`, `run.fastGate`).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import './sans-git-herite.mjs';

const frontend = fileURLToPath(new URL('..', import.meta.url));

it.each([
  ['porte-analyse-l298.test.mjs', []],
  ['ci-frontend-checks.test.mjs', ['-t', 'le plan périmé']],
])('%s sous un GIT_DIR hérité : ni référence ni réglage du dépôt appelant ne change', (fichier, options) => {
  const dir = mkdtempSync(join(tmpdir(), 'l298-git-'));
  try {
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
    git('clone', '-q', '--shared', '--no-checkout', join(frontend, '..'), dir);
    const etat = () => git('for-each-ref') + readFileSync(join(dir, '.git/HEAD'), 'utf8') + git('config', '--local', '--list');
    const avant = etat();
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST')));
    const r = spawnSync('npx', ['vitest', 'run', `scripts/${fichier}`, ...options], { cwd: frontend, encoding: 'utf8', env: { ...env, GIT_DIR: join(dir, '.git') } });
    expect(etat()).toBe(avant);
    expect(r.status, r.stdout + r.stderr).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
