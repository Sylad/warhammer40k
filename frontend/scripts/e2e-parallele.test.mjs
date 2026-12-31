// @vitest-environment node
// L299 — la partie e2e de porte.test en parts parallèles. Joué par « npx vitest run » du frontend (porte.test, porte rapide
// d'un run : tous les tests de frontend/scripts), donc avant l'arrivée sur main.
// Les noms de fichiers viennent de la vraie liste (vitest.e2e.config.ts) et les durées de la vraie table (e2e-durees.json) ;
// les cas « vitest réel » lancent le vitest installé sur de petits fichiers sans navigateur, dans un dépôt temporaire.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import e2eConfig from '../vitest.e2e.config.ts';
import { COEURS_PAR_PART, horsTable, juger, nombreDeParts, PARTS_MAX } from './e2e-parallele.mjs';
import { dureesMesurees, partager } from './e2e-parties.mjs';

const frontend = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const liste = e2eConfig.test.include;
const VITEST = path.join(frontend, 'node_modules/vitest/vitest.mjs');
/** Environnement d'un vitest neuf : rien de celui qui joue ce test. */
// Couleurs comme sous la porte : dans une session d'agent (CLAUDECODE, AI_AGENT), vitest les coupe, et un test qui lit sa
// sortie y passait vert puis rouge à la porte.
const envNeuf = (plus = {}) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|AI_AGENT$|NO_COLOR$|VITEST|E2E_PARTIE|CADENCE_TEST_WORKERS|NODE_ENV|NODE_OPTIONS|TEST$)/.test(k))),
  FORCE_COLOR: '1',
  ...plus,
});

describe('C6 — nombre de parts', () => {
  const n = (coeurs, workers, fichiers = 56) => nombreDeParts({ coeurs, workers, fichiers }).n;

  it('plafond PARTS_MAX sur une grosse machine, quels que soient ses cœurs', () => {
    expect(n(COEURS_PAR_PART * PARTS_MAX)).toBe(PARTS_MAX);
    expect(n(256)).toBe(PARTS_MAX);
  });

  it('borné par les cœurs : COEURS_PAR_PART par part, jamais moins d’une part', () => {
    expect(n(COEURS_PAR_PART * PARTS_MAX - 1)).toBe(PARTS_MAX - 1);
    expect(n(COEURS_PAR_PART)).toBe(1);
    expect(n(1)).toBe(1);
  });

  it('borné par CADENCE_TEST_WORKERS, qui ne fait jamais dépasser le plafond', () => {
    expect(n(32, '1')).toBe(1);
    expect(n(32, '2')).toBe(2);
    expect(n(32, '64')).toBe(PARTS_MAX);
  });

  it('CADENCE_TEST_WORKERS absent ou vide : sans effet ; illisible : ignoré et DIT', () => {
    for (const v of [undefined, '']) expect(nombreDeParts({ coeurs: 32, workers: v, fichiers: 56 })).toMatchObject({ n: PARTS_MAX, ignore: false });
    for (const v of ['0', '-1', '2.5', 'abc']) expect(nombreDeParts({ coeurs: 32, workers: v, fichiers: 56 }), v).toMatchObject({ n: PARTS_MAX, ignore: true });
  });

  it('jamais plus de parts que de fichiers (une part vide serait rouge)', () => {
    expect(n(32, undefined, 2)).toBe(2);
  });
});

describe('C1 — chaque fichier de vitest.e2e.config.ts, une fois et une seule', () => {
  it.each([1, 2, PARTS_MAX])('en %i part(s), vitest lui-même liste toute la liste sans doublon', (n) => {
    const joues = [];
    for (let k = 1; k <= n; k++) {
      const r = spawnSync(process.execPath, [VITEST, 'list', '--filesOnly', '--json', '-c', '../vitest.e2e.config.ts'], {
        cwd: `${frontend}/src`, encoding: 'utf8', env: envNeuf({ E2E_PARTIE: `${k}/${n}` }),
      });
      expect(r.status, r.stderr).toBe(0);
      joues.push(...JSON.parse(r.stdout).map((x) => x.file));
    }
    expect(joues.sort()).toEqual([...liste].map((f) => path.resolve(f)).sort());
  }, 30_000);
});

describe('C5 — fichier absent de la table des durées', () => {
  it('signalé par son chemin ; la vraie liste n’en a aucun', () => {
    const durees = dureesMesurees();
    expect(horsTable(liste, durees, frontend)).toEqual([]);
    const [premier] = Object.keys(durees);
    const { [premier]: _, ...sans } = durees;
    expect(horsTable(liste, sans, frontend)).toEqual([premier]);
  });
});

