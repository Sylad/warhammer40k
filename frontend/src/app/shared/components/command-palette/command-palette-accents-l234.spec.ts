import { afterEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { setupTestBed } from '../../../../testing/angular-testbed';
import { fakeWarhammerService } from '../../../../testing/fake-warhammer-service';
import { WarhammerService } from '../../../core/services/warhammer.service';
import { CommandPaletteComponent } from './command-palette.component';

async function monter() {
  await setupTestBed([CommandPaletteComponent as never], [
    provideRouter([]),
    {
      provide: WarhammerService, useValue: fakeWarhammerService({
        saints$: of([
          { id: 'celestine', name: 'Sainte Célestine', ordoOrChapter: 'Adepta Sororitas' },
          { id: 'sabbat', name: 'Saint Sabbat', ordoOrChapter: 'Mondes Sabbat' },
        ]),
        factions$: of([{ id: 'eldars', nom: 'Aeldari', alignement: 'Xénos' }]),
      }),
    },
  ]);
  const f = TestBed.createComponent(CommandPaletteComponent);
  f.detectChanges();
  await f.whenStable();
  const palette = f.componentInstance;
  palette.open(); f.detectChanges();
  return (q: string) => {
    palette.query = q; palette.onQueryChange(q); f.detectChanges();
    return palette.results().map(r => r.label);
  };
}

describe('palette Ctrl+K : accents et casse ignorés (L234)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('« celestine » trouve ce que « célestine » trouve, et l’inverse, casse comprise', async () => {
    const chercher = await monter();
    const avecAccent = chercher('célestine');
    expect(avecAccent).toContain('Sainte Célestine');
    expect(chercher('celestine')).toEqual(avecAccent);
    expect(chercher('CELESTINE')).toEqual(avecAccent);
    expect(chercher('CÉLESTINE')).toEqual(avecAccent);
  });

  it('un accent de la recherche absent du libellé ne l’empêche pas de trouver', async () => {
    const chercher = await monter();
    expect(chercher('sâbbat')).toContain('Saint Sabbat');
  });

  it('le sous-libellé ignore aussi les accents', async () => {
    const chercher = await monter();
    expect(chercher('xenos')).toContain('Aeldari');
  });

  it('libellé exact en tête, accents ignorés', async () => {
    const chercher = await monter();
    expect(chercher('sainte celestine')[0]).toBe('Sainte Célestine');
  });
});
