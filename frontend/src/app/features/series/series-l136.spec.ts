// L136 (logique des onglets de la page Romans, revue UX L5) : R1–R2 chargement et erreur,
// R3 « Continuer ma lecture », R4–R5 « Ordre de lecture » par clé d'époque.
import { setupTestBed } from '../../../testing/angular-testbed';
import { fakeWarhammerService } from '../../../testing/fake-warhammer-service';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, defer, of, throwError, type Observable } from 'rxjs';
import { SeriesComponent } from './series.component';
import { WarhammerService } from '../../core/services/warhammer.service';
import type { Serie } from '../../core/models/models';

function serie(id: string, over: Partial<Serie> = {}): Serie {
  return {
    id, titre: id, titreVO: id, auteurs: ['Auteur'], nbLivres: 4, epoque: 'M41', epoqueOrdre: 410,
    factionIds: [], tags: [], premierLivre: 'Livre', description: 'Desc', niveauEntree: 'Facile', readBooks: 0, ...over,
  };
}

async function render(series$: Observable<Serie[]>): Promise<ComponentFixture<SeriesComponent>> {
  await setupTestBed([SeriesComponent], [
    provideRouter([]),
    { provide: WarhammerService, useValue: fakeWarhammerService({ series$ }) },
  ]);
  const f = TestBed.createComponent(SeriesComponent);
  document.body.appendChild(f.nativeElement);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  return f;
}
const $ = (f: ComponentFixture<unknown>, sel: string) => (f.nativeElement as HTMLElement).querySelector(sel) as HTMLElement | null;
const $$ = (f: ComponentFixture<unknown>, sel: string) => [...(f.nativeElement as HTMLElement).querySelectorAll(sel)] as HTMLElement[];
const tick = async (f: ComponentFixture<unknown>) => { f.detectChanges(); await f.whenStable(); f.detectChanges(); };
const titles = (f: ComponentFixture<unknown>) => $$(f, '.card-title').map((e) => e.textContent?.trim());
const text = (f: ComponentFixture<unknown>) => (f.nativeElement as HTMLElement).textContent ?? '';

beforeEach(() => { document.body.innerHTML = ''; });

describe('Romans — chargement et erreur (L136)', () => {
  it('R1 — pendant le chargement : liste aria-busy, aucun compteur, ni « Aucune série » ni « 0 % »', async () => {
    const f = await render(new Subject<Serie[]>());
    expect($(f, '#liste-series')?.getAttribute('aria-busy')).toBe('true');
    expect(text(f)).not.toContain('Aucune série');
    expect(text(f)).not.toContain('0%');
    expect(text(f)).not.toContain('Total : 0');
    expect($(f, '.prog-total')?.textContent).toContain('—');
    expect($(f, '.prog-list')?.textContent).not.toMatch(/\b0\b/);
    expect($(f, '[role=status]')?.textContent).toContain('Chargement');
  });

  it('R1 — une fois chargé : plus aria-busy, les compteurs reviennent', async () => {
    const src = new Subject<Serie[]>();
    const f = await render(src);
    src.next([serie('a', { readBooks: 4 })]);
    await tick(f);
    expect($(f, '#liste-series')?.getAttribute('aria-busy')).toBe('false');
    expect($(f, '.prog-total')?.textContent).toContain('Total : 4 romans');
    expect($(f, '.donut-pct')?.textContent).toContain('100%');
  });

  it('R2 — après une erreur : compteurs masqués, pas de « Aucune série », message d’erreur seul', async () => {
    const f = await render(throwError(() => new Error('500')));
    expect($(f, '#liste-series')?.getAttribute('aria-busy')).toBe('false');
    expect($(f, 'app-load-error')).not.toBeNull();
    expect(text(f)).not.toContain('Aucune série');
    expect(text(f)).not.toContain('0%');
    expect($(f, '.prog-total')?.textContent).not.toContain('0');
    expect($(f, '.prog-total')?.textContent).toContain('—');
  });

  it('R1 — une liste réellement vide (chargée) garde son message', async () => {
    const f = await render(of([]));
    expect($(f, '.empty')?.textContent).toContain('Aucune série à afficher.');
  });
});

