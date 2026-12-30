// @vitest-environment node
// L278 (D-53) — polices servies par le site : aucun fichier du build ne nomme Google Fonts, chaque url() d'un
// @font-face existe dans le build, la police préchargée est déclarée. `verifierPolices` est joué par `npm run build` ;
// ici, sur des builds factices, et sur le vrai dist quand il existe.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { blocsFontFace, verifierPolices } from './polices-dist.mjs';

const FRONTEND = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(FRONTEND, 'dist/frontend/browser');
const PRECHARGE = '<link rel="preload" href="/polices/cinzel-latin.woff2" as="font" type="font/woff2" crossorigin>';
const FACES = `@font-face{font-family:Cinzel;font-weight:700;font-display:swap;src:url(/polices/cinzel-latin.woff2) format("woff2")}
@font-face{font-family:'Inter';font-weight:400;font-display:swap;src:url("polices/inter-latin.woff2") format("woff2")}`;

function build(fichiers) {
  const racine = mkdtempSync(join(tmpdir(), 'polices-dist-'));
  for (const [nom, contenu] of Object.entries(fichiers)) {
    mkdirSync(dirname(join(racine, nom)), { recursive: true });
    writeFileSync(join(racine, nom), contenu);
  }
  return racine;
}

const SAIN = {
  'index.html': `<head>${PRECHARGE}<link rel="stylesheet" href="styles-ABCD1234.css"></head>`,
  'styles-ABCD1234.css': FACES,
  'polices/cinzel-latin.woff2': 'wOF2',
  'polices/inter-latin.woff2': 'wOF2',
  'main-ABCD1234.js': 'console.log(1)',
};

describe('L278 — polices du build', () => {
  it('build sain : aucun écart', () => {
    expect(verifierPolices(build(SAIN))).toEqual([]);
  });

  it('un fichier qui nomme fonts.googleapis.com ou fonts.gstatic.com est refusé', () => {
    const racine = build({
      ...SAIN,
      'index.html': `<head>${PRECHARGE}<link href="https://fonts.googleapis.com/icon?family=Material+Icons" rel="stylesheet"></head>`,
      'chunk-ABCD1234.js': 'const u = "https://fonts.gstatic.com/s/x.woff2";',
    });
    expect(verifierPolices(racine)).toEqual([
      'chunk-ABCD1234.js : nomme fonts.gstatic.com',
      'index.html : nomme fonts.googleapis.com',
    ]);
  });

  it('feuille de Google Fonts copiée dans index.html (inlineFonts) : origine étrangère signalée', () => {
    const racine = build({
      ...SAIN,
      'index.html': `<head>${PRECHARGE}<style>@font-face{font-family:'Material Icons';src:url(https://example.org/m.woff2)}</style></head>`,
    });
    expect(verifierPolices(racine)).toEqual(['index.html : @font-face Material Icons servi par une autre origine (https://example.org/m.woff2)']);
  });

  it('un url() de @font-face absent du build est refusé (relatif à la feuille ou depuis la racine)', () => {
    const racine = build({ ...SAIN, 'media/x.css': '@font-face{font-family:Cinzel;src:url(../polices/absente.woff2)}' });
    const { 'polices/inter-latin.woff2': _inter, ...sansFichierInter } = SAIN;
    const sansInter = build(sansFichierInter);
    expect(verifierPolices(racine)).toEqual(['media/x.css : @font-face Cinzel → ../polices/absente.woff2 absent du build']);
    expect(verifierPolices(sansInter)).toEqual(['styles-ABCD1234.css : @font-face Inter → polices/inter-latin.woff2 absent du build']);
  });

  it('une famille sans @font-face, un préchargement absent, non déclaré ou sans crossorigin sont refusés', () => {
    const racine = build({
      ...SAIN,
      'styles-ABCD1234.css': '@font-face{font-family:Cinzel;src:url(/polices/cinzel-latin.woff2)}',
      'index.html': '<head><link rel="preload" href="/polices/inter-latin.woff2" as="font" type="font/woff2"><link rel="preload" as="font" href="/polices/zz.woff2" crossorigin></head>',
    });
    expect(verifierPolices(racine)).toEqual([
      'aucun @font-face pour Inter',
      'index.html : préchargement /polices/inter-latin.woff2 qu\'aucun @font-face ne déclare',
      'index.html : préchargement /polices/inter-latin.woff2 sans crossorigin (police demandée deux fois)',
      'index.html : préchargement /polices/zz.woff2 absent du build',
    ]);
  });

  it('blocsFontFace lit la famille et chaque url()', () => {
    expect(blocsFontFace(FACES)).toEqual([
      { famille: 'Cinzel', urls: ['/polices/cinzel-latin.woff2'] },
      { famille: 'Inter', urls: ['polices/inter-latin.woff2'] },
    ]);
  });

  it('les sources : index.html sans Google Fonts, chaque url() de _polices.scss est un fichier de public/', () => {
    const index = readFileSync(join(FRONTEND, 'src/index.html'), 'utf8');
    expect(index).not.toMatch(/fonts\.(?:googleapis|gstatic)\.com/);
    expect(index).toContain(PRECHARGE);
    const urls = blocsFontFace(readFileSync(join(FRONTEND, 'src/styles/_polices.scss'), 'utf8')).flatMap((b) => b.urls);
    expect(new Set(urls).size).toBe(9);
    for (const u of urls) expect(existsSync(join(FRONTEND, 'public', u)), u).toBe(true);
    const fichiers = readdirSync(join(FRONTEND, 'public/polices')).filter((f) => f.endsWith('.woff2'));
    expect(fichiers.map((f) => `/polices/${f}`).sort()).toEqual([...new Set(urls)].sort());
    const nginx = readFileSync(join(FRONTEND, 'nginx.conf'), 'utf8');
    expect(nginx).toMatch(/font-src 'self';/);
    const pkg = JSON.parse(readFileSync(join(FRONTEND, 'package.json'), 'utf8'));
    expect(pkg.scripts.build).toMatch(/^ng build && node scripts\/polices-dist\.mjs dist\/frontend\/browser && /);
  });

  // Sauté sans dist, ou s'il est plus ancien que les sources des polices (session sans build, job « Tests Vitest » de
  // controles-complets.yml). La porte construit avant les tests : il y est joué. Le build finit aussi par `polices-dist.mjs`.
  const distAJour = existsSync(join(DIST, 'index.html'))
    && ['src/index.html', 'src/styles/_polices.scss'].every((f) => statSync(join(FRONTEND, f)).mtimeMs <= statSync(join(DIST, 'index.html')).mtimeMs);
  it.skipIf(!distAJour)('le dist construit (npm run build) : aucun écart', () => {
    expect(verifierPolices(DIST)).toEqual([]);
  });
});
