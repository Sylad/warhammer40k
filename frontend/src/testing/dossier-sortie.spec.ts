// L226 — aucun test n'écrit dans un dossier « undefined » (variable d'environnement absente
// interpolée dans un chemin : `${process.env.TMPDIR}/x.png` → frontend/undefined/x.png).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cheminDeCapture, dossierDeSortie } from './dossier-sortie';

const FRONTEND = resolve(__dirname, '../..');
const DEPOT = resolve(FRONTEND, '..');

function fichiers(dossier: string, ext: RegExp, acc: string[] = []): string[] {
  for (const nom of readdirSync(dossier)) {
    if (nom === 'node_modules' || nom === 'dist' || nom.startsWith('.')) continue;
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) fichiers(chemin, ext, acc);
    else if (ext.test(nom)) acc.push(chemin);
  }
  return acc;
}

describe('dossier de sortie des captures (L226)', () => {
  it('CAPTURES_DIR, sinon TMPDIR, sinon le dossier temporaire du système — toujours absolu', () => {
    expect(dossierDeSortie({ CAPTURES_DIR: '/tmp/caps', TMPDIR: '/tmp/t' })).toBe('/tmp/caps');
    expect(dossierDeSortie({ TMPDIR: '/tmp/t' })).toBe('/tmp/t');
    expect(dossierDeSortie({})).toBe(resolve(tmpdir()));
    expect(dossierDeSortie({ CAPTURES_DIR: '', TMPDIR: '  ' })).toBe(resolve(tmpdir()));
    for (const env of [{}, { TMPDIR: '' }, { CAPTURES_DIR: '' }]) {
      const chemin = cheminDeCapture('x.png', env);
      expect(isAbsolute(chemin)).toBe(true);
      expect(chemin).not.toMatch(/(^|[\\/])undefined([\\/]|$)/);
    }
  });

  it('aucun chemin ne prend une variable d\'environnement sans repli', () => {
    // `${process.env.X}` ou `${process.env['X']}` seul dans un gabarit : « undefined » si X manque.
    // L257 : de même pour la concaténation (`process.env.X + '/x.png'`, `'a/' + process.env.X`)
    // et `String(process.env.X)`, qui donnent aussi « undefined/… » quand X manque.
    const env = String.raw`process\.env(?:\.\w+|\[\s*['"]\w+['"]\s*\])`;
    const sansRepli = new RegExp(String.raw`\$\{\s*${env}\s*\}|${env}\s*\+|\+\s*${env}|String\(\s*${env}\s*\)`);
    for (const fautif of [
      'path: `${process.env.TMPDIR}/x.png`', "path: `${process.env['TMPDIR']}/x.png`",
      "process.env.TMPDIR + '/x.png'", "'out/' + process.env['CAPTURES']", 'join(String(process.env.TMPDIR), n)',
      "'out/' + process.env.TMPDIR ?? 'x'", // + passe avant ?? : « out/undefined »
    ]) expect(sansRepli.test(fautif), fautif).toBe(true);
    for (const sain of [
      'join(process.env.TMPDIR ?? tmpdir(), n)', "'out/' + (process.env.TMPDIR ?? 'x')",
      "const C = process.env['CAPTURES_DIR'] ? resolve(process.env['CAPTURES_DIR']) : null;",
    ]) expect(sansRepli.test(sain), sain).toBe(false);
    const fautifs = [
      ...fichiers(join(FRONTEND, 'src'), /\.(ts|mjs)$/),
      ...fichiers(join(FRONTEND, 'scripts'), /\.(ts|mjs|js)$/),
    ].filter(f => f !== __filename) // ses propres exemples fautifs, ci-dessus
      .flatMap(f => readFileSync(f, 'utf8').split('\n')
      .map((ligne, i) => (!/^\s*(\/\/|\*)/.test(ligne) && sansRepli.test(ligne) ? `${relative(FRONTEND, f)}:${i + 1}` : null))
      .filter((x): x is string => x !== null));
    expect(fautifs).toEqual([]);
  });

  it('pas de dossier « undefined » dans frontend/ ni à la racine du dépôt', () => {
    // S'il existe, un test (ou un script) a écrit sous une variable non définie : le retrouver,
    // passer par cheminDeCapture(), puis supprimer le dossier.
    expect(existsSync(join(FRONTEND, 'undefined'))).toBe(false);
    expect(existsSync(join(DEPOT, 'undefined'))).toBe(false);
  });
});
