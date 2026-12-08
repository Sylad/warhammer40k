// @vitest-environment node
// L271 (QA L141 du 01-12) : /api/units?factionId=adeptus-custodes répond [] (200) — vraie absence de
// données, pas un défaut. L'attendu de /factions/:id dans docs/qa/expectations.md (lu par qa-reviewer)
// nomme les factions sans unité ; elles sont comparées au seed servi par l'API, et le gabarit doit
// bien masquer la section « Unités » quand la liste est vide.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const racine = resolve(__dirname, '../../../../..');
const lire = (p: string) => readFileSync(resolve(racine, p), 'utf8');
const md = lire('docs/qa/expectations.md');
const start = md.indexOf('\n## /factions/:id\n');
const section = md.slice(start, md.indexOf('\n## ', start + 1));
const factions: { id: string }[] = JSON.parse(lire('backend/seed/factions.json'));
const unites: { factionId: string }[] = JSON.parse(lire('backend/seed/units.json'));
const sansUnite = factions.map(f => f.id).filter(id => !unites.some(u => u.factionId === id));
const NOMBRES = ['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];

describe('L271 — attendus QA des factions sans unité sur /factions/:id', () => {
  const ligneApi = section.split('\n').find(l => l.startsWith('- api: `/api/units?factionId=adeptus-custodes`'));

  it('adeptus-custodes est bien sans unité dans le seed', () => {
    expect(sansUnite).toContain('adeptus-custodes');
  });

  it("l'attendu dit que la réponse [] (200) n'est pas une erreur", () => {
    expect(ligneApi).toBeDefined();
    expect(ligneApi).toMatch(/répond `\[\]` \(200\), ce n'est pas une erreur/);
  });

  it('les factions nommées = exactement les factions du seed sans unité', () => {
    const nommees = factions.map(f => f.id).filter(id => new RegExp(`(^|[^a-z-])${id}([^a-z-]|$)`).test(ligneApi ?? ''));
    expect(nommees.sort()).toEqual([...sansUnite].sort());
    expect(ligneApi).toContain(`les ${NOMBRES[sansUnite.length]} factions`);
  });

  it('la fiche sans unité : ni section ni ancre « Unités » (gabarit), attendu écrit', () => {
    expect(section).toMatch(/never: pour une faction sans unité \(visiter adeptus-custodes\)[^\n]*« Unités »[^\n]*message d'erreur/);
    const gabarit = lire('frontend/src/app/features/faction-detail/faction-detail.component.ts');
    expect(gabarit).toContain('@if (units().length > 0) { <a sectionAnchor="units">Unités</a> }');
    expect(gabarit).toContain('Explorer les unités');
  });
});
