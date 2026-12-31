// @vitest-environment node
// L30 — la CI doit rendre ROUGE le run d'un commit dont le plan publié est périmé
// (commit qui ne touche que .cadence, ex. `raf done`) ou dont l'application construite
// contient un texte privé du plan. Sans toucher aux images : deploy.sh ne lit que les
// runs de build.yml. L296 (D-135) : Vitest, les e2e et l'analyse, joués par la porte de
// cadence.yaml avant l'envoi, ne partent plus à chaque push (controles-complets.yml, à la main).
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import e2eConfig from '../vitest.e2e.config.ts';
import { dureesMesurees, partager } from './e2e-parties.mjs';
import './sans-git-herite.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const frontend = fileURLToPath(new URL('..', import.meta.url));
const budget = JSON.parse(readFileSync(new URL('./e2e-durees.json', import.meta.url), 'utf8')).budget;
const WORKFLOWS = `${root}/.github/workflows`;
const lireWorkflow = (nom) => {
  const wf = parse(readFileSync(`${WORKFLOWS}/${nom}`, 'utf8'));
  const steps = Object.values(wf.jobs).flatMap((j) => j.steps ?? []);
  return { wf, steps, jobDe: (step) => Object.values(wf.jobs).find((j) => (j.steps ?? []).includes(step)) };
};
const etapeDe = (steps, re) => steps.find((s) => re.test(String(s.run ?? '')));
/** R3 de L245 : chaque job vaut la somme des timeouts d'étape d'un même passage (Chromium : une installation ou l'autre). */
const verifierTimeouts = (wf) => {
  for (const job of Object.values(wf.jobs)) {
    const js = job.steps ?? [];
    const installs = js.filter((s) => /playwright-core install/.test(String(s.run ?? '')));
    const autres = js.filter((s) => !installs.includes(s));
    const somme = autres.reduce((t, s) => t + (s['timeout-minutes'] ?? 0), 0) + Math.max(0, ...installs.map((s) => s['timeout-minutes']));
    expect(job['timeout-minutes']).toBeGreaterThanOrEqual(somme);
    for (const s of js) if (s['timeout-minutes'] !== undefined) expect(s['timeout-minutes']).toBeLessThan(job['timeout-minutes']);
  }
};

describe('workflow frontend-checks.yml', () => {
  const { wf, steps } = lireWorkflow('frontend-checks.yml');

  it('tourne à CHAQUE push sur main, sans filtre de chemins (un commit de plan seul compte)', () => {
    expect(wf.on.push.branches).toEqual(['main']);
    expect(wf.on.push.paths).toBeUndefined();
    expect(wf.on.push['paths-ignore']).toBeUndefined();
  });

  it('L296 — ne joue QUE ce que la porte ne peut pas dire : plan publié, PUIS build (fuites, dist), PUIS nginx', () => {
    expect(steps.filter((s) => s.run).map((s) => s.run)).toEqual([
      'npm ci --no-audit --no-fund',
      'node scripts/plan-data.mjs --check',
      'npm run build',
      'scripts/test-nginx-cache.sh',
    ]);
    // une étape ou un job sauté rendrait la CI verte sans avoir contrôlé
    for (const s of steps) {
      expect(s['continue-on-error']).toBeUndefined();
      expect(s.if).toBeUndefined();
    }
    for (const j of Object.values(wf.jobs)) {
      expect(j['continue-on-error']).toBeUndefined();
      expect(j.if).toBeUndefined();
    }
  });

  it('L296 — part à chaque push, sur une demande de fusion et à la main, rien d’autre', () => {
    expect(Object.keys(wf.on)).toEqual(['push', 'pull_request', 'workflow_dispatch']);
    expect(wf.on.pull_request ?? {}).toEqual({});
  });

  it('L245 — le build a son timeout, et le job vaut au moins la somme des timeouts d’étape', () => {
    expect(etapeDe(steps, /npm run build/)['timeout-minutes']).toBeGreaterThan(0);
    verifierTimeouts(wf);
  });

  it('ne conditionne pas les images : build.yml n’en dépend pas, deploy.sh ne le lit pas', () => {
    const build = readFileSync(`${root}/.github/workflows/build.yml`, 'utf8');
    expect(build).not.toMatch(/frontend-checks|workflow_run/);
    const deploy = readFileSync(`${root}/scripts/deploy.sh`, 'utf8');
    expect(deploy).not.toMatch(/frontend-checks/);
    expect(deploy).toMatch(/--workflow build\.yml/);
  });

  it('npm run build se termine par la vérification de fuite du plan sur l’application construite', () => {
    const pkg = JSON.parse(readFileSync(`${root}/frontend/package.json`, 'utf8'));
    expect(pkg.scripts.build).toMatch(/plan-data\.mjs --leaks dist\/frontend\/browser$/);
    expect(pkg.scripts.plan).toBe('node scripts/plan-data.mjs');
  });

  // L52 — la preuve de nginx.conf sur un vrai nginx n'était jouée qu'à la main.
  it('L52 — scripts/test-nginx-cache.sh est joué APRÈS le build (il sert dist) et à la racine du dépôt', () => {
    const at = steps.findIndex((s) => /scripts\/test-nginx-cache\.sh/.test(String(s.run ?? '')));
    const build = steps.findIndex((s) => /npm run build/.test(String(s.run ?? '')));
    expect(at, 'étape manquante').toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(build);
    expect(steps[at]['working-directory']).toBe('.');
    expect(steps[at]['continue-on-error']).toBeUndefined();
    expect(steps[at]['timeout-minutes']).toBeGreaterThan(0);
  });
});

