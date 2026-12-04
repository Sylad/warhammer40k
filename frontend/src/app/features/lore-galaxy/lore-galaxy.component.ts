import { AfterViewInit, Component, computed, effect, ElementRef, OnDestroy, ViewChild, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router } from '@angular/router';
import { WarhammerService } from '../../core/services/warhammer.service';
import { PinService } from '../../core/services/pin.service';
import * as L from 'leaflet';
import {
  buildPopupHtml as utilBuildPopupHtml,
  categoryLabel as utilCategoryLabel,
  countByType as utilCountByType,
  findZoneById as utilFindZoneById,
  linkToPath as utilLinkToPath,
  popupCtaLabel as utilPopupCtaLabel,
  popupCtaUrl as utilPopupCtaUrl,
  typeLabel as utilTypeLabel,
} from './lore-galaxy.utils';
import { HOT_ZONES, SEGMENTA, type HotZone, type Segmentum } from './lore-galaxy.data';

/** Dimensions réelles de l'image bundlée (galaxy-map.jpg). */
const CARTE_W = 3740;
const CARTE_H = 2300;
/** Pixel de l'image (origine en haut à gauche) → latLng Leaflet (Y inversé). */
const versLatLng = (cx: number, cy: number): L.LatLngTuple => [CARTE_H - cy, cx];
/** latLng Leaflet → pixel de l'image, arrondi (journal de calibration). */
const versPixels = (ll: L.LatLng): [number, number] => [Math.round(ll.lng), Math.round(CARTE_H - ll.lat)];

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

