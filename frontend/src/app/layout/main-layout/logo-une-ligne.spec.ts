// L281 / L282 — ajustement du logo à une ligne (la mesure réelle est jouée par texte-200-l250 R4 et R5).
import { describe, expect, it, onTestFinished } from 'vitest';
import { LOGO_ECHELLE_MIN, ajusterLogo, centreDesCapitales, centrerAigle, decalageAigle, encreDuGlyphe, debordeDeLaBarre, lignesDuTexte, suivreLogo, type MesuresLogo } from './logo-une-ligne';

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

  it('rien ne tient : repli à 75 %, coupé d’une ellipse (L283 r2) ; la coupe est retirée dès que le logo tient', () => {
    const el = document.createElement('strong');
    expect(ajusterLogo(el, 'tiroir', fixes(2, true))).toEqual({ echelle: LOGO_ECHELLE_MIN, court: true, coupe: true });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('0.75');
    expect(el.hasAttribute('data-court')).toBe(true);
    expect(el.hasAttribute('data-coupe')).toBe(true);
    // Le repli qui tient n'est pas coupé, et la coupe d'avant est retirée (repli, logo entier, bureau).
    expect(ajusterLogo(el, 'tiroir', { lignes: () => 2, deborde: (e) => !e.hasAttribute('data-court') })).toEqual({ echelle: 1, court: true });
    expect(el.hasAttribute('data-coupe')).toBe(false);
    ajusterLogo(el, 'etroite', fixes(2, true));
    expect(el.hasAttribute('data-coupe')).toBe(true);
    ajusterLogo(el, 'hors');
    expect(el.hasAttribute('data-coupe')).toBe(false);
  });

  it('une réduction qui fait tenir sur une ligne passe avant les deux lignes et le repli', () => {
    const el = document.createElement('strong');
    const { mesures } = mesuresSous(0.9, (e) => echelleDe(e) > 0.9 + 1e-9);
    expect(ajusterLogo(el, 'tiroir', mesures)).toEqual({ echelle: 0.9, court: false });
  });

  it('barre étroite : taille entière tant qu’elle tient (deux lignes prévues), repli s’il sort de la barre, réduit ensuite seulement (L283 r2)', () => {
    const el = document.createElement('strong');
    let lignes = 0;
    expect(ajusterLogo(el, 'etroite', { lignes: () => (lignes++, 2), deborde: () => false })).toEqual({ echelle: 1, court: false });
    expect(lignes).toBe(0);
    expect(ajusterLogo(el, 'etroite', { lignes: () => 2, deborde: (e) => !e.hasAttribute('data-court') })).toEqual({ echelle: 1, court: true });
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('');
    // L283 r2 (avant : « jamais d'échelle », le repli débordant restait posé à taille entière et poussait le bouton
    // Menu hors de la barre). Le repli à taille entière ne tient pas : le logo ENTIER réduit passe avant le repli réduit.
    const vus: string[] = [];
    const sous = (seuilEntier: number, seuilCourt: number): MesuresLogo => ({
      lignes: () => 2,
      deborde: (e) => {
        vus.push(`${e.hasAttribute('data-court') ? 'court' : 'entier'} ${echelleDe(e)}`);
        return echelleDe(e) > (e.hasAttribute('data-court') ? seuilCourt : seuilEntier) + 1e-9;
      },
    });
    expect(ajusterLogo(el, 'etroite', sous(0.9, 0.95))).toEqual({ echelle: 0.9, court: false });
    expect(vus).toEqual(['entier 1', 'court 1', 'entier 0.95', 'entier 0.9']);
    expect(el.style.getPropertyValue('--logo-echelle')).toBe('0.9');
    // Logo entier trop large (ou trop haut) à toute échelle : repli à la plus grande échelle qui tient.
    expect(ajusterLogo(el, 'etroite', sous(0.5, 0.8))).toEqual({ echelle: 0.8, court: true });
    // À la limite : tient juste à 75 % (pas de coupe), ne tient plus à 75 % (coupe).
    expect(ajusterLogo(el, 'etroite', sous(0.5, LOGO_ECHELLE_MIN))).toEqual({ echelle: LOGO_ECHELLE_MIN, court: true });
    expect(el.hasAttribute('data-coupe')).toBe(false);
    expect(ajusterLogo(el, 'etroite', sous(0.5, 0.7))).toEqual({ echelle: LOGO_ECHELLE_MIN, court: true, coupe: true });
    expect(el.hasAttribute('data-coupe')).toBe(true);
  });

  it('debordeDeLaBarre (L283 r2) : le titre qui dépasse de son lien rétréci déborde, à ½ px près', () => {
    const barre = document.createElement('header');
    barre.className = 'topbar';
    const lien = document.createElement('a');
    const el = document.createElement('strong');
    lien.append(el);
    barre.append(lien);
    const boite = (left: number, right: number) => () => ({ left, right, top: 10, bottom: 40, width: right - left, height: 30 }) as DOMRect;
    barre.getBoundingClientRect = () => ({ left: 0, right: 320, top: 0, bottom: 70, width: 320, height: 70 }) as DOMRect;
    lien.getBoundingClientRect = boite(12, 200);
    el.getBoundingClientRect = boite(40, 200.5);
    expect(debordeDeLaBarre(el)).toBe(false);
    el.getBoundingClientRect = boite(40, 200.6);
    expect(debordeDeLaBarre(el)).toBe(true);
    // Titre dans son lien, mais lien hors des marges de la barre (contrôle d'avant, gardé).
    el.getBoundingClientRect = boite(40, 190);
    lien.getBoundingClientRect = boite(-2, 200);
    expect(debordeDeLaBarre(el)).toBe(true);
  });

  it('debordeDeLaBarre (L284) — contrôle de largeur : un enfant de la barre hors de ses marges intérieures, à ½ px près', () => {
    const boite = (left: number, right: number, top = 10, bottom = 40) => () =>
      ({ left, right, top, bottom, width: right - left, height: bottom - top }) as DOMRect;
    /** Barre de 320 × 70 px (marges intérieures données) : lien du logo et son titre, boutons, élément masqué. Une barre
     *  neuve par jeu de marges : jsdom garde le style calculé d'un élément d'un appel à l'autre. */
    const barreDe = (paddingLeft: string, paddingRight: string) => {
      const barre = document.createElement('header');
      barre.className = 'topbar';
      Object.assign(barre.style, { paddingLeft, paddingRight });
      const lien = document.createElement('a');
      const el = document.createElement('strong');
      const actions = document.createElement('div');
      const masque = document.createElement('span');
      lien.append(el);
      barre.append(lien, actions, masque);
      // Dans le document : hors de lui, un élément n'a pas de style calculé (navigateurs, jsdom 31).
      document.body.append(barre);
      onTestFinished(() => barre.remove());
      barre.getBoundingClientRect = boite(0, 320, 0, 70);
      el.getBoundingClientRect = boite(40, 200);
      // Un enfant sans largeur (élément masqué) n'est jamais jugé, même hors de la barre.
      masque.getBoundingClientRect = () => ({ left: -50, right: -50, top: 0, bottom: 0, width: 0, height: 0 }) as DOMRect;
      return {
        el,
        poser: (lienG: number, actionsD: number) => {
          lien.getBoundingClientRect = boite(lienG, 200);
          actions.getBoundingClientRect = boite(210, actionsD);
          return debordeDeLaBarre(el);
        },
      };
    };
    // Marges de 12 et 16 px : le contenu va de 12 à 304 px.
    const { el, poser } = barreDe('12px', '16px');
    expect(poser(12, 304)).toBe(false);
    // Bord droit : la marge de droite compte, pas seulement le bord de la barre ; ½ px de tolérance.
    expect(poser(12, 304.5)).toBe(false);
    expect(poser(12, 304.6)).toBe(true);
    expect(poser(12, 319)).toBe(true);
    // Bord gauche : marge de 12 px, même tolérance.
    expect(poser(11.5, 304)).toBe(false);
    expect(poser(11.4, 304)).toBe(true);
    // La hauteur prime : titre hors de la barre en haut ou en bas, même si tout tient en largeur (½ px de tolérance).
    expect(poser(12, 304)).toBe(false);
    el.getBoundingClientRect = boite(40, 200, -0.6, 40);
    expect(debordeDeLaBarre(el)).toBe(true);
    el.getBoundingClientRect = boite(40, 200, 10, 70.5);
    expect(debordeDeLaBarre(el)).toBe(false);
    el.getBoundingClientRect = boite(40, 200, 10, 70.6);
    expect(debordeDeLaBarre(el)).toBe(true);
    // Sans marge intérieure : le bord de la barre même.
    const nue = barreDe('0px', '0px');
    expect(nue.poser(-0.5, 320.5)).toBe(false);
    expect(nue.poser(0, 320.6)).toBe(true);
    expect(nue.poser(-0.6, 320)).toBe(true);
    // Hors d'une barre : rien à juger.
    expect(debordeDeLaBarre(document.createElement('strong'))).toBe(false);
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
  it('L284 — réajuste à l’arrivée d’une police (loadingdone) : une échelle de la police de secours est retirée ; plus rien après l’arrêt', () => {
    // jsdom n'a pas document.fonts : un FontFaceSet minimal (cible d'événements), retiré à la fin.
    const fonts = new EventTarget();
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
    const host = document.createElement('app-main-layout');
    host.innerHTML = '<header class="topbar"><a class="brand"><strong>Warhammer<span class="logo-nombre"> 40,000</span></strong></a></header>';
    document.body.append(host);
    try {
      const logo = host.querySelector('strong')!;
      const arreter = suivreLogo(host);
      // Échelle et repli posés pour la police de secours (largeur, classes et boutons inchangés ensuite).
      logo.style.setProperty('--logo-echelle', '0.9');
      logo.setAttribute('data-court', '');
      fonts.dispatchEvent(new Event('loadingdone'));
      expect(logo.style.getPropertyValue('--logo-echelle')).toBe('');
      expect(logo.hasAttribute('data-court')).toBe(false);
      arreter();
      logo.style.setProperty('--logo-echelle', '0.9');
      fonts.dispatchEvent(new Event('loadingdone'));
      expect(logo.style.getPropertyValue('--logo-echelle')).toBe('0.9');
    } finally {
      host.remove();
      delete (document as { fonts?: unknown }).fonts;
    }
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

describe('decalageAigle (L283 r1) — encre centrée sur les capitales, jamais hors de la barre', () => {
  const barre = { haut: 0, bas: 69 };
  it('place libre : le centre de l’encre va au centre des capitales (vers le haut comme vers le bas)', () => {
    expect(decalageAigle(35, { haut: 20, bas: 40 }, barre)).toBe(5);
    expect(decalageAigle(25, { haut: 20, bas: 40 }, barre)).toBe(-5);
  });
  it('le haut de l’encre sortirait de la barre (200 %, Firefox) : borné au haut de la barre', () => {
    // Centre visé à 18 : décalage libre −12, l'encre (8 → 52) monterait à −4. Borné à −8 : haut à 0.
    expect(decalageAigle(18, { haut: 8, bas: 52 }, barre)).toBe(-8);
  });
  it('le bas de l’encre sortirait de la barre : borné au bas (filet exclu)', () => {
    expect(decalageAigle(60, { haut: 20, bas: 64 }, barre)).toBe(5);
  });
  it('encre plus haute que la barre : centrée dans la barre', () => {
    expect(decalageAigle(10, { haut: -10, bas: 80 }, barre)).toBe(34.5 - 35);
  });
});

describe('encreDuGlyphe (L283 r1)', () => {
  it('sans mise en page (jsdom) : null, centrerAigle retombe sur la boîte et ne pose rien', () => {
    const el = document.createElement('span');
    el.textContent = '⚜';
    document.body.append(el);
    expect(encreDuGlyphe(el)).toBeNull();
    el.remove();
  });
});
