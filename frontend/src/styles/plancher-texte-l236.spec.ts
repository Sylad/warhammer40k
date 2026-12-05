// @vitest-environment node
// L236/t2 (C2 de docs/ux/revue-L236.md) — plancher de 12 px pour le texte : aucune `font-size` (ni taille du raccourci
// `font:`) sous 0,75rem dans les feuilles du frontend (partiels globaux, feuilles de composants, styles en ligne des
// composants). Avant : ≈ 190 déclarations de 0,5625 à 0,72rem (9 à 11,5 px), ≈ 1 800 textes sous 12 px à 1440 px.
// Une taille relative (em, %) sous 0,75 ne se juge pas hors du navigateur : elle est refusée, sauf exception nommée
// ci-dessous (la taille rendue est mesurée par plancher-texte-l236.e2e.spec.ts, chaque page à 390 et 1440 px).
// Complète tailles-texte-rem-l253.spec.ts (aucune taille de texte en px).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const src = resolve(__dirname, '..');

/** Plancher, en rem (12 px au réglage normal). */
export const PLANCHER_REM = 0.75;

function fichiers(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = resolve(dir, e.name);
    if (e.isDirectory()) return fichiers(p);
    if (e.name.endsWith('.scss')) return [p];
    if (e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') && /styles\s*:\s*\[/.test(readFileSync(p, 'utf8'))) return [p];
    return [];
  });
}

/**
 * Exceptions nommées : fichier (relatif à src/), déclaration exacte, raison. Une exception qui ne correspond plus à
 * rien fait échouer la garde (à retirer).
 */
export const EXCEPTIONS: { fichier: string; decl: string; raison: string }[] = [
  {
    fichier: 'app/features/gallery/gallery.component.scss', decl: 'font-size: 0',
    raison: 'masquage : `.art-open`, bouton transparent qui couvre la carte, son texte est son nom accessible (exclu par la revue L236)',
  },
  {
    fichier: 'app/features/factions/factions.component.scss', decl: 'font-size: 0.5em',
    raison: '`.fleur`, glyphe décoratif après le h1 de /factions (h1 ≥ 2,25rem : ≥ 18 px)',
  },
  {
    fichier: 'app/layout/lore-menu/lore-menu.component.ts', decl: 'font-size: 0.65rem',
    raison: '`.nav-caret`, glyphe « ▾ » décoratif (aria-hidden) du bouton « Lore » ; la barre a des seuils mesurés au pixel (topbar.e2e)',
  },
  {
    fichier: 'app/layout/about-menu/about-menu.component.ts', decl: 'font-size: 0.65rem',
    raison: '`.nav-caret`, glyphe « ▾ » décoratif (aria-hidden) du bouton « À propos » ; mêmes seuils de barre que « Lore ▾ »',
  },
  {
    fichier: 'app/features/faction-detail/faction-detail.component.scss', decl: 'font-size: 0.6em',
    raison: '`.t-flourish`, glyphe décoratif des titres de section (titre à 1,625rem : 15,6 px)',
  },
];

/** Terme nul au réglage normal des clamp() en vw (L253), « + Brem - Bpx » : ce n'est pas une taille. */
const TERME_NUL = / \+ \d*\.?\d+rem - \d*\.?\d+px/g;

/**
 * Écarts d'une valeur de `font-size` (ou de la taille d'un raccourci `font:`, hauteur de ligne après « / » exclue) :
 * chaque longueur rem sous le plancher, chaque em ou % sous 0,75, les mots-clés plus petits que la taille de base.
 */
