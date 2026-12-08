// L6 — Revue UX des Vidéos : catalogue complet et compteurs justes (t1), filtres accessibles (t2),
// états de la liste (t3), édition cachée sans PIN et fenêtre « Ajouter une vidéo » accessible (t4).
import { setupTestBed } from '../../../testing/angular-testbed';
import { fakeWarhammerService } from '../../../testing/fake-warhammer-service';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Subject, defer, of, throwError } from 'rxjs';
import { WarhammerService } from '../../core/services/warhammer.service';
import { PinService } from '../../core/services/pin.service';
import { VideosComponent } from './videos.component';
import type { Video } from '../../core/models/models';

const mk = (id: string, titre: string, extra: Partial<Video> = {}): Video => ({
  id, titre, createur: 'Chaîne test', description: `Description de ${titre}`, url: `https://www.youtube.com/watch?v=${id}`,
  embedId: `emb-${id}`, embedType: 'video', type: 'animation', langue: 'FR', tags: [], incontournable: false,
  duration: '10:00', category: 'lore', language: 'FR', featured: false, ...extra,
} as unknown as Video);

const VIDEOS: Video[] = [
  mk('fallen', 'The Fallen Crown', { featured: true, incontournable: true, duration: '5:00', category: 'animation' }),
  mk('long-star', 'Film complet', { featured: true, incontournable: true, duration: '1:20:00', category: 'animation', language: 'EN' }),
  mk('court', 'Court métrage', { duration: '4:00', category: 'animation' }),
  mk('moyen', 'Format moyen', { duration: '15:00', language: 'EN' }),
  mk('long', 'Long format', { duration: '45:00' }),
];

interface Rendu { f: ComponentFixture<VideosComponent>; el: HTMLElement }

async function rendre(flux: Record<string, unknown> = {}, pin: string | null = null): Promise<Rendu> {
  sessionStorage.clear();
  await setupTestBed([VideosComponent], [
    provideRouter([]),
    { provide: WarhammerService, useValue: fakeWarhammerService({ videos$: of(VIDEOS), ...flux }) },
  ]);
  if (pin) TestBed.inject(PinService).set(pin);
  const f = TestBed.createComponent(VideosComponent);
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  return { f, el: f.nativeElement as HTMLElement };
}

async function maj(f: ComponentFixture<unknown>): Promise<void> {
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
}

const liste = (el: HTMLElement) => el.querySelector('[data-testid="liste-videos"]') as HTMLElement;
const titresListe = (el: HTMLElement) => Array.from(liste(el).querySelectorAll('.video-title')).map((t) => t.textContent!.trim());
const nombreResultats = (el: HTMLElement) => parseInt(el.querySelector('.results-count')!.textContent!, 10);
const puces = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('.filters .filter'));
const bouton = (el: HTMLElement, texte: string) =>
  Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.includes(texte));

beforeEach(() => { sessionStorage.clear(); });

describe('L6 t1 — catalogue complet et compteurs justes', () => {
  it('« Toutes les vidéos » contient aussi les incontournables', async () => {
    const { el } = await rendre();
    expect(titresListe(el)).toContain('The Fallen Crown');
    expect(titresListe(el)).toContain('Film complet');
    expect(nombreResultats(el)).toBe(VIDEOS.length);
  });

  it('la recherche « fallen crown » trouve la vidéo incontournable', async () => {
    const { f, el } = await rendre();
    f.componentInstance.searchQuery.set('fallen crown');
    await maj(f);
    expect(titresListe(el)).toEqual(['The Fallen Crown']);
  });

  // L140 : « Filtres avancés » supprimés ; leurs filtres utiles sont des puces (Courte < 10 min, Long format ≥ 30 min).
  it('chaque puce donne le nombre de résultats attendu, et la recherche s’y ajoute', async () => {
    const { f, el } = await rendre();
    const attendus: Record<string, number> = { Tous: 5, Lore: 2, Animations: 3, Officiel: 0, FR: 3, EN: 2, Courte: 2, 'Long format': 2 };
    for (const [nom, n] of Object.entries(attendus)) {
      puces(el).find((p) => p.textContent!.trim() === nom)!.click();
      await maj(f);
      expect(nombreResultats(el) || 0, nom).toBe(n);
    }
    puces(el).find((p) => p.textContent!.trim() === 'Long format')!.click();
    f.componentInstance.searchQuery.set('film');
    await maj(f);
    expect(titresListe(el)).toEqual(['Film complet']);
  });
});

