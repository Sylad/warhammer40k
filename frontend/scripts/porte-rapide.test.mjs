// L292 — porte rapide d'un run (scripts/porte-rapide.mjs) : la sélection sur les fichiers réels du dépôt, le lanceur avec un
// faux npx dans un dépôt réduit. Tourne dans porte.test (partie frontend) et controles-complets.yml.
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { selectionner } from '../../scripts/porte-rapide.mjs';

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

describe('sélection, sur le dépôt', () => {
  it('un lot des deux paquets : chacun reçoit ses fichiers, relatifs à son dossier', () => {
    const s = selectionner(['backend/src/modules/units/units.controller.ts', 'frontend/src/app/features/series/series-constantes.ts', 'CLAUDE.md']);
    expect(s.backend).toContain('src/modules/units/units.controller.ts');
    expect(s.frontend).toContain('src/app/features/series/series-constantes.ts');
    expect(s.frontend).not.toContain('src/modules/units/units.controller.ts');
    expect(s.e2e).toEqual([]);
  });

  it('un chemin absolu ou en ./ vaut le chemin relatif', () => {
    const f = 'backend/src/modules/units/units.controller.ts';
    expect(selectionner([join(root, f)])).toEqual(selectionner([f]));
    expect(selectionner([`./${f}`])).toEqual(selectionner([f]));
  });

  it('une donnée du seed : le service qui la nomme et les tests qui la lisent, des deux côtés', () => {
    const s = selectionner(['backend/seed/units.json']);
    expect(s.backend).toContain('src/modules/units/units.service.ts');
    expect(s.backend).toContain('src/modules/units/units-urls-l252.spec.ts');
    expect(s.frontend).toContain('src/app/features/gallery/gallery-oeuvres-seed-l147.spec.ts');
  });

  it('un fichier lu par son nom (.scss) : le test qui le lit ; un .md cité ne tire que des tests', () => {
    expect(selectionner(['frontend/src/styles/_gallery-filtres.scss']).frontend).toContain('src/styles/component-styles.spec.ts');
    const md = selectionner(['docs/densite/regles.md']);
    expect(md.frontend.filter((f) => !/\.(spec\.ts|test\.mjs)$/.test(f))).toEqual([]);
  });

  it('les tests qui parcourent un dossier et ceux de frontend/scripts accompagnent toute sélection non vide', () => {
    const s = selectionner(['backend/src/modules/units/units.controller.ts']);
    expect(s.frontend).toContain('scripts/liens.test.mjs');
    expect(s.frontend).toContain('src/styles/plancher-texte-l236.spec.ts');
  });

  it('e2e : seulement celui que le lot touche, jamais par citation ; une acceptation de navigateur en est un', () => {
    const e2e = 'src/app/features/series/romans-actions-l288.e2e.spec.ts';
    const accept = 'src/app/features/videos/videos-ouvrir-l47.acceptation.spec.ts';
    expect(selectionner([`frontend/${e2e}`])).toMatchObject({ e2e: [e2e] });
    expect(selectionner([`frontend/${accept}`]).e2e).toEqual([accept]);
    const code = selectionner(['frontend/src/app/features/series/series.component.ts', 'frontend/public/jeux-data/jeux.json']);
    expect(code.e2e).toEqual([]);
    expect(code.frontend.filter((f) => f.endsWith('.e2e.spec.ts') || f === accept)).toEqual([]);
  });

  // Relecture de L292 : ce test lit la liste des e2e et refuse `networkidle` dans chacun.
  it('un e2e touché amène les tests qui surveillent les e2e', () => {
    const s = selectionner(['frontend/src/app/features/plan/plan.e2e.spec.ts']);
    expect(s.frontend).toContain('src/testing/page-reglee.spec.ts');
    expect(s.frontend).toContain('scripts/e2e-parties.test.mjs');
  });

  // Relecture de L292 : attentes-qa-l285.spec.ts lit `features/${d}/${d}.component.ts`, avec d = 'primarch-detail'.
  it('un test qui compose le chemin du fichier touché à partir de son nom sans extension est retenu', () => {
    const s = selectionner(['frontend/src/app/features/primarch-detail/primarch-detail.component.ts']);
    expect(s.frontend).toContain('src/app/features/attentes-qa-l285.spec.ts');
  });

  it('une acceptation encore rouge (vert: false) n’est jamais jouée, touchée ou citant le fichier ; verte, elle l’est', () => {
    const depot = mkdtempSync(join(tmpdir(), 'l292-rouge-'));
    try {
      const ecrire = (f, t) => { mkdirSync(dirname(join(depot, f)), { recursive: true }); writeFileSync(join(depot, f), t); };
      const accept = 'frontend/src/x.acceptation.spec.ts';
      ecrire('frontend/src/a.scss', '');
      ecrire(accept, "readFileSync('a.scss')");
      const fiche = (vert) => ecrire('docs/specs/x/acceptation-L1.json', JSON.stringify({ vert, fichiers: [accept] }));
      fiche(false);
      expect(selectionner(['frontend/src/a.scss', accept], depot).frontend).toEqual([]);
      fiche(true);
      expect(selectionner(['frontend/src/a.scss'], depot).frontend).toEqual(['src/x.acceptation.spec.ts']);
    } finally {
      rmSync(depot, { recursive: true, force: true });
    }
  });

  it('une donnée publique : les tests qui ne nomment que son dossier', () => {
    const texte = readFileSync(join(root, 'frontend/src/app/features/nouveautes/nouveautes-data.spec.ts'), 'utf8');
    expect(texte).toContain('nouveautes-data');
    expect(texte).not.toContain('tailles-inconnues.json');
    expect(selectionner(['frontend/public/nouveautes-data/tailles-inconnues.json']).lies).toBeGreaterThan(0);
  });

  it('un fichier que rien ne lit : sélection vide', () => {
    expect(selectionner(['docs/inconnu-l292-' + 'x.txt'])).toEqual({ lies: 0, backend: [], frontend: [], e2e: [] });
  });
});

