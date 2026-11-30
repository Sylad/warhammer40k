// @vitest-environment node
// L134 (porte du 30-11) — Chromium des tests navigateur lancé sans l'écran du poste. Avec DISPLAY (WSLg) dans
// l'environnement, même sans fenêtre, il ne produisait plus aucune image : ni requestAnimationFrame, ni capture,
// et chaque clic attendait 30 s un élément « stable » — la porte e2e dépassait son délai. La CI n'a pas d'écran.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { ECRAN, sansEcran } from './navigateur-sans-ecran.mjs';

const garde = { ...process.env };
// Une acceptation du dépôt, pour que vitest.acceptation.config.ts se charge (orchestrate.accept la pose d'ordinaire).
const SPECS = resolve(__dirname, '../../docs/specs');
const UNE_ACCEPTATION = readdirSync(SPECS, { recursive: true }).map(String).find((f) => /acceptation-.*\.json$/.test(f));
afterEach(() => {
  for (const v of ECRAN) {
    if (garde[v] === undefined) delete process.env[v];
    else process.env[v] = garde[v];
  }
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('sansEcran', () => {
  it('retire DISPLAY et WAYLAND_DISPLAY, rend leurs noms, garde le reste', () => {
    const env = { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0', XDG_RUNTIME_DIR: '/run/user/1000', HOME: '/h' };
    expect(sansEcran(env)).toEqual(['DISPLAY', 'WAYLAND_DISPLAY']);
    expect(env).toEqual({ XDG_RUNTIME_DIR: '/run/user/1000', HOME: '/h' });
  });

  it('sans écran (CI) : ne retire rien', () => {
    const env = { HOME: '/h' };
    expect(sansEcran(env)).toEqual([]);
    expect(env).toEqual({ HOME: '/h' });
  });

  it.each(['../vitest.e2e.config.ts', '../vitest.acceptation.config.ts'])(
    '%s retire l\'écran du processus avant de lancer les tests (Chromium hérite de cet environnement)',
    async (config) => {
      vi.stubEnv('CADENCE_ACCEPTATION', resolve(SPECS, UNE_ACCEPTATION));
      process.env.DISPLAY = ':0';
      process.env.WAYLAND_DISPLAY = 'wayland-0';
      await import(config);
      expect(process.env.DISPLAY).toBeUndefined();
      expect(process.env.WAYLAND_DISPLAY).toBeUndefined();
    },
  );
});
