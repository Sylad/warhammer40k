import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Video } from './video.model.js';

// L141 (revue UX L6) : « Siege of the Imperium » portait la catégorie « animations », inconnue du site — étiquette
// « Autre » et hors de la puce « Animations ». La catégorie et la langue de chaque vidéo du seed sont celles du modèle.
const CATEGORIES = ['lore', 'animation', 'official', 'other'];
const LANGUES = ['FR', 'EN', 'FR/EN', 'Sans dialogue'];
const seed = JSON.parse(readFileSync(join(__dirname, '../../../seed/videos.json'), 'utf8')) as Video[];

describe('seed/videos.json — catégories et langues connues (L141)', () => {
  it.each(seed.map((v) => [v.id, v] as const))('%s', (_id, v) => {
    if (v.category !== undefined) expect(CATEGORIES).toContain(v.category);
    if (v.language !== undefined) expect(LANGUES).toContain(v.language);
  });

  it('Siege of the Imperium est une animation', () => {
    expect(seed.find((v) => v.id === 'siege-of-the-imperium-skylord-luke')?.category).toBe('animation');
  });
});
