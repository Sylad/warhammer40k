/**
 * Pure helpers extracted from `lore-galaxy.component.ts` to enable unit testing
 * without bootstrapping Angular / Leaflet.
 *
 * The component delegates to these helpers, keeping a single source of truth
 * for popup HTML, CTA routing, marker filtering, arc sampling, and polygon
 * clipping. See `lore-galaxy.utils.spec.ts` for the corresponding Vitest specs.
 */

export type HotZoneType = 'world' | 'rift' | 'nexus';
export type HotZoneCategory =
  | 'primarch-homeworld'
  | 'segmentum-hq'
  | 'shrine-world'
  | 'forge-world'
  | 'death-world'
  | 'fortress-world'
  | 'eldar-craftworld'
  | 'war-zone'
  | 'standard';

export type HotZoneLink = { type: 'primarch' | 'timeline' | 'saint' | 'ship'; id: string };

export interface HotZoneLite {
  id: string;
  name: string;
  type: HotZoneType;
  cx: number;
  cy: number;
  r: number;
  color: string;
  description: string;
  conceptId?: string;
  category?: HotZoneCategory;
  linkTo?: HotZoneLink;
}

/** Returns the Angular Router path matching a typed lore link. */
export function linkToPath(link: HotZoneLink): string {
  switch (link.type) {
    case 'primarch': return `/lore/primarchs/${link.id}`;
    case 'timeline': return `/lore/timeline/${link.id}`;
    case 'saint':    return `/lore/saints/${link.id}`;
    case 'ship':     return `/lore/ships/${link.id}`;
  }
}

/** href du CTA dans le popup d'un hot zone : linkTo > conceptId fragment > fallback. */
export function popupCtaUrl(hz: Pick<HotZoneLite, 'linkTo' | 'conceptId'>): string {
  if (hz.linkTo) return linkToPath(hz.linkTo);
  if (hz.conceptId) return `/lore/concepts#${hz.conceptId}`;
  return '/lore/concepts';
}

/** Label FR du bouton CTA dans le popup. */
export function popupCtaLabel(hz: Pick<HotZoneLite, 'linkTo'>): string {
  if (!hz.linkTo) return 'Explorer le lore →';
  switch (hz.linkTo.type) {
    case 'primarch': return 'Voir le primarque →';
    case 'timeline': return 'Voir l\'événement →';
    case 'saint':    return 'Voir la sainte →';
    case 'ship':     return 'Voir le vaisseau →';
  }
}

/** Label FR du type de zone (Mondes / Failles / Nexus). */
export function typeLabel(t: HotZoneType): string {
  return t === 'rift' ? 'Faille warp' : t === 'nexus' ? 'Nexus xenos' : 'Monde-clé';
}

/** Label FR de la sous-catégorie d'une zone (vide si standard). */
export function categoryLabel(c: HotZoneCategory): string {
  const labels: Record<HotZoneCategory, string> = {
    'primarch-homeworld': 'Monde natal primarque',
    'segmentum-hq': 'Capitale Segmentum',
    'shrine-world': 'Monde-sanctuaire',
    'forge-world': 'Forge World',
    'death-world': 'Death World',
    'fortress-world': 'Monde-forteresse',
    'eldar-craftworld': 'Vaisseau-monde Eldar',
    'war-zone': 'Zone de guerre',
    'standard': '',
  };
  return labels[c] || '';
}

/** Identifie le type d'attribut data-link-type embarqué dans un CTA HTML. */
export function popupLinkType(hz: Pick<HotZoneLite, 'linkTo' | 'conceptId'>): string {
  return hz.linkTo?.type ?? (hz.conceptId ? 'concept' : 'concept-fallback');
}

/** Identifie l'id qui accompagne le linkType dans un data-link-id. */
export function popupLinkId(hz: Pick<HotZoneLite, 'linkTo' | 'conceptId'>): string {
  return hz.linkTo?.id ?? hz.conceptId ?? '';
}