@Component({
  selector: 'app-lore-galaxy',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <a class="back-link" routerLink="/lore">← Retour aux archives lore</a>

    <section class="hero">
      <div class="hero-overlay"></div>
      <div class="hero-content">
        <div class="badge">✦ Imperius Dominatus · Carte des Cinq Segmenta</div>
        <h1>La Galaxie</h1>
        <p class="lede">
          Carte canonique de la Voie Lactée au M42. Cinq Segmenta administratifs depuis Terra,
          deux failles warp permanentes, et la Cicatrix Maledictum qui traverse la galaxie
          depuis la chute de Cadia. Survolez les pastilles colorées, cliquez pour explorer le lore.
        </p>
      </div>
    </section>

    <div class="layout">
      <main class="map-wrap">
        <div class="map-filters">
          <button class="map-filter-btn" type="button" [class.active]="showWorlds()" [attr.aria-pressed]="showWorlds()" (click)="showWorlds.set(!showWorlds())">
            <span class="map-filter-dot" style="background:#f0d276;color:#f0d276"></span>
            Mondes <span class="map-filter-count">{{ countByType('world') }}</span>
          </button>
          <button class="map-filter-btn" type="button" [class.active]="showRifts()" [attr.aria-pressed]="showRifts()" (click)="showRifts.set(!showRifts())">
            <span class="map-filter-dot" style="background:#9c2680;color:#9c2680"></span>
            Failles warp <span class="map-filter-count">{{ countByType('rift') }}</span>
          </button>
          <button class="map-filter-btn" type="button" [class.active]="showSegmenta()" [attr.aria-pressed]="showSegmenta()" (click)="showSegmenta.set(!showSegmenta())">
            <span class="map-filter-dot" style="background:linear-gradient(135deg,#9c2680,#1d4ba0,#5fc97a,#3a6cc4,#f0d276);"></span>
            Segmenta
          </button>
        </div>
        <div #leafletMap class="leaflet-galaxy" role="region" aria-label="Carte de la galaxie"></div>
        <div class="map-help">⊕ molette pour zoomer · clic-glissé pour déplacer · clic sur un point pour explorer</div>

        @if (editMode()) {
        <div class="map-calib" [class.active]="calibrationMode()">
          <button class="calib-toggle" type="button" (click)="calibrationMode.set(!calibrationMode())"
                  [title]="calibrationMode() ? 'Désactiver le mode calibration' : 'Activer le mode calibration (markers draggables)'">
            <span class="calib-ico">🎯</span>
            <span class="calib-label">{{ calibrationMode() ? 'Calibration ON' : 'Mode calibration' }}</span>
          </button>
          @if (calibrationMode()) {
            <span class="calib-hint">Glisse les pastilles · Esc pour quitter le plein écran · ouvre F12 pour voir les coords</span>
            <button class="calib-export" type="button" (click)="exportCalibration()" title="Logguer + copier le JSON des markers déplacés">
              📋 Export JSON
            </button>
          }
        </div>
        }
      </main>

      <aside class="legend">
        <h3>Les 5 Segmenta</h3>
        <div class="seg-grid">
          @for (seg of segmenta; track seg.id) {
            <div class="seg-card" [style.--seg-color]="seg.color">
              <div class="seg-dot"></div>
              <div>
                <div class="seg-name">{{ seg.name }}</div>
                <p>{{ seg.description }}</p>
              </div>
            </div>
          }
        </div>

        <h3>Failles warp</h3>
        <div class="rift-card eye">
          <div class="rift-name">Œil de la Terreur</div>
          <p>Plaie warp permanente née de la naissance de Slaanesh (M30).</p>
          <a class="rift-link" routerLink="/lore/concepts" fragment="eye-of-terror">Voir lore →</a>
        </div>
        <div class="rift-card maelstrom">
          <div class="rift-name">Maelstrom</div>
          <p>Tempête warp permanente du Segmentum Ultima.</p>
          <a class="rift-link" routerLink="/lore/concepts" fragment="maelstrom">Voir lore →</a>
        </div>
        <div class="rift-card cicatrix">
          <div class="rift-name">Cicatrix Maledictum</div>
          <p>Déchirure galactique née de la chute de Cadia (M41). Imperium Sanctus / Nihilus.</p>
          <a class="rift-link" routerLink="/lore/concepts" fragment="cicatrix-maledictum">Voir lore →</a>
        </div>

        <h3>Hot zones cliquables</h3>
        <ul class="hz-list">
          @for (hz of hotZones; track hz.id) {
            <li>
              <button class="hz-btn" (click)="goTo(hz)" [style.--hz-color]="hz.color">
                <span class="hz-bullet"></span>{{ hz.name }}
              </button>
            </li>
          }
        </ul>

        <div class="credit">
          Carte : <em>Imperius Dominatus, Imperial Record 0853</em> (M42).<br>
          Source : Warhammer 40K Wiki Fandom (CC BY-SA).
        </div>
      </aside>
    </div>

    <section class="cta-bottom">
      <div class="ornament"><span class="line"></span><span class="aigle">✠</span><span class="line"></span></div>
      <p class="cta-text">
        Une galaxie de mille milliards de mondes. Une cathédrale d'or qui se fissure.<br>
        Quelque part au centre, un homme cloué sur un Trône regarde sa lumière s'éteindre.
      </p>
      <div class="cta-actions">
        <a routerLink="/lore/concepts" class="cta-link">Encyclopédie des concepts →</a>
      </div>
    </section>
  `,
  styleUrls: ['./lore-galaxy.component.scss'],
})
export class LoreGalaxyComponent implements AfterViewInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly service = inject(WarhammerService);
  private readonly pinService = inject(PinService);
  /** Outil de calibration réservé à l'édition (PIN saisi), comme la galerie. */
  readonly editMode = computed(() => !!this.pinService.pin());

  @ViewChild('leafletMap', { static: false }) leafletMapRef?: ElementRef<HTMLDivElement>;
  private map?: L.Map;
  private worldsLayer?: L.LayerGroup;
  private riftsLayer?: L.LayerGroup;
  private cicatrixLayer?: L.LayerGroup;
  private segmentaLayer?: L.LayerGroup;

  readonly hoveredId = signal<string | null>(null);
  readonly mapBgUrl = signal<string>('');
  readonly showWorlds = signal(true);
  readonly showRifts = signal(true);
  readonly showCicatrix = signal(true);
  readonly showSegmenta = signal(true);
  readonly calibrationMode = signal(false);

  private readonly markersById = new Map<string, L.Marker>();
  private readonly draggedCoords = new Map<string, [number, number]>();

  readonly segmenta: Segmentum[] = SEGMENTA;

  readonly hotZones: HotZone[] = HOT_ZONES;

  constructor() {
    // Carte canon GW (3740×2300) — bundlée localement pour éviter expirations
    // de tokens CDN. Inclut Segmenta labellés + Cicatrix en rouge + 200+ planètes.
    this.mapBgUrl.set('/galaxy-map.jpg');
  }

  hoveredZone(): HotZone | null {
    return utilFindZoneById(this.hotZones, this.hoveredId());
  }

  goTo(hz: HotZone) {
    if (hz.linkTo) {
      const path = this.linkToPath(hz.linkTo);
      this.router.navigate([path]);
      return;
    }
    if (hz.conceptId) {
      this.router.navigate(['/lore/concepts'], { fragment: hz.conceptId });
      return;
    }
    this.router.navigate(['/lore/concepts']);
  }

  /**
   * Build the route path for a typed lore link. Mirrors app.routes.ts.
   */
  private linkToPath(link: NonNullable<HotZone['linkTo']>): string {
    return utilLinkToPath(link);
  }

  /** Returns the CTA href for a hot zone popup. */
  popupCtaUrl(hz: HotZone): string {
    return utilPopupCtaUrl(hz);
  }

  /** Returns the CTA label for a hot zone popup. */
  popupCtaLabel(hz: HotZone): string {
    return utilPopupCtaLabel(hz);
  }

  typeLabel(t: HotZone['type']): string {
    return utilTypeLabel(t);
  }

  categoryLabel(c: NonNullable<HotZone['category']>): string {
    return utilCategoryLabel(c);
  }

  countByType(t: 'world' | 'rift' | 'nexus'): number {
    return utilCountByType(this.hotZones, t);
  }

  ngAfterViewInit(): void {
    const el = this.leafletMapRef?.nativeElement;
    if (!el) return;

    const map = L.map(el, {
      crs: L.CRS.Simple,
      minZoom: -4,
      maxZoom: 3,
      zoomSnap: 0.25,
      attributionControl: false,
      preferCanvas: false,
      zoomControl: true,
    });
    this.map = map;

    // Debug helper : clic sur la map → log coords pixel-image-space dans la console.
    // Pratique pour recalibrer les markers visuellement (ouvrir DevTools console).
    map.on('click', (e) => {
      const [cx, cy] = versPixels(e.latlng);
      console.log(`[map click] cx: ${cx}, cy: ${cy}`);
    });

    this.ajouterPleinEcran(map);

    // Bounds standard Leaflet : SW=[0,0] NE=[H,W]. Image overlay place l'image
    // de lat=0 (bas) à lat=H (haut). Pour utiliser des coords pixel-image-space
    // où (0,0) = top-left, on flip Y des markers : lat = H - cy_pixel.
    const bounds = L.latLngBounds([0, 0], [CARTE_H, CARTE_W]);
    L.imageOverlay(this.mapBgUrl(), bounds).addTo(map);
    map.fitBounds(bounds);
    map.setMaxBounds(bounds.pad(0.4));
    map.setMinZoom(map.getBoundsZoom(bounds) - 0.5);

    // Layer groups for filtering
    this.worldsLayer = L.layerGroup();
    this.riftsLayer = L.layerGroup();
    this.cicatrixLayer = L.layerGroup();
    this.segmentaLayer = L.layerGroup();

    this.dessinerSegmenta(this.segmentaLayer);
    for (const hz of this.hotZones) {
      this.ajouterZone(hz, map).addTo(hz.type === 'rift' ? this.riftsLayer : this.worldsLayer);
    }

    // Cicatrix Maledictum déjà visible en rouge sur la nouvelle carte canon.
    // On garde la layerGroup vide pour ne pas casser le filtre, mais elle est masquée par défaut.

    // Apply initial layer state
    this.applyLayerState();

    // Force size recompute after view settled (fixes initial sizing bugs)
    setTimeout(() => map.invalidateSize(), 100);
    setTimeout(() => { map.invalidateSize(); map.fitBounds(bounds); }, 600);
  }

  /** Bouton plein écran (API Fullscreen HTML5, sans plugin) et recalcul de la taille à chaque bascule. */
  private ajouterPleinEcran(map: L.Map): void {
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

    // Recompute Leaflet size when fullscreen toggles
    const onFsChange = () => {
      const container = map.getContainer();
      const isFs = !!document.fullscreenElement;
      container.classList.toggle('lf-is-fullscreen', isFs);
      setTimeout(() => map.invalidateSize(), 80);
      setTimeout(() => map.invalidateSize(), 250);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    // Retirés au destroy — chaque visite ajoutait 2 listeners permanents
    // fermant sur une map Leaflet morte (fuite + TypeError sur F11).
    this.fsCleanup = () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }

  /** === Segmenta — polygons OpenCV (contours canon irréguliers) === */
  private dessinerSegmenta(couche: L.LayerGroup): void {
    // 4 outer wedges first, Solar last so it's drawn on top.
    const renderOrder = ['obscurus', 'pacificus', 'tempestus', 'ultima', 'solar'];
    for (const id of renderOrder) {
      const seg = this.segmenta.find(s => s.id === id);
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

  /** Marker d'une zone : pastille, glisser en calibration, popup (image du wiki, bouton vers la fiche). */
  private ajouterZone(hz: HotZone, map: L.Map): L.Marker {
    // Bigger markers for visibility (was r*2+8, now r*3+16)
    const size = (hz.r * 3) + 16;
    const html = `
        <div class="lf-zone ${hz.type === 'rift' ? 'lf-rift' : ''}" style="--c:${hz.color}; --size:${size}px">
          <div class="lf-zone-glow"></div>
          <div class="lf-zone-core"></div>
          <div class="lf-zone-label">${hz.name.toUpperCase()}</div>
        </div>`;
    const icon = L.divIcon({
      className: 'lf-zone-icon',
      html,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    const marker = L.marker(versLatLng(hz.cx, hz.cy), { icon, riseOnHover: true, draggable: false });
    this.markersById.set(hz.id, marker);
    marker.on('dragend', () => {
      const [cx, cy] = versPixels(marker.getLatLng());
      this.draggedCoords.set(hz.id, [cx, cy]);
      console.log(`[drag ${hz.id}] cx: ${cx}, cy: ${cy}`);
    });
    marker.bindPopup(utilBuildPopupHtml(hz), { maxWidth: 340, className: 'lf-popup-wrapper' });
    marker.on('popupopen', (e: L.PopupEvent) => {
      const node = e.popup.getElement();
      // Async fetch wiki image
      const imgDiv = node?.querySelector<HTMLDivElement>('.lf-popup-img');
      if (imgDiv) this.chargerImagePopup(hz, imgDiv);
      // CTA click handler — route via Angular Router based on link type/id.
      const a = node?.querySelector<HTMLAnchorElement>('a.lf-popup-cta');
      a?.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.suivreCta(a);
        map.closePopup();
      });
    });
    return marker;
  }

  private chargerImagePopup(hz: HotZone, imgDiv: HTMLDivElement): void {
    this.service.getWikiImage(hz.name).subscribe({
      next: r => {
        if (r.imageUrl) {
          imgDiv.style.backgroundImage = `url('${r.imageUrl}')`;
          imgDiv.classList.add('loaded');
        } else {
          imgDiv.classList.add('no-image');
        }
      },
      error: () => imgDiv.classList.add('no-image'),
    });
  }

  /** Bouton d'une popup : la fiche visée par `data-link-type` / `data-link-id`, sinon les concepts. */
  private suivreCta(a: HTMLAnchorElement): void {
    const t = a.getAttribute('data-link-type');
    const id = a.getAttribute('data-link-id') ?? '';
    if (t === 'primarch' && id) {
      this.router.navigate([`/lore/primarchs/${id}`]);
    } else if (t === 'timeline' && id) {
      this.router.navigate([`/lore/timeline/${id}`]);
    } else if (t === 'saint' && id) {
      this.router.navigate([`/lore/saints/${id}`]);
    } else if (t === 'ship' && id) {
      this.router.navigate([`/lore/ships/${id}`]);
    } else if (t === 'concept' && id) {
      this.router.navigate(['/lore/concepts'], { fragment: id });
    } else {
      this.router.navigate(['/lore/concepts']);
    }
  }

  private applyLayerState(): void {
    if (!this.map) return;
    if (this.showWorlds()) this.worldsLayer?.addTo(this.map);
    else this.worldsLayer?.removeFrom(this.map);
    if (this.showRifts()) this.riftsLayer?.addTo(this.map);
    else this.riftsLayer?.removeFrom(this.map);
    if (this.showCicatrix()) this.cicatrixLayer?.addTo(this.map);
    else this.cicatrixLayer?.removeFrom(this.map);
    if (this.showSegmenta()) this.segmentaLayer?.addTo(this.map);
    else this.segmentaLayer?.removeFrom(this.map);
  }

  // React to filter signal changes
  private readonly filterEffect = effect(() => {
    // Read all signals so effect tracks them
    this.showWorlds();
    this.showRifts();
    this.showCicatrix();
    this.showSegmenta();
    if (this.map) this.applyLayerState();
  });

  // React to calibration mode toggle — enable/disable dragging on all markers
  private readonly calibEffect = effect(() => {
    const on = this.calibrationMode();
    this.markersById.forEach((m) => {
      const dh = (m as L.Marker & { dragging?: { enable: () => void; disable: () => void } }).dragging;
      if (on) dh?.enable();
      else dh?.disable();
    });
  });

  /** Export all dragged-marker coords as JSON. Logs to console + tries clipboard. */
  exportCalibration(): void {
    const out: Record<string, { cx: number; cy: number }> = {};
    this.draggedCoords.forEach(([cx, cy], id) => { out[id] = { cx, cy }; });
    const json = JSON.stringify(out, null, 2);
    console.log(`=== CALIBRATION EXPORT (${Object.keys(out).length} markers) ===`);
    console.log(json);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(json).then(
        () => console.log('→ Copié dans le presse-papier !'),
        () => console.log('→ Clipboard refusé, copier depuis la console'),
      );
    }
  }

  private fsCleanup: (() => void) | null = null;

  ngOnDestroy(): void {
    this.fsCleanup?.();
    this.fsCleanup = null;
    this.map?.remove();
    this.map = undefined;
  }
}