describe('Romans — Continuer ma lecture (L136)', () => {
  const list = [
    serie('Eisenhorn', { nbLivres: 3, readBooks: 3 }),
    serie('Gaunt', { nbLivres: 15, readBooks: 3 }),
    serie('Horus', { nbLivres: 4, readBooks: 3 }),
    serie('Jamais', { nbLivres: 4, readBooks: 0 }),
  ];

  it('R3 — ne garde que les séries commencées et non terminées, les plus avancées d’abord', async () => {
    const f = await render(of(list));
    $$(f, '.link-list button').find((b) => b.textContent?.includes('Continuer'))!.click();
    await tick(f);
    expect(titles(f)).toEqual(['Horus', 'Gaunt']);
  });

  it('R3 — choisir un onglet sort du mode « Continuer » : la bibliothèque montre aussi les séries terminées', async () => {
    const f = await render(of(list));
    $$(f, '.link-list button').find((b) => b.textContent?.includes('Continuer'))!.click();
    await tick(f);
    $$(f, '.tab').find((t) => t.textContent?.trim() === 'Ma bibliothèque')!.click();
    await tick(f);
    expect(titles(f)).toContain('Eisenhorn');
  });

  it('R3 — la note et « Voir toute ma bibliothèque » n’existent qu’en mode « Continuer » ; le bouton en sort', async () => {
    const f = await render(of(list));
    expect($(f, '.continue-note')).toBeNull();
    $$(f, '.link-list button').find((b) => b.textContent?.includes('Continuer'))!.click();
    await tick(f);
    expect($(f, '.continue-note')).not.toBeNull();
    expect(titles(f)).not.toContain('Eisenhorn');
    $$(f, '.continue-note button').find((b) => b.textContent?.includes('Voir toute ma bibliothèque'))!.click();
    await tick(f);
    expect($(f, '.continue-note')).toBeNull();
    expect(titles(f)).toContain('Eisenhorn');
  });

  it('R3 — la note n’annonce « les plus avancées d’abord » que tant que le tri est par progression', async () => {
    const f = await render(of(list));
    $$(f, '.link-list button').find((b) => b.textContent?.includes('Continuer'))!.click();
    await tick(f);
    expect($(f, '.continue-note')?.textContent).toContain('les plus avancées d');
    const sel = $(f, '#tri-series') as HTMLSelectElement;
    sel.value = 'az';
    sel.dispatchEvent(new Event('change'));
    await tick(f);
    expect($(f, '.continue-note')).not.toBeNull();
    expect($(f, '.continue-note')?.textContent).not.toContain('plus avancées');
  });

  it('R3 — rien en cours : l’état vide nomme « Continuer ma lecture »', async () => {
    const f = await render(of([serie('Fini', { nbLivres: 2, readBooks: 2 })]));
    $$(f, '.link-list button').find((b) => b.textContent?.includes('Continuer'))!.click();
    await tick(f);
    expect($(f, '.empty')?.textContent).toContain('Continuer ma lecture');
  });
});

