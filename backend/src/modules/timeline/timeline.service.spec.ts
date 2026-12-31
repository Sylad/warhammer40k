import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { TimelineEvent, TimelineEra } from './timeline.model.js';

const SEED_PATH = path.resolve(__dirname, '../../../seed/timeline-events.json');

describe('TimelineService — seed integrity', () => {
  const seed: TimelineEvent[] = JSON.parse(fs.readFileSync(SEED_PATH, 'utf-8'));

  it('contient entre 20 et 35 événements', () => {
    expect(seed.length).toBeGreaterThanOrEqual(20);
    expect(seed.length).toBeLessThanOrEqual(35);
  });

  it('chaque événement a tous les champs obligatoires', () => {
    for (const ev of seed) {
      expect(ev.id).toBeTruthy();
      expect(ev.title).toBeTruthy();
      expect(ev.date).toBeTruthy();
      expect(ev.era).toBeTruthy();
      expect(ev.shortDescription).toBeTruthy();
      expect(ev.longDescription).toBeTruthy();
      expect(Array.isArray(ev.tags)).toBe(true);
      expect(Array.isArray(ev.sources)).toBe(true);
      expect(ev.sources.length).toBeGreaterThan(0);
    }
  });

  it('tous les ids sont uniques', () => {
    const ids = seed.map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('toutes les eras sont valides', () => {
    const validEras: TimelineEra[] = [
      'pre-imperium', 'horus-heresy', 'time-of-rebirth', 'm32-m40', 'm41', 'm42',
    ];
    for (const ev of seed) {
      expect(validEras).toContain(ev.era);
    }
  });

  it('couvre toutes les grandes eras (M30 → M42)', () => {
    const eras = new Set(seed.map(e => e.era));
    expect(eras.has('pre-imperium')).toBe(true);
    expect(eras.has('horus-heresy')).toBe(true);
    expect(eras.has('m41')).toBe(true);
    expect(eras.has('m42')).toBe(true);
  });

  it('longDescription >= 300 caractères pour chaque entrée', () => {
    for (const ev of seed) {
      expect(ev.longDescription.length).toBeGreaterThanOrEqual(300);
    }
  });

  // L294 : « La Œil de la Terreur », « la Hérésie », « de Yvraine ». Le h aspiré ne s'élide pas (« la haine »,
  // « le Haut Seigneur », et « Hive », nom anglais) : seuls les mots en h muet de la chronologie sont listés.
  it('élide l\'article et « de » devant une voyelle, y compris Œ, ou un h muet', () => {
    const faute = /(?<![\p{L}\d])(?:la|le|de|que|ne|se|je|me|te)\s+(?:[aeiouàâäéèêëîïôöùûüœæ]|y[^aeiou]|h(?:é[rt]|omm|umain|istoi|orreur|onneur|abit))\p{L}*/giu;
    expect('La Œil, la Hérésie, de Yvraine, la haine, le Haut Seigneur, la Hive Fleet'.match(faute))
      .toEqual(['La Œil', 'la Hérésie', 'de Yvraine']);
    const trouvees = seed.flatMap((ev) =>
      [ev.title, ev.shortDescription, ev.longDescription].flatMap((t) => (t.match(faute) ?? []).map((m) => `${ev.id} : ${m}`)));
    expect(trouvees).toEqual([]);
  });

  // L294 (relecture) : « l'Imperial Fists sont décimés ». Noms réels de seed/subfactions.json ; un nom de Chapitre au
  // pluriel (Fists, Warriors…) prend « les ». « Adeptus », « Imperatus » : latin singulier, « l' » est juste.
  it('un nom de Chapitre au pluriel ne prend pas « l\' »', () => {
    const noms = (JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../seed/subfactions.json'), 'utf8')) as { name: string }[])
      .map((x) => x.name).filter((n) => /^[AEIOUYÉÈÊH].*[^u]s$/.test(n));
    expect(noms).toContain('Imperial Fists');
    const trouvees = seed.flatMap((ev) => [ev.title, ev.shortDescription, ev.longDescription]
      .flatMap((t) => noms.filter((n) => new RegExp(`(?<!\\p{L})l['’]${n}`, 'iu').test(t)).map((n) => `${ev.id} : l'${n}`)));
    expect(trouvees).toEqual([]);
  });
});
