import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, catchError, map, of, shareReplay, switchMap, tap } from 'rxjs';
import { resoudreImageUnite, type LocalUnitImage, type UnitImageIndex } from '../utils/local-unit-image';
import { environment } from '../../../environments/environment';
import {
  Faction, Unit, DescriptionResponse, Serie, Video,
  Channel, Artwork, ArtworkCollection, ArtworkArtist, LoreEvent,
  SubFaction, Emperor, Primarch, ChaosGod, ImperialOrganization, LoreConcept, Equipment,
  TimelineEvent, LegendaryShip, GodMachine, Saint,
} from '../models/models';

export interface WikiImageResult {
  imageUrl: string | null;
  pageTitle: string | null;
  pageUrl: string | null;
  /** L238 r3 — `true` : la recherche a échoué côté wiki (réseau, délai, 429) ; absent : le wiki a répondu. */
  erreur?: boolean;
}

@Injectable({ providedIn: 'root' })
export class WarhammerService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  /**
   * L265 (même défaut que subFactions$ avant L119) : listes lues en `take(1)` par les compteurs de l'accueil, puis
   * par leurs pages. Sans `refCount` : le `take(1)` se désabonne à la valeur, avant la fin de la réponse HTTP, et
   * avec `refCount: true` le cache était jeté — la page suivante retéléchargeait la liste. Une erreur n'est pas
   * gardée (`shareReplay` se réinitialise sur erreur, « Réessayer » redemande).
   */
  readonly factions$: Observable<Faction[]> = this.http
    .get<Faction[]>(`${this.base}/factions`)
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  getFaction(id: string): Observable<Faction> {
    return this.http.get<Faction>(`${this.base}/factions/${id}`);
  }

  // === SubFactions ===
  getSubFactions(factionId?: string): Observable<SubFaction[]> {
    const url = factionId
      ? `${this.base}/subfactions?factionId=${encodeURIComponent(factionId)}`
      : `${this.base}/subfactions`;
    return this.http.get<SubFaction[]>(url);
  }

  /**
   * L117, L119 : toutes les sous-factions (350 Ko), lues par le compteur de l'accueil et la palette
   * Ctrl+K — une seule requête par visite. Sans `refCount` : l'accueil lit en `take(1)`, qui se
   * désabonne à la valeur, avant la fin de la réponse ; avec `refCount: true` le cache était alors
   * jeté et la palette redemandait tout. Une erreur n'est pas gardée (`Réessayer` relance).
   */
  readonly subFactions$: Observable<SubFaction[]> = this.http
    .get<SubFaction[]>(`${this.base}/subfactions`)
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  getSubFaction(id: string): Observable<SubFaction> {
    return this.http.get<SubFaction>(`${this.base}/subfactions/${id}`);
  }

  getSubFactionSuccessors(id: string): Observable<SubFaction[]> {
    return this.http.get<SubFaction[]>(`${this.base}/subfactions/${id}/successors`);
  }

  getUnits(factionId?: string): Observable<Unit[]> {
    const url = factionId
      ? `${this.base}/units?factionId=${factionId}`
      : `${this.base}/units`;
    return this.http.get<Unit[]>(url);
  }

  getUnit(id: string): Observable<Unit> {
    return this.http.get<Unit>(`${this.base}/units/${id}`);
  }

  generateDescription(unitId: string): Observable<DescriptionResponse> {
    return this.http.post<DescriptionResponse>(
      `${this.base}/units/${unitId}/description`, {}
    );
  }

  /** L265 : lu en `take(1)` par l'accueil, sans `refCount` (voir factions$). */
  readonly series$: Observable<Serie[]> = this.http
    .get<Serie[]>(`${this.base}/series`)
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  getSerie(id: string): Observable<Serie> {
    return this.http.get<Serie>(`${this.base}/series/${id}`);
  }

  generateSerieDescription(serieId: string): Observable<DescriptionResponse> {
    return this.http.post<DescriptionResponse>(
      `${this.base}/series/${serieId}/description`, {}
    );
  }

  private readonly videosRefresh$ = new BehaviorSubject<void>(undefined);
  /**
   * L265 : flux rafraîchissable (`refreshVideos`), qui ne se termine jamais — avec `refCount: true` chaque page
   * quittée (et le `take(1)` de l'accueil) jetait le cache, et revenir retéléchargeait la liste. Sans `refCount`,
   * une requête par visite et par rafraîchissement ; une erreur n'est pas gardée.
   */
  readonly videos$: Observable<Video[]> = this.videosRefresh$.pipe(
    switchMap(() => this.http.get<Video[]>(`${this.base}/videos`)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  refreshVideos(): void { this.videosRefresh$.next(); }

  /** L265 : lu en `take(1)` par l'accueil, sans `refCount` (voir factions$). */
  readonly images$: Observable<string[]> = this.http
    .get<string[]>(`${this.base}/images`)
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  imageUrl(filename: string): string {
    if (filename.startsWith('imported/')) {
      return `${this.base}/images/imported/${encodeURIComponent(filename.slice('imported/'.length))}`;
    }
    return `${this.base}/images/file/${encodeURIComponent(filename)}`;
  }

  private unitImageIndex$?: Observable<UnitImageIndex | null>;

  /** Index des images locales d'unités (L222), demandé une fois ; `null` si l'API échoue (l'appelant sonde alors par HEAD). */
  unitImageIndex(): Observable<UnitImageIndex | null> {
    return (this.unitImageIndex$ ??= this.http.get<UnitImageIndex>(`${this.base}/images/unit-images`).pipe(
      catchError(() => of(null)),
      shareReplay(1),
    ));
  }

  datasheetUrl(unitId: string): string {
    return `${this.base}/images/datasheets/${unitId}`;
  }

  /** Portrait ou insigne local d'une unité sans fiche technique (L120) : `backend/public/portraits/<id>.jpg`. */
  portraitUrl(unitId: string): string {
    return `${this.base}/images/portraits/${unitId}`;
  }

  /** L134 — réponses du wiki déjà reçues pendant cette visite, par requête (une échouée n'y reste pas). */
  private readonly wikiImages = new Map<string, Observable<WikiImageResult>>();

  /**
   * Image du wiki pour `query`. L134 : une seule requête par texte et par visite (plusieurs cartes, effets relancés,
   * retour sur une page) ; une réponse `erreur: true` ou une erreur HTTP est oubliée, l'appel suivant redemande
   * (« Réessayer » de la galerie).
   */
  getWikiImage(query: string): Observable<WikiImageResult> {
    let r = this.wikiImages.get(query);
    if (!r) {
      const oublier = () => { if (this.wikiImages.get(query) === r) this.wikiImages.delete(query); };
      r = this.http.get<WikiImageResult>(`${this.base}/wiki-image?q=${encodeURIComponent(query)}`).pipe(
        tap({ next: res => { if (res.erreur) oublier(); }, error: oublier }),
        shareReplay(1),
      );
      this.wikiImages.set(query, r);
    }
    return r;
  }

  /** L134 — image de chaque unité, résolue une fois par visite (un échec du wiki n'est pas gardé). */
  private readonly unitImages = new Map<string, Observable<LocalUnitImage | null>>();

  /**
   * Image d'une unité (héros de sa fiche, carte de la page faction, carte « Unités associées ») : sans HEAD, d'après
   * `imageLocale` de l'API (`resoudreImageUnite`). Même unité demandée plusieurs fois → même résultat, aucune requête de plus.
   */
  unitImage(u: Unit): Observable<LocalUnitImage | null> {
    let r = this.unitImages.get(u.id);
    if (!r) {
      r = resoudreImageUnite(u, this).pipe(
        tap(res => { if (!res.definitif && this.unitImages.get(u.id) === r) this.unitImages.delete(u.id); }),
        map(res => res.image),
        shareReplay(1),
      );
      this.unitImages.set(u.id, r);
    }
    return r;
  }

  // === Channels (YouTube) ===
  private readonly channelsRefresh$ = new BehaviorSubject<void>(undefined);
  /**
   * L265 : flux rafraîchissable (`refreshChannels`), qui ne se termine jamais — avec `refCount: true` chaque page
   * quittée jetait le cache, et revenir retéléchargeait la liste. Sans `refCount`,
   * une requête par visite et par rafraîchissement ; une erreur n'est pas gardée.
   */
  readonly channels$: Observable<Channel[]> = this.channelsRefresh$.pipe(
    switchMap(() => this.http.get<Channel[]>(`${this.base}/channels`)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  /** L265 : sans `refCount`, comme channels$. */
  readonly channelsPriority$: Observable<Channel[]> = this.channelsRefresh$.pipe(
    switchMap(() => this.http.get<Channel[]>(`${this.base}/channels?priority=true`)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  refreshChannels(): void { this.channelsRefresh$.next(); }

  // === Artworks (Galerie) ===
  /** L265 : lu en `take(1)` par l'accueil, sans `refCount` (voir factions$). */
  readonly artworks$: Observable<Artwork[]> = this.http
    .get<Artwork[]>(`${this.base}/artworks`)
    .pipe(shareReplay({ bufferSize: 1, refCount: false }));

  artworksByCategory(category: string): Observable<Artwork[]> {
    return this.http.get<Artwork[]>(`${this.base}/artworks?category=${encodeURIComponent(category)}`);
  }

  getArtwork(id: string): Observable<Artwork> {
    return this.http.get<Artwork>(`${this.base}/artworks/${id}`);
  }

  readonly artworkCollections$: Observable<ArtworkCollection[]> = this.http
    .get<ArtworkCollection[]>(`${this.base}/artwork-collections`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  readonly artworkArtists$: Observable<ArtworkArtist[]> = this.http
    .get<ArtworkArtist[]>(`${this.base}/artwork-artists`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  // === Lore feed ===
  loreFeed(count = 3): Observable<LoreEvent[]> {
    return this.http.get<LoreEvent[]>(`${this.base}/lore?count=${count}`);
  }

  readonly loreFeedAll$: Observable<LoreEvent[]> = this.http
    .get<LoreEvent[]>(`${this.base}/lore/all`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  // === Lore special : Empereur + Primarques ===
  readonly emperor$: Observable<Emperor> = this.http
    .get<Emperor>(`${this.base}/lore/emperor`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  readonly primarchs$: Observable<Primarch[]> = this.http
    .get<Primarch[]>(`${this.base}/lore/primarchs`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getPrimarch(id: string): Observable<Primarch> {
    return this.http.get<Primarch>(`${this.base}/lore/primarchs/${id}`);
  }

  readonly chaosGods$: Observable<ChaosGod[]> = this.http
    .get<ChaosGod[]>(`${this.base}/lore/chaos-gods`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getChaosGod(id: string): Observable<ChaosGod> {
    return this.http.get<ChaosGod>(`${this.base}/lore/chaos-gods/${id}`);
  }

  readonly imperialOrgs$: Observable<ImperialOrganization[]> = this.http
    .get<ImperialOrganization[]>(`${this.base}/lore/imperial-orgs`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getImperialOrg(id: string): Observable<ImperialOrganization> {
    return this.http.get<ImperialOrganization>(`${this.base}/lore/imperial-orgs/${id}`);
  }

  readonly loreConcepts$: Observable<LoreConcept[]> = this.http
    .get<LoreConcept[]>(`${this.base}/lore/concepts`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getLoreConcept(id: string): Observable<LoreConcept> {
    return this.http.get<LoreConcept>(`${this.base}/lore/concepts/${id}`);
  }

  readonly equipment$: Observable<Equipment[]> = this.http
    .get<Equipment[]>(`${this.base}/lore/equipment`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getEquipmentItem(id: string): Observable<Equipment> {
    return this.http.get<Equipment>(`${this.base}/lore/equipment/${id}`);
  }

  readonly ships$: Observable<LegendaryShip[]> = this.http
    .get<LegendaryShip[]>(`${this.base}/lore/ships`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getShip(id: string): Observable<LegendaryShip> {
    return this.http.get<LegendaryShip>(`${this.base}/lore/ships/${id}`);
  }

  readonly godMachines$: Observable<GodMachine[]> = this.http
    .get<GodMachine[]>(`${this.base}/lore/god-machines`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getGodMachine(id: string): Observable<GodMachine> {
    return this.http.get<GodMachine>(`${this.base}/lore/god-machines/${id}`);
  }

  readonly saints$: Observable<Saint[]> = this.http
    .get<Saint[]>(`${this.base}/lore/saints`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getSaint(id: string): Observable<Saint> {
    return this.http.get<Saint>(`${this.base}/lore/saints/${id}`);
  }

  readonly timelineEvents$: Observable<TimelineEvent[]> = this.http
    .get<TimelineEvent[]>(`${this.base}/timeline-events`)
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));

  getTimelineEvent(id: string): Observable<TimelineEvent> {
    return this.http.get<TimelineEvent>(`${this.base}/timeline-events/${id}`);
  }

  // === Vidéos : preview + import via oEmbed YouTube ===
  previewVideo(url: string): Observable<VideoPreview> {
    return this.http.get<VideoPreview>(`${this.base}/videos/preview?url=${encodeURIComponent(url)}`);
  }

  importVideo(body: VideoImportBody): Observable<{ video: Video; channel: Channel }> {
    return this.http.post<{ video: Video; channel: Channel }>(`${this.base}/videos/import`, body);
  }

  deleteVideo(id: string): Observable<{ deleted: string }> {
    return this.http.delete<{ deleted: string }>(`${this.base}/videos/${encodeURIComponent(id)}`);
  }

  // === Image meta (catégorisation user) ===
  getImageMeta(): Observable<Record<string, ImageMeta>> {
    return this.http.get<Record<string, ImageMeta>>(`${this.base}/image-meta`);
  }

  saveImageMeta(filename: string, meta: ImageMeta): Observable<Record<string, ImageMeta>> {
    return this.http.post<Record<string, ImageMeta>>(`${this.base}/image-meta`, {
      filename,
      ...meta,
    });
  }

  /** Catégories pré-remplies depuis les seeds (factions, sous-factions,
   *  primarques) + custom (saisies par l'user). Sectionné pour combobox. */
  getSuggestedCategories(): Observable<SuggestedCategories> {
    return this.http.get<SuggestedCategories>(`${this.base}/image-meta/suggested-categories`);
  }

  // === Image import ===
  searchReddit(subreddit = 'Warhammer40k', limit = 25): Observable<RedditPost[]> {
    return this.http.get<RedditPost[]>(
      `${this.base}/image-import/reddit?subreddit=${encodeURIComponent(subreddit)}&limit=${limit}`,
    );
  }

  saveImportedImage(url: string): Observable<ImportSaveResult> {
    return this.http.post<ImportSaveResult>(`${this.base}/image-import/save`, { url });
  }
}

export interface ImageMeta {
  categories?: string[];
  title?: string;
  faction?: string;
  artist?: string;
}

export interface SuggestedCategories {
  factions: string[];
  subfactions: string[];
  primarchs: string[];
  custom: string[];
}

export interface VideoPreview {
  videoId: string;
  title: string;
  authorName: string;
  authorUrl: string;
  thumbnailUrl: string;
  suggestedVideoId: string;
  suggestedChannelId: string;
  matchedChannel: Channel | null;
}

export interface VideoImportBody {
  url: string;
  videoId?: string;
  titre?: string;
  description?: string;
  type?: string;
  langue?: string;
  category?: string;
  tags?: string[];
  incontournable?: boolean;
  channelId?: string;
  channel?: Partial<Channel>;
}

export interface RedditPost {
  id: string;
  title: string;
  imageUrl: string;
  permalink: string;
  author: string;
  upvotes: number;
  thumbnail: string | null;
  postedAt: number;
}

export interface ImportSaveResult {
  filename: string;
  size: number;
  mimeType: string;
}
