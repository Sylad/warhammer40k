// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import * as sass from 'sass';
import postcss from 'postcss';

/**
 * L267 : Firefox n'a pas `::-webkit-scrollbar` ; sans `scrollbar-color` / `scrollbar-width` il gardait la
 * barre système (claire) sur le fond noir. Ces propriétés standard ne se posent que sous
 * `@supports not selector(::-webkit-scrollbar)` quand la feuille habille aussi la barre en `::-webkit-scrollbar` :
 * sous Chromium 121+, elles remplaceraient la barre de 6 px (plus large, sans survol doré) et décaleraient
 * les mesures de la barre de navigation au pixel.
 *
 * Feuilles compilées comme `ng build` (sass de @angular/build), lues par postcss.
 */
const src = resolve(__dirname, '..');
const GARDE = 'not selector(::-webkit-scrollbar)';

function compiler(fichier: string): postcss.Root {
  return postcss.parse(sass.compile(resolve(src, fichier), { loadPaths: [src] }).css);
}

/** Déclarations de `prop` par sélecteur, avec le contexte @supports éventuel. */
function declarations(racine: postcss.Root, prop: RegExp): { sel: string; garde: string | null; valeur: string }[] {
  const out: { sel: string; garde: string | null; valeur: string }[] = [];
  racine.walkDecls(prop, (d) => {
    const regle = d.parent as postcss.Rule;
    let garde: string | null = null;
    for (let p = regle.parent; p && p.type !== 'root'; p = p.parent) {
      if (p.type === 'atrule' && (p as postcss.AtRule).name === 'supports') garde = (p as postcss.AtRule).params;
    }
    for (const sel of regle.selectors ?? []) out.push({ sel: sel.trim(), garde, valeur: d.value });
  });
  return out;
}

function feuilles(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = resolve(dossier, nom);
    if (statSync(chemin).isDirectory()) return feuilles(chemin);
    return /\.scss$/.test(nom) && !nom.startsWith('_') ? [relative(src, chemin)] : [];
  });
}

describe('L267 — barre de défilement sous Firefox', () => {
  it('styles.scss pose scrollbar-color et scrollbar-width sur html, seulement sans ::-webkit-scrollbar', () => {
    const racine = compiler('styles.scss');
    const html = declarations(racine, /^scrollbar-(color|width)$/).filter((d) => d.sel === 'html');
    expect(html.map((d) => d.garde)).toEqual([GARDE, GARDE]);
    const couleur = html.find((d) => d.valeur.includes('#'));
    // Mêmes teintes que ::-webkit-scrollbar-thumb (#333) et -track (#111).
    expect(couleur?.valeur).toBe('#333 #111');
    expect(html.map((d) => d.valeur)).toContain('thin');
  });

  it('aucune feuille qui habille ::-webkit-scrollbar n’y pose scrollbar-color/width hors de la garde', () => {
    const fautes: string[] = [];
    for (const fichier of ['styles.scss', ...feuilles(resolve(src, 'app'))]) {
      const racine = compiler(fichier);
      const habillees = new Set<string>();
      racine.walkRules((r) => {
        for (const sel of r.selectors ?? []) {
          const m = /^(.*?)::-webkit-scrollbar(-thumb|-track)?$/.exec(sel.trim());
          if (m && !/display:\s*none/.test(r.toString())) habillees.add(m[1].trim() || 'html');
        }
      });
      for (const d of declarations(racine, /^scrollbar-(color|width)$/)) {
        const cible = d.sel === ':root' ? 'html' : d.sel;
        if (habillees.has(cible) && d.garde !== GARDE) fautes.push(`${fichier} : ${d.sel} (${d.valeur})`);
      }
      // Une barre habillée pour Chromium doit l'être aussi pour Firefox (couleur, sous la garde).
      for (const sel of habillees) {
        const ok = declarations(racine, /^scrollbar-color$/).some(
          (d) => (d.sel === sel || (sel === 'html' && d.sel === ':root')) && d.garde === GARDE,
        );
        if (!ok) fautes.push(`${fichier} : ${sel}::-webkit-scrollbar sans équivalent Firefox`);
      }
    }
    expect(fautes).toEqual([]);
  });
});
