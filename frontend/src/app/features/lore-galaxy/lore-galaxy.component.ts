import { AfterViewInit, Component, computed, effect, ElementRef, OnDestroy, ViewChild, signal, inject, untracked, afterNextRender, Injector, ChangeDetectionStrategy } from '@angular/core';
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
import { teinteLisible } from '../../core/utils/teinte-lisible';
import {
  ajouterPleinEcran, cadrer, CARTE_H, CARTE_W, CIBLE, dessinerSegmenta, GroupesDeLaCarte, surActivation, tailleZone,
  versLatLng, versPixels,
} from './carte-leaflet';

/** L236/t1 : sous cette hauteur de carte (px), la bulle d'un lieu n'y tiendrait pas : fiche sous la carte. */
const HAUTEUR_BULLE = 480;

@Component({
  selector: 'app-lore-galaxy',
  standalone: true,
  imports: [RouterLink],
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
          depuis la chute de Cadia. Touchez ou cliquez une pastille pour lire son lore ; un cercle chiffré
          regroupe des lieux voisins : touchez-le pour zoomer dessus.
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
        @if (lieuChoisi(); as hz) {
          <section #ficheLieu class="lieu-fiche" tabindex="-1" aria-labelledby="lieu-fiche-titre" [style.--hz-color]="hz.color">
            <h2 id="lieu-fiche-titre" class="lieu-nom">{{ hz.name }}</h2>
            <p class="lieu-type">{{ typeLabel(hz.type) }}@if (hz.category && categoryLabel(hz.category)) { · {{ categoryLabel(hz.category) }}}</p>
            <p class="lieu-texte">{{ hz.description }}</p>
            <div class="lieu-actions">
              <button type="button" class="lieu-cta" (click)="goTo(hz)">{{ popupCtaLabel(hz) }}</button>
              <button type="button" class="lieu-fermer" (click)="fermerLieu()">Fermer</button>
            </div>
          </section>
        }
        <div class="map-help">+ et − (ou pincer, molette) pour zoomer · glisser pour déplacer · toucher un point pour l'explorer</div>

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
            <div class="seg-card" [style.--seg-color]="seg.color" [style.--seg-text]="lisible(seg.color)">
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
  changeDetection: ChangeDetectionStrategy.Eager,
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
  /** L236/t1 : lieux regroupés quand ils sont trop proches à l'écran, étiquettes sans recouvrement. */
  private groupesCarte?: GroupesDeLaCarte;
  /** Lieu dont la bulle est ouverte sur la carte (fermée s'il rejoint un groupe). */
  private bulleDe: string | null = null;
  /** L236/t1 : lieu montré dans la fiche sous la carte (carte trop basse pour une bulle). */
  readonly lieuChoisi = signal<HotZone | null>(null);
  @ViewChild('ficheLieu') ficheLieuRef?: ElementRef<HTMLElement>;
  private readonly injector = inject(Injector);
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
  /** L236/t5 (C5) : nom d'un Segmentum dans sa teinte éclaircie jusqu'à 4,5:1 ; la couleur d'origine reste à la pastille et à la carte. */
  lisible(couleur: string): string { return teinteLisible(couleur); }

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

    this.fsCleanup = ajouterPleinEcran(map);

    // Bounds standard Leaflet : SW=[0,0] NE=[H,W]. Image overlay place l'image
    // de lat=0 (bas) à lat=H (haut). Pour utiliser des coords pixel-image-space
    // où (0,0) = top-left, on flip Y des markers : lat = H - cy_pixel.
    const bounds = L.latLngBounds([0, 0], [CARTE_H, CARTE_W]);
    L.imageOverlay(this.mapBgUrl(), bounds).addTo(map);
    cadrer(map, bounds);
    map.setMaxBounds(bounds.pad(0.4));
    map.setMinZoom(map.getBoundsZoom(bounds) - 0.5);

    // Layer groups for filtering
    this.cicatrixLayer = L.layerGroup();
    this.segmentaLayer = L.layerGroup();

    dessinerSegmenta(this.segmentaLayer, this.segmenta);
    for (const hz of this.hotZones) this.ajouterZone(hz, map);
    this.groupesCarte = new GroupesDeLaCarte(map, this.hotZones, this.markersById, {
      visible: (hz) => (hz.type === 'rift' ? this.showRifts() : this.showWorlds()),
      sansGroupes: () => this.calibrationMode(),
    });

    // Cicatrix Maledictum déjà visible en rouge sur la nouvelle carte canon.
    // On garde la layerGroup vide pour ne pas casser le filtre, mais elle est masquée par défaut.

    // Apply initial layer state
    this.applyLayerState();
    // L236/t1 : regroupement et étiquettes recalculés à chaque zoom, déplacement ou changement de taille.
    map.on('zoomend moveend resize', () => this.rafraichir());

    // Force size recompute after view settled (fixes initial sizing bugs)
    setTimeout(() => map.invalidateSize(), 100);
    setTimeout(() => {
      if (this.map !== map) return;
      map.invalidateSize();
      cadrer(map, bounds);
      this.rafraichir();
      el.dataset['cadree'] = '1';
    }, 600);
  }

  /** L236/t1 : groupes et étiquettes recalculés ; la bulle d'un lieu qui rejoint un groupe se ferme. */
  private rafraichir(): void {
    const seuls = this.groupesCarte?.rafraichir();
    if (seuls && this.bulleDe && !seuls.has(this.bulleDe)) this.map?.closePopup();
  }

  /** Marker d'une zone : pastille, glisser en calibration, popup (image du wiki, bouton vers la fiche). */
  private ajouterZone(hz: HotZone, map: L.Map): L.Marker {
    // Pastille dessinée de r*3+16 px ; la cible cliquable fait CIBLE px, centrée (L236/t1).
    const size = tailleZone(hz);
    const html = `
        <div class="lf-zone ${hz.type === 'rift' ? 'lf-rift' : ''}" style="--c:${hz.color}; --size:${size}px">
          <div class="lf-zone-glow"></div>
          <div class="lf-zone-core"></div>
          <div class="lf-zone-label">${hz.name.toUpperCase()}</div>
        </div>`;
    const icon = L.divIcon({
      className: 'lf-zone-icon',
      html,
      iconSize: [CIBLE, CIBLE],
      iconAnchor: [CIBLE / 2, CIBLE / 2],
    });
    const marker = L.marker(versLatLng(hz.cx, hz.cy), { icon, title: hz.name, riseOnHover: true, draggable: false });
    marker.on('add', () => marker.getElement()?.setAttribute('aria-label', hz.name));
    this.markersById.set(hz.id, marker);
    marker.on('dragend', () => {
      const [cx, cy] = versPixels(marker.getLatLng());
      this.draggedCoords.set(hz.id, [cx, cy]);
      console.log(`[drag ${hz.id}] cx: ${cx}, cy: ${cy}`);
    });
    marker.on('click', () => this.ouvrirLieu(hz, map));
    surActivation(marker, () => this.ouvrirLieu(hz, map, true));
    return marker;
  }

  /**
   * Un lieu touché ou cliqué : bulle Leaflet sur la carte (image du wiki, bouton vers la fiche) ; L236/t1 : quand la
   * carte est trop basse pour la bulle (téléphone, HAUTEUR_BULLE), fiche du lieu sous la carte.
   */
  private ouvrirLieu(hz: HotZone, map: L.Map, clavier = false): void {
    if (map.getSize().y < HAUTEUR_BULLE) {
      map.closePopup();
      this.choisirLieu(hz, clavier);
      return;
    }
    this.lieuChoisi.set(null);
    const popup = L.popup({ maxWidth: 340, className: 'lf-popup-wrapper' })
      .setLatLng(versLatLng(hz.cx, hz.cy))
      .setContent(utilBuildPopupHtml(hz));
    popup.on('add', () => {
      this.bulleDe = hz.id;
      const node = popup.getElement();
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
    popup.on('remove', () => { if (this.bulleDe === hz.id) this.bulleDe = null; });
    popup.openOn(map);
  }

  /** L236/t1 : fiche du lieu sous la carte, amenée en vue ; le focus y va (lecteurs d'écran, clavier). */
  private choisirLieu(hz: HotZone, clavier: boolean): void {
    this.lieuChoisi.set(hz);
    afterNextRender(() => {
      const el = this.ficheLieuRef?.nativeElement;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'nearest' });
      if (!clavier) el.blur();
    }, { injector: this.injector });
  }

  /** L236/t1 : « Fermer » la fiche du lieu, le focus revient à son marqueur (seul ou dans un groupe). */
  fermerLieu(): void {
    const hz = this.lieuChoisi();
    this.lieuChoisi.set(null);
    if (!hz) return;
    this.groupesCarte?.elementDe(hz.id)?.focus({ preventScroll: true });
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
    this.rafraichir();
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
    untracked(() => this.rafraichir());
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