/**
 * Construit le HTML du popup Leaflet d'un hot zone. Pure (zéro dépendance DOM).
 * Garantit l'échappement minimum des guillemets dans le data-name pour éviter
 * les ruptures d'attribut sur les noms type "Magnus 'le Rouge'".
 */
export function buildPopupHtml(hz: HotZoneLite): string {
  const ctaUrl = popupCtaUrl(hz);
  const ctaLabel = popupCtaLabel(hz);
  const linkType = popupLinkType(hz);
  const linkId = popupLinkId(hz);
  const cta = `<a class="lf-popup-cta" href="${ctaUrl}" data-link-type="${linkType}" data-link-id="${linkId}">${ctaLabel}</a>`;
  const subtypeLabel = hz.category ? ` · ${categoryLabel(hz.category)}` : '';
  const safeName = hz.name.replace(/"/g, '&quot;');
  return `
        <div class="lf-popup">
          <div class="lf-popup-img" data-name="${safeName}"></div>
          <div class="lf-popup-body">
            <div class="lf-popup-name" style="color:${hz.color}">${hz.name}</div>
            <div class="lf-popup-type">${typeLabel(hz.type)}${subtypeLabel}</div>
            <p>${hz.description}</p>
            ${cta}
          </div>
        </div>`;
}

/** Compte les zones d'un type donné. */
export function countByType<T extends Pick<HotZoneLite, 'type'>>(zones: readonly T[], t: HotZoneType): number {
  return zones.filter(z => z.type === t).length;
}

/** Trouve une zone par id, ou null. */
export function findZoneById<T extends Pick<HotZoneLite, 'id'>>(zones: readonly T[], id: string | null): T | null {
  if (!id) return null;
  return zones.find(z => z.id === id) ?? null;
}

/**
 * Échantillonne N+1 points le long d'un arc centré sur (cx, cy). Gère le wrap
 * 360° quand theta2 < theta1 (ex. Ultima 336° → 21°).
 */
export function sampleArc(
  cx: number,
  cy: number,
  theta1Deg: number,
  theta2Deg: number,
  r: number,
  samples: number,
): [number, number][] {
  const t2 = theta2Deg < theta1Deg ? theta2Deg + 360 : theta2Deg;
  const span = t2 - theta1Deg;
  const out: [number, number][] = [];
  for (let i = 0; i <= samples; i++) {
    const t = ((theta1Deg + (span * i) / samples) * Math.PI) / 180;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  return out;
}

/**
 * Sutherland–Hodgman : clip un polygone fermé contre [0,W]×[0,H].
 * Output = polygone fermé (potentiellement vide si fully outside).
 */
export function clipToRect(poly: [number, number][], W: number, H: number): [number, number][] {
  type Edge = 'L' | 'R' | 'T' | 'B';
  const inside = (p: [number, number], e: Edge): boolean =>
    e === 'L' ? p[0] >= 0 :
    e === 'R' ? p[0] <= W :
    e === 'T' ? p[1] >= 0 :
                p[1] <= H;
  const intersect = (a: [number, number], b: [number, number], e: Edge): [number, number] => {
    const [ax, ay] = a, [bx, by] = b;
    if (e === 'L') { const t = (0 - ax) / (bx - ax); return [0, ay + t * (by - ay)]; }
    if (e === 'R') { const t = (W - ax) / (bx - ax); return [W, ay + t * (by - ay)]; }
    if (e === 'T') { const t = (0 - ay) / (by - ay); return [ax + t * (bx - ax), 0]; }
    const t = (H - ay) / (by - ay); return [ax + t * (bx - ax), H];
  };
  const clipEdge = (subj: [number, number][], e: Edge): [number, number][] => {
    if (!subj.length) return subj;
    const out: [number, number][] = [];
    for (let i = 0; i < subj.length; i++) {
      const cur = subj[i];
      const prev = subj[(i - 1 + subj.length) % subj.length];
      const cIn = inside(cur, e);
      const pIn = inside(prev, e);
      if (cIn) {
        if (!pIn) out.push(intersect(prev, cur, e));
        out.push(cur);
      } else if (pIn) {
        out.push(intersect(prev, cur, e));
      }
    }
    return out;
  };
  return clipEdge(clipEdge(clipEdge(clipEdge(poly, 'L'), 'R'), 'T'), 'B');
}

/** L236/t1 : position d'un marqueur à l'écran (px du conteneur de la carte). */
export interface PointCarte { id: string; x: number; y: number }
/** Groupe de marqueurs affiché à la position de son premier membre (l'ancre). */
export interface GroupeCarte { ids: string[]; x: number; y: number }

/**
 * L236/t1 : regroupe les marqueurs trop proches à l'écran. Les points arrivent dans l'ordre de priorité ; chacun
 * rejoint le groupe dont l'ancre est la plus proche à moins de `distMin`, sinon ouvre le sien, ancré sur lui.
 * Garantie : deux ancres (donc deux marqueurs affichés) sont toujours à `distMin` au moins l'une de l'autre, et
 * l'ancre est la vraie position d'un lieu (aucun marqueur n'est déplacé sur la carte).
 */
export function regrouper(points: readonly PointCarte[], distMin: number): GroupeCarte[] {
  const groupes: GroupeCarte[] = [];
  for (const p of points) {
    let cible: GroupeCarte | null = null;
    let plusPres = distMin;
    for (const g of groupes) {
      const d = Math.hypot(g.x - p.x, g.y - p.y);
      if (d < plusPres) { plusPres = d; cible = g; }
    }
    if (cible) cible.ids.push(p.id);
    else groupes.push({ ids: [p.id], x: p.x, y: p.y });
  }
  return groupes;
}

/** Rectangle à l'écran : coin haut-gauche, largeur, hauteur. */
export interface Boite { x: number; y: number; w: number; h: number }

/** Deux boîtes se recouvrent-elles (bords qui se touchent exclus) ? */
export function seRecouvrent(a: Boite, b: Boite): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * L236/t1 : étiquettes affichées, par ordre de priorité. Chaque candidate propose ses places dans l'ordre de
 * préférence (au-dessus, dessous, à droite, à gauche de sa pastille) ; la première qui tient dans `cadre` sans
 * recouvrir une étiquette déjà retenue ni un obstacle (cible d'un autre marqueur, bouton de la carte) est gardée,
 * sinon l'étiquette est masquée. Rend l'indice de la place retenue, par identifiant.
 */
export function etiquettesPlacees(
  candidates: readonly { id: string; places: readonly Boite[] }[],
  obstacles: readonly { id: string; boite: Boite }[],
  cadre: Boite,
): Map<string, number> {
  const retenues: Boite[] = [];
  const places = new Map<string, number>();
  for (const c of candidates) {
    const i = c.places.findIndex((b) => {
      const dedans = b.x >= cadre.x && b.y >= cadre.y && b.x + b.w <= cadre.x + cadre.w && b.y + b.h <= cadre.y + cadre.h;
      return dedans
        && !retenues.some((r) => seRecouvrent(r, b))
        && !obstacles.some((o) => o.id !== c.id && seRecouvrent(o.boite, b));
    });
    if (i < 0) continue;
    retenues.push(c.places[i]);
    places.set(c.id, i);
  }
  return places;
}

/** L236/t1 : ordre de priorité des lieux (failles d'abord, puis les plus grosses pastilles ; ordre des données sinon). */
export function parPriorite<T extends Pick<HotZoneLite, 'type' | 'r'>>(zones: readonly T[]): T[] {
  return zones
    .map((z, i) => ({ z, i }))
    .sort((a, b) => (Number(b.z.type === 'rift') - Number(a.z.type === 'rift')) || (b.z.r - a.z.r) || (a.i - b.i))
    .map(({ z }) => z);
}
