import { afterEach, describe, expect, it } from 'vitest';
import { anneauDe, ancrerBande, butDePage, butPourPuce, FONDU_BANDE, ramenerDansBande } from './bande-defilante';

// Modèle de mise en page (jsdom n'en a pas) : bande de `w` px à x = 100 de la fenêtre, puces de largeurs données
// séparées de 8 px ; getBoundingClientRect suit scrollLeft, scrollTo le pose (borné comme un vrai navigateur).
function bande(largeurs: number[], w: number, keys?: string[]) {
  document.body.innerHTML = `<div class="bande">${largeurs.map((_, i) => `<button data-cat="${keys?.[i] ?? i}"></button>`).join('')}</div>`;
  const b = document.querySelector<HTMLElement>('.bande')!;
  const etat = { s: 0, largeurs: [...largeurs] };
  const puces = () => [...b.children] as HTMLElement[];
  const rect = (left: number, width: number) => ({ left, right: left + width, top: 0, bottom: 44, width, height: 44, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
  const positions = () => {
    let x = 0;
    return etat.largeurs.map((l) => { const p = x; x += l + 8; return p; });
  };
  const plein = () => etat.largeurs.reduce((a, l) => a + l + 8, -8);
  const max = () => Math.max(0, plein() - w);
  Object.defineProperty(b, 'clientWidth', { get: () => w });
  Object.defineProperty(b, 'scrollWidth', { get: () => Math.max(w, plein()) });
  Object.defineProperty(b, 'scrollLeft', { get: () => etat.s, set: (v: number) => { etat.s = Math.max(0, Math.min(max(), v)); } });
  b.scrollTo = ((o: ScrollToOptions) => { b.scrollLeft = o.left!; }) as typeof b.scrollTo;
  b.getBoundingClientRect = () => rect(100, w);
  const maj = () => puces().forEach((p, i) => { p.getBoundingClientRect = () => rect(100 + positions()[i] - etat.s, etat.largeurs[i]); });
  maj();
  return { b, puces, etat, max, maj };
}

/** Puce entière dans la bande, hors du fondu des bords qui ont une suite. */
function entiere(b: HTMLElement, p: HTMLElement): boolean {
  const r = b.getBoundingClientRect(), q = p.getBoundingClientRect();
  const fg = b.scrollLeft > 1 ? FONDU_BANDE : 0;
  const fd = b.scrollLeft < b.scrollWidth - b.clientWidth - 1 ? FONDU_BANDE : 0;
  return q.left >= r.left + fg - 1 && q.right <= r.right - fd + 1;
}

describe('L148 r1 — bande de puces qui défile en largeur', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  // M1 de la revue UX : à 390 px, « Chaos » dépassait de 61 px ; à 1440, « Personnages » de 98 px.
  it.each([
    ['téléphone (bande de 358 px)', 358],
    ['bureau (bande de 866 px)', 866],
  ])('%s : chaque puce focalisée, à l’aller puis au retour, est entière hors du fondu', (_, w) => {
    const largeurs = [180, 241, 172, 220, 167, 230, 199, 205, 188, 176, 240, 210, 190, 170, 225, 185];
    const { b, puces, maj } = bande(largeurs, w);
    for (const ordre of [puces(), [...puces()].reverse()]) {
      for (const p of ordre) {
        ramenerDansBande(b, p);
        maj();
        expect(entiere(b, p), `puce ${p.dataset['cat']} à scrollLeft ${b.scrollLeft}`).toBe(true);
      }
    }
  });

  // r2 (revue UX du 02-12) : l'anneau de focus (2 px + 1 px de décalage) passait sous le fondu.
  it('r2 : l’anneau de focus de la puce reste lui aussi hors du fondu', () => {
    const { b, puces, maj } = bande([180, 241, 172, 220, 167, 230], 358);
    for (const p of puces()) { p.style.outlineStyle = 'solid'; p.style.outlineWidth = '2px'; p.style.outlineOffset = '1px'; }
    expect(anneauDe(puces()[0])).toBe(3);
    for (const p of [...puces(), ...[...puces()].reverse()]) {
      ramenerDansBande(b, p);
      maj();
      const r = b.getBoundingClientRect(), q = p.getBoundingClientRect();
      const fg = b.scrollLeft > 1 ? FONDU_BANDE : 0;
      const fd = b.scrollLeft < b.scrollWidth - b.clientWidth - 1 ? FONDU_BANDE : 0;
      // contre un fondu, l'anneau compte ; au bord sans suite, c'est la marge intérieure de 3 px de la bande (absente
      // de ce modèle) qui le garde
      const okG = fg ? q.left - 3 >= r.left + fg : q.left >= r.left;
      const okD = fd ? q.right + 3 <= r.right - fd : q.right <= r.right;
      expect(okG && okD, `puce ${p.dataset['cat']} à ${b.scrollLeft}`).toBe(true);
    }
  });

  it('r2 : sans contour, l’anneau ne compte pas', () => {
    const { puces } = bande([180], 358);
    expect(anneauDe(puces()[0])).toBe(0);
  });

  it('puce déjà entière : rien ne bouge', () => {
    const { b, puces } = bande([180, 200, 190, 210], 500);
    expect(butPourPuce(b, puces()[0])).toBeNull();
    expect(ramenerDansBande(b, puces()[1])).toBe(false);
    expect(b.scrollLeft).toBe(0);
  });

  it('‹ › : pages successives sans puce sautée, du début au bout et retour', () => {
    const largeurs = [180, 241, 172, 220, 167, 230, 199, 205, 188, 176, 240, 210, 190, 170, 225, 185];
    const { b, puces, max, maj } = bande(largeurs, 866);
    const vues = new Set<string>();
    const noter = () => puces().filter((p) => entiere(b, p)).forEach((p) => vues.add(p.dataset['cat']!));
    noter();
    for (let i = 0; i < 20 && b.scrollLeft < max(); i++) {
      const avant = b.scrollLeft;
      b.scrollLeft = butDePage(b, puces(), 1);
      maj();
      expect(b.scrollLeft).toBeGreaterThan(avant);
      noter();
    }
    expect(b.scrollLeft).toBe(max());
    expect(vues.size).toBe(largeurs.length);
    vues.clear();
    noter();
    for (let i = 0; i < 20 && b.scrollLeft > 0; i++) {
      const avant = b.scrollLeft;
      b.scrollLeft = butDePage(b, puces(), -1);
      maj();
      expect(b.scrollLeft).toBeLessThan(avant);
      noter();
    }
    expect(b.scrollLeft).toBe(0);
    expect(vues.size).toBe(largeurs.length);
  });

  it('m1 : un filtre qui retire des puces garde la première puce visible à sa place', () => {
    const t = bande([180, 200, 190, 210, 170, 220], 358, ['a', 'b', 'c', 'd', 'e', 'f']);
    t.b.scrollLeft = 400; // « c » est la première visible (à 388 dans le contenu)
    t.maj();
    const decalage = t.puces()[2].getBoundingClientRect().left - 100;
    const rendre = ancrerBande(t.b, (p) => p.getAttribute('data-cat'));
    // le filtre retire « a » et « b » : le navigateur rabat scrollLeft dans la nouvelle largeur
    t.puces()[0].remove();
    t.puces()[0].remove();
    t.etat.largeurs = [190, 210, 170, 220];
    t.b.scrollLeft = t.b.scrollLeft;
    t.maj();
    rendre();
    t.maj();
    const c = t.puces().find((p) => p.dataset['cat'] === 'c')!;
    // au plus près de la place d'avant, dans la limite du nouveau défilement
    expect(c.getBoundingClientRect().left - 100).toBe(Math.max(decalage, -t.max()));
    expect(t.b.scrollLeft).toBe(Math.min(t.max(), 0 + 0 + (0 - decalage)));
  });

  it('m1 : bande au début → rien à garder', () => {
    const t = bande([180, 200, 190], 358);
    const rendre = ancrerBande(t.b, (p) => p.getAttribute('data-cat'));
    t.b.scrollLeft = 50;
    rendre();
    expect(t.b.scrollLeft).toBe(50);
  });
});