describe('L6 t2 — filtres accessibles', () => {
  // L140 r1 (décision de Sylvain du 01-12 : choix unique) : motif APG radiogroup, plus de boutons aria-pressed.
  it('les 8 puces (L140), sans doublon, forment un groupe radio nommé et suivent leur état (aria-checked, tabindex)', async () => {
    const { f, el } = await rendre();
    expect(puces(el).map((p) => p.textContent!.trim())).toEqual(['Tous', 'Lore', 'Animations', 'Officiel', 'FR', 'EN', 'Courte', 'Long format']);
    const groupe = el.querySelector('.filters')!;
    expect(groupe.getAttribute('role')).toBe('radiogroup');
    expect(groupe.getAttribute('aria-label')).toBe('Filtrer les vidéos');
    expect(puces(el).every((p) => p.getAttribute('role') === 'radio' && !p.hasAttribute('aria-pressed'))).toBe(true);
    expect(puces(el).map((p) => p.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false', 'false']);
    expect(puces(el).map((p) => p.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1', '-1', '-1', '-1']);
    puces(el)[6].click();
    await maj(f);
    expect(puces(el).map((p) => p.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false', 'false', 'false', 'false', 'true', 'false']);
    expect(puces(el).map((p) => p.getAttribute('tabindex'))).toEqual(['-1', '-1', '-1', '-1', '-1', '-1', '0', '-1']);
    expect(el.textContent).not.toContain('Filtres avancés');
    expect(el.textContent).not.toContain('FR uniquement');
  });

  it('flèches, Début et Fin cochent la puce atteinte et lui donnent le focus (en boucle)', async () => {
    const { f, el } = await rendre();
    const touche = async (key: string) => {
      (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await maj(f);
    };
    const cochee = () => puces(el).find((p) => p.getAttribute('aria-checked') === 'true')!.textContent!.trim();
    const focus = () => (document.activeElement as HTMLElement).textContent!.trim();
    puces(el)[0].focus();
    await touche('ArrowRight');
    expect([cochee(), focus()]).toEqual(['Lore', 'Lore']);
    await touche('ArrowDown');
    expect([cochee(), focus()]).toEqual(['Animations', 'Animations']);
    await touche('ArrowUp');
    await touche('ArrowLeft');
    expect([cochee(), focus()]).toEqual(['Tous', 'Tous']);
    await touche('ArrowLeft');
    expect([cochee(), focus()]).toEqual(['Long format', 'Long format']);
    expect(nombreResultats(el)).toBe(2);
    await touche('ArrowRight');
    expect([cochee(), focus()]).toEqual(['Tous', 'Tous']);
    await touche('End');
    expect(cochee()).toBe('Long format');
    await touche('Home');
    expect([cochee(), focus()]).toEqual(['Tous', 'Tous']);
    await touche('a');
    expect(cochee()).toBe('Tous');
  });

  it('le tri a le nom « Trier par » et la recherche une étiquette', async () => {
    const { el } = await rendre();
    expect(el.querySelector('select.select')!.getAttribute('aria-label')).toBe('Trier par');
    expect(el.querySelector('input.search')!.getAttribute('aria-label')).toBe('Rechercher une vidéo');
  });

  it('« N résultats » est dans une région polite', async () => {
    const { el } = await rendre();
    const c = el.querySelector('.results-count')!;
    expect(c.getAttribute('role')).toBe('status');
    expect(c.getAttribute('aria-live')).toBe('polite');
  });

  it('le texte indicatif du champ de recherche a un contraste d’au moins 4,5:1', () => {
    const css = readFileSync(resolve(__dirname, 'videos.component.scss'), 'utf8');
    const regle = css.match(/\.search::placeholder[^{]*\{([^}]*)\}/);
    expect(regle, 'règle ::placeholder du champ de recherche').not.toBeNull();
    expect(regle![1]).toMatch(/color:\s*var\(--muted\)/);
    expect(regle![1]).toMatch(/opacity:\s*1/);
    const styles = readFileSync(resolve(__dirname, '../../../styles.scss'), 'utf8');
    const hex = (nom: string) => styles.match(new RegExp(`--${nom}:\\s*#([0-9a-fA-F]{6})`))![1];
    const lum = (h: string) => {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [a, b] = [lum(hex('muted')), lum('050403')].sort((x, y) => y - x);
    expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('L6 t3 — états de la liste', () => {
  it('pendant le chargement : ni « 0 résultat », ni « Aucune vidéo ne correspond », ni compteurs à 0', async () => {
    const { el } = await rendre({ videos$: NEVER });
    expect(el.querySelector('.results-count')).toBeNull();
    expect(liste(el).querySelector('[data-testid="chargement-liste"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Aucune vidéo ne correspond');
  });

  it('catalogue vide : message propre au catalogue, sans « Effacer les filtres »', async () => {
    const { el } = await rendre({ videos$: of([]) });
    const vide = liste(el).querySelector('[data-testid="catalogue-vide"]')!;
    expect(vide.textContent).toContain('aucune vidéo');
    expect(bouton(el, 'Effacer les filtres')).toBeUndefined();
  });

  it('liste vide à cause des filtres : nomme les filtres et « Effacer les filtres » les retire', async () => {
    const { f, el } = await rendre();
    f.componentInstance.searchQuery.set('zzz');
    puces(el)[2].click();
    await maj(f);
    const vide = liste(el).querySelector('[data-testid="filtres-vides"]')!;
    expect(vide.textContent).toContain('« zzz »');
    expect(vide.textContent).toContain('Animations');
    bouton(el, 'Effacer les filtres')!.click();
    await maj(f);
    expect(liste(el).querySelector('[data-testid="filtres-vides"]')).toBeNull();
    expect(f.componentInstance.searchQuery()).toBe('');
    expect(f.componentInstance.activeFilter()).toBe('all');
    expect(nombreResultats(el)).toBe(VIDEOS.length);
  });

  // L242 : le bouton disparaît avec l'état vide ; le focus ne retombe pas sur body (WCAG 2.4.3).
  for (const geste of ['souris', 'clavier'] as const) {
    it(`L242 — « Effacer les filtres » de l'état vide (${geste}) : focus sur le premier résultat revenu, compte annoncé`, async () => {
      const { f, el } = await rendre();
      document.body.appendChild(el);
      f.componentInstance.searchQuery.set('zzz');
      await maj(f);
      const b = bouton(el, 'Effacer les filtres')!;
      b.focus();
      if (geste === 'clavier') b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      b.click(); // un bouton activé au clavier (Entrée, Espace) émet aussi « click »
      await maj(f);
      await new Promise((r) => setTimeout(r, 0));
      const premier = liste(el).querySelector('.card-link');
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toBe(premier);
      const compte = el.querySelector('.results-count')!;
      expect(compte.getAttribute('role')).toBe('status');
      expect(compte.textContent).toContain(`${VIDEOS.length} résultats`);
      el.remove();
    });
  }

  it('après « Réessayer » réussi, le focus va sur la liste', async () => {
    const flux = new Subject<Video[]>();
    let appels = 0;
    const { f, el } = await rendre({ videos$: defer(() => (++appels === 1 ? throwError(() => new Error('500')) : flux)) });
    document.body.appendChild(el);
    bouton(el, 'Réessayer')!.click();
    flux.next(VIDEOS);
    await maj(f);
    await new Promise((r) => setTimeout(r, 0));
    expect(document.activeElement).toBe(liste(el));
    expect(liste(el).getAttribute('tabindex')).toBe('-1');
    el.remove();
  });

  it('après le dernier « Charger plus », le focus va sur la première vidéo ajoutée', async () => {
    const beaucoup = Array.from({ length: 11 }, (_, i) => mk(`v${i}`, `Vidéo ${i}`));
    const { f, el } = await rendre({ videos$: of(beaucoup) });
    document.body.appendChild(el);
    bouton(el, 'Charger plus de vidéos')!.click();
    await maj(f);
    await new Promise((r) => setTimeout(r, 0));
    expect(bouton(el, 'Charger plus de vidéos')).toBeUndefined();
    const cartes = liste(el).querySelectorAll('.video-card .card-link');
    expect(document.activeElement).toBe(cartes[9]);
    el.remove();
  });

  it('L273 : « Charger plus » qui reste (il reste des vidéos) — le focus va aussi sur la première vidéo ajoutée', async () => {
    const beaucoup = Array.from({ length: 25 }, (_, i) => mk(`v${i}`, `Vidéo ${i}`));
    const { f, el } = await rendre({ videos$: of(beaucoup) });
    document.body.appendChild(el);
    bouton(el, 'Charger plus de vidéos')!.click();
    await maj(f);
    await new Promise((r) => setTimeout(r, 0));
    expect(bouton(el, 'Charger plus de vidéos')).toBeDefined();
    const cartes = liste(el).querySelectorAll('.video-card .card-link');
    expect(cartes.length).toBe(18);
    expect(document.activeElement).toBe(cartes[9]);
    expect(document.documentElement.style.overflowAnchor).toBe('');
    el.remove();
  });
});

describe('L6 t4 — édition et fenêtre « Ajouter une vidéo »', () => {
  it('sans PIN : pas de « + Ajouter »', async () => {
    const { el } = await rendre();
    expect(bouton(el, '+ Ajouter')).toBeUndefined();
  });

  it('sans PIN : aucune carte n’a de ✕ de suppression', async () => {
    const { el } = await rendre();
    expect(liste(el).querySelectorAll('.video-card').length).toBeGreaterThan(0);
    expect(el.querySelector('.vc-delete')).toBeNull();
    expect(el.querySelector('[data-testid="bouton-supprimer"]')).toBeNull();
  });

  it('avec PIN : ✕ sur les cartes non à la une, jamais sur un incontournable (désormais aussi dans « Toutes les vidéos »)', async () => {
    const { el } = await rendre({}, '1234');
    const cartes = Array.from(liste(el).querySelectorAll('.video-card'));
    const parTitre = (t: string) => cartes.find((c) => c.querySelector('.video-title')!.textContent!.trim() === t)!;
    expect(parTitre('The Fallen Crown').querySelector('.vc-delete')).toBeNull();
    expect(parTitre('Court métrage').querySelector('.vc-delete')).not.toBeNull();
    expect(liste(el).querySelectorAll('.vc-delete').length).toBe(VIDEOS.filter((v) => !v.featured).length);
  });

  it('quitter l’édition retire les ✕', async () => {
    const { f, el } = await rendre({}, '1234');
    expect(el.querySelector('.vc-delete')).not.toBeNull();
    bouton(el, 'Quitter l’édition')!.click();
    await maj(f);
    expect(el.querySelector('.vc-delete')).toBeNull();
  });

  it('avec un PIN saisi : « + Ajouter » apparaît', async () => {
    const { el } = await rendre({}, '1234');
    expect(bouton(el, '+ Ajouter')).toBeDefined();
  });

  it('« Mode édition » du pied demande le PIN ; « Quitter l’édition » le retire', async () => {
    const { f, el } = await rendre();
    const pin = TestBed.inject(PinService);
    window.prompt = () => '4321';
    bouton(el, 'Mode édition')!.click();
    await maj(f);
    expect(pin.pin()).toBe('4321');
    expect(bouton(el, '+ Ajouter')).toBeDefined();
    bouton(el, 'Quitter l’édition')!.click();
    await maj(f);
    expect(pin.pin()).toBeNull();
    expect(bouton(el, '+ Ajouter')).toBeUndefined();
  });

  async function ouvrir(): Promise<Rendu & { ajout: HTMLButtonElement }> {
    const r = await rendre({}, '1234');
    document.body.appendChild(r.el);
    const ajout = bouton(r.el, '+ Ajouter')!;
    ajout.focus();
    ajout.click();
    await maj(r.f);
    await new Promise((x) => setTimeout(x, 0));
    return { ...r, ajout };
  }

  it('la fenêtre est un role=dialog aria-modal nommé par son h2, focus sur le champ URL', async () => {
    const { el } = await ouvrir();
    const d = el.querySelector('.add-stage')!;
    expect(d.getAttribute('role')).toBe('dialog');
    expect(d.getAttribute('aria-modal')).toBe('true');
    const titre = el.querySelector(`#${d.getAttribute('aria-labelledby')}`)!;
    expect(titre.tagName).toBe('H2');
    expect(document.activeElement).toBe(el.querySelector('.add-input'));
    el.remove();
  });

  it('Tab et Maj+Tab bouclent dans la fenêtre', async () => {
    const { el } = await ouvrir();
    const fermer = el.querySelector<HTMLElement>('.add-close')!;
    const action = el.querySelector<HTMLElement>('.add-action')!;
    action.removeAttribute('disabled');
    fermer.focus();
    const maj_ = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    fermer.dispatchEvent(maj_);
    expect(maj_.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(action);
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    action.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(fermer);
    el.remove();
  });

  it('Échap rend le focus au bouton d’origine', async () => {
    const { f, el, ajout } = await ouvrir();
    expect(document.activeElement).not.toBe(ajout);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await maj(f);
    expect(el.querySelector('.add-stage')).toBeNull();
    expect(document.activeElement).toBe(ajout);
    el.remove();
  });

  it('✕ rend le focus au bouton d’origine', async () => {
    const { f, el, ajout } = await ouvrir();
    expect(document.activeElement).not.toBe(ajout);
    el.querySelector<HTMLButtonElement>('.add-close')!.click();
    await maj(f);
    expect(document.activeElement).toBe(ajout);
    el.remove();
  });

  const inertes = () => Array.from(document.querySelectorAll('[inert]'));
  const apercu = {
    title: 'T', authorName: 'A', authorUrl: '', thumbnailUrl: '', suggestedChannelId: 'a', suggestedVideoId: 'v', matchedChannel: null,
  } as never;

  it('ouverte, la fenêtre rend le fond inerte (en-tête, contenu, pied) sans l’être elle-même', async () => {
    const { el } = await ouvrir();
    const fenetre = el.querySelector('.add-modal')!;
    expect(inertes().length).toBeGreaterThan(0);
    expect(fenetre.closest('[inert]')).toBeNull();
    // tous les frères de la fenêtre et de ses ancêtres, jusqu'au <body>, sont inertes
    const fond: Element[] = [];
    for (let n: Element = fenetre; n.parentElement && n !== document.body; n = n.parentElement) {
      fond.push(...Array.from(n.parentElement.children).filter((c) => c !== n && !['SCRIPT', 'STYLE', 'LINK'].includes(c.tagName)));
    }
    expect(fond.length).toBeGreaterThan(0);
    for (const bloc of fond) expect(bloc.hasAttribute('inert'), bloc.tagName + '.' + bloc.className).toBe(true);
    expect(fond.some((b) => el.contains(b))).toBe(true);
    el.remove();
  });

  it('Échap lève l’inert du fond', async () => {
    const { f, el } = await ouvrir();
    expect(inertes().length).toBeGreaterThan(0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await maj(f);
    expect(el.querySelector('.add-stage')).toBeNull();
    expect(inertes()).toHaveLength(0);
    el.remove();
  });

  it('✕ lève l’inert du fond', async () => {
    const { f, el } = await ouvrir();
    expect(inertes().length).toBeGreaterThan(0);
    el.querySelector<HTMLButtonElement>('.add-close')!.click();
    await maj(f);
    expect(el.querySelector('.add-stage')).toBeNull();
    expect(inertes()).toHaveLength(0);
    el.remove();
  });

  it('un clic sur le voile lève l’inert du fond', async () => {
    const { f, el } = await ouvrir();
    expect(inertes().length).toBeGreaterThan(0);
    el.querySelector<HTMLElement>('.add-modal')!.click();
    await maj(f);
    expect(el.querySelector('.add-stage')).toBeNull();
    expect(inertes()).toHaveLength(0);
    el.remove();
  });

  it('un enregistrement réussi ferme la fenêtre et lève l’inert du fond', async () => {
    const importVideo = () => of({});
    const r = await rendre({ importVideo }, '1234');
    const { f, el } = r;
    document.body.appendChild(el);
    bouton(el, '+ Ajouter')!.click();
    await maj(f);
    await new Promise((x) => setTimeout(x, 0));
    f.componentInstance.preview.set(apercu);
    await maj(f);
    expect(inertes().length).toBeGreaterThan(0);
    el.querySelector<HTMLButtonElement>('.add-cta')!.click();
    await maj(f);
    expect(el.querySelector('.add-stage')).toBeNull();
    expect(inertes()).toHaveLength(0);
    el.remove();
  });

  it('un enregistrement refusé laisse la fenêtre ouverte, donc le fond inerte', async () => {
    const r = await rendre({ importVideo: () => throwError(() => ({ error: { message: 'Refusé' } })) }, '1234');
    const { f, el } = r;
    document.body.appendChild(el);
    bouton(el, '+ Ajouter')!.click();
    await maj(f);
    await new Promise((x) => setTimeout(x, 0));
    f.componentInstance.preview.set(apercu);
    await maj(f);
    el.querySelector<HTMLButtonElement>('.add-cta')!.click();
    await maj(f);
    expect(el.querySelector('.add-stage')).not.toBeNull();
    expect(inertes().length).toBeGreaterThan(0);
    el.remove();
  });

  it('ouvrir puis fermer la fenêtre de lecture après celle d’ajout ne laisse aucun inert', async () => {
    const defile = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined); // jsdom : non implémenté
    const { f, el } = await ouvrir();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await maj(f);
    expect(inertes()).toHaveLength(0);
    liste(el).querySelector<HTMLElement>('.video-card .card-link')!.click();
    await maj(f);
    await new Promise((x) => setTimeout(x, 0));
    await maj(f);
    expect(el.querySelector('.modal')).not.toBeNull();
    expect(inertes().length).toBeGreaterThan(0);
    el.querySelector<HTMLButtonElement>('.modal .close')!.click();
    await maj(f);
    await new Promise((x) => setTimeout(x, 0));
    await maj(f);
    expect(el.querySelector('.modal')).toBeNull();
    expect(inertes()).toHaveLength(0);
    defile.mockRestore();
    el.remove();
  });

  it('URL, Description, Catégorie et Type ont un label relié à leur champ', async () => {
    const { f, el } = await ouvrir();
    f.componentInstance.preview.set({
      title: 'T', authorName: 'A', authorUrl: '', thumbnailUrl: '', suggestedChannelId: 'a', suggestedVideoId: 'v', matchedChannel: null,
    } as never);
    await maj(f);
    for (const texte of ['URL YouTube', 'Description', 'Catégorie', 'Type']) {
      const label = Array.from(el.querySelectorAll<HTMLLabelElement>('label.add-label')).find((l) => l.textContent!.includes(texte))!;
      expect(label, texte).toBeDefined();
      const cible = el.querySelector(`#${label.htmlFor}`);
      expect(cible, `champ de « ${texte} »`).not.toBeNull();
    }
    el.remove();
  });
});
