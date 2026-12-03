// L281 — ajustement du logo à une ligne (la mesure réelle est jouée par texte-200-l250 R4, police de secours large).
import { describe, expect, it } from 'vitest';
import { LOGO_ECHELLE_MIN, ajusterLogo, lignesDuTexte } from './logo-une-ligne';

/** Faux comptage : le logo tient sur une ligne dès que son échelle descend à `seuil`. */
function lignesSous(seuil: number) {
  const vus: number[] = [];
  const lignes = (el: HTMLElement) => {
    const e = parseFloat(el.style.getPropertyValue('--logo-echelle') || '1');
    vus.push(e);
    return e <= seuil + 1e-9 ? 1 : 2;
  };
  return { lignes, vus };
}

describe('ajusterLogo (L281)', () => {
  it('logo qui tient : rien n’est posé', () => {
    const el = document.createElement('strong');
    expect(ajusterLogo(el, true, () => 1)).toBe(1);
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
  });

  it('deux lignes : descend par pas de 5 % jusqu’à la première échelle qui tient', () => {
    const el = document.createElement('strong');
    const { lignes, vus } = lignesSous(0.85);
    expect(ajusterLogo(el, true, lignes)).toBe(0.85);
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('0.85');
    expect(vus).toEqual([1, 0.95, 0.9, 0.85]);
  });

  it('jamais sous 75 % (taille du logo de la barre étroite)', () => {
    const el = document.createElement('strong');
    expect(ajusterLogo(el, true, () => 2)).toBe(LOGO_ECHELLE_MIN);
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('0.75');
  });

  it('hors zone (bureau, barre étroite) : une échelle posée avant est retirée, sans mesurer', () => {
    const el = document.createElement('strong');
    el.style.setProperty('--logo-echelle', '0.8');
    let mesures = 0;
    expect(ajusterLogo(el, false, () => (mesures++, 2))).toBe(1);
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
    expect(mesures).toBe(0);
  });

  it('réajusté de zéro : une fenêtre élargie rend la taille entière', () => {
    const el = document.createElement('strong');
    ajusterLogo(el, true, () => 2);
    expect(ajusterLogo(el, true, () => 1)).toBe(1);
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
  });

  it('sans mise en page (jsdom, pas de Range.getClientRects) : une ligne, rien n’est posé ni levé', () => {
    const el = document.createElement('strong');
    el.textContent = 'Warhammer 40,000';
    expect(lignesDuTexte(el)).toBe(1);
    expect(ajusterLogo(el, true)).toBe(1);
  });
});
