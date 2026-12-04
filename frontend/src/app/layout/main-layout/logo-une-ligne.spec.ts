// L281 / L282 — ajustement du logo à une ligne (la mesure réelle est jouée par texte-200-l250 R4 et R5).
import { describe, expect, it } from 'vitest';
import { LOGO_ECHELLE_MIN, ajusterLogo, centreDesCapitales, centrerAigle, debordeDeLaBarre, lignesDuTexte, suivreLogo, type MesuresLogo } from './logo-une-ligne';

const echelleDe = (el: HTMLElement) => parseFloat(el.style.getPropertyValue('--logo-echelle') || '1');

/** Faux comptage : le logo tient sur une ligne dès que son échelle descend à `seuil` ; `deborde` donné à part. */
function mesuresSous(seuil: number, deborde: (el: HTMLElement) => boolean = () => false) {
  const vus: number[] = [];
  const mesures: MesuresLogo = {
    lignes: (el) => {
      const e = echelleDe(el);
      vus.push(e);
      return e <= seuil + 1e-9 ? 1 : 2;
    },
    deborde,
  };
  return { mesures, vus };
}

const fixes = (lignes: number, deborde = false): MesuresLogo => ({ lignes: () => lignes, deborde: () => deborde });

describe('ajusterLogo (L281)', () => {
  it('logo qui tient : rien n’est posé', () => {
    const el = document.createElement('strong');
    expect(ajusterLogo(el, 'tiroir', fixes(1))).toEqual({ echelle: 1, court: false });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
    expect(el.hasAttribute('data-court')).toBe(false);
  });

  it('deux lignes : descend par pas de 5 % jusqu’à la première échelle qui tient', () => {
    const el = document.createElement('strong');
    const { mesures, vus } = mesuresSous(0.85);
    expect(ajusterLogo(el, 'tiroir', mesures)).toEqual({ echelle: 0.85, court: false });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('0.85');
    expect(vus).toEqual([1, 0.95, 0.9, 0.85]);
  });

  it('tient à 75 % (taille du logo de la barre étroite), jamais en dessous', () => {
    const el = document.createElement('strong');
    const { mesures, vus } = mesuresSous(LOGO_ECHELLE_MIN);
    expect(ajusterLogo(el, 'tiroir', mesures).echelle).toBe(LOGO_ECHELLE_MIN);
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('0.75');
    expect(Math.min(...vus)).toBe(LOGO_ECHELLE_MIN);
  });

  it('hors zone (bureau) : une échelle ou un repli posés avant sont retirés, sans mesurer', () => {
    const el = document.createElement('strong');
    el.style.setProperty('--logo-echelle', '0.8');
    el.setAttribute('data-court', '');
    let mesures = 0;
    expect(ajusterLogo(el, 'hors', { lignes: () => (mesures++, 2), deborde: () => (mesures++, true) })).toEqual({ echelle: 1, court: false });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
    expect(el.hasAttribute('data-court')).toBe(false);
    expect(mesures).toBe(0);
  });

  it('réajusté de zéro : une fenêtre élargie rend la taille entière', () => {
    const el = document.createElement('strong');
    ajusterLogo(el, 'tiroir', mesuresSous(0.8).mesures);
    expect(ajusterLogo(el, 'tiroir', fixes(1))).toEqual({ echelle: 1, court: false });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
  });

  it('sans mise en page (jsdom, pas de Range.getClientRects) : une ligne, rien ne déborde, rien n’est posé', () => {
    const el = document.createElement('strong');
    el.textContent = 'Warhammer 40,000';
    const barre = document.createElement('header');
    barre.className = 'topbar';
    barre.append(el);
    expect(lignesDuTexte(el)).toBe(1);
    expect(debordeDeLaBarre(el)).toBe(false);
    expect(ajusterLogo(el, 'tiroir')).toEqual({ echelle: 1, court: false });
    expect(ajusterLogo(el, 'etroite')).toEqual({ echelle: 1, court: false });
  });
});

