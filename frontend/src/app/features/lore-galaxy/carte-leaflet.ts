/**
 * Briques Leaflet de la carte galactique, hors du composant : repères de l'image, plein écran, Segmenta et, depuis
 * L236/t1, regroupement des lieux trop proches et étiquettes posées sans recouvrement.
 */
import * as L from 'leaflet';
import type { HotZone, Segmentum } from './lore-galaxy.data';
import { etiquettesPlacees, parPriorite, regrouper, type Boite, type GroupeCarte } from './lore-galaxy.utils';

/** Dimensions réelles de l'image bundlée (galaxy-map.jpg). */
export const CARTE_W = 3740;
export const CARTE_H = 2300;
/** Pixel de l'image (origine en haut à gauche) → latLng Leaflet (Y inversé). */
export const versLatLng = (cx: number, cy: number): L.LatLngTuple => [CARTE_H - cy, cx];
/** latLng Leaflet → pixel de l'image, arrondi (journal de calibration). */
export const versPixels = (ll: L.LatLng): [number, number] => [Math.round(ll.lng), Math.round(CARTE_H - ll.lat)];
/**
 * L236/t1 : cible d'un marqueur (lieu ou groupe), en px, et écart minimal entre deux centres affichés. Plus proches
 * à l'écran, les lieux sont regroupés (cercle chiffré) : jamais deux cibles qui se recouvrent (WCAG 2.5.8 ≥ 24 px).
 */
export const CIBLE = 32;
/** L236/t1 : places d'une étiquette autour de sa pastille, par ordre de préférence (attribut `data-place`). */
const POSITIONS_ETIQUETTE = ['haut', 'bas', 'droite', 'gauche'] as const;
/** L236/t1 : marge (px) laissée autour du groupe quand un clic zoome dessus. */
const MARGE_ZOOM = 64;

/** Diamètre dessiné de la pastille d'un lieu (sa cible reste CIBLE px). */
export const tailleZone = (hz: Pick<HotZone, 'r'>): number => hz.r * 3 + 16;

/** Entrée ou Espace sur un marqueur (rôle bouton) : `action`, sans faire défiler la page. */
export function surActivation(m: L.Marker, action: () => void): void {
  m.on('keydown', (e: L.LeafletEvent) => {
    const k = (e as L.LeafletKeyboardEvent).originalEvent;
    if (k.key !== 'Enter' && k.key !== ' ') return;
    k.preventDefault();
    action();
  });
}

/**
 * L236/t1 : la carte entière dans le conteneur (qui a le rapport de l'image), au zoom exact : avec le pas de 0,25,
 * le zoom arrondi en dessous laissait une bande vide autour de l'image.
 */
export function cadrer(map: L.Map, bounds: L.LatLngBounds): void {
  const pas = map.options.zoomSnap;
  map.options.zoomSnap = 0;
  map.fitBounds(bounds, { animate: false });
  map.options.zoomSnap = pas;
}

/** Entre en plein écran sur `container`, ou en sort (préfixes WebKit compris). */
function basculerPleinEcran(container: HTMLElement): void {
  const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> };
  const fs = document.fullscreenElement ?? doc.webkitFullscreenElement;
  if (!fs) {
    const el = container as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    const reqFull = el.requestFullscreen ?? el.webkitRequestFullscreen;
    reqFull?.call(container);
  } else {
    const exitFull = document.exitFullscreen ?? doc.webkitExitFullscreen;
    exitFull?.call(document);
  }
}

/**
 * Bouton plein écran (API Fullscreen HTML5, sans plugin) et recalcul de la taille à chaque bascule. Rend la fonction
 * qui retire les écouteurs du document (à appeler à la destruction : sinon chaque visite en laissait deux,
 * fermant sur une carte morte — fuite + TypeError sur F11).
 */
export function ajouterPleinEcran(map: L.Map): () => void {
  const FullscreenControl = L.Control.extend({
    options: { position: 'topleft' as L.ControlPosition },
    onAdd: () => {
      const wrap = L.DomUtil.create('div', 'leaflet-bar leaflet-control lf-fs-control');
      const btn = L.DomUtil.create('a', 'lf-fs-btn', wrap) as HTMLAnchorElement;
      btn.href = '#';
      btn.title = 'Plein écran (Esc pour quitter)';
      btn.setAttribute('aria-label', 'Plein écran');
      btn.setAttribute('role', 'button');
      btn.innerHTML = '⛶';
      L.DomEvent.disableClickPropagation(wrap);
      L.DomEvent.on(btn, 'click', (e: Event) => {
        L.DomEvent.preventDefault(e);
        L.DomEvent.stop(e);
        basculerPleinEcran(map.getContainer());
      });
      return wrap;
    },
  });
  new FullscreenControl().addTo(map);

  const onFsChange = () => {
    map.getContainer().classList.toggle('lf-is-fullscreen', !!document.fullscreenElement);
    setTimeout(() => map.invalidateSize(), 80);
    setTimeout(() => map.invalidateSize(), 250);
  };
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  return () => {
    document.removeEventListener('fullscreenchange', onFsChange);
    document.removeEventListener('webkitfullscreenchange', onFsChange);
  };
}

