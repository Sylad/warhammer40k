// L269 : défilement minimal pour qu'une boîte soit entière dans la fenêtre, sous la barre du haut (78 px ici).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { couperAncrage, ecartAuPlusPres, focusAuPlusPres, focusSurPlace } from './focus-au-plus-pres';

describe('focusAuPlusPres / ecartAuPlusPres — L269', () => {
  beforeEach(() => {
    document.documentElement.style.scrollPaddingTop = '78px';
    vi.stubGlobal('innerHeight', 844);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });
  afterEach(() => {
    document.documentElement.style.scrollPaddingTop = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('boîte entière dans la fenêtre : rien', () => {
    expect(ecartAuPlusPres({ top: 78, bottom: 844 })).toBe(0);
    expect(ecartAuPlusPres({ top: 300, bottom: 845 })).toBe(0);
  });
  it('coupée par le bas : défile de ce qui dépasse, pas jusqu\'au centre', () => {
    expect(ecartAuPlusPres({ top: 792, bottom: 986 })).toBe(142);
  });
  it('coupée par le haut (sous la barre) : remonte de ce qui manque', () => {
    expect(ecartAuPlusPres({ top: 40, bottom: 200 })).toBe(-38);
  });
  it('plus haute que la place : son haut sous la barre', () => {
    expect(ecartAuPlusPres({ top: 500, bottom: 1500 })).toBe(422);
  });
  it('focus posé sans défilement du navigateur, puis défilement minimal', () => {
    const el = document.createElement('a');
    el.href = '#';
    document.body.appendChild(el);
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top: 800, bottom: 900 } as DOMRect);
    const focus = vi.spyOn(el, 'focus');
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    focusAuPlusPres(el);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(scrollBy).toHaveBeenCalledWith({ top: 56, behavior: 'auto' });
    el.remove();
  });

  // L273 : la carte (boîte qui dessine le focus) en partie visible → aucun défilement
  function lien(boite: { top: number; bottom: number }) {
    const carte = document.createElement('article');
    const el = document.createElement('a');
    el.href = '#';
    carte.appendChild(el);
    document.body.appendChild(carte);
    vi.spyOn(carte, 'getBoundingClientRect').mockReturnValue(boite as DOMRect);
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top: boite.top + 200, bottom: boite.top + 250 } as DOMRect);
    const focus = vi.spyOn(el, 'focus');
    const scrollBy = vi.fn();
    vi.stubGlobal('scrollBy', scrollBy);
    return { carte, el, focus, scrollBy };
  }
  it('focusSurPlace — L273 : carte en vue sur 66 px au bas de la fenêtre, lien hors fenêtre → focus sans défilement', () => {
    const { carte, el, focus, scrollBy } = lien({ top: 778, bottom: 1030 });
    focusSurPlace(el, 'article');
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(scrollBy).not.toHaveBeenCalled();
    carte.remove();
  });
  it('focusSurPlace — L273 : carte juste sous la barre → rien', () => {
    const { carte, el, scrollBy } = lien({ top: 74, bottom: 326 });
    focusSurPlace(el, 'article');
    expect(scrollBy).not.toHaveBeenCalled();
    carte.remove();
  });
  it('focusSurPlace — L273 : moins de 24 px de carte en vue → défilement minimal (carte entière)', () => {
    const { carte, el, scrollBy } = lien({ top: 830, bottom: 1080 });
    focusSurPlace(el, 'article');
    expect(scrollBy).toHaveBeenCalledWith({ top: 236, behavior: 'auto' });
    carte.remove();
  });
  it('focusSurPlace — L273 : carte entièrement sous la barre du haut → remonte de ce qui manque', () => {
    const { carte, el, scrollBy } = lien({ top: -100, bottom: 70 });
    focusSurPlace(el, 'article');
    expect(scrollBy).toHaveBeenCalledWith({ top: -178, behavior: 'auto' });
    carte.remove();
  });
  it('focusSurPlace — sans sélecteur de carte, la boîte est le lien lui-même', () => {
    const { carte, el, scrollBy } = lien({ top: 778, bottom: 1030 }); // lien à 978-1028 : hors fenêtre
    focusSurPlace(el);
    expect(scrollBy).toHaveBeenCalledWith({ top: 184, behavior: 'auto' });
    carte.remove();
  });
  it('couperAncrage — L273 : overflow-anchor à none, puis rendu tel qu\'il était', () => {
    document.documentElement.style.overflowAnchor = 'auto';
    const rendre = couperAncrage();
    expect(document.documentElement.style.overflowAnchor).toBe('none');
    rendre();
    expect(document.documentElement.style.overflowAnchor).toBe('auto');
    document.documentElement.style.overflowAnchor = '';
  });
});
