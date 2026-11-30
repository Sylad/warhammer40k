import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { UnitsService } from './units.service.js';
import { FactionsService } from '../factions/factions.service.js';
import { ClaudeService } from './claude.service.js';
import { PinGuard } from '../../guards/pin.guard.js';
import { DemoWriteGuard } from '../../guards/demo-write.guard.js';
import { ImagesService } from '../images/images.service.js';
import type { Unit, UnitImageKind } from './unit.model.js';

@Controller('units')
export class UnitsController {
  constructor(
    private readonly unitsService: UnitsService,
    private readonly factionsService: FactionsService,
    private readonly claudeService: ClaudeService,
    private readonly imagesService: ImagesService,
  ) {}

  @Get()
  findAll(@Query('factionId') factionId?: string) {
    const kind = this.imageKinds();
    return this.unitsService.findAll(factionId).map((u) => withImage(u, kind));
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return withImage(this.unitsService.findOne(id), this.imageKinds());
  }

  /**
   * L134 : nature de l'image locale de chaque unité, lue dans `public/datasheets` et `public/portraits` à chaque requête
   * (deux lectures de dossier). Le frontend n'envoie plus aucun HEAD pour le deviner, donc plus de 404 dans la console.
   */
  private imageKinds(): (id: string) => UnitImageKind {
    const fiches = new Set(this.imagesService.listUnitImageIds('datasheets'));
    const portraits = new Set(this.imagesService.listUnitImageIds('portraits'));
    return (id) => (fiches.has(id) ? 'fiche' : portraits.has(id) ? 'portrait' : null);
  }

  @Post(':id/description')
  @UseGuards(DemoWriteGuard, PinGuard)
  async generateDescription(@Param('id') id: string) {
    const cached = this.unitsService.getCachedDescription(id);
    if (cached) {
      return { description: cached, fromCache: true };
    }
    const unit = this.unitsService.findOne(id);
    const faction = this.factionsService.findOne(unit.factionId);
    const description = await this.claudeService.generateUnitDescription(unit, faction);
    this.unitsService.setCachedDescription(id, description);
    return { description, fromCache: false };
  }
}

/** Copie de l'unité avec `imageLocale` (le contenu chargé du seed n'est jamais modifié). */
function withImage(u: Unit, kind: (id: string) => UnitImageKind): Unit {
  return { ...u, imageLocale: kind(u.id) };
}
