#!/usr/bin/env node
// L292 — porte rapide d'un run (cadence.yaml, `run.fastGate`) : joue les tests touchés par les fichiers donnés, backend ET
// frontend, en une commande lancée à la racine (`run.fastGate` n'en accepte qu'une).
//   node scripts/porte-rapide.mjs [--liste] <fichier>…      (--liste : dit la sélection, ne joue rien)
//
// `vitest related` ne suit que les imports ; ici beaucoup de tests LISENT un fichier (données d'amorçage, gabarits, workflows).
// S'ajoutent donc : les tests qui citent le nom d'un fichier touché, ceux qui parcourent un dossier, et tous ceux de
// frontend/scripts. Ce que la sélection manque est joué par la porte de livraison (porte.test, suite entière et e2e).
// Rien de lié : « No test files found », le texte auquel cadence joue la suite entière à la place.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptationBrowser, acceptationIgnored } from '../frontend/scripts/acceptation-runner.mjs';

const RACINE = dirname(dirname(fileURLToPath(import.meta.url)));
const AUCUN = 'No test files found';
// Ligne entière, et seulement avec le code 0 que rend `vitest related --run` sans test : un titre de test peut citer ce texte.
const SANS_TEST = /^No test files found, exiting with code 0$/m;
const CODE = /\.(ts|mjs|js)$/;
const PARCOURS = /\b(readdirSync|globSync|opendirSync)\b/;

const parcourir = (racine, dossier) => {
  if (!existsSync(join(racine, dossier))) return [];
  return readdirSync(join(racine, dossier), { withFileTypes: true }).flatMap((e) => {
    const f = `${dossier}/${e.name}`;
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : parcourir(racine, f);
    return CODE.test(e.name) ? [f] : [];
  });
};

