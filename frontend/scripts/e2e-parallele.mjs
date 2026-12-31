#!/usr/bin/env node
// L299 — partie e2e de porte.test (cadence.yaml), lancée depuis frontend/src :
//   node ../scripts/e2e-parallele.mjs [--durees] [fichiers]
// --durees : imprime à la fin les lignes de e2e-durees.json. Avec des fichiers (le `replay` de la porte) : eux seuls, en une
// part, jugés par les mêmes règles ; un vitest simple rendrait vert un fichier tout sauté.
//
// Toute la liste de vitest.e2e.config.ts en N vitest parallèles, partagée par E2E_PARTIE=k/N (e2e-parties.mjs). Chaque part
// garde un seul Chromium à la fois (fileParallelism: false, L166).
// Verdict lu dans le rapport JSON de chaque part, jamais dans son texte : la liste entière doit y être, chaque fichier une
// fois, vert. Tout le reste est rouge et imprimé en « FAIL  <chemin> », relatif au dossier de lancement comme le fait vitest :
// c'est ce que reprend `replay`. Une part morte y met TOUS ses fichiers, sinon le rejeu des seuls autres rouges rendrait vert.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, cpus, loadavg, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dureesMesurees, partager } from './e2e-parties.mjs';

const ICI = fileURLToPath(import.meta.url);
const FRONTEND = path.dirname(path.dirname(ICI));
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

/**
 * Les rouges d'une part : ceux de son rapport, ou TOUS ses fichiers si elle est morte, en échec sans fichier rouge, ou si une
 * erreur a eu lieu hors d'un test (vitest n'en dit pas le fichier : un rouge voisin la cacherait au rejeu).
 */
function rougesDeLaPart(part) {
  const { fichiers, code, signal, horsTest } = part;
  const resultats = rapportes(part);
  const rouges = (resultats ?? []).map((r) => ({ fichier: r.name, raison: defaut(r) })).filter((r) => r.raison);
  const expliquee = horsTest === 0 && (code === 0 || rouges.some((r) => r.raison === 'rouge'));
  if (resultats && expliquee) return rouges;
  const raison = `${resultats ? 'en échec hors d’un test' : 'sans résultat'} (${signal ?? `code ${code}`})`;
  return [...rouges, ...fichiers.map((fichier) => ({ fichier, raison }))];
}

/** parts : { fichiers, code, signal, rapport, horsTest }[] ; rend [{ fichier, raison }], un par fichier, vide si tout est vert. */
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

/** Rapporteur vitest (`--reporter=<ce fichier>`) : le nombre d'erreurs hors test, que le rapport JSON ne donne pas. */
export default class ErreursHorsTest {
  onTestRunEnd(_modules, erreurs) {
    writeFileSync(`${process.env[MARQUE]}.hors-test.json`, String(erreurs.length));
  }
}

/** Variable posée sur chaque vitest lancé, héritée par ses processus de tests et leur Chromium : c'est à elle qu'on les reconnaît. */
const MARQUE = 'E2E_PARALLELE_PART';
const enfants = new Map();
let arret = null;

/** Lance vitest directement, sans npx entre les deux : un signal atteint le bon processus. */
const vitest = (args, env, marque) =>
  new Promise((fini) => {
    const p = spawn(process.execPath, [VITEST, ...args], { env: { ...env, [MARQUE]: marque }, stdio: ['ignore', 'pipe', 'pipe'] });
    enfants.set(p, marque);
    let stdout = '';
    let stderr = '';
    p.stdout.setEncoding('utf8').on('data', (t) => (stdout += t));
    p.stderr.setEncoding('utf8').on('data', (t) => (stderr += t));
    const rendre = (code, signal) => { enfants.delete(p); fini({ code, signal, stdout, stderr }); };
    p.on('error', (e) => { stderr += e.message; rendre(1, null); });
    p.on('exit', () => tuerRestes(marque));
    p.on('close', rendre);
  });

/** Les processus encore en vie qui portent `marque` (Linux ; ailleurs, aucun). */
function porteurs(marque) {
  let pids = [];
  try { pids = readdirSync('/proc').filter((d) => /^\d+$/.test(d)); } catch { /* pas de /proc */ }
  return pids.filter((pid) => {
    try { return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`${MARQUE}=${marque}`); } catch { return false; }
  }).map(Number);
}

/** Un processus de tests occupé survit à son vitest et garde son Chromium : sans ceci, le rejeu tournerait à côté. */
function tuerRestes(marque) {
  for (const pid of porteurs(marque)) try { process.kill(pid, 'SIGKILL'); } catch { /* déjà fini */ }
}

function arreter(signal) {
  arret = signal;
  for (const [p, marque] of enfants) { p.kill('SIGKILL'); tuerRestes(marque); }
}

