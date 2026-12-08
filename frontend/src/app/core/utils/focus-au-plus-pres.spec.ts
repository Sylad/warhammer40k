// L269 : défilement minimal pour qu'une boîte soit entière dans la fenêtre, sous la barre du haut (78 px ici).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ecartAuPlusPres, focusAuPlusPres } from './focus-au-plus-pres';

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
});
