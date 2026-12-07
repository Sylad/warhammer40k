import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Video } from './video.model.js';

// L251 (décision du lead, réversible ; relevé du run L249) : l'œuvre de l'auteur prime. Le prologue officiel de
// The Lord Inquisitor, remis en ligne par Erasmus Brosdau sur sa chaîne, est « à la une » et « incontournable » ;
// le ré-upload 4K d'Actual Hammer reste au catalogue, sans aucune des deux mises en avant.
const seed = JSON.parse(readFileSync(join(__dirname, '../../../seed/videos.json'), 'utf8')) as Video[];
const fiche = (id: string) => seed.find((v) => v.id === id);

describe('seed/videos.json — The Lord Inquisitor : la source de l\'auteur mise en avant (L251)', () => {
  it('le prologue de la chaîne d\'Erasmus Brosdau est à la une et incontournable', () => {
    const v = fiche('lord-inquisitor-prologue');
    expect(v?.embedId).toBe('LrlGBHGckGs');
    expect(v?.featured).toBe(true);
    expect(v?.incontournable).toBe(true);
  });

  it('le ré-upload 4K d\'Actual Hammer reste au catalogue, sans mise en avant', () => {
    const v = fiche('lord-inquisitor');
    expect(v).toBeDefined();
    expect(v?.featured).toBe(false);
    expect(v?.incontournable).toBe(false);
  });

  it('une seule fiche The Lord Inquisitor est mise en avant', () => {
    const misesEnAvant = seed.filter((v) => v.id.startsWith('lord-inquisitor') && (v.featured || v.incontournable));
    expect(misesEnAvant.map((v) => v.id)).toEqual(['lord-inquisitor-prologue']);
  });
});