const lireRapport = (f) => {
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; }
};

/** Les fichiers à jouer, dits par vitest ; null si la liste est illisible, vide, ou si un chemin demandé n'y est pas. */
async function lister(demandes, env, marque) {
  const l = await vitest(['list', '--filesOnly', '--json', '-c', CONFIG, ...demandes], env, marque);
  let liste = [];
  try { liste = JSON.parse(l.stdout).map((x) => x.file); } catch { /* dit ci-dessous */ }
  const absents = demandes.filter((d) => !liste.some((f) => f.includes(d)));
  if (l.code === 0 && liste.length && !absents.length) return liste;
  console.error(`liste des e2e illisible ou vide${absents.length ? `, sans ${absents.join(', ')}` : ''} :\n${l.stdout}${l.stderr}`);
  return null;
}

const charge = () => loadavg()[0].toFixed(1);

/** Joue une part et rend ce que `juger` lit. */
async function jouerPart({ fichiers, secondes }, partie, demandes, env, marque) {
  console.log(`e2e · part ${partie} : ${fichiers.length} fichiers, ${secondes} s d’après la table`);
  const debut = Date.now();
  const args = ['run', '-c', CONFIG, '--reporter=default', '--reporter=json', `--reporter=${ICI}`, `--outputFile.json=${marque}.json`, ...demandes];
  const r = arret
    ? { code: null, signal: arret, stdout: '', stderr: '' }
    : await vitest(args, { ...env, E2E_PARTIE: partie }, marque);
  console.log(`\n═══ e2e · part ${partie} : ${r.signal ?? `code ${r.code}`} en ${Math.round((Date.now() - debut) / 1000)} s ═══\n${r.stdout}${r.stderr}`);
  return { fichiers, code: r.code, signal: r.signal, rapport: lireRapport(`${marque}.json`), horsTest: lireRapport(`${marque}.hors-test.json`) };
}

function imprimerDurees(parts) {
  const mesurees = parts.flatMap((p) => rapportes(p) ?? []).map((r) => [relatif(r.name, FRONTEND), Math.max(1, Math.ceil((r.endTime - r.startTime) / 1000))]);
  console.log(JSON.stringify(Object.fromEntries(mesurees.sort((x, y) => y[1] - x[1])), null, 2));
}

async function jouer(argv, dossier) {
  const { E2E_PARTIE: _, ...env } = process.env;
  const debut = Date.now();
  const demandes = argv.filter((a) => a !== '--durees');
  const liste = await lister(demandes, env, path.join(dossier, 'liste'));
  if (!liste) return 1;

  const durees = dureesMesurees();
  const coeurs = availableParallelism();
  const workers = process.env.CADENCE_TEST_WORKERS;
  const { n: permis, ignore } = nombreDeParts({ coeurs, workers, fichiers: liste.length });
  const n = demandes.length ? 1 : permis; // un rejeu reste séquentiel : il écarte la charge
  console.log(`e2e · ${liste.length} fichiers en ${n} part(s) parallèle(s) — plafond ${PARTS_MAX}, ${coeurs} cœurs, CADENCE_TEST_WORKERS ${workers || 'non posé'}${ignore ? ' (illisible, ignoré)' : ''} ; node ${process.version}, ${cpus()[0]?.model ?? '?'}, charge ${charge()}`);
  const absents = horsTable(liste, durees, FRONTEND);
  if (absents.length) console.log(`e2e · sans durée mesurée dans scripts/e2e-durees.json (partage approché) : ${absents.join(', ')}`);

  // Sans fichiers demandés, `partager` rend les mêmes parts que E2E_PARTIE dans vitest.e2e.config.ts.
  const parts = await Promise.all(partager(liste, n, durees, FRONTEND).map((p, i) => jouerPart(p, `${i + 1}/${n}`, demandes, env, path.join(dossier, `${i + 1}`))));
  const rouges = juger(parts, liste);
  console.log(`\ne2e · ${liste.length - rouges.length}/${liste.length} fichiers verts, ${n} part(s), ${Math.round((Date.now() - debut) / 1000)} s, charge ${charge()}`);
  for (const { fichier, raison } of rouges) console.log(` FAIL  ${relatif(fichier, process.cwd())} > ${raison}`);
  if (argv.includes('--durees')) imprimerDurees(parts);
  return rouges.length || arret ? 1 : 0;
}

async function main(argv) {
  const dossier = mkdtempSync(path.join(tmpdir(), 'e2e-parts-'));
  try {
    return await jouer(argv, dossier);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === ICI) {
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => arreter(s));
  process.exitCode = await main(process.argv.slice(2));
}
