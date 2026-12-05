// @vitest-environment node
// L236/t1 (revue UX L236, C1) — regroupement des marqueurs trop proches et étiquettes sans recouvrement.
import { describe, expect, it } from 'vitest';
import { HOT_ZONES } from './lore-galaxy.data';
import { etiquettesPlacees, parPriorite, regrouper, seRecouvrent } from './lore-galaxy.utils';

describe('carte galactique, groupes et étiquettes (L236/t1)', () => {
  it('R1 — deux marqueurs affichés ne sont jamais à moins de distMin, et chaque lieu est dans un seul groupe', () => {
    // les 69 lieux à plusieurs échelles (image → écran), dont celle du téléphone (≈ 0,09)
    for (const echelle of [0.05, 0.09, 0.18, 0.27, 0.5, 1, 2, 8]) {
      const pts = parPriorite(HOT_ZONES).map((z) => ({ id: z.id, x: z.cx * echelle, y: z.cy * echelle }));
      const g = regrouper(pts, 32);
      for (let i = 0; i < g.length; i++) {
        for (let j = i + 1; j < g.length; j++) {
          expect(Math.hypot(g[i].x - g[j].x, g[i].y - g[j].y)).toBeGreaterThanOrEqual(32);
        }
      }
      const ids = g.flatMap((x) => x.ids);
      expect(ids.sort()).toEqual(HOT_ZONES.map((z) => z.id).sort());
      // l'ancre est la position réelle de son premier lieu : aucun marqueur n'est déplacé
      for (const x of g) {
        const p = pts.find((q) => q.id === x.ids[0])!;
        expect([x.x, x.y]).toEqual([p.x, p.y]);
      }
    }
  });

  it('R2 — au zoom maximal (×8), plus aucun groupe : chaque lieu a sa pastille', () => {
    const pts = HOT_ZONES.map((z) => ({ id: z.id, x: z.cx * 8, y: z.cy * 8 }));
    expect(regrouper(pts, 32).every((g) => g.ids.length === 1)).toBe(true);
  });

  it('R3 — failles d\'abord, puis les plus grosses pastilles (ancres des groupes)', () => {
    const p = parPriorite(HOT_ZONES);
    expect(p[0].type).toBe('rift');
    expect(p.findIndex((z) => z.id === 'terra')).toBeLessThan(p.findIndex((z) => z.id === 'titan'));
  });

  it('R4 — une étiquette qui en recouvre une retenue, touche une autre cible ou sort du cadre essaie sa place suivante, sinon est masquée', () => {
    const cadre = { x: 0, y: 0, w: 300, h: 200 };
    const b = (x: number, y: number) => ({ x, y, w: 80, h: 16 });
    const places = etiquettesPlacees(
      [
        { id: 'a', places: [b(10, 10)] },
        { id: 'b', places: [b(60, 20), b(60, 60)] }, // recouvre a, puis libre dessous
        { id: 'c', places: [b(150, 10)] }, // sur la cible de d
        { id: 'd', places: [b(250, 100), b(-10, 100)] }, // sort à droite, puis à gauche
        { id: 'e', places: [b(10, 150)] },
      ],
      [
        { id: 'c', boite: { x: 170, y: 30, w: 32, h: 32 } },
        { id: 'd', boite: { x: 180, y: 0, w: 32, h: 32 } },
      ],
      cadre,
    );
    expect([...places]).toEqual([['a', 0], ['b', 1], ['e', 0]]);
    expect(seRecouvrent({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(false);
  });
});