describe('ajusterLogo (L282) — ne réduire que pour tenir sur une ligne ; repli sans débordement', () => {
  it('deux lignes même à 75 %, dans la barre (560 px, Firefox, « 9+ ») : taille entière gardée, pas de repli', () => {
    const el = document.createElement('strong');
    const { mesures, vus } = mesuresSous(0.5); // ne tient jamais dans les échelles permises
    expect(ajusterLogo(el, 'tiroir', mesures)).toEqual({ echelle: 1, court: false });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
    expect(el.hasAttribute('data-court')).toBe(false);
    expect(Math.min(...vus)).toBe(LOGO_ECHELLE_MIN); // toutes les échelles ont été essayées
  });

  it('deux lignes même à 75 %, mot le plus long trop large à taille entière : la plus grande échelle qui tient', () => {
    const el = document.createElement('strong');
    const { mesures } = mesuresSous(0.5, (e) => echelleDe(e) > 0.85 + 1e-9);
    expect(ajusterLogo(el, 'tiroir', mesures)).toEqual({ echelle: 0.85, court: false });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('0.85');
  });

  it('hors de la barre à toute échelle (taille minimale 40 px, 200 %) : repli court, à la plus grande échelle qui tient', () => {
    const el = document.createElement('strong');
    const { mesures } = mesuresSous(0.5, (e) => !e.hasAttribute('data-court'));
    expect(ajusterLogo(el, 'tiroir', mesures)).toEqual({ echelle: 1, court: true });
    expect(el.hasAttribute('data-court')).toBe(true);
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
    // « WARHAMMER » seul encore trop large à taille entière : le repli descend aussi.
    const { mesures: m2 } = mesuresSous(0.5, (e) => !e.hasAttribute('data-court') || echelleDe(e) > 0.9 + 1e-9);
    expect(ajusterLogo(el, 'tiroir', m2)).toEqual({ echelle: 0.9, court: true });
  });

  it('rien ne tient : repli à 75 %, le moins débordant', () => {
    const el = document.createElement('strong');
    expect(ajusterLogo(el, 'tiroir', fixes(2, true))).toEqual({ echelle: LOGO_ECHELLE_MIN, court: true });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('0.75');
    expect(el.hasAttribute('data-court')).toBe(true);
  });

  it('une réduction qui fait tenir sur une ligne passe avant les deux lignes et le repli', () => {
    const el = document.createElement('strong');
    const { mesures } = mesuresSous(0.9, (e) => echelleDe(e) > 0.9 + 1e-9);
    expect(ajusterLogo(el, 'tiroir', mesures)).toEqual({ echelle: 0.9, court: false });
  });

  it('barre étroite : jamais réduit (deux lignes resserrées prévues), repli seulement s’il sort de la barre', () => {
    const el = document.createElement('strong');
    let lignes = 0;
    expect(ajusterLogo(el, 'etroite', { lignes: () => (lignes++, 2), deborde: () => false })).toEqual({ echelle: 1, court: false });
    expect(lignes).toBe(0);
    expect(ajusterLogo(el, 'etroite', { lignes: () => 2, deborde: (e) => !e.hasAttribute('data-court') })).toEqual({ echelle: 1, court: true });
    expect(ajusterLogo(el, 'etroite', fixes(2, true))).toEqual({ echelle: 1, court: true }); // jamais d'échelle
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
  });

  it('le repli est retiré au réajustement suivant quand le logo tient de nouveau', () => {
    const el = document.createElement('strong');
    ajusterLogo(el, 'tiroir', { lignes: () => 2, deborde: (e) => !e.hasAttribute('data-court') });
    expect(el.hasAttribute('data-court')).toBe(true);
    expect(ajusterLogo(el, 'tiroir', fixes(1))).toEqual({ echelle: 1, court: false });
    expect(el.hasAttribute('data-court')).toBe(false);
  });
});

describe('suivreLogo (L281 / L282)', () => {
  it('ajuste dès le départ (repli d’avant retiré), réajuste au changement de classe de l’hôte, s’arrête', async () => {
    const host = document.createElement('app-main-layout');
    host.innerHTML = '<header class="topbar"><a class="brand"><strong>Warhammer<span class="logo-nombre"> 40,000</span></strong></a></header>';
    document.body.append(host);
    const logo = host.querySelector('strong')!;
    logo.setAttribute('data-court', '');
    const arreter = suivreLogo(host);
    expect(logo.hasAttribute('data-court')).toBe(false);
    logo.style.setProperty('--logo-echelle', '0.8');
    host.classList.add('barre-tiroir');
    await new Promise((r) => setTimeout(r)); // MutationObserver
    expect(logo.style.getPropertyValue('--logo-echelle')).toBe('');
    arreter();
    logo.style.setProperty('--logo-echelle', '0.8');
    host.classList.add('barre-etroite');
    await new Promise((r) => setTimeout(r));
    expect(logo.style.getPropertyValue('--logo-echelle')).toBe('0.8');
    host.remove();
  });
});

describe('centrerAigle (L283)', () => {
  it('sans mise en page (jsdom) : décalage d’avant retiré, rien de posé', () => {
    const strong = document.createElement('strong');
    strong.textContent = 'Warhammer';
    const aigle = document.createElement('span');
    aigle.style.setProperty('--aigle-dy', '-3px');
    document.body.append(strong, aigle);
    centrerAigle(strong, aigle);
    expect(aigle.style.getPropertyValue('--aigle-dy')).toBe('');
    expect(centreDesCapitales(strong)).toBeNull();
    strong.remove();
    aigle.remove();
  });
});