describe('lanceur, avec un faux npx', () => {
  const dir = mkdtempSync(join(tmpdir(), 'l292-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const poser = (f, texte) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), texte); };
  // Les deux dossiers entiers : une fonction déplacée dans un module voisin suit.
  for (const d of ['scripts', 'frontend/scripts']) {
    cpSync(join(root, d), join(dir, d), { recursive: true, filter: (f) => !/\.test\.mjs$/.test(f) });
  }
  poser('backend/src/a.ts', 'export {};');
  poser('frontend/src/b.ts', 'export {};');
  poser('frontend/src/c.e2e.spec.ts', '');
  poser('frontend/src/hors.e2e.spec.ts', '');
  // Faux vitest : BACKEND / FRONTEND / E2E = code de sortie, « aucun » = ce que `vitest related --run` (4.1) dit et rend sans
  // test (relevé le 30-12 sur src/main.ts) ; « cite » = un rouge dont le titre contient ce texte ; « tue » = arrêté par un signal.
  poser('bin/npx', `#!/bin/sh
p=$(basename "$PWD"); echo "$p $*" >> "${dir}/npx.txt"
case "$*" in
  "vitest list"*) echo "(!) avis [vite]" >&2; [ -z "$LISTE" ] || exit "$LISTE"; echo '[{"file":"${dir}/frontend/src/c.e2e.spec.ts"}]'; exit 0;;
  *vitest.e2e*) r=$E2E;; *) [ "$p" = backend ] && r=$BACKEND || r=$FRONTEND;;
esac
case "$r" in
  aucun) echo "No test files found, exiting with code 0"; exit 0;;
  cite) echo " × rien de lié : « No test files found »"; exit 1;;
  tue) kill -9 $$;;
esac
echo "joué $p"; exit "\${r:-0}"
`);
  chmodSync(join(dir, 'bin/npx'), 0o755);
  const jouer = (fichiers, env = {}) => {
    rmSync(join(dir, 'npx.txt'), { force: true });
    const r = spawnSync(process.execPath, [join(dir, 'scripts/porte-rapide.mjs'), ...fichiers], {
      cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, ...env },
    });
    const appels = existsSync(join(dir, 'npx.txt')) ? readFileSync(join(dir, 'npx.txt'), 'utf8').trim().split('\n') : [];
    return { code: r.status, sortie: r.stdout + r.stderr, appels };
  };
  const DEUX = ['backend/src/a.ts', 'frontend/src/b.ts'];

  it('vert des deux côtés : 0, une commande par paquet, sans e2e', () => {
    const r = jouer(DEUX);
    expect(r.code).toBe(0);
    expect(r.appels).toEqual([
      'backend vitest related --run --exclude **/*.e2e.spec.ts src/a.ts',
      'frontend vitest related --run --exclude **/*.e2e.spec.ts src/b.ts',
    ]);
  });

  it('un rouge d’un seul côté, quel qu’il soit : 1, et l’autre côté est joué quand même', () => {
    for (const env of [{ BACKEND: '1' }, { FRONTEND: '1' }]) {
      const r = jouer(DEUX, env);
      expect(r.code).toBe(1);
      expect(r.appels).toHaveLength(2);
      expect(r.sortie).not.toContain('No test files found');
    }
  });

  it('aucun test d’un côté : le vert de l’autre compte, sans le texte qui ferait jouer la suite entière', () => {
    const r = jouer(DEUX, { BACKEND: 'aucun' });
    expect(r.code).toBe(0);
    expect(r.sortie).not.toContain('No test files found');
    expect(jouer(DEUX, { BACKEND: 'aucun', FRONTEND: '1' }).code).toBe(1);
  });

  // Relecture de L292 : ce fichier-ci a un titre qui contient le texte, vitest l'imprime s'il est rouge ou lent.
  it('un rouge dont la sortie contient « No test files found » reste rouge ; un vitest tué aussi', () => {
    for (const env of [{ FRONTEND: 'cite' }, { BACKEND: 'cite' }, { FRONTEND: 'tue' }, { BACKEND: 'tue' }]) {
      expect(jouer(DEUX, env).code, JSON.stringify(env)).toBe(1);
    }
  });

  it('aucun test nulle part, ou rien de lié : 1 et « No test files found » (cadence joue alors la suite entière)', () => {
    for (const r of [jouer(DEUX, { BACKEND: 'aucun', FRONTEND: 'aucun' }), jouer(['docs/x.txt'])]) {
      expect(r.code).toBe(1);
      expect(r.sortie).toContain('No test files found');
    }
  });

  it('e2e touché : joué avec sa config, son rouge compte ; hors de la config, il est nommé et non joué', () => {
    const vert = jouer(['frontend/src/c.e2e.spec.ts', 'frontend/src/hors.e2e.spec.ts']);
    expect(vert.code).toBe(0);
    expect(vert.appels.at(-1)).toBe('frontend vitest run -c vitest.e2e.config.ts src/c.e2e.spec.ts');
    expect(vert.sortie).toContain('src/hors.e2e.spec.ts : hors de vitest.e2e.config.ts');
    expect(jouer(['frontend/src/c.e2e.spec.ts'], { E2E: '1' }).code).toBe(1);
  });

  it('liste des e2e illisible : rouge, jamais un e2e sauté en silence', () => {
    const r = jouer(['backend/src/a.ts', 'frontend/src/c.e2e.spec.ts'], { LISTE: '3' });
    expect(r.code).toBe(1);
    expect(r.sortie).toContain('liste des e2e illisible');
  });
});
