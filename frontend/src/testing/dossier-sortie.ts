// L226 — dossier où les tests navigateur écrivent leurs captures de contrôle.
// Variable explicite CAPTURES_DIR, sinon TMPDIR, sinon le dossier temporaire du système :
// jamais un chemin relatif ni « undefined » (avant L226, `${process.env.TMPDIR}/…` créait
// frontend/undefined/ quand TMPDIR n'était pas défini).
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export function dossierDeSortie(env: NodeJS.ProcessEnv = process.env): string {
  const choisi = env['CAPTURES_DIR']?.trim() || env['TMPDIR']?.trim() || tmpdir();
  return resolve(choisi);
}

/** Chemin absolu d'une capture dans `dossierDeSortie()`, dossier créé au besoin. */
export function cheminDeCapture(nom: string, env: NodeJS.ProcessEnv = process.env): string {
  const dossier = dossierDeSortie(env);
  mkdirSync(dossier, { recursive: true });
  return join(dossier, nom);
}