export function ecartsDeTaille(prop: 'font-size' | 'font', valeur: string): string[] {
  let v = valeur.replace(/\/\*.*?\*\//g, '').replace(TERME_NUL, '');
  if (prop === 'font') v = v.replace(/\/\s*[^\s,]+/g, ''); // « 0.875rem/1.4 » : la hauteur de ligne n'est pas une taille
  // « max(0.75rem, 0.83em) » : le plancher en rem borne la taille relative (sup, small, code…)
  v = v.replace(/max\(([^()]*)\)/g, (m, args: string) => {
    const plancher = args.split(',').map((a) => a.trim()).find((a) => /^\d*\.?\d+rem$/.test(a) && parseFloat(a) >= PLANCHER_REM);
    return plancher ?? m;
  });
  const out: string[] = [];
  for (const m of v.matchAll(/(?<![\w.$-])(\d*\.?\d+)(rem|em|%)(?![\w-])/g)) {
    const n = parseFloat(m[1]);
    const seuil = m[2] === '%' ? PLANCHER_REM * 100 : PLANCHER_REM;
    if (n < seuil) out.push(m[0]);
  }
  if (prop === 'font-size' && /^\s*0\s*$/.test(v)) out.push('0');
  for (const m of v.matchAll(/\b(xx-small|x-small|small|smaller)\b/g)) out.push(m[1]);
  return out;
}

const DECL = /(?<![\w-])(font-size|font)\s*:\s*([^;{}\n]+)/g;

describe('plancher de 12 px pour le texte (L236/t2)', () => {
  const ecarts: string[] = [];
  const utilisees = new Set<number>();
  for (const f of fichiers(src)) {
    const rel = relative(src, f);
    readFileSync(f, 'utf8').split('\n').forEach((ligne, i) => {
      for (const m of ligne.matchAll(DECL)) {
        const valeur = m[2].replace(/\s*!important\s*$/, '').trim();
        if (/^(inherit|initial|unset|\$[\w-]+)$/.test(valeur) || valeur.startsWith('#{')) continue;
        const trouves = ecartsDeTaille(m[1] as 'font-size' | 'font', valeur);
        if (!trouves.length) continue;
        const ex = EXCEPTIONS.findIndex((e) => e.fichier === rel && `${m[1]}: ${valeur}` === e.decl);
        if (ex >= 0) { utilisees.add(ex); continue; }
        ecarts.push(`${rel}:${i + 1} ${m[1]}: ${valeur} (${trouves.join(', ')})`);
      }
    });
  }

  it('la garde refuse une taille sous 0,75rem, en rem, em, % ou mot-clé, raccourci font compris', () => {
    expect(ecartsDeTaille('font-size', '0.7rem')).toEqual(['0.7rem']);
    expect(ecartsDeTaille('font-size', '.6875rem')).toEqual(['.6875rem']);
    expect(ecartsDeTaille('font-size', 'clamp(0.625rem, 3.1vw + 0.75rem - 12px, 0.75rem)')).toEqual(['0.625rem']);
    expect(ecartsDeTaille('font', '600 0.7rem var(--sans)')).toEqual(['0.7rem']);
    expect(ecartsDeTaille('font-size', '0.6em')).toEqual(['0.6em']);
    expect(ecartsDeTaille('font-size', '70%')).toEqual(['70%']);
    expect(ecartsDeTaille('font-size', 'smaller')).toEqual(['smaller']);
    expect(ecartsDeTaille('font-size', '0')).toEqual(['0']);
    expect(ecartsDeTaille('font-size', 'max(0.7rem, 0.5em)')).toEqual(['0.7rem', '0.5em']);
  });

  it('la garde laisse passer le plancher et au-dessus, le terme nul des clamp() et la hauteur de ligne', () => {
    for (const v of ['0.75rem', '1rem', 'max(0.75rem, 0.5em)', 'max(0.75rem, 0.83em)', 'clamp(1.7rem, 5vw + 2.6rem - 41.6px, 2.6rem)', 'calc(1.05rem * var(--logo-echelle, 1))', '0.9em', '200%']) {
      expect(ecartsDeTaille('font-size', v), v).toEqual([]);
    }
    expect(ecartsDeTaille('font', '600 0.875rem/0.5 var(--sans)')).toEqual([]);
    expect(ecartsDeTaille('font', 'inherit')).toEqual([]);
  });

  it('une font-size: 0.7rem ajoutée dans un .scss est refusée', () => {
    const faux = '.x {\n  font-size: 0.7rem;\n}\n';
    const trouves = [...faux.matchAll(DECL)].flatMap((m) => ecartsDeTaille(m[1] as 'font-size', m[2].trim()));
    expect(trouves).toEqual(['0.7rem']);
  });

  it('aucune taille de texte sous 0,75rem hors des exceptions nommées', () => {
    expect(ecarts).toEqual([]);
  });

  it('chaque exception nommée correspond encore à une déclaration et porte sa raison', () => {
    expect(EXCEPTIONS.filter((_, i) => !utilisees.has(i)).map((e) => `${e.fichier} ${e.decl}`)).toEqual([]);
    for (const e of EXCEPTIONS) expect(e.raison.length).toBeGreaterThan(20);
  });
});