describe('Romans — Ordre de lecture (L136)', () => {
  const list = [
    serie('Siège de Terra', { epoque: 'M30 — Apogée de l’Hérésie', epoqueOrdre: 302 }),
    serie('Dawn', { epoque: 'M42 — Ère Indomitus', epoqueOrdre: 460 }),
    serie('Hérésie', { epoque: 'M30 — Grande Croisade & Hérésie', epoqueOrdre: 300 }),
    serie('Ancien', { epoque: 'M41', epoqueOrdre: 410 }),
  ];

  it('R4 — l’ordre suit la clé d’époque, pas l’alphabet du texte libre', async () => {
    const f = await render(of(list));
    $$(f, '.tab').find((t) => t.textContent?.trim() === 'Ordre de lecture')!.click();
    await tick(f);
    expect(titles(f)).toEqual(['Hérésie', 'Siège de Terra', 'Ancien', 'Dawn']);
  });

  it('R4 — à clé égale, l’ordre alphabétique des titres départage', async () => {
    const f = await render(of([serie('Zeta'), serie('Alpha')]));
    $$(f, '.tab').find((t) => t.textContent?.trim() === 'Ordre de lecture')!.click();
    await tick(f);
    expect(titles(f)).toEqual(['Alpha', 'Zeta']);
  });

  it('R5 — l’époque est affichée sur chaque carte', async () => {
    const f = await render(of(list));
    const eras = $$(f, '.card-epoque').map((e) => e.textContent?.trim());
    expect(eras).toHaveLength(4);
    expect(eras).toContain('M42 — Ère Indomitus');
  });
});

