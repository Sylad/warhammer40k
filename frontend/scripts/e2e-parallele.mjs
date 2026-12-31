#!/usr/bin/env node
// L299 — partie e2e de porte.test (cadence.yaml), lancée depuis frontend/src :
//   node ../scripts/e2e-parallele.mjs [--durees]      (--durees : imprime à la fin les lignes de e2e-durees.json)
//
// Toute la liste de vitest.e2e.config.ts en N vitest parallèles, partagée par E2E_PARTIE=k/N (e2e-parties.mjs). Chaque part
// garde un seul Chromium à la fois (fileParallelism: false, L166).
// Verdict lu dans le rapport JSON de chaque part, jamais dans son texte : la liste entière doit y être, chaque fichier une
// fois, vert. Tout le reste est rouge et imprimé en « FAIL  <chemin> », relatif au dossier de lancement comme le fait vitest :
// c'est ce que reprend `replay`. Une part morte y met TOUS ses fichiers, sinon le rejeu des seuls autres rouges rendrait vert.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { availableParallelism, cpus, loadavg, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dureesMesurees, partager } from './e2e-parties.mjs';

const FRONTEND = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VITEST = path.join(FRONTEND, 'node_modules/vitest/vitest.mjs');
const CONFIG = path.join(FRONTEND, 'vitest.e2e.config.ts');
const relatif = (f, racine) => path.relative(racine, f).split(path.sep).join('/');

/** Plafond : le nombre de parts des deux passages verts de docs/mesures/porte.md (L299). Le relever = les refaire. */
export const PARTS_MAX = 3;
/** Un vitest et un Chromium à plusieurs processus par part ; quatre Chromium sur un petit runner expiraient (L166). */
export const COEURS_PAR_PART = 4;

/** { n, ignore } ; `ignore` : CADENCE_TEST_WORKERS posé mais illisible. */
export function nombreDeParts({ coeurs, workers, fichiers }) {
  const lisible = /^[1-9]\d*$/.test(workers ?? '');
  const bornes = [PARTS_MAX, Math.floor(coeurs / COEURS_PAR_PART), fichiers, ...(lisible ? [Number(workers)] : [])];
  return { n: Math.max(1, Math.min(...bornes)), ignore: Boolean(workers) && !lisible };
}

export const horsTable = (fichiers, durees, racine) => fichiers.map((f) => relatif(f, racine)).filter((f) => !(f in durees));

/** Les fichiers du rapport d'une part ; null sans rapport lisible. */
const rapportes = ({ rapport }) => (Array.isArray(rapport?.testResults) ? rapport.testResults : null);

/** Ce qui manque au résultat d'un fichier pour être vert ; null s'il l'est. */
function defaut(resultat) {
  if (resultat.status !== 'passed') return 'rouge';
  return resultat.assertionResults?.some((c) => c.status === 'passed') ? null : 'aucun cas joué';
}

/** Les rouges d'une part : ceux de son rapport, ou TOUS ses fichiers si elle est morte ou en échec sans fichier rouge. */
function rougesDeLaPart(part) {
  const { fichiers, code, signal } = part;
  const resultats = rapportes(part);
  const rouges = (resultats ?? []).map((r) => ({ fichier: r.name, raison: defaut(r) })).filter((r) => r.raison);
  const expliquee = code === 0 || rouges.some((r) => r.raison === 'rouge');
  if (resultats && expliquee) return rouges;
  const raison = `${resultats ? 'en échec hors d’un test' : 'sans résultat'} (${signal ?? `code ${code}`})`;
  return [...rouges, ...fichiers.map((fichier) => ({ fichier, raison }))];
}

/** parts : { fichiers, code, signal, rapport }[] ; rend [{ fichier, raison }], un par fichier, vide si tout est vert. */
export function juger(parts, attendus) {
  const rouges = new Map();
  const rouge = (fichier, raison) => rouges.has(fichier) || rouges.set(fichier, raison);
  const joues = new Map(attendus.map((f) => [f, 0]));
  parts.forEach((part, i) => {
    const nom = `part ${i + 1}/${parts.length}`;
    for (const { fichier, raison } of rougesDeLaPart(part)) rouge(fichier, `${nom} : ${raison}`);
    for (const { name } of rapportes(part) ?? []) {
      if (!joues.has(name)) rouge(name, `${nom} : hors de la liste attendue`);
      joues.set(name, (joues.get(name) ?? 0) + 1);
    }
  });
  for (const [f, fois] of joues) if (fois !== 1) rouge(f, fois ? `joué ${fois} fois` : 'non joué');
  return [...rouges].map(([fichier, raison]) => ({ fichier, raison }));
}

const enfants = new Set();
let arret = null;