/** Ce qu'il faut chercher dans le texte des tests et du code pour trouver qui lit `f`. */
const motifs = (f) => {
  // Un test lit souvent `${nom}.json` : pour une donnée, le nom de son dossier compte aussi (seed, jeux-data, polices…).
  const donnee = f.startsWith('backend/seed/') ? 'seed' : f.match(/^frontend\/public\/([^/]+)\//)?.[1];
  return donnee ? [basename(f), donnee] : [basename(f)];
};

/** Un test compose aussi un chemin (`${d}/${d}.component.ts`) : le nom sans extension, entre guillemets, dans un test qui lit. */
const compose = (f, texte) => {
  const nom = basename(f).split('.')[0];
  return nom !== '' && texte.includes('readFileSync') && ["'", '"', '`'].some((q) => texte.includes(`${q}${nom}${q}`));
};

/** { backend, frontend, e2e } : arguments de vitest relatifs au paquet ; `lies` : fichiers liés avant les tests toujours joués. */
export function selectionner(fichiers, racine = RACINE) {
  const textes = new Map(
    ['backend/src', 'frontend/src', 'frontend/scripts', 'scripts']
      .flatMap((d) => parcourir(racine, d))
      .map((f) => [f, readFileSync(join(racine, f), 'utf8')]),
  );
  const navigateur = new Set(acceptationBrowser(racine));
  const rouges = new Set(acceptationIgnored(racine));
  const estE2e = (f) => /\.e2e\.spec\.ts$/.test(f) || navigateur.has(f);
  const estTest = (f) => /^(backend|frontend)\/src\/.+\.spec\.ts$|^frontend\/scripts\/.+\.test\.mjs$/.test(f) && !estE2e(f) && !rouges.has(f);

  const e2e = new Set();
  const lies = new Set();
  for (const brut of fichiers) {
    const f = isAbsolute(brut) ? relative(racine, brut) : brut.replace(/^\.\//, '');
    if (estE2e(f)) {
      if (!rouges.has(f)) e2e.add(f);
      // Les tests qui surveillent les e2e (leur liste, leur partage, `networkidle`) : ils nomment la config ou un e2e.
      for (const [g, texte] of textes) if (estTest(g) && /e2e\.(config|spec)/.test(texte)) lies.add(g);
      continue;
    }
    if (textes.has(f) && !rouges.has(f)) lies.add(f);
    const cherches = motifs(f);
    // Une page .md citée dans un commentaire du code n'en est pas une dépendance : seuls les tests comptent. Idem pour
    // le code, que ses imports relient déjà.
    const parLeCode = !CODE.test(f) && extname(f) !== '.md';
    for (const [g, texte] of textes) {
      if (g === f || estE2e(g) || rouges.has(g)) continue;
      if ((estTest(g) || parLeCode) && cherches.some((m) => texte.includes(m))) lies.add(g);
      if (estTest(g) && compose(f, texte)) lies.add(g);
    }
  }
  const joues = new Set(lies);
  if (lies.size) for (const [g, texte] of textes) if (estTest(g) && (g.startsWith('frontend/scripts/') || PARCOURS.test(texte))) joues.add(g);
  // Un script de la racine (scripts/) n'est importé que par des tests du frontend.
  const de = (ensemble, paquet) => [...ensemble].filter((f) => f.startsWith('backend/') === (paquet === 'backend')).map((f) => relative(paquet, f)).sort();
  return { lies: lies.size, backend: de(joues, 'backend'), frontend: de(joues, 'frontend'), e2e: de(e2e, 'frontend') };
}

/** Lance npx dans un paquet ; rend { code, aucun, stdout }, `aucun` si vitest n'a trouvé aucun test. */
const lancer = (racine, paquet, args, muet = false) =>
  new Promise((fini) => {
    const p = spawn('npx', args, { cwd: join(racine, paquet), stdio: ['ignore', 'pipe', 'pipe'] });
    const recu = { stdout: '', stderr: '' };
    for (const flux of ['stdout', 'stderr']) {
      let reste = '';
      const ecrire = (t) => muet || process[flux].write(t.replaceAll(AUCUN, `aucun test lié (${paquet})`));
      p[flux].setEncoding('utf8').on('data', (t) => {
        recu[flux] += t;
        const lignes = (reste + t).split('\n');
        reste = lignes.pop();
        if (lignes.length) ecrire(`${lignes.join('\n')}\n`);
      });
      p[flux].on('end', () => reste && ecrire(reste));
    }
    p.on('error', (e) => { process.stderr.write(`${e.message}\n`); fini({ code: 1, aucun: false, ...recu }); });
    p.on('close', (code) => fini({ code: code ?? 1, aucun: code === 0 && [recu.stdout, recu.stderr].some((t) => SANS_TEST.test(t)), ...recu }));
  });

async function main(argv) {
  const racine = RACINE;
  const liste = argv.includes('--liste');
  const s = selectionner(argv.filter((a) => a !== '--liste'), racine);
  if (liste) return process.stdout.write(`${JSON.stringify(s, null, 2)}\n`), 0;

  const resultats = [];
  for (const paquet of ['backend', 'frontend']) {
    if (!s[paquet].length) continue;
    console.log(`porte rapide · ${paquet} : ${s[paquet].length} fichier(s) donnés à vitest related`);
    resultats.push(await lancer(racine, paquet, ['vitest', 'related', '--run', '--exclude', '**/*.e2e.spec.ts', ...s[paquet]]));
  }
  if (s.e2e.length) {
    // Un e2e hors de vitest.e2e.config.ts (topbar) se joue à la main : la config reste seule juge de sa liste.
    const e2e = ['vitest', 'list', '--filesOnly', '--json', '-c', 'vitest.e2e.config.ts'];
    const l = await lancer(racine, 'frontend', e2e, true);
    if (l.code !== 0) {
      process.stderr.write(`liste des e2e illisible :\n${l.stdout}${l.stderr}\n`);
      return 1;
    }
    const connus = new Set(JSON.parse(l.stdout).map((x) => relative(join(realpathSync(racine), 'frontend'), x.file)));
    for (const f of s.e2e.filter((x) => !connus.has(x))) console.log(`porte rapide · ${f} : hors de vitest.e2e.config.ts, à jouer à la main`);
    const joues = s.e2e.filter((x) => connus.has(x));
    if (joues.length) resultats.push(await lancer(racine, 'frontend', ['vitest', 'run', '-c', 'vitest.e2e.config.ts', ...joues]));
  }
  if (resultats.every((r) => r.aucun)) {
    console.log(`${AUCUN} — rien de lié aux fichiers donnés`);
    return 1;
  }
  return resultats.some((r) => r.code !== 0) ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