// Correctifs de la revue UX de L136 : focus (WCAG 2.4.3), erreur visible (Nielsen 1 et 9), retour à la liste, panneau populaire.
describe('Romans — corrections de la revue UX (L136)', () => {
  const stacked = () => {
    (window as unknown as { matchMedia: unknown }).matchMedia = vi.fn().mockReturnValue({ matches: true });
    const scroll = vi.fn();
    (HTMLElement.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = scroll;
    return scroll;
  };
  const action = (f: ComponentFixture<unknown>, label: string) => $$(f, '.link-list button').find((b) => b.textContent?.includes(label))!;
  const list = [
    serie('Gaunt', { nbLivres: 15, readBooks: 3 }),
    serie('Horus', { nbLivres: 4, readBooks: 3 }),
    serie('Jamais', { nbLivres: 4, readBooks: 0 }),
  ];

  it('M1 — « Voir toute ma bibliothèque » : le focus passe à l’onglet « Ma bibliothèque », pas au body', async () => {
    const f = await render(of(list));
    action(f, 'Continuer').click();
    await tick(f);
    const voir = $$(f, '.continue-note button')[0];
    voir.focus();
    voir.click();
    await tick(f);
    expect($(f, '.continue-note')).toBeNull();
    const onglet = $$(f, '.tab').find((t) => t.textContent?.trim() === 'Ma bibliothèque')!;
    expect(document.activeElement).toBe(onglet);
    expect(document.activeElement).not.toBe(document.body);
  });

  for (const [label, nom] of [['Continuer', 'Continuer ma lecture'], ['ordre de lecture', 'Voir l’ordre de lecture']] as const) {
    it(`M2 — en erreur, « ${nom} » met le focus sur un bloc qui montre l’erreur avec Réessayer, sans la note`, async () => {
      stacked();
      const f = await render(throwError(() => new Error('500')));
      action(f, label).click();
      await tick(f);
      const bloc = document.activeElement as HTMLElement;
      expect(bloc).not.toBe(document.body);
      expect(bloc.contains($(f, '#liste-series'))).toBe(true);
      expect(bloc.textContent).toContain('n’ont pas pu être chargées');
      const reessayer = [...bloc.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Réessayer');
      expect(reessayer).toBeTruthy();
      expect($(f, '.continue-note')).toBeNull();
      expect(text(f)).not.toContain('Aucune série');
    });
  }

  it('M2 — pendant le chargement, « Continuer ma lecture » n’affiche pas la note', async () => {
    const f = await render(new Subject<Serie[]>());
    action(f, 'Continuer').click();
    await tick(f);
    expect($(f, '.continue-note')).toBeNull();
    expect($(f, '[role=status]')?.textContent).toContain('Chargement');
  });

  it('M2 — le « Réessayer » de la liste relance le chargement, remet la liste et garde le focus dans le bloc', async () => {
    stacked();
    let essais = 0;
    const f = await render(defer(() => (++essais === 1 ? throwError(() => new Error('500')) : of(list))));
    action(f, 'Continuer').click();
    await tick(f);
    const bloc = document.activeElement as HTMLElement;
    const reessayer = [...bloc.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Réessayer')!;
    // Un vrai clic donne le focus au bouton : sans cela le bloc garde le focus posé par « Continuer » et l'assertion finale ne prouve rien.
    reessayer.focus();
    expect(document.activeElement).toBe(reessayer);
    reessayer.click();
    await tick(f);
    expect(essais).toBe(2);
    expect(titles(f)).toEqual(['Horus', 'Gaunt']);
    expect(document.activeElement).toBe(bloc);
  });

  // L288 : les actions sont au-dessus de la liste quand elle est empilée ; le bloc est déjà en vue, la page ne défile
  // plus d'un bond jusqu'à son haut (3253 px à 390 px avant L288). Une demi-fenêtre au plus s'il commence tout en bas.
  it('M3 / L288 — empilé, le focus va au bloc qui contient la note ET la liste, sans défilement quand il est en vue', async () => {
    const scroll = stacked();
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    try {
      const f = await render(of(list));
      action(f, 'Continuer').click();
      await tick(f);
      const bloc = document.activeElement as HTMLElement;
      expect(bloc).toBe($(f, '#bloc-series'));
      expect(bloc.contains($(f, '.continue-note'))).toBe(true);
      expect(bloc.contains($(f, '#liste-series'))).toBe(true);
      expect(bloc.getAttribute('tabindex')).toBe('-1');
      expect(scroll).not.toHaveBeenCalled();
      expect(scrollBy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('M3 / L288 — « Voir l’ordre de lecture » : même bloc, qui porte la note de l’ordre', async () => {
    stacked();
    const f = await render(of(list));
    action(f, 'ordre de lecture').click();
    await tick(f);
    const bloc = document.activeElement as HTMLElement;
    expect(bloc).toBe($(f, '#bloc-series'));
    expect(bloc.contains($(f, '.sort-note'))).toBe(true);
    expect(bloc.contains($(f, '#liste-series'))).toBe(true);
  });

  it('L288 — empilé, bloc presque sous la fenêtre : il vient à mi-hauteur, pas jusqu’au haut', async () => {
    stacked();
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    try {
      const f = await render(of(list));
      const bloc = $(f, '#bloc-series')!;
      const haut = innerHeight - 10; // 10 px du bloc visibles en bas de la fenêtre
      bloc.getBoundingClientRect = () => ({ top: haut, bottom: haut + 3000, left: 0, right: 0, width: 0, height: 3000, x: 0, y: haut, toJSON: () => ({}) });
      action(f, 'ordre de lecture').click();
      await tick(f);
      expect(document.activeElement).toBe(bloc);
      expect(scrollBy).toHaveBeenCalledTimes(1);
      const d = (scrollBy.mock.calls[0][0] as { top: number }).top;
      expect(d).toBe(Math.round(haut - innerHeight / 2));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  const popular = (f: ComponentFixture<unknown>) => $$(f, '.panel').find((p) => p.querySelector('.panel-title')?.textContent?.includes('populaires'))!;

  it('M4 — « Séries populaires » affiche « — » pendant le chargement, comme les compteurs voisins', async () => {
    const f = await render(new Subject<Serie[]>());
    expect(popular(f).querySelectorAll('li')).toHaveLength(0);
    expect(popular(f).textContent).toContain('—');
  });

  it('M4 — « Séries populaires » affiche « — » après une erreur', async () => {
    const f = await render(throwError(() => new Error('500')));
    expect(popular(f).querySelectorAll('li')).toHaveLength(0);
    expect(popular(f).textContent).toContain('—');
  });

  it('M4 — chargé : le classement revient, sans « — »', async () => {
    const src = new Subject<Serie[]>();
    const f = await render(src);
    src.next(list);
    await tick(f);
    expect([...popular(f).querySelectorAll('.pop-name')].map((e) => e.textContent?.trim())).toEqual(['Gaunt', 'Horus', 'Jamais']);
    expect(popular(f).textContent).not.toContain('—');
  });
});