/** === Segmenta — polygons OpenCV (contours canon irréguliers) === */
export function dessinerSegmenta(couche: L.LayerGroup, segmenta: readonly Segmentum[]): void {
  // 4 outer wedges first, Solar last so it's drawn on top.
  const renderOrder = ['obscurus', 'pacificus', 'tempestus', 'ultima', 'solar'];
  for (const id of renderOrder) {
    const seg = segmenta.find(s => s.id === id);
    if (!seg?.polygon?.length) continue;
    const pts: L.LatLngTuple[] = seg.polygon.map(([cx, cy]) => versLatLng(cx, cy));
    L.polygon(pts, {
      color: seg.color,
      weight: 1.5,
      opacity: 0.7,
      fillColor: seg.color,
      fillOpacity: id === 'solar' ? 0.45 : 0.32,
      interactive: false,
    }).addTo(couche);
  }
}

/** Ce que les groupes demandent au composant. */
export interface OptionsGroupes {
  /** Le lieu passe-t-il les filtres (Mondes, Failles warp) ? */
  visible(hz: HotZone): boolean;
  /** Vrai : chaque lieu a sa pastille, sans groupe (calibration : chaque pastille doit se saisir). */
  sansGroupes(): boolean;
}

/**
 * L236/t1 : lieux visibles regroupés quand leurs centres sont à moins de CIBLE px à l'écran (sauf au zoom maximal),
 * en un cercle chiffré posé sur la vraie position de son premier lieu ; puis étiquettes des lieux seuls, posées là
 * où elles ne recouvrent ni une autre étiquette, ni une autre cible, ni un bouton de la carte. Les marqueurs des
 * lieux (créés par le composant) sont ajoutés à la carte ou retirés, jamais déplacés.
 */
export class GroupesDeLaCarte {
  private readonly seulsLayer: L.LayerGroup;
  private readonly groupesLayer: L.LayerGroup;
  /** Cercles chiffrés, par clé « id|id|… ». */
  private readonly groupes = new Map<string, L.Marker>();
  private readonly zonesParPriorite: HotZone[];
  /** Lieu dont le marqueur (seul ou groupe) reprend le focus après un zoom lancé au clavier. */
  private focusApresZoom: string | null = null;

  constructor(
    private readonly map: L.Map,
    private readonly zones: readonly HotZone[],
    private readonly marqueurs: ReadonlyMap<string, L.Marker>,
    private readonly options: OptionsGroupes,
  ) {
    this.seulsLayer = L.layerGroup().addTo(map);
    this.groupesLayer = L.layerGroup().addTo(map);
    this.zonesParPriorite = parPriorite(zones);
  }

  /** Recalcule groupes et étiquettes ; rend les lieux affichés seuls. */
  rafraichir(): Set<string> {
    const map = this.map;
    const ecart = this.options.sansGroupes() || map.getZoom() >= map.getMaxZoom() ? 0 : CIBLE;
    const points = this.zonesParPriorite.filter((hz) => this.options.visible(hz)).map((hz) => {
      const p = map.latLngToContainerPoint(versLatLng(hz.cx, hz.cy));
      return { id: hz.id, x: p.x, y: p.y };
    });
    const groupes = regrouper(points, ecart);
    const seuls = new Set(groupes.filter((g) => g.ids.length === 1).map((g) => g.ids[0]));
    this.marqueurs.forEach((m, id) => {
      const present = this.seulsLayer.hasLayer(m);
      if (seuls.has(id) && !present) this.seulsLayer.addLayer(m);
      if (!seuls.has(id) && present) this.seulsLayer.removeLayer(m);
    });
    this.poserGroupes(groupes);
    this.placerEtiquettes(groupes.map((g) => g.ids[0]), seuls);
    this.rendreFocus();
    return seuls;
  }

  /** Élément du marqueur qui montre ce lieu : le sien s'il est seul, sinon celui de son groupe. */
  elementDe(id: string): HTMLElement | undefined {
    const seul = this.marqueurs.get(id);
    if (seul && this.seulsLayer.hasLayer(seul)) return seul.getElement();
    return [...this.groupes].find(([cle]) => cle.split('|').includes(id))?.[1].getElement();
  }

