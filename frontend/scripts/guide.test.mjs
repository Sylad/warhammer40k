// CLAUDE.md est lu à chaque session : il reste court et renvoie au détail de docs/guide/.
// Données : les vrais CLAUDE.md et docs/guide/*.md du dépôt, rien d'inventé.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RACINE = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const OCTETS_MAX = 15_000;
const pagesDuGuide = readdirSync(join(RACINE, 'docs/guide')).filter((f) => f.endsWith('.md')).map((f) => `docs/guide/${f}`);

const lire = (f) => readFileSync(join(RACINE, f), 'utf8');
const sansBlocs = (texte) => texte.replace(/^```[\s\S]*?^```/gm, '');
/** Ancre que GitHub donne à un titre. */
const ancre = (titre) => titre.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replaceAll(' ', '-');
const ancres = (f) => [...sansBlocs(lire(f)).matchAll(/^#{1,6} (.+)$/gm)].map((m) => ancre(m[1]));
/** Liens [texte](cible) vers un fichier du dépôt, hors des extraits de code. */
const liensLocaux = (f) =>
  [...sansBlocs(lire(f)).replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((c) => !/^https?:/.test(c));

const casse = (f, cible) => {
  const [chemin, fragment] = decodeURI(cible).split('#');
  const vise = chemin ? relative(RACINE, join(RACINE, dirname(f), chemin)) : f;
  if (!existsSync(join(RACINE, vise))) return true;
  return fragment !== undefined && !ancres(vise).includes(fragment);
};

describe('CLAUDE.md et docs/guide', () => {
  it(`CLAUDE.md tient sous ${OCTETS_MAX} octets : une règle en une ligne, son récit dans docs/guide/`, () => {
    expect(Buffer.byteLength(lire('CLAUDE.md'))).toBeLessThan(OCTETS_MAX);
  });

  it.each(['CLAUDE.md', ...pagesDuGuide])('%s : chaque lien local mène à un fichier et à un titre existants', (f) => {
    expect(liensLocaux(f).filter((c) => casse(f, c))).toEqual([]);
  });

  it('chaque page du guide est liée depuis CLAUDE.md (sinon personne ne la lit)', () => {
    const lies = liensLocaux('CLAUDE.md').map((c) => c.split('#')[0]);
    expect(pagesDuGuide.filter((p) => !lies.includes(p) && p !== 'docs/guide/README.md')).toEqual([]);
  });

  it('CLAUDE.md n’importe aucun fichier (`@chemin` le rechargerait en entier à chaque session)', () => {
    expect(sansBlocs(lire('CLAUDE.md')).replace(/`[^`\n]*`/g, '').match(/(^|\s)@[\w./~-]+/gm)).toBeNull();
  });
});
