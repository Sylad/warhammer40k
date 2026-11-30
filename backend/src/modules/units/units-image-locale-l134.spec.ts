import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { UnitsController } from './units.controller.js';
import { UnitsService } from './units.service.js';
import { ImagesService } from '../images/images.service.js';
import type { FactionsService } from '../factions/factions.service.js';
import type { ClaudeService } from './claude.service.js';

/**
 * L134 : `/api/units` et `/api/units/:id` portent la nature de l'image locale de chaque unité (`fiche`, `portrait`
 * ou `null`), pour que le frontend n'envoie plus de HEAD (404 en console sur les 14 portraits, QA prod du 15-10).
 */
const ids = (dir: string) =>
  new Set(fs.readdirSync(path.resolve(process.cwd(), 'public', dir)).filter((n) => n.endsWith('.jpg')).map((n) => n.slice(0, -4)));

describe('image locale des unités dans l\'API (L134)', () => {
  const ctrl = new UnitsController(new UnitsService(), {} as FactionsService, {} as ClaudeService, new ImagesService());
  const fiches = ids('datasheets');
  const portraits = ids('portraits');

  it('chaque unité : fiche si le scan existe, sinon portrait s\'il existe, sinon null', () => {
    const units = ctrl.findAll();
    expect(units.length).toBeGreaterThan(100);
    for (const u of units) {
      const attendu = fiches.has(u.id) ? 'fiche' : portraits.has(u.id) ? 'portrait' : null;
      expect(u.imageLocale, u.id).toBe(attendu);
    }
  });

  it('sm-tactique : fiche ; inq-ravenor : portrait ; identifiant sans fichier : null', () => {
    expect(ctrl.findOne('sm-tactique').imageLocale).toBe('fiche');
    expect(ctrl.findOne('inq-ravenor').imageLocale).toBe('portrait');
    const service = new UnitsService();
    const seul = { ...service.findOne('sm-tactique'), id: 'sans-image-l134' };
    service.findAll().push(seul);
    const c = new UnitsController(service, {} as FactionsService, {} as ClaudeService, new ImagesService());
    expect(c.findOne('sans-image-l134').imageLocale).toBeNull();
  });

  it('filtre par faction conservé, et le contenu chargé du seed n\'est pas modifié', () => {
    const service = new UnitsService();
    const c = new UnitsController(service, {} as FactionsService, {} as ClaudeService, new ImagesService());
    const orks = c.findAll('orks');
    expect(orks.length).toBeGreaterThan(0);
    expect(orks.every((u) => u.factionId === 'orks')).toBe(true);
    expect(service.findAll().some((u) => 'imageLocale' in u)).toBe(false);
  });
});