/** Lance vitest directement, sans npx entre les deux : un signal atteint le bon processus. */
const vitest = (args, env) =>
  new Promise((fini) => {
    const p = spawn(process.execPath, [VITEST, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    enfants.add(p);
    let stdout = '';
    let stderr = '';
    p.stdout.setEncoding('utf8').on('data', (t) => (stdout += t));
    p.stderr.setEncoding('utf8').on('data', (t) => (stderr += t));
    const rendre = (code, signal) => { enfants.delete(p); fini({ code, signal, stdout, stderr }); };
    p.on('error', (e) => { stderr += e.message; rendre(1, null); });
    p.on('close', rendre);
  });

/** Les descendants de `pid` (Linux) : sans eux, un processus de tests occupé survit à son vitest, et garde son Chromium. */
function descendants(pid) {
  let fils = [];
  try { fils = readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(' ').filter(Boolean).map(Number); } catch { /* déjà fini */ }
  return fils.flatMap((f) => [f, ...descendants(f)]);
}

function arreter(signal) {
  arret = signal;
  for (const pid of [...enfants].flatMap((p) => [p.pid, ...descendants(p.pid)])) try { process.kill(pid, 'SIGKILL'); } catch { /* déjà fini */ }
}

const lireRapport = (f) => {
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; }
};

async function main(argv) {
  const { E2E_PARTIE: _, ...env } = process.env;
  const debut = Date.now();
  const l = await vitest(['list', '--filesOnly', '--json', '-c', CONFIG], env);
  let liste = [];
  try { liste = JSON.parse(l.stdout).map((x) => x.file); } catch { /* dit ci-dessous */ }
  if (l.code !== 0 || !liste.length) {
    console.error(`liste des e2e illisible ou vide :\n${l.stdout}${l.stderr}`);
    return 1;
  }

  const durees = dureesMesurees();
  const coeurs = availableParallelism();
  const workers = process.env.CADENCE_TEST_WORKERS;
  const { n, ignore } = nombreDeParts({ coeurs, workers, fichiers: liste.length });
  const charge = () => loadavg()[0].toFixed(1);
  console.log(`e2e · ${liste.length} fichiers en ${n} part(s) parallèle(s) — plafond ${PARTS_MAX}, ${coeurs} cœurs, CADENCE_TEST_WORKERS ${workers || 'non posé'}${ignore ? ' (illisible, ignoré)' : ''} ; node ${process.version}, ${cpus()[0]?.model ?? '?'}, charge ${charge()}`);
  const absents = horsTable(liste, durees, FRONTEND);
  if (absents.length) console.log(`e2e · sans durée mesurée dans scripts/e2e-durees.json (partage approché) : ${absents.join(', ')}`);

  const dossier = mkdtempSync(path.join(tmpdir(), 'e2e-parts-'));
  try {
    const parts = await Promise.all(partager(liste, n, durees, FRONTEND).map(async ({ fichiers, secondes }, i) => {
      const nom = `part ${i + 1}/${n}`;
      const json = path.join(dossier, `${i + 1}.json`);
      console.log(`e2e · ${nom} : ${fichiers.length} fichiers, ${secondes} s d’après la table`);
      const t = Date.now();
      const r = arret
        ? { code: null, signal: arret, stdout: '', stderr: '' }
        : await vitest(['run', '-c', CONFIG, '--reporter=default', '--reporter=json', `--outputFile.json=${json}`], { ...env, E2E_PARTIE: `${i + 1}/${n}` });
      console.log(`\n═══ e2e · ${nom} : ${r.signal ?? `code ${r.code}`} en ${Math.round((Date.now() - t) / 1000)} s ═══\n${r.stdout}${r.stderr}`);
      return { fichiers, code: r.code, signal: r.signal, rapport: lireRapport(json) };
    }));

    const rouges = juger(parts, liste);
    console.log(`\ne2e · ${liste.length - rouges.length}/${liste.length} fichiers verts, ${n} part(s), ${Math.round((Date.now() - debut) / 1000)} s, charge ${charge()}`);
    for (const { fichier, raison } of rouges) console.log(` FAIL  ${relatif(fichier, process.cwd())} > ${raison}`);
    if (argv.includes('--durees')) {
      const mesurees = parts.flatMap((p) => rapportes(p) ?? []).map((r) => [relatif(r.name, FRONTEND), Math.max(1, Math.ceil((r.endTime - r.startTime) / 1000))]);
      console.log(JSON.stringify(Object.fromEntries(mesurees.sort((x, y) => y[1] - x[1])), null, 2));
    }
    return rouges.length || arret ? 1 : 0;
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => arreter(s));
  process.exitCode = await main(process.argv.slice(2));
}