describe('C3 — verdict : rapport de chaque part contre la liste attendue', () => {
  const [a, b, c] = liste;
  const vert = (f) => ({ name: f, status: 'passed', assertionResults: [{ status: 'passed' }] });
  const part = (fichiers, plus = {}) => ({ fichiers, code: 0, signal: null, horsTest: 0, rapport: { testResults: fichiers.map(vert) }, ...plus });
  const rouges = (parts, attendus = [a, b, c]) => juger(parts, attendus).map((r) => r.fichier);

  it('tout vert : aucun rouge', () => expect(rouges([part([a, b]), part([c])])).toEqual([]));
  it('un fichier rouge : lui seul', () =>
    expect(rouges([part([a, b], { code: 1, rapport: { testResults: [vert(a), { ...vert(b), status: 'failed' }] } }), part([c])])).toEqual([b]));
  it('part tuée, sans rapport : tous ses fichiers', () => expect(rouges([part([a, b], { code: null, signal: 'SIGKILL', rapport: null }), part([c])])).toEqual([a, b]));
  it('part sortie en 0 sans rapport : tous ses fichiers', () => expect(rouges([part([a, b], { rapport: null }), part([c])])).toEqual([a, b]));
  it('part en échec dont le rapport est tout vert (erreur hors d’un test) : tous ses fichiers', () => expect(rouges([part([a, b], { code: 1 }), part([c])])).toEqual([a, b]));
  it('erreur hors test à côté d’un rouge, ou compte d’erreurs inconnu : tous ses fichiers', () => {
    const rapport = { testResults: [vert(a), { ...vert(b), status: 'failed' }] };
    for (const horsTest of [1, null]) expect(new Set(rouges([part([a, b], { code: 1, horsTest, rapport }), part([c])])), String(horsTest)).toEqual(new Set([a, b]));
  });
  it('fichier de la liste absent des rapports : rouge, même si chaque part est verte', () =>
    expect(rouges([part([a, b], { rapport: { testResults: [vert(a)] } }), part([c])])).toEqual([b]));
  it('fichier joué par deux parts : rouge', () => expect(rouges([part([a, b]), part([b, c])])).toEqual([b]));
  it('fichier joué hors de la liste : rouge', () => expect(rouges([part([a, b]), part([c])], [a, b])).toEqual([c]));
  it('fichier sans aucun cas passé (tout sauté, ou vide) : rouge', () => {
    for (const cas of [[], [{ status: 'pending' }]]) expect(rouges([part([a, b], { rapport: { testResults: [vert(a), { ...vert(b), assertionResults: cas }] } }), part([c])])).toEqual([b]);
  });
});