describe('workflow controles-complets.yml (à la main, L296)', () => {
  const { wf, steps, jobDe } = lireWorkflow('controles-complets.yml');

  it('ne part QUE à la main : ni push, ni demande de fusion, ni horaire', () => {
    expect(Object.keys(wf.on)).toEqual(['workflow_dispatch']);
    for (const s of steps) expect(s['continue-on-error']).toBeUndefined();
    for (const j of Object.values(wf.jobs)) {
      expect(j['continue-on-error']).toBeUndefined();
      expect(j.if).toBeUndefined();
    }
  });

  // L188 — « Chromium pour l'acceptation de bout en bout » se bloquait (timeout du job à 10 min).
  describe('Chromium (L188)', () => {
    const idx = (pred) => steps.findIndex(pred);
    const cache = steps.find((s) => String(s.uses ?? '').startsWith('actions/cache/restore@'));
    const installs = steps.filter((s) => /playwright-core install/.test(String(s.run ?? '')));

    it('R1 — ~/.cache/ms-playwright est mis en cache, clé sur la version de playwright-core, AVANT l’installation', () => {
      expect(cache).toBeDefined();
      expect(cache.with.path).toBe('~/.cache/ms-playwright');
      expect(cache.id).toBeTruthy();
      expect(cache.with.key).toMatch(/playwright-core/);
      expect(cache.with.key).toMatch(/steps\.[\w-]+\.outputs\.\w+|hashFiles\(/);
      const versionStep = steps.find((s) => /playwright-core/.test(String(s.run ?? '')) && /GITHUB_OUTPUT/.test(String(s.run ?? '')));
      expect(versionStep, 'la version vient de node_modules, pas d’une valeur écrite en dur').toBeDefined();
      expect(idx((s) => s === versionStep)).toBeLessThan(idx((s) => s === cache));
      expect(idx((s) => s === cache)).toBeLessThan(idx((s) => installs.includes(s)));
    });

    it('R2 — cache trouvé : seules les dépendances système sont installées (install-deps) ; sinon install --with-deps', () => {
      const hit = installs.find((s) => /install-deps/.test(s.run));
      const miss = installs.find((s) => /install --with-deps/.test(s.run));
      expect(hit).toBeDefined();
      expect(miss).toBeDefined();
      expect(hit.if).toContain(`steps.${cache.id}.outputs.cache-hit == 'true'`);
      expect(miss.if).toContain(`steps.${cache.id}.outputs.cache-hit != 'true'`);
    });

    it('R5 — le cache est enregistré juste après l’installation (actions/cache/save), pas en fin de job : un e2e rouge ne l’empêche pas', () => {
      expect(steps.some((s) => String(s.uses ?? '').startsWith('actions/cache@')), 'actions/cache@ n’enregistre qu’en fin de job réussi').toBe(false);
      const save = steps.find((s) => String(s.uses ?? '').startsWith('actions/cache/save@'));
      expect(save).toBeDefined();
      expect(save.with.path).toBe(cache.with.path);
      expect(save.with.key).toBe(cache.with.key);
      expect(save.if).toContain(`steps.${cache.id}.outputs.cache-hit != 'true'`);
      const miss = installs.find((s) => /install --with-deps/.test(s.run));
      const e2e = idx((s) => /test:e2e/.test(String(s.run ?? '')));
      expect(idx((s) => s === save)).toBeGreaterThan(idx((s) => s === miss));
      expect(idx((s) => s === save)).toBeLessThan(e2e);
    });

    it('R3 — chaque étape d’installation a son propre timeout, plus court que celui du job', () => {
      expect(installs.length).toBeGreaterThan(0);
      for (const s of installs) {
        expect(s['timeout-minutes']).toBeGreaterThan(0);
        expect(s['timeout-minutes']).toBeLessThan(jobDe(s)['timeout-minutes']);
      }
    });

    it('R4 — la durée de l’étape est écrite dans le journal (mesure avant/après)', () => {
      for (const s of installs) expect(String(s.run)).toMatch(/SECONDS|date \+%s/);
    });
  });

  // L245 — le job (10 min) était annulé pendant les e2e (~7 min observées, 428 s en local le 22-11).
  // L256 — e2e sortis dans un job matriciel ; le délai de leur étape se mesure sur la table des durées (bloc L256).
  describe('timeouts (L245)', () => {
    const step = (re) => steps.find((s) => re.test(String(s.run ?? '')));

    it('R2 — Vitest et le build ont chacun leur timeout (une étape trop longue échoue sur son nom)', () => {
      expect(step(/npx vitest run/)['timeout-minutes']).toBeGreaterThan(0);
      for (const s of steps.filter((s) => /npm run build/.test(String(s.run ?? '')))) expect(s['timeout-minutes']).toBeGreaterThan(0);
    });

    it('R3 — chaque job vaut au moins la somme des timeouts d’étape d’un même passage (installations de Chromium : l’une ou l’autre)', () => {
      verifierTimeouts(wf);
    });
  });

  // L256 — l'étape e2e a dépassé ses 12 min sur 05480b1 : les e2e sont partagés entre les jobs d'une matrice.
  describe('e2e en parties parallèles (L256)', () => {
    const e2e = steps.find((s) => /test:e2e/.test(String(s.run ?? '')));
    const job = jobDe(e2e);
    const parties = job.strategy?.matrix?.partie ?? [];

    it('R1 — un job matriciel par partie (1..n), sans fail-fast, chaque partie dit laquelle elle joue (E2E_PARTIE=k/n)', () => {
      expect(parties.length).toBeGreaterThanOrEqual(2);
      expect(parties).toEqual(parties.map((_, i) => i + 1));
      expect(job.strategy['fail-fast']).toBe(false);
      expect(e2e.env.E2E_PARTIE).toBe(`\${{ matrix.partie }}/${parties.length}`);
      expect(job.if).toBeUndefined();
    });

    it('R2 — le job e2e construit lui-même l’application avant les e2e (il ne dépend pas de l’autre job)', () => {
      const js = job.steps;
      const build = js.findIndex((s) => /npm run build/.test(String(s.run ?? '')));
      expect(js.findIndex((s) => /npm ci/.test(String(s.run ?? '')))).toBeLessThan(build);
      expect(build).toBeGreaterThan(-1);
      expect(build).toBeLessThan(js.indexOf(e2e));
      expect(job.needs).toBeUndefined();
    });

    it('R3 — chaque partie garde ses artefacts sous un nom à elle (sinon le second envoi échoue)', () => {
      const art = job.steps.find((s) => String(s.uses ?? '').startsWith('actions/upload-artifact@'));
      expect(art.if).toBe('always()');
      expect(art.with.name).toMatch(/\$\{\{ matrix\.partie \}\}/);
    });

    it('R4 — le timeout de l’étape e2e vaut au moins ×1,5 la partie la plus longue attendue en CI (table × facteurCi, L260)', () => {
      const plusLongue = Math.max(...partager(e2eConfig.test.include, parties.length, dureesMesurees(), frontend).map((p) => p.secondes));
      expect(e2e['timeout-minutes'] * 60).toBeGreaterThanOrEqual(plusLongue * budget.facteurCi * 1.5);
    });
  });

  // L260 (D-33 de cadence, étude du 25-11 §5 P7) — 12 à 15 min d'attente de CI par livraison ; cible ≤ 7 min. Les jobs
  // tournent en parallèle : la CI dure ce que dure le plus long, estimé depuis scripts/e2e-durees.json (budget).
  describe('budget de durée de la CI (L260)', () => {
    const e2e = steps.find((s) => /test:e2e/.test(String(s.run ?? '')));
    const job = jobDe(e2e);
    const parties = job.strategy.matrix.partie;
    const { cibleSecondes, facteurCi, surcoutJobSecondes } = budget;

    it('R1 — le job e2e le plus long tient dans la cible : installation + facteurCi × la plus longue partie (durées de la table)', () => {
      expect(cibleSecondes).toBeLessThanOrEqual(7 * 60);
      // Garde-fous des constantes : un facteur sous 1 ou une installation gratuite feraient passer n'importe quoi.
      expect(facteurCi).toBeGreaterThanOrEqual(1);
      expect(surcoutJobSecondes).toBeGreaterThanOrEqual(60);
      const secondes = partager(e2eConfig.test.include, parties.length, dureesMesurees(), frontend).map((p) => p.secondes);
      const pire = surcoutJobSecondes + facteurCi * Math.max(...secondes);
      expect(pire, `job e2e estimé à ${Math.round(pire)} s (parties : ${secondes.join(', ')} s de table) : ajouter une partie à la matrice`).toBeLessThanOrEqual(cibleSecondes);
    });

    it('R2 — aucun fichier e2e ne dépasse à lui seul la cible (sinon aucun partage ne suffit : le couper, comme search-hint-balayage)', () => {
      const durees = dureesMesurees();
      const trop = Object.entries(durees).filter(([, s]) => surcoutJobSecondes + facteurCi * s > cibleSecondes);
      expect(trop).toEqual([]);
      // chaque configuration du balayage de la barre a son fichier, joué par la liste des e2e
      const helper = readFileSync(`${frontend}/src/app/layout/main-layout/search-hint-balayage.ts`, 'utf8');
      const table = helper.slice(helper.indexOf('CONFIGS_BALAYAGE = {'), helper.indexOf('} as const'));
      const cles = [...table.matchAll(/^\s+'?([\w-]+)'?: \{/gm)].map((m) => m[1]);
      expect(cles.length).toBeGreaterThanOrEqual(5);
      const inclus = e2eConfig.test.include.map((f) => f.split(/[\\/]/).pop());
      for (const cle of cles) {
        const nom = `search-hint-balayage-${cle}.e2e.spec.ts`;
        expect(inclus, nom).toContain(nom);
        expect(readFileSync(`${frontend}/src/app/layout/main-layout/${nom}`, 'utf8')).toContain(`balayerLaBarre('${cle}')`);
      }
    });

    it('R3 — le job de contrôles (tests Vitest + build) tient aussi dans la cible au dernier relevé de la CI, et ne joue pas les e2e', () => {
      const releve = JSON.parse(readFileSync(`${frontend}/scripts/e2e-durees.json`, 'utf8')).ci.at(-1);
      expect(releve.testsEtBuild).toBeLessThanOrEqual(cibleSecondes);
      const vitest = steps.find((s) => /npx vitest run/.test(String(s.run ?? '')));
      expect(jobDe(vitest)).not.toBe(job);
      expect(vitest.run).toContain(`--exclude '**/*.e2e.spec.ts'`);
    });
  });

  // L260 (revue de code) — le README annonçait encore job e2e 30 min / e2e 15 après le passage à 25 / 10.
  it('L260 — les « Timeouts actuels » du README sont ceux du workflow', () => {
    const readme = readFileSync(`${root}/README.md`, 'utf8');
    const m = readme.match(
      /Timeouts actuels : « Contrôles frontend » (\d+) min \(build (\d+), nginx (\d+)\) ; à la main, job de tests (\d+) min \(Vitest (\d+)\) ; job e2e (\d+) min \(build (\d+), Chromium (\d+), e2e (\d+),/,
    );
    expect(m, 'phrase « Timeouts actuels : … » introuvable ou reformulée dans README.md').not.toBeNull();
    const lu = m.slice(1).map(Number);
    const t = (re, job) => (job ?? steps).find((s) => re.test(String(s.run ?? '')))['timeout-minutes'];
    const vitest = steps.find((s) => /npx vitest run/.test(String(s.run ?? '')));
    const e2e = steps.find((s) => /test:e2e/.test(String(s.run ?? '')));
    const leger = lireWorkflow('frontend-checks.yml');
    const nginx = etapeDe(leger.steps, /test-nginx-cache\.sh/);
    const jobE2e = jobDe(e2e);
    const installs = jobE2e.steps.filter((s) => /playwright-core install/.test(String(s.run ?? ''))).map((s) => s['timeout-minutes']);
    expect(new Set(installs).size, 'les deux installations de Chromium n’ont plus le même timeout : préciser le README').toBe(1);
    expect(lu).toEqual([
      leger.jobDe(nginx)['timeout-minutes'],
      t(/npm run build/, leger.steps),
      nginx['timeout-minutes'],
      jobDe(vitest)['timeout-minutes'],
      vitest['timeout-minutes'],
      jobE2e['timeout-minutes'],
      t(/npm run build/, jobE2e.steps),
      installs[0],
      e2e['timeout-minutes'],
    ]);
  });

  // L289 (revue L261, 07-12) — cadence analyse ne tournait que dans la porte de `cadence run` : un commit poussé hors run
  // pouvait ajouter une erreur de type dans un spec (tsc-frontend-tests) sans que rien ne rougisse. Recette de
  // docs/analyse.md de cadence : `cadence analyse --contre <commit de départ>`. L296 : à la main seulement, le départ est
  // l'entrée `contre` (github.event.before n'existe pas sur workflow_dispatch).
  describe('cadence analyse en CI (L289)', () => {
    const etape = steps.find((s) => /cadence analyse/.test(String(s.run ?? '')));
    const job = etape && jobDe(etape);
    const cadenceYaml = parse(readFileSync(`${root}/cadence.yaml`, 'utf8'));

    it('R1 — une étape joue `cadence analyse --contre`, dans un job à l’historique complet, à la racine du dépôt', () => {
      expect(etape, 'aucune étape ne joue cadence analyse').toBeDefined();
      const checkout = job.steps.find((s) => String(s.uses ?? '').startsWith('actions/checkout@'));
      expect(checkout.with?.['fetch-depth']).toBe(0);
      expect(etape['working-directory'] ?? job.defaults?.run?.['working-directory'] ?? '.').toBe('.');
      expect(etape.run).toMatch(/cadence analyse \$\{AVANT:\+--contre "\$AVANT"\}/);
      expect(etape.run).not.toMatch(/--contre\s+"?origin\//);
      expect(etape.run).not.toMatch(/\|\|\s*true\s*$/m);
      expect(etape['continue-on-error']).toBeUndefined();
      expect(job.if).toBeUndefined();
    });

    it('R2 — le point de départ est l’entrée `contre`, facultative, passée par l’environnement (jamais dans le script)', () => {
      expect(wf.on.workflow_dispatch.inputs.contre.required).toBe(false);
      expect(etape.env.CONTRE).toBe('${{ inputs.contre }}');
      expect(etape.env.DEFAUT).toBe('${{ github.event.repository.default_branch }}');
      expect(etape.run).not.toMatch(/\$\{\{/);
    });

    it('R3 — cadence vient du registre npm à une version EXACTE (le paquet « cadence » tout court est celui d’un autre)', () => {
      expect(etape.run).toMatch(/npx --yes --package="@sylad\/cadence@\$CADENCE_VERSION" cadence analyse/);
      expect(String(etape.env.CADENCE_VERSION)).toMatch(/^\d+\.\d+\.\d+$/);
      expect(etape.run).not.toMatch(/npx (--yes )?cadence\b/);
    });

    it('R4 — chaque dossier d’un outil de la clé analyse: de cadence.yaml a ses dépendances installées avant l’analyse', () => {
      const dirs = [...new Set(cadenceYaml.analyse.map((o) => o.dir ?? '.'))];
      expect(cadenceYaml.analyse.map((o) => o.name)).toContain('tsc-frontend-tests');
      const avant = job.steps.slice(0, job.steps.indexOf(etape));
      for (const dir of dirs) {
        const ci = avant.find((s) => /npm ci/.test(String(s.run ?? '')) && (s['working-directory'] ?? '.') === dir);
        expect(ci, `npm ci manquant dans ${dir} avant cadence analyse`).toBeDefined();
      }
    });

    it('R5 — l’analyse a son timeout, et la version de Node du projet (cadence exige ≥ 22.18)', () => {
      expect(etape['timeout-minutes']).toBeGreaterThan(0);
      const node = job.steps.find((s) => String(s.uses ?? '').startsWith('actions/setup-node@'));
      expect(node.with['node-version-file']).toBe('.nvmrc');
      const [maj, min] = readFileSync(`${root}/.nvmrc`, 'utf8').trim().split('.').map(Number);
      expect(maj > 22 || (maj === 22 && min >= 18)).toBe(true);
    });

    // Le script de l'étape, joué tel qu'écrit dans le workflow, avec un faux npx qui note ses arguments et rend le code
    // demandé : chaque branche du choix du point de départ, et le code de cadence qui devient celui de l'étape.
    describe('R6 — le script de l’étape, joué dans des dépôts jetables', () => {
      const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
      const depot = () => {
        const dir = mkdtempSync(join(tmpdir(), 'l289-'));
        const origine = join(dir, 'origine.git');
        const travail = join(dir, 'travail');
        git(dir, 'init', '-q', '--bare', '-b', 'main', origine);
        git(dir, 'clone', '-q', origine, travail);
        for (const [k, v] of [['user.name', 't'], ['user.email', 't@t'], ['commit.gpgsign', 'false']]) git(travail, 'config', k, v);
        const commit = (m) => {
          writeFileSync(join(travail, 'f.txt'), m);
          git(travail, 'add', '.');
          git(travail, 'commit', '-q', '-m', m);
          return git(travail, 'rev-parse', 'HEAD');
        };
        const bin = join(dir, 'bin');
        execFileSync('mkdir', [bin]);
        writeFileSync(join(bin, 'npx'), '#!/bin/sh\nprintf "%s\\n" "$@" > "$NPX_ARGS"\nexit "${NPX_CODE:-0}"\n');
        chmodSync(join(bin, 'npx'), 0o755);
        return { dir, travail, commit, bin };
      };
      const jouer = (d, env) => {
        const args = join(d.dir, 'args.txt');
        rmSync(args, { force: true });
        const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', etape.run], {
          cwd: d.travail,
          encoding: 'utf8',
          env: { PATH: `${d.bin}:${process.env.PATH ?? '/usr/bin:/bin'}`, HOME: process.env.HOME ?? tmpdir(), NPX_ARGS: args, CADENCE_VERSION: '9.9.9', DEFAUT: 'main', ...env },
        });
        let lus = [];
        try {
          lus = readFileSync(args, 'utf8').trim().split('\n');
        } catch {}
        return { code: r.status, erreurs: r.stderr, args: lus, contre: lus.includes('--contre') ? lus[lus.indexOf('--contre') + 1] : null };
      };
      let d;
      let a;
      let b;
      let c;
      beforeAll(() => {
        d = depot();
        a = d.commit('a');
        b = d.commit('b');
        git(d.travail, 'push', '-q', 'origin', 'main');
        c = d.commit('c');
        git(d.travail, 'push', '-q', 'origin', 'main');
      });
      afterAll(() => rmSync(d.dir, { recursive: true, force: true }));

      it('départ demandé : jugé contre lui (sha court compris), pas contre HEAD~1 ni origin/main', () => {
        for (const CONTRE of [a, a.slice(0, 10)]) {
          const r = jouer(d, { CONTRE });
          expect(r.code).toBe(0);
          expect(r.args.slice(0, 5)).toEqual(['--yes', '--package=@sylad/cadence@9.9.9', 'cadence', 'analyse', '--contre']);
          expect(r.contre).toBe(a);
          expect(r.contre).not.toBe(b);
        }
      });

      it('départ demandé mais introuvable : rouge et nommé, cadence n’est pas lancée contre un autre commit', () => {
        const r = jouer(d, { CONTRE: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef' });
        expect(r.code).toBe(1);
        expect(r.erreurs).toContain('deadbeef');
        expect(r.args).toEqual([]);
      });

      // Revue de L296 : le sha du commit à contrôler donné comme départ (0a286c0 sur lui-même) passait sans rien comparer.
      it('L297 — départ égal au commit jugé (sha entier, court, nom de branche) : rouge, cadence n’est pas lancée ; vide, comme conseillé, ou son parent : lancée', () => {
        for (const CONTRE of [c, c.slice(0, 10), 'main', 'HEAD']) {
          const r = jouer(d, { CONTRE });
          expect(r.code, CONTRE).toBe(1);
          expect(r.erreurs, CONTRE).toContain('commit jugé lui-même');
          expect(r.args, CONTRE).toEqual([]);
        }
        for (const CONTRE of ['', b]) {
          const r = jouer(d, { CONTRE });
          expect(r.code).toBe(0);
          expect(r.contre).toBe(b);
        }
      });

      it('L297 — branche en retard sur main : un départ postérieur est refusé (le commit jugé y est déjà), l’entrée vide prend le parent', () => {
        git(d.travail, 'checkout', '-q', '-b', 'retard', b);
        try {
          for (const CONTRE of [c, c.slice(0, 10), 'origin/main']) {
            const r = jouer(d, { CONTRE });
            expect(r.code, CONTRE).toBe(1);
            expect(r.erreurs, CONTRE).toContain('ou un commit postérieur');
            expect(r.args, CONTRE).toEqual([]);
          }
          expect(jouer(d, { CONTRE: '' }).contre).toBe(a);
        } finally {
          git(d.travail, 'checkout', '-q', 'main');
        }
      });

      it('cadence rouge (1) ou empêchée (2) : l’étape rend le même code', () => {
        expect(jouer(d, { CONTRE: a, NPX_CODE: '1' }).code).toBe(1);
        expect(jouer(d, { CONTRE: a, NPX_CODE: '2' }).code).toBe(2);
      });

      it('sans départ, sur main : son parent', () => {
        expect(jouer(d, { CONTRE: '' }).contre).toBe(b);
      });

      it('sans départ, sur une autre branche que main : comparée à origin/main ; un départ demandé l’emporte', () => {
        git(d.travail, 'checkout', '-q', '-b', 'branche');
        d.commit('d');
        try {
          expect(jouer(d, { CONTRE: '' }).contre).toBe('origin/main');
          expect(jouer(d, { CONTRE: c }).contre).toBe(c);
        } finally {
          git(d.travail, 'checkout', '-q', 'main');
        }
      });
    });
  });

});

// L296 (D-135) — la CI ne rejoue plus la porte : ce qui lui est retiré doit rester joué par la porte.
describe('la porte joue ce que la CI ne rejoue plus (L296)', () => {
  const { steps: complets } = lireWorkflow('controles-complets.yml');
  const cadence = parse(readFileSync(`${root}/cadence.yaml`, 'utf8'));

  it('Vitest : la même commande, dans porte.test ; à la main, avec l’historique que lit la preuve du 09-12', () => {
    const { wf } = lireWorkflow('controles-complets.yml');
    expect(wf.jobs.tests.steps.find((s) => /^actions\/checkout@/.test(s.uses ?? '')).with['fetch-depth']).toBe(0);
    expect(cadence.porte.test.find((p) => p.dir === 'frontend').run).toBe(etapeDe(complets, /npx vitest run/).run);
  });

  // L292 : les e2e sont une partie de porte.test, que `cadence verify --gate` joue en entier après porte.build (le dist) ;
  // un run joue run.fastGate à la place de porte.test. Dans porte.build, ils seraient rejoués à chaque porte d'un run.
  // L299 : `run` lance toute la liste en parts parallèles (e2e-parallele.test.mjs) ; `replay` passe par le même script, donc par les mêmes règles de verdict.
  it('L292, L299 — e2e : la liste ENTIÈRE (sans E2E_PARTIE), dernière partie de porte.test ; plus dans porte.build, qui produit le dist', () => {
    const e2e = cadence.porte.test.at(-1);
    expect(e2e.dir).toBe('frontend/src');
    expect(e2e.run).toBe('node ../scripts/e2e-parallele.mjs');
    expect(existsSync(`${root}/${e2e.dir}/../scripts/e2e-parallele.mjs`)).toBe(true);
    expect(JSON.parse(readFileSync(`${frontend}/package.json`, 'utf8')).scripts['test:e2e']).toBe('vitest run -c vitest.e2e.config.ts');
    expect(e2e.replay).toBe('node ../scripts/e2e-parallele.mjs {files}');
    expect(cadence.porte.test.map((p) => p.dir)).toEqual(['backend', 'frontend', 'frontend/src']);
    expect(cadence.porte.build).toMatch(/\(cd frontend && npm run build\)$/);
    expect(cadence.porte.build).not.toMatch(/e2e/i);
  });

  // 30-12 : deux parties sur « frontend », et `cadence verify --gate` refusait cadence.yaml (« dir invalide […] chemin relatif,
  // sans « .. », unique ») : un run vert n'aurait pas pu être livré.
  it('L292 — porte.test : le dir de chaque partie est relatif, sans « .. », unique et existant', () => {
    const dirs = cadence.porte.test.map((p) => p.dir);
    expect(dirs.filter((d) => d.startsWith('/') || d.split('/').includes('..') || !existsSync(`${root}/${d}`))).toEqual([]);
    expect(new Set(dirs).size).toBe(dirs.length);
  });

  // La porte les lance depuis frontend/src, `npm run test:e2e` et la CI depuis frontend.
  it('L292 — aucun e2e ne dépend du dossier de lancement', () => {
    const e2e = readdirSync(`${frontend}/src`, { recursive: true }).map(String).filter((f) => /\.(e2e|acceptation)\.spec\.ts$/.test(f));
    expect(e2e.length).toBeGreaterThan(50);
    expect(e2e.filter((f) => readFileSync(`${frontend}/src/${f}`, 'utf8').includes('process.cwd()'))).toEqual([]);
  });

  it('L292 — run.fastGate : forme longue, lancée à la racine pour couvrir les deux paquets, sur un script qui existe', () => {
    const { command, dir, full } = cadence.run.fastGate;
    expect(command).toBe('node scripts/porte-rapide.mjs {files}');
    expect(dir).toBeUndefined();
    expect(existsSync(`${root}/scripts/porte-rapide.mjs`)).toBe(true);
    // Ce qui change la sélection ou l'installation joue la suite entière ; un chemin faux ne protégerait rien.
    expect(full.filter((f) => !existsSync(`${root}/${f}`))).toEqual([]);
    for (const p of ['backend', 'frontend']) for (const f of ['package.json', 'package-lock.json', 'vitest.config.ts', 'tsconfig.json']) expect(full).toContain(`${p}/${f}`);
    expect(full).toEqual(expect.arrayContaining(['frontend/vitest.e2e.config.ts', 'frontend/scripts/acceptation-runner.mjs', 'frontend/scripts/e2e-parallele.mjs', 'frontend/scripts/e2e-parties.mjs', 'scripts/porte-rapide.mjs', '.nvmrc']));
  });

  // Relecture de L292 : un run ne joue que les e2e modifiés ; un outil que beaucoup d'e2e partagent les fait tous jouer.
  it('L292 — run.fastGate.full : les outils partagés par au moins dix e2e, et ce que pose leur setup', () => {
    const { full } = cadence.run.fastGate;
    const e2e = readdirSync(`${frontend}/src`, { recursive: true }).map(String).filter((f) => f.endsWith('.e2e.spec.ts'))
      .map((f) => readFileSync(`${frontend}/src/${f}`, 'utf8'));
    const outils = readdirSync(`${frontend}/src/testing`).filter((f) => /\.ts$/.test(f) && !f.endsWith('.spec.ts'));
    const partages = outils.filter((f) => e2e.filter((t) => t.includes(`testing/${f.slice(0, -3)}'`)).length >= 10);
    expect(partages).toContain('dist-server.ts');
    expect(full).toEqual(expect.arrayContaining([...partages, 'e2e-setup.ts', 'reseau-change.ts'].map((f) => `frontend/src/testing/${f}`)));
  });

  it('analyse : les cinq outils sont déclarés sous analyse:, la clé que lit la porte, avec leur dossier et leur commande', () => {
    const eslint = 'npx eslint -f json .';
    const tsc = (projet) => `npx tsc --noEmit --pretty false -p ${projet}`;
    expect(cadence.analyse.map((o) => [o.name, o.dir, o.command, o.format])).toEqual([
      ['eslint-backend', 'backend', eslint, 'eslint-json'],
      ['tsc-backend', 'backend', tsc('tsconfig.json'), 'tsc'],
      ['eslint-frontend', 'frontend', eslint, 'eslint-json'],
      ['tsc-frontend', 'frontend', tsc('tsconfig.app.json'), 'tsc'],
      ['tsc-frontend-tests', 'frontend', tsc('tsconfig.spec.json'), 'tsc'],
    ]);
  });

  // Revue de L296 : `cadence verify --gate` ne joue que `porte` (étapes « build » et « tests »), pas la clé analyse: —
  // une erreur de type dans un spec corrigé à la main passait la porte, puis la CI. Le plan périmé du 09-12 et son
  // parent, plus bas, jouent la commande entière.
  // L298 : au sha d'origin/main, pas à son nom ; l'effet est joué par porte-analyse-l298.test.mjs.
  it('L297 — analyse : porte.build la joue elle-même, contre le sha d’origin/main et sur tous les outils, avant les builds', () => {
    const etapes = cadence.porte.build.split(' && (cd backend')[0].split(' && ');
    expect(etapes.at(-1)).toBe('cadence analyse --contre "$(git rev-parse origin/main)"');
  });

  it('cadence deliver (deliver.ci: github) : les deux workflows de chaque push gardent leur nom et n’ont aucun filtre', () => {
    expect(cadence.deliver.ci).toBe('github');
    const chaquePush = readdirSync(WORKFLOWS)
      .map((f) => lireWorkflow(f).wf)
      .filter((wf) => wf.on.push && !wf.on.push.paths && !wf.on.push['paths-ignore'])
      .map((wf) => wf.name);
    expect(chaquePush.sort()).toEqual(['Build & push to GHCR', 'Contrôles frontend']);
  });

  // Données réelles : le plan, les Nouveautés et plan.json tels que commités le 09-12. 005f36030a (« plan: L287 et L291
  // vérifiés en prod (UX) et terminés ») a rendu « Plan publié à jour » rouge ; son parent 2c2c336b2b était à jour.
  describe('le plan périmé du 09-12 (005f36030a)', () => {
    const PERIME = '005f36030a';
    const A_JOUR = '2c2c336b2b';
    const FICHIERS = ['.cadence/raf.yaml', 'frontend/public/plan-data/plan.json', 'frontend/public/nouveautes-data/nouveautes.json'];
    const dossiers = [];
    const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
    const analyseDe = (dir) => `cadence analyse --contre ${git(dir, 'rev-parse', 'HEAD')}`;
    /** Le dépôt réduit à ce que lit le contrôle, au commit donné, avec le plan-data.mjs d'aujourd'hui. */
    const depotAu = (sha) => {
      const dir = mkdtempSync(join(tmpdir(), 'l296-'));
      dossiers.push(dir);
      for (const f of FICHIERS) {
        mkdirSync(dirname(join(dir, f)), { recursive: true });
        writeFileSync(join(dir, f), execFileSync('git', ['show', `${sha}:${f}`], { cwd: root, maxBuffer: 1 << 28 }));
      }
      for (const d of ['frontend/scripts', 'backend', 'bin']) mkdirSync(join(dir, d), { recursive: true });
      copyFileSync(`${frontend}/scripts/plan-data.mjs`, join(dir, 'frontend/scripts/plan-data.mjs'));
      symlinkSync(`${frontend}/node_modules`, join(dir, 'frontend/node_modules'));
      writeFileSync(join(dir, 'bin/npm'), `#!/bin/sh\necho "$(basename "$PWD") $*" >> "${dir}/npm.txt"\n`);
      writeFileSync(join(dir, 'bin/cadence'), `#!/bin/sh\necho "cadence $*" >> "${dir}/npm.txt"\nexit "\${CADENCE_CODE:-0}"\n`);
      for (const f of ['npm', 'cadence']) chmodSync(join(dir, 'bin', f), 0o755);
      // origin/main, que lit porte.build (L298).
      git(dir, 'init', '-q');
      git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'envoyé');
      git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
      return dir;
    };
    const lancer = (dir, cwd, shell, commande, env = {}) =>
      spawnSync(shell[0], [...shell.slice(1), commande], { cwd, encoding: 'utf8', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, ...env } });
    /** Une étape du workflow : bash -e, dans frontend/. */
    const jouer = (dir, commande) => lancer(dir, join(dir, 'frontend'), ['bash', '-eo', 'pipefail', '-c'], commande);
    /** porte.build : shell ordinaire, sans -e — seuls les && de la commande l'arrêtent. */
    const jouerPorte = (dir, env) => lancer(dir, dir, ['sh', '-c'], cadence.porte.build, env);
    const etape = etapeDe(lireWorkflow('frontend-checks.yml').steps, /plan-data\.mjs --check/).run;
    afterAll(() => dossiers.forEach((d) => rmSync(d, { recursive: true, force: true })));

    it('CI : l’étape rend 1 sur ce commit, 0 sur son parent ; la commande conseillée le répare', () => {
      const dir = depotAu(PERIME);
      const r = jouer(dir, etape);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('npm run plan');
      expect(jouer(dir, JSON.parse(readFileSync(`${frontend}/package.json`, 'utf8')).scripts.plan).status).toBe(0);
      expect(jouer(dir, etape).status).toBe(0);
      const sain = depotAu(A_JOUR);
      expect(jouer(sain, etape).status).toBe(0);
    });

    it('porte : porte.build s’arrête sur ce commit avant tout build ; à jour, elle joue l’analyse puis les deux builds, sans les e2e (porte.test, L292)', () => {
      const dir = depotAu(PERIME);
      expect(jouerPorte(dir).status).toBe(1);
      expect(existsSync(join(dir, 'npm.txt'))).toBe(false);
      const sain = depotAu(A_JOUR);
      expect(jouerPorte(sain).status).toBe(0);
      expect(readFileSync(join(sain, 'npm.txt'), 'utf8').trim().split('\n')).toEqual([analyseDe(sain), 'backend run build', 'frontend run build']);
    });

    it('L297 — porte : une analyse rouge (1, violation neuve) ou empêchée (2) l’arrête avec son code, avant tout build', () => {
      for (const code of [1, 2]) {
        const dir = depotAu(A_JOUR);
        // Contrôle du plan vert d'office : ce cas ne dépend pas de ce que plan-data.mjs importe aujourd'hui.
        writeFileSync(join(dir, 'bin/node'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
        expect(jouerPorte(dir, { CADENCE_CODE: String(code) }).status).toBe(code);
        expect(readFileSync(join(dir, 'npm.txt'), 'utf8').trim()).toBe(analyseDe(dir));
      }
    });
  });
});

// Revue de L296 : un commentaire disait que la porte joue les tests avant le build. Ses étapes sont, dans l'ordre, « build »
// puis « tests » (relevé par la revue de L296, registre parent, hors de ce dépôt) : le dist y est donc construit et contrôlé.
it('L297 — aucun script du frontend ne dit que la porte joue les tests avant le build', () => {
  const FAUX = /porte\s[^.;:]{0,40}\btests\s+avant\s+(?:le|les|son|ses)\s+builds?/i;
  for (const phrase of ['la porte joue les tests avant le build', 'La porte lance les tests avant le build']) expect(phrase).toMatch(FAUX);
  expect('La porte construit avant les tests').not.toMatch(FAUX);
  const scripts = readdirSync(`${frontend}/scripts`).filter((f) => f.endsWith('.mjs'));
  expect(scripts).toContain('polices-dist.test.mjs');
  const texte = (f) => readFileSync(`${frontend}/scripts/${f}`, 'utf8').replace(/\n\s*\/\/ ?/g, ' ');
  expect(scripts.filter((f) => f !== 'ci-frontend-checks.test.mjs' && FAUX.test(texte(f)))).toEqual([]);
});