  private poserGroupes(groupes: GroupeCarte[]): void {
    const cles = new Set<string>();
    for (const g of groupes.filter((x) => x.ids.length > 1)) {
      const cle = g.ids.join('|');
      cles.add(cle);
      if (!this.groupes.has(cle)) this.groupes.set(cle, this.creerGroupe(g.ids));
      const m = this.groupes.get(cle)!;
      if (!this.groupesLayer.hasLayer(m)) this.groupesLayer.addLayer(m);
    }
    for (const [cle, m] of this.groupes) {
      if (!cles.has(cle)) { this.groupesLayer.removeLayer(m); this.groupes.delete(cle); }
    }
  }

  private rendreFocus(): void {
    const cible = this.focusApresZoom;
    this.focusApresZoom = null;
    if (cible) this.elementDe(cible)?.focus();
  }

  private zone(id: string): HotZone {
    return this.zones.find((z) => z.id === id)!;
  }

  private centre(hz: HotZone): L.Point {
    return this.map.latLngToContainerPoint(versLatLng(hz.cx, hz.cy));
  }

  /** Cibles des marqueurs affichés et boutons de la carte (zoom, plein écran), en px du conteneur. */
  private obstacles(ancres: string[]): { id: string; boite: Boite }[] {
    const obstacles = ancres.map((id) => {
      const p = this.centre(this.zone(id));
      return { id, boite: { x: p.x - CIBLE / 2, y: p.y - CIBLE / 2, w: CIBLE, h: CIBLE } };
    });
    const cadre = this.map.getContainer().getBoundingClientRect();
    this.map.getContainer().querySelectorAll('.leaflet-control').forEach((c) => {
      const b = c.getBoundingClientRect();
      obstacles.push({ id: '', boite: { x: b.left - cadre.left, y: b.top - cadre.top, w: b.width, h: b.height } });
    });
    return obstacles;
  }

  /** Places possibles de l'étiquette d'un lieu, dans l'ordre de POSITIONS_ETIQUETTE. */
  private places(id: string): Boite[] | null {
    const el = this.marqueurs.get(id)?.getElement()?.querySelector<HTMLElement>('.lf-zone-label');
    if (!el) return null;
    const hz = this.zone(id);
    const p = this.centre(hz);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const d = tailleZone(hz) / 2 + 4;
    return [
      { x: p.x - w / 2, y: p.y - d - h, w, h },
      { x: p.x - w / 2, y: p.y + d, w, h },
      { x: p.x + d, y: p.y - h / 2, w, h },
      { x: p.x - d - w, y: p.y - h / 2, w, h },
    ];
  }

  private placerEtiquettes(ancres: string[], seuls: Set<string>): void {
    const taille = this.map.getSize();
    const candidates = ancres
      .filter((id) => seuls.has(id))
      .map((id) => ({ id, places: this.places(id) }))
      .filter((c): c is { id: string; places: Boite[] } => c.places !== null);
    const places = etiquettesPlacees(candidates, this.obstacles(ancres), { x: 0, y: 0, w: taille.x, h: taille.y });
    this.marqueurs.forEach((m, id) => {
      const el = m.getElement()?.querySelector<HTMLElement>('.lf-zone-label');
      if (!el) return;
      const i = places.get(id);
      el.classList.toggle('lf-label-cachee', i === undefined);
      el.dataset['place'] = POSITIONS_ETIQUETTE[i ?? 0];
    });
  }

  /** Cercle chiffré d'un groupe ; un clic (ou Entrée, Espace) zoome jusqu'à séparer ses lieux. */
  private creerGroupe(ids: string[]): L.Marker {
    const map = this.map;
    const zones = ids.map((id) => this.zone(id));
    const noms = zones.map((z) => z.name);
    const icon = L.divIcon({
      className: 'lf-groupe-icon',
      html: `<span class="lf-groupe" aria-hidden="true">${ids.length}</span>`,
      iconSize: [CIBLE, CIBLE],
      iconAnchor: [CIBLE / 2, CIBLE / 2],
    });
    const m = L.marker(versLatLng(zones[0].cx, zones[0].cy), { icon, title: noms.join(' · '), riseOnHover: true });
    const nom = `${ids.length} lieux regroupés : ${noms.join(', ')}. Zoomer pour les séparer`;
    m.on('add', () => m.getElement()?.setAttribute('aria-label', nom));
    const zoomer = () => {
      const b = L.latLngBounds(zones.map((z) => versLatLng(z.cx, z.cy)));
      const z = map.getBoundsZoom(b, false, L.point(MARGE_ZOOM * 2, MARGE_ZOOM * 2));
      map.setView(b.getCenter(), Math.min(Math.max(z, map.getZoom() + 1), map.getMaxZoom()));
    };
    m.on('click', zoomer);
    surActivation(m, () => {
      this.focusApresZoom = ids[0];
      zoomer();
    });
    return m;
  }
}