describe('vitest réel, dépôt temporaire', () => {
  const dossiers = [];
  afterAll(() => dossiers.forEach((d) => rmSync(d, { recursive: true, force: true })));

  const VERT = `import { expect, it } from 'vitest';\nit('va', () => expect(1).toBe(1));\n`;
  const ROUGE = `import { expect, it } from 'vitest';\nit('casse', () => expect(1).toBe(2));\n`;
  const TUE = `import { it } from 'vitest';\nit('tue sa part', async () => { process.kill(process.ppid, 'SIGKILL'); await new Promise((r) => setTimeout(r, 5000)); });\n`;
  const MEURT = `import { writeFileSync } from 'node:fs';\nimport { it } from 'vitest';\nit('sa part meurt seule', () => { writeFileSync(process.env.TEMOIN, process.ppid + ' ' + process.pid); process.kill(process.ppid, 'SIGKILL'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25000); });\n`;
  const HORS_TEST = `import { it } from 'vitest';\nit('va, puis une promesse est rejetée', async () => { Promise.reject(new Error('hors test')); await new Promise((r) => setTimeout(r, 50)); });\n`;
  const SAUTE = `import { it } from 'vitest';\nit.skip('sauté', () => {});\n`;
  const LENT = `import { writeFileSync } from 'node:fs';\nimport { it } from 'vitest';\nit('occupe son processus', () => { writeFileSync(process.env.TEMOIN, process.ppid + ' ' + process.pid); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25000); });\n`;
  // Trois vrais fichiers de la liste : un par part à 12 cœurs, mais deux parts à 8 cœurs et une seule à 4.
  const noms = Object.keys(dureesMesurees()).slice(0, 3);
  // Les fichiers joués avec noms[1] sur CETTE machine, au plus en `workers` parts : ceux qu'une part tuée emporte.
  const partDuRouge = (workers) => {
    const { n } = nombreDeParts({ coeurs: availableParallelism(), workers, fichiers: noms.length });
    const parts = partager(noms.map((nom) => `/${nom}`), n, dureesMesurees(), '/');
    return parts.map((p) => p.fichiers.map((f) => f.slice(1))).find((p) => p.includes(noms[1]));
  };

  const depot = (contenus) => {
    const d = mkdtempSync(path.join(tmpdir(), 'l299-'));
    dossiers.push(d);
    const f = `${d}/frontend`;
    // Tout frontend/scripts hors tests : une fonction déplacée dans un module voisin ne casse pas ce test.
    cpSync(`${frontend}/scripts`, `${f}/scripts`, { recursive: true, filter: (s) => !s.endsWith('.test.mjs') });
    symlinkSync(`${frontend}/node_modules`, `${f}/node_modules`);
    noms.forEach((nom, i) => {
      mkdirSync(path.dirname(`${f}/${nom}`), { recursive: true });
      writeFileSync(`${f}/${nom}`, contenus[i]);
    });
    writeFileSync(`${f}/vitest.e2e.config.ts`, `
      import { dureesMesurees, lirePartie, partager } from './scripts/e2e-parties.mjs';
      const liste = ${JSON.stringify(noms)}.map((n) => __dirname + '/' + n);
      const p = lirePartie(process.env.E2E_PARTIE);
      export default { test: { fileParallelism: false, testTimeout: 30000, include: p ? partager(liste, p.total, dureesMesurees(), __dirname)[p.partie - 1].fichiers : liste } };`);
    return f;
  };
  const env = (plus) => envNeuf({ CADENCE_TEST_WORKERS: '3', ...plus });
  const jouer = (f, plus) => spawnSync(process.execPath, ['../scripts/e2e-parallele.mjs'], { cwd: `${f}/src`, encoding: 'utf8', env: env(plus) });
  // La vraie commande `replay` de cadence.yaml, {files} remplacé par les chemins des lignes FAIL.
  const { replay } = parse(readFileSync(`${frontend}/../cadence.yaml`, 'utf8')).porte.test.at(-1);
  const rejouer = (f, chemins) => spawnSync('sh', ['-c', replay.replace('{files}', chemins.join(' '))], { cwd: `${f}/src`, encoding: 'utf8', env: env() });
  const vivant = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const lignesFail = (texte) => [...texte.matchAll(/^ FAIL {2}(\S+)/gm)].map((m) => m[1]);
  const court = (nom) => nom.replace(/^src\//, '');

  it('tout vert : code 0, aucun FAIL, chaque fichier joué ; E2E_PARTIE hérité n’en retire aucun', () => {
    const r = jouer(depot([VERT, VERT, VERT]), { E2E_PARTIE: '1/3' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(lignesFail(r.stdout)).toEqual([]);
    for (const n of noms) expect(r.stdout).toContain(court(n));
  }, 60_000);

  it('un fichier rouge : code 1, son chemin en ligne FAIL, que la commande replay de cadence.yaml reprend', () => {
    const f = depot([VERT, ROUGE, VERT]);
    const r = jouer(f);
    expect(r.status).toBe(1);
    expect(new Set(lignesFail(r.stdout))).toEqual(new Set([court(noms[1])]));
    const rejeu = rejouer(f, lignesFail(r.stdout));
    expect(rejeu.status).toBe(1);
    expect(stripVTControlCharacters(rejeu.stdout)).toMatch(/Test Files\s+1 failed \(1\)/);
    writeFileSync(`${f}/${noms[1]}`, VERT);
    const repare = rejouer(f, lignesFail(r.stdout));
    expect(repare.status, repare.stdout + repare.stderr).toBe(0);
    expect(stripVTControlCharacters(repare.stdout)).toMatch(/Test Files\s+1 passed \(1\)/);
  }, 60_000);

  it('rejeu : plusieurs fichiers en une seule part ; un chemin hors de la liste est rouge', () => {
    const f = depot([VERT, VERT, VERT]);
    const deux = rejouer(f, [court(noms[0]), court(noms[2])]);
    expect(deux.status, deux.stdout + deux.stderr).toBe(0);
    expect(stripVTControlCharacters(deux.stdout)).toMatch(/Test Files\s+2 passed \(2\)/);
    expect(rejouer(f, [court(noms[0]), 'app/absent.e2e.spec.ts']).status).toBe(1);
  }, 60_000);

  it('fichier tout sauté : rouge, et encore rouge au rejeu', () => {
    const f = depot([VERT, SAUTE, VERT]);
    const r = jouer(f);
    expect(lignesFail(r.stdout)).toEqual([court(noms[1])]);
    expect(rejouer(f, lignesFail(r.stdout)).status).toBe(1);
  }, 60_000);

  // Vitest ne nomme pas le fichier d'une erreur hors test : un rouge voisin ne doit pas la cacher au rejeu.
  it('erreur hors test à côté d’un fichier rouge de la même part : tous les fichiers de la part en FAIL', () => {
    const r = jouer(depot([HORS_TEST, ROUGE, VERT]), { CADENCE_TEST_WORKERS: '1' });
    expect(r.status).toBe(1);
    expect(new Set(lignesFail(r.stdout))).toEqual(new Set(noms.map(court)));
  }, 60_000);

  // En 1, 2 et 3 parts : ce que donnent des machines à 4, 8 et 12 cœurs.
  it.each(['1', '2', '3'])('une part qui meurt seule n’en laisse aucun processus, même occupé (%s part(s) au plus)', async (workers) => {
    const f = depot([VERT, MEURT, VERT]);
    const r = jouer(f, { TEMOIN: `${f}/temoin`, CADENCE_TEST_WORKERS: workers });
    expect(lignesFail(r.stdout).sort()).toEqual(partDuRouge(workers).map(court).sort());
    const pids = readFileSync(`${f}/temoin`, 'utf8').split(' ').map(Number);
    expect(pids).toHaveLength(2);
    await expect.poll(() => pids.filter(vivant), { timeout: 3000 }).toEqual([]);
  }, 60_000);

  it.each(['1', '2', '3'])('une part tuée en route : code 1, tous ses fichiers en FAIL et eux seuls (%s part(s) au plus)', (workers) => {
    const r = jouer(depot([VERT, TUE, VERT]), { CADENCE_TEST_WORKERS: workers });
    expect(r.status, r.stdout + r.stderr).toBe(1);
    expect(lignesFail(r.stdout).sort()).toEqual(partDuRouge(workers).map(court).sort());
    expect(r.stdout).toContain('SIGKILL');
  }, 60_000);

  it('liste illisible : code 1, jamais vert', () => {
    const f = depot([VERT, VERT, VERT]);
    writeFileSync(`${f}/vitest.e2e.config.ts`, 'throw new Error("config cassée");');
    const r = jouer(f);
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toContain('liste des e2e illisible');
  }, 60_000);

  it('fichier absent de la table : signalé au lancement', () => {
    const f = depot([VERT, VERT, VERT]);
    const table = JSON.parse(readFileSync(`${f}/scripts/e2e-durees.json`, 'utf8'));
    delete table.secondes[noms[2]];
    writeFileSync(`${f}/scripts/e2e-durees.json`, JSON.stringify(table));
    const r = jouer(f);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(new RegExp(`sans durée mesurée.*${path.basename(noms[2])}`));
  }, 60_000);

  it('délai de cadence (SIGTERM) : les parts sont arrêtées, code 1, fichiers non finis en FAIL', async () => {
    const f = depot([VERT, LENT, VERT]);
    const temoin = `${f}/temoin`;
    const p = spawn(process.execPath, ['../scripts/e2e-parallele.mjs'], { cwd: `${f}/src`, env: env({ TEMOIN: temoin }) });
    let sortie = '';
    p.stdout.setEncoding('utf8').on('data', (t) => (sortie += t));
    const fin = new Promise((r) => p.on('close', r));
    while (!existsSync(temoin) || !readFileSync(temoin, 'utf8')) await new Promise((r) => setTimeout(r, 50));
    p.kill('SIGTERM');
    expect(await fin).toBe(1);
    expect(lignesFail(sortie)).toContain(court(noms[1]));
    // Le vitest de la part ET son processus de tests, qui tient le Chromium : occupé, celui-ci survivait à la mort du premier.
    const pids = readFileSync(temoin, 'utf8').split(' ').map(Number);
    expect(pids).toHaveLength(2);
    await expect.poll(() => pids.filter(vivant), { timeout: 3000 }).toEqual([]);
  }, 60_000);
});
