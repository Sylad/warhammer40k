import { Component, DestroyRef, ViewChild, ElementRef, Injector, afterNextRender, inject, signal, computed, WritableSignal, effect, untracked, HostListener, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { WarhammerService, VideoPreview, VideoImportBody } from '../../core/services/warhammer.service';
import type { Video, Channel } from '../../core/models/models';
import { PinService } from '../../core/services/pin.service';
import { toSafeSignal } from '../../shared/safe-signal';
import { avantFiltre } from '../../core/utils/resultats-en-vue';
import { couperAncrage, focusSurPlace } from '../../core/utils/focus-au-plus-pres';

type FilterKey = 'all' | 'lore' | 'animation' | 'official' | 'FR' | 'EN' | 'short' | 'long';
type SortKey = 'recommended' | 'duration' | 'channel' | 'recent';

/**
 * L140 : une seule rangée de puces (une seule active), qui reprend les anciens « Filtres avancés » utiles
 * (Courte, Long format) ; « FR uniquement » et le second « Animations » étaient des doublons, retirés.
 */
const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'Tous' },
  { key: 'lore', label: 'Lore' },
  { key: 'animation', label: 'Animations' },
  { key: 'official', label: 'Officiel' },
  { key: 'FR', label: 'FR' },
  { key: 'EN', label: 'EN' },
  { key: 'short', label: 'Courte' },
  { key: 'long', label: 'Long format' },
];

/** Mise en page téléphone de cette page (`@media (max-width: 760px)` de videos.component.scss). */
const TELEPHONE = '(max-width: 760px)';

@Component({
  selector: 'app-videos',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="videos-page">

      @if (loadError()) {
        <div class="msg" role="alert">
          <span data-testid="message-erreur">Impossible de charger les vidéos.</span>
          <button type="button" data-testid="bouton-reessayer" (click)="loadVideos(true)">Réessayer</button>
        </div>
      } @else if (waitingForVideo()) {
        <div class="msg info" role="status" data-testid="message-chargement">Chargement de la vidéo…</div>
      } @else if (unknownVideo()) {
        <div class="msg info" role="status" data-testid="message-vide">Cette vidéo n'est plus dans le codex. Voici les autres vidéos.</div>
      }

      <!-- HERO -->
      <header class="hero">
        <div class="hero-bg" [style.background-image]="heroBgUrl()"></div>
        <div class="hero-content">
          <div class="hero-text">
            <span class="eyebrow">Archives vidéo du 41e millénaire</span>
            <h1 #pageTitle tabindex="-1">Archives Cinématiques</h1>
            <p class="hero-desc">
              Retrouve les chaînes lore FR, les animations iconiques, les cinématiques
              officielles et les vidéos cultes liées à Warhammer 40,000.
            </p>
          </div>
          <aside class="hero-panel">
            <h3>Chaînes prioritaires</h3>
            @for (ch of priorityChannels(); track ch.id) {
              <!-- L141 : un vrai lien (clic du milieu, copier l'adresse), ouvert dans un nouvel onglet, et dit tel -->
              <a class="channel-mini" [href]="ch.url" target="_blank" rel="noopener noreferrer">
                <span class="avatar" aria-hidden="true">{{ ch.avatar }}</span>
                <span class="ch-info">
                  <strong>{{ ch.name }}<span class="ext" aria-hidden="true">&nbsp;↗</span><span class="sr-only"> (nouvel onglet)</span></strong>
                  <span>{{ ch.description }}</span>
                </span>
                <span class="lang">{{ ch.language }}</span>
              </a>
            }
          </aside>
        </div>
      </header>

      @if (waitingForVideo() && !loadError()) {
        <div class="featured-grid attente" aria-hidden="true"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>
      }
      @if (!loadError() && !waitingForVideo()) {

      <!-- ADD VIDEO MODAL -->
      @if (addVideoOpen()) {
        <div class="add-modal" (click)="closeAddVideo()">
          <div class="add-stage" role="dialog" aria-modal="true" aria-labelledby="add-video-title"
               (click)="$event.stopPropagation()" (keydown)="onAddKeydown($event)">
            <button class="add-close" type="button" (click)="closeAddVideo()" aria-label="Fermer">✕</button>
            <h2 id="add-video-title">Ajouter une vidéo YouTube</h2>
            <p class="add-lede">Colle l'URL d'une vidéo YouTube. La chaîne sera détectée et ajoutée si nouvelle.</p>

            <div class="add-form">
              <label class="add-label" for="add-url">URL YouTube</label>
              <div class="add-row">
                <input class="add-input" id="add-url" type="text" [ngModel]="addUrl()" (ngModelChange)="addUrl.set($event)"
                       placeholder="https://youtu.be/... ou https://www.youtube.com/watch?v=..." />
                <button class="add-action" type="button" [disabled]="!addUrl() || addLoading()" (click)="previewVideo()">
                  {{ addLoading() ? '…' : 'Aperçu' }}
                </button>
              </div>
              @if (addError()) { <div class="add-error">⚠ {{ addError() }}</div> }
            </div>

            @if (preview(); as p) {
              <div class="add-preview">
                <div class="preview-thumb" [style.background-image]="'url(\\'' + p.thumbnailUrl + '\\')'"></div>
                <div class="preview-info">
                  <div class="preview-title">{{ p.title }}</div>
                  <div class="preview-author">par <strong>{{ p.authorName }}</strong></div>

                  @if (p.matchedChannel) {
                    <div class="preview-chan match">
                      <span class="chan-tag">✓ Chaîne déjà présente</span>
                      <span>{{ p.matchedChannel.name }} ({{ p.matchedChannel.language }})</span>
                    </div>
                  } @else {
                    <div class="preview-chan new">
                      <span class="chan-tag">+ Nouvelle chaîne</span>
                      <span>« {{ p.authorName }} » sera créée avec id <code>{{ p.suggestedChannelId }}</code></span>
                      <div class="chan-lang">
                        <label><input type="radio" name="lang" value="FR" [checked]="newChannelLang() === 'FR'" (change)="newChannelLang.set('FR')" /> FR</label>
                        <label><input type="radio" name="lang" value="EN" [checked]="newChannelLang() === 'EN'" (change)="newChannelLang.set('EN')" /> EN</label>
                      </div>
                    </div>
                  }
                </div>
              </div>

              <div class="add-extras">
                <label class="add-label" for="add-desc">Description (optionnel)</label>
                <textarea class="add-textarea" id="add-desc" rows="3" [ngModel]="addDesc()" (ngModelChange)="addDesc.set($event)"
                          placeholder="Décris brièvement la vidéo (lore traité, ton, format)"></textarea>

                <div class="add-grid">
                  <div>
                    <label class="add-label" for="add-category">Catégorie</label>
                    <select id="add-category" [ngModel]="addCategory()" (ngModelChange)="addCategory.set($event)">
                      <option value="lore">Lore</option>
                      <option value="animation">Animation</option>
                      <option value="official">Officiel</option>
                      <option value="other">Autre</option>
                    </select>
                  </div>
                  <div>
                    <label class="add-label" for="add-type">Type</label>
                    <select id="add-type" [ngModel]="addType()" (ngModelChange)="addType.set($event)">
                      <option value="Chaîne lore">Chaîne lore</option>
                      <option value="Animation fan">Animation fan</option>
                      <option value="Parodie">Parodie</option>
                      <option value="Série officielle">Série officielle</option>
                      <option value="Chaîne officielle">Chaîne officielle</option>
                    </select>
                  </div>
                  <div>
                    <label class="add-label">
                      <input type="checkbox" [checked]="addFeatured()" (change)="addFeatured.set($any($event.target).checked)" />
                      Incontournable
                    </label>
                  </div>
                </div>
              </div>

              <div class="add-cta-row">
                <button class="add-cta" type="button" [disabled]="addSaving()" (click)="confirmAdd()">
                  {{ addSaving() ? 'Enregistrement…' : 'Ajouter au codex' }}
                </button>
              </div>
            }
          </div>
        </div>
      }

      <!-- LAYOUT MAIN + SIDEBAR -->
      <section class="layout">
        <div class="main-col">

          <!-- INCONTOURNABLES -->
          @if (featuredVideos().length > 0) {
            <section class="section">
              <header class="section-head">
                <div>
                  <h2>Incontournables</h2>
                  <p>Les vidéos à mettre en avant : animations cultes, lore essentiel, contenus parfaits pour découvrir l'univers.</p>
                </div>
              </header>
              <div class="featured-grid">
                @for (v of displayedFeatured(); track v.id; let i = $index) {
                  <article class="video-card" data-testid="carte-video"
                    [class.large]="i === 0"
                    [class.indisponible]="indisponibles().has(v.id)"
                    [style.--thumb]="thumbStyle(v)">
                    @if (dureeAffichee(v.duration); as d) { <span class="duration">{{ d }}</span> }
                    @if (indisponibles().has(v.id)) {
                      <span class="unavailable" data-testid="video-indisponible" id="indispo-culte-{{ v.id }}"><span aria-hidden="true">⚠ </span>Vidéo indisponible</span>
                    }
                    <span class="play" aria-hidden="true">▶</span>
                    <div class="video-content">
                      <div class="tags">
                        <span class="tag official">Culte</span>
                        @if (v.language === 'FR') { <span class="tag fr">FR</span> }
                        @if (v.language === 'EN') { <span class="tag">EN</span> }
                        @if (v.language === 'FR/EN') { <span class="tag fr">FR/EN</span> }
                        @if (v.language === 'Sans dialogue') { <span class="tag">Sans dialogue</span> }
                        <span class="tag">{{ categoryLabel(v.category) }}</span>
                      </div>
                      <h3 class="video-title"><a class="card-link" [attr.href]="videoHref(v)" [attr.aria-describedby]="indisponibles().has(v.id) ? 'indispo-culte-' + v.id : null" (click)="onCardClick($event, v)">{{ v.titre }}</a></h3>
                      <div class="video-meta">{{ v.createur }} · {{ shortDesc(v.description) }}</div>
                    </div>
                  </article>
                }
              </div>
              @if (featuredVideos().length > displayedFeatured().length) {
                <div class="load-more-row">
                  <button class="load-more" type="button" (click)="loadMoreFeatured()">
                    Charger plus d'incontournables ({{ featuredVideos().length - displayedFeatured().length }} restantes) ▾
                  </button>
                </div>
              }
            </section>
          }

          <!-- CHAINES RECOMMANDEES -->
          <section class="section">
            <header class="section-head">
              <div>
                <h2>Chaînes recommandées</h2>
                <p>Un accès rapide aux créateurs que tu veux suivre, surtout les chaînes FR dédiées au lore.</p>
              </div>
            </header>
            <div class="channel-grid">
              @for (ch of displayedChannels(); track ch.id) {
                <a class="channel-card" [href]="ch.url" target="_blank" rel="noopener noreferrer">
                  <span class="avatar" aria-hidden="true">{{ ch.avatar }}</span>
                  <span class="ch-info">
                    <strong>{{ ch.name }}<span class="ext" aria-hidden="true">&nbsp;↗</span><span class="sr-only"> (nouvel onglet)</span></strong>
                    <span>{{ ch.description }}</span>
                  </span>
                  <span class="lang">{{ ch.language }}</span>
                </a>
              }
            </div>
            @if (channels().length > displayedChannels().length) {
              <div class="load-more-row">
                <button class="load-more" type="button" (click)="loadMoreChannels()">
                  Charger plus de chaînes ({{ channels().length - displayedChannels().length }} restantes) ▾
                </button>
              </div>
            }
          </section>

          <!-- TOUTES LES VIDEOS -->
          <!-- L140 : titre, barre (recherche, puces, tri, compte) puis la grille, sans rien entre eux -->
          <section #listeVideos class="section liste" data-testid="liste-videos" tabindex="-1">
            <header class="liste-tete">
              <div class="liste-titre">
                <h2>Toutes les vidéos</h2>
                @if (editMode()) {
                  <button class="add-btn" type="button" aria-label="Ajouter une vidéo" (click)="openAddVideo($event)">+ Ajouter</button>
                }
              </div>
              <div class="toolbar" data-testid="barre-videos">
                <input
                  class="search"
                  type="text"
                  aria-label="Rechercher une vidéo"
                  [ngModel]="searchQuery()"
                  (ngModelChange)="searchQuery.set($event)"
                  placeholder="Rechercher une vidéo, une chaîne…" />
                <!-- L140 r1 : choix unique, donc groupe radio (motif APG radiogroup) : Tab entre sur la puce cochée, les flèches choisissent -->
                <div class="filters" role="radiogroup" aria-label="Filtrer les vidéos" (keydown)="flecheFiltre($event)">
                  @for (f of filters; track f.key) {
                    <button class="filter" type="button" role="radio"
                      [class.active]="activeFilter() === f.key"
                      [attr.aria-checked]="activeFilter() === f.key"
                      [attr.tabindex]="activeFilter() === f.key ? 0 : -1"
                      [attr.data-filtre]="f.key"
                      (click)="choisirFiltre(f.key, $any($event.currentTarget))">{{ f.label }}</button>
                  }
                </div>
                <div class="toolbar-fin">
                  <select class="select" aria-label="Trier par"
                    [ngModel]="sortOrder()"
                    (ngModelChange)="sortOrder.set($event)">
                    <option value="recommended">Tri : recommandées</option>
                    <option value="duration">Durée</option>
                    <option value="channel">Chaîne</option>
                    <option value="recent">Récentes</option>
                  </select>
                  @if (loaded()) {
                    <span class="results-count" role="status" aria-live="polite">{{ filteredVideos().length }} résultat{{ filteredVideos().length > 1 ? 's' : '' }}</span>
                  }
                </div>
              </div>
            </header>
            @if (!loaded()) {
              <div class="empty" role="status" data-testid="chargement-liste">Chargement des vidéos…</div>
            } @else if (videos().length === 0) {
              <div class="empty" data-testid="catalogue-vide">Le codex ne contient encore aucune vidéo.</div>
            } @else if (filteredVideos().length === 0) {
              <div class="empty" data-testid="filtres-vides">
                <p>Aucune vidéo ne correspond à {{ activeFiltersLabel() }}.</p>
                <button class="load-more" type="button" data-testid="effacer-etat-vide" (click)="effacerDepuisEtatVide($any($event.currentTarget))">Effacer les filtres</button>
              </div>
            } @else {
              <div class="video-grid">
                @for (v of displayedAll(); track v.id) {
                  <article class="video-card" data-testid="carte-video"
                    [class.indisponible]="indisponibles().has(v.id)"
                    [style.--thumb]="thumbStyle(v)">
                    @if (dureeAffichee(v.duration); as d) { <span class="duration">{{ d }}</span> }
                    @if (indisponibles().has(v.id)) {
                      <span class="unavailable" data-testid="video-indisponible" id="indispo-liste-{{ v.id }}"><span aria-hidden="true">⚠ </span>Vidéo indisponible</span>
                    }
                    <span class="play" aria-hidden="true">▶</span>
                    <div class="video-content">
                      <div class="tags">
                        @if (v.language === 'FR') { <span class="tag fr">FR</span> }
                        @if (v.language === 'EN') { <span class="tag">EN</span> }
                        @if (v.language === 'FR/EN') { <span class="tag fr">FR/EN</span> }
                        @if (v.language === 'Sans dialogue') { <span class="tag">Sans dialogue</span> }
                        <span class="tag">{{ categoryLabel(v.category) }}</span>
                      </div>
                      <h3 class="video-title"><a class="card-link" [attr.href]="videoHref(v)" [attr.aria-describedby]="indisponibles().has(v.id) ? 'indispo-liste-' + v.id : null" (click)="onCardClick($event, v)">{{ v.titre }}</a></h3>
                      <div class="video-meta">{{ v.createur }}</div>
                    </div>
                    @if (editMode() && !v.featured) {
                      <button class="vc-delete" type="button" data-testid="bouton-supprimer" (click)="deleteVideo(v, $event)" aria-label="Supprimer la vidéo">✕</button>
                    }
                  </article>
                }
              </div>
              @if (filteredVideos().length > displayedAll().length) {
                <div class="load-more-row">
                  <button class="load-more" type="button" (click)="loadMoreAll()">
                    Charger plus de vidéos ({{ filteredVideos().length - displayedAll().length }} restantes) ▾
                  </button>
                </div>
              }
            }
          </section>
        </div>

        <!-- SIDEBAR : « Vidéos récentes » seule, collante au bureau (L140) -->
        <aside class="sidebar">
          <section class="side-panel">
            <h3>Vidéos récentes</h3>
            @for (v of recentVideos(); track v.id) {
              <button class="recent-row" type="button" (click)="openModal(v, $event)">
                <span class="rr-title">{{ v.titre }}</span>
                @if (dureeAffichee(v.duration); as d) { <small>{{ d }}</small> }
              </button>
            }
          </section>
        </aside>
      </section>
      }

      <footer class="page-footer">
        <button class="edit-toggle" type="button" [attr.aria-pressed]="editMode()" (click)="toggleEditMode()">{{ editMode() ? 'Quitter l’édition' : 'Mode édition' }}</button>
      </footer>
    </section>

    <!-- MODAL : ouverte par l'adresse (?video=<id>), L47 -->
    @if (selectedVideo(); as sv) {
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="video-modal-title" data-testid="modale-video"
        (click)="onModalBackdrop($event)" (keydown)="onModalKeydown($event)">
        <div class="modal-box">
          <button class="close" type="button" data-testid="bouton-fermer" (click)="closeModal()" aria-label="Fermer">×</button>
          <div class="modal-player" data-testid="lecteur-video">
            @if (modalEmbedUrl(); as url) {
              <iframe [src]="url"
                [title]="sv.titre"
                frameborder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowfullscreen></iframe>
            } @else {
              <div class="modal-fallback">
                <p>Cette ressource n'est pas embarquable.</p>
              </div>
            }
          </div>
          <div class="modal-cap" id="video-modal-title" data-testid="titre-video">{{ sv.titre }}</div>
          <a class="modal-link" [href]="sv.url" target="_blank" rel="noopener">Ouvrir sur YouTube ↗</a>
        </div>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./videos.component.scss'],
})
export class VideosComponent {
  private readonly service = inject(WarhammerService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly filters = FILTERS;

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly pinService = inject(PinService);

  /** L6 t4 : l'édition (ajout, suppression) n'est offerte qu'une fois le PIN saisi. */
  readonly editMode = computed(() => !!this.pinService.pin());

  readonly videos = signal<Video[]>([]);
  /** Liste reçue au moins une fois ; `loadError` : le dernier GET /api/videos a échoué (R4, R7). */
  readonly loaded = signal(false);
  readonly loadError = signal(false);
  private videosSub?: Subscription;
  /** R8 : valeur de ?video=, vide ou absente → null. */
  private readonly queryParams = toSafeSignal(this.route.queryParamMap, this.route.snapshot.queryParamMap);
  readonly videoParam = computed(() => this.queryParams().get('video') || null);
  readonly channels = toSafeSignal(this.service.channels$, [] as Channel[]);
  readonly priorityChannels = toSafeSignal(this.service.channelsPriority$, [] as Channel[]);

  readonly searchQuery = signal('');
  readonly activeFilter = signal<FilterKey>('all');
  readonly sortOrder = signal<SortKey>('recommended');
  /** La fenêtre suit l'adresse : ouvrir ou fermer, c'est naviguer (R2, R3). */
  readonly selectedVideo = computed(() => {
    const id = this.videoParam();
    return id ? this.videos().find(v => v.id === id) ?? null : null;
  });
  readonly waitingForVideo = computed(() => !!this.videoParam() && !this.loaded());
  readonly unknownVideo = computed(() => !!this.videoParam() && this.loaded() && !this.selectedVideo());

  @ViewChild('pageTitle') private pageTitle?: ElementRef<HTMLElement>;
  @ViewChild('listeVideos') private listeVideos?: ElementRef<HTMLElement>;
  /** Bouton qui a ouvert la fenêtre « Ajouter une vidéo » : il récupère le focus à la fermeture. */
  private addOpener: HTMLElement | null = null;
  /** « Réessayer » : le bouton disparaît avec le bandeau, le focus va sur la liste une fois chargée (WCAG 2.4.3). */
  private focusListAfterLoad = false;
  private modalWasOpen = false;
  /** Élément activé pour ouvrir la fenêtre (R6) ; null si arrivée par l'adresse. */
  private opener: HTMLElement | null = null;
  private inerted: Element[] = [];
  readonly heroBgUrl = signal<string>('linear-gradient(135deg, #1a0a08 0%, #050403 100%)');

  // Add Video modal state
  // Pagination par section (3 sections indépendantes)
  static readonly PAGE_FEATURED = 3;
  static readonly PAGE_CHANNELS = 6;
  /** L140 : au téléphone, les chaînes sont repliées à 3 (la barre des vidéos remonte d'autant). */
  static readonly PAGE_CHANNELS_TELEPHONE = 3;
  static readonly PAGE_ALL = 9;
  readonly featuredLimit = signal(VideosComponent.PAGE_FEATURED);
  private readonly pageChannels = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(TELEPHONE).matches
    ? VideosComponent.PAGE_CHANNELS_TELEPHONE : VideosComponent.PAGE_CHANNELS;
  readonly channelsLimit = signal(this.pageChannels);
  readonly allLimit = signal(VideosComponent.PAGE_ALL);

  readonly addVideoOpen = signal(false);
  readonly addUrl = signal('');
  readonly addLoading = signal(false);
  readonly addSaving = signal(false);
  readonly addError = signal<string | null>(null);
  readonly preview = signal<VideoPreview | null>(null);
  readonly newChannelLang = signal<'FR' | 'EN'>('EN');
  readonly addDesc = signal('');
  readonly addCategory = signal<string>('lore');
  readonly addType = signal<string>('Chaîne lore');
  readonly addFeatured = signal(false);

  private readonly thumbCache = signal<Record<string, string>>({});
  private readonly thumbInflight = new Set<string>();
  /** Vidéos dont la vignette YouTube répond 404 : retirées de YouTube (L142). */
  readonly indisponibles = signal<ReadonlySet<string>>(new Set());

  readonly featuredVideos = computed(() => this.videos().filter(v => v.featured));
  readonly displayedFeatured = computed(() => this.featuredVideos().slice(0, this.featuredLimit()));
  readonly displayedChannels = computed(() => this.channels().slice(0, this.channelsLimit()));

  readonly recentVideos = computed(() => this.videos().slice(-3).reverse());
  readonly displayedAll = computed(() => this.filteredVideos().slice(0, this.allLimit()));

  /** Tout le catalogue (incontournables compris), après recherche et puce. */
  private readonly afterSearchAndChip = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const filter = this.activeFilter();

    let list = this.videos();

    if (q) {
      list = list.filter(v =>
        v.titre.toLowerCase().includes(q) ||
        v.createur.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.tags.some(t => t.toLowerCase().includes(q))
      );
    }

    if (filter === 'lore' || filter === 'animation' || filter === 'official') {
      list = list.filter(v => v.category === filter);
    } else if (filter === 'FR') {
      list = list.filter(v => v.language === 'FR' || v.language === 'FR/EN');
    } else if (filter === 'EN') {
      list = list.filter(v => v.language === 'EN' || v.language === 'FR/EN' || v.language === 'Sans dialogue');
    } else if (filter === 'short') {
      list = list.filter(v => this.isShort(v.duration));
    } else if (filter === 'long') {
      list = list.filter(v => this.isLong(v.duration));
    }
    return list;
  });

  readonly filteredVideos = computed(() => {
    const sort = this.sortOrder();
    let list = this.afterSearchAndChip();

    if (sort === 'duration') {
      list = [...list].sort((a, b) => this.durationSec(a.duration) - this.durationSec(b.duration));
    } else if (sort === 'channel') {
      list = [...list].sort((a, b) => a.createur.localeCompare(b.createur));
    } else if (sort === 'recent') {
      list = [...list].reverse();
    }

    return list;
  });

  /** Les filtres actifs, nommés (recherche, puce), pour l'état vide. */
  readonly activeFiltersLabel = computed(() => {
    const noms: string[] = [];
    const q = this.searchQuery().trim();
    if (q) noms.push(`« ${q} »`);
    const puce = FILTERS.find(f => f.key === this.activeFilter());
    if (puce && puce.key !== 'all') noms.push(puce.label);
    return noms.length ? noms.join(' · ') : 'ces filtres';
  });

  readonly modalEmbedUrl = computed<SafeResourceUrl | null>(() => {
    const v = this.selectedVideo();
    if (!v?.embedId) return null;
    const raw = v.embedType === 'playlist'
      ? `https://www.youtube.com/embed/videoseries?list=${v.embedId}&autoplay=1`
      : `https://www.youtube.com/embed/${v.embedId}?autoplay=1`;
    return this.sanitizer.bypassSecurityTrustResourceUrl(raw);
  });

  constructor() {
    this.loadVideos();
    inject(DestroyRef).onDestroy(() => {
      this.videosSub?.unsubscribe();
      this.setBackgroundInert(false);
    });

    effect(() => {
      const open = !!this.selectedVideo();
      untracked(() => this.onModalToggled(open));
    });

    this.service.getWikiImage('warhammer 40k cinematic dark grimdark').subscribe(r => {
      if (r.imageUrl) {
        this.heroBgUrl.set(`url('${r.imageUrl}')`);
      }
    });

    // Reset pagination "Toutes les vidéos" quand search/filter/sort change
    effect(() => {
      void this.searchQuery();
      void this.activeFilter();
      void this.sortOrder();
      this.allLimit.set(VideosComponent.PAGE_ALL);
    });

    effect(() => {
      const list = this.videos();
      const cache = this.thumbCache();
      for (const v of list) {
        if (cache[v.id] || this.thumbInflight.has(v.id)) continue;

        if (v.embedType === 'video' && v.embedId) {
          const url = `https://img.youtube.com/vi/${v.embedId}/mqdefault.jpg`;
          this.thumbCache.update(c => ({ ...c, [v.id]: url }));
          this.sonderVignette(v.id, url);
          continue;
        }

        if (typeof v.thumbnail === 'string' && v.thumbnail.length > 0) {
          this.thumbInflight.add(v.id);
          this.service.getWikiImage(v.thumbnail).subscribe({
            next: r => {
              if (r.imageUrl) {
                this.thumbCache.update(c => ({ ...c, [v.id]: r.imageUrl! }));
              }
              this.thumbInflight.delete(v.id);
            },
            error: () => { this.thumbInflight.delete(v.id); },
          });
        }
      }
    });
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.activeFilter.set('all');
  }

  /** Le fond CSS n'émet aucun événement d'erreur : on charge la vignette dans un `Image` pour voir qu'elle est absente (réseau coupé) ou remplacée par l'image 120×90 du 404. */
  private sonderVignette(id: string, url: string): void {
    const img = new Image();
    const marquer = () => this.indisponibles.update(s => new Set(s).add(id));
    img.onerror = marquer;
    // YouTube répond 404 avec une image de remplacement décodable de 120×90 (identique pour tout identifiant inexistant) :
    // `onload` se déclenche, jamais `onerror`. Une vidéo existante donne 320×180 en mqdefault.
    img.onload = () => { if (img.naturalWidth === 120 && img.naturalHeight === 90) marquer(); };
    img.src = url;
  }

  thumbStyle(v: Video): string {
    const url = this.thumbCache()[v.id];
    if (!url) {
      return 'linear-gradient(135deg, #1a0a08 0%, #050403 100%)';
    }
    return `url('${url}')`;
  }

  /**
   * L242 : « Effacer les filtres » de l'état vide de la liste. Le bouton disparaît avec l'état vide : sans geste, le
   * focus retombait sur `body` (WCAG 2.4.3). Il va au premier résultat revenu, à la place de l'état vide (en tête de la
   * liste) ; le compte de la liste (`role=status`) passe de « 0 résultat » à « N résultats » et l'annonce.
   */
  effacerDepuisEtatVide(bouton?: HTMLElement | null): void {
    this.filtrer(() => {
      this.clearFilters();
      this.allLimit.set(VideosComponent.PAGE_ALL);
    }, bouton);
    afterNextRender(() => {
      const liste = this.listeVideos?.nativeElement;
      (liste?.querySelector<HTMLElement>('.card-link') ?? liste)?.focus();
    }, { injector: this.injector });
  }

  /** L240 : la puce déjà active ne change rien, donc rien ne bouge (ni page, ni focus). */
  choisirFiltre(key: FilterKey, puce?: HTMLElement | null): void {
    if (key === this.activeFilter()) return;
    // L269 : la puce est dans l'en-tête des résultats → défilement minimal, focus laissé sur la puce (voir avantFiltre)
    this.filtrer(() => this.activeFilter.set(key), puce);
  }

  /**
   * L140 r1 (motif APG radiogroup) : flèche droite/bas → puce suivante, gauche/haut → précédente (en boucle), Début /
   * Fin → première / dernière ; la puce atteinte est cochée et prend le focus. Le défilement garde la rangée à sa place
   * dans la fenêtre (`sousLePointeur`) : le focus reste sur la puce, jamais renvoyé à la liste au milieu des flèches.
   */
  flecheFiltre(event: KeyboardEvent): void {
    const pas: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    const n = FILTERS.length;
    const i = FILTERS.findIndex(f => f.key === this.activeFilter());
    let cible: number;
    if (event.key in pas) cible = (i + pas[event.key] + n) % n;
    else if (event.key === 'Home') cible = 0;
    else if (event.key === 'End') cible = n - 1;
    else return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const groupe = event.currentTarget as HTMLElement;
    const key = FILTERS[cible].key;
    const puce = () => groupe.querySelector<HTMLElement>(`[data-filtre="${key}"]`);
    if (key !== this.activeFilter()) this.filtrer(() => this.activeFilter.set(key), puce(), { sousLePointeur: true });
    puce()?.focus();
  }

  /**
   * L239 : pendant le changement, ni ancrage ni rabattement ne déplacent la page ; après le rendu, l'en-tête de la liste
   * (titre, barre, compte : L140) est en vue (sinon un défilement l'y amène, focus sur la liste) — voir avantFiltre().
   */
  private filtrer(appliquer: () => void, controle?: HTMLElement | null, options?: { sousLePointeur?: boolean }): void {
    const fin = avantFiltre(controle, options);
    appliquer();
    afterNextRender(() => fin(this.listeVideos?.nativeElement), { injector: this.injector });
  }

  loadMoreFeatured(): void {
    this.revealMore(this.featuredLimit, VideosComponent.PAGE_FEATURED, '.featured-grid .card-link', '.video-card');
  }
  loadMoreChannels(): void {
    this.revealMore(this.channelsLimit, this.pageChannels, '.channel-grid .channel-card');
  }
  loadMoreAll(): void {
    this.revealMore(this.allLimit, VideosComponent.PAGE_ALL, '[data-testid="liste-videos"] .card-link', '.video-card');
  }

  /**
   * « Charger plus » : focus sur le premier ajout (WCAG 2.4.3 ; resté sur le bouton repoussé, il sortirait de la fenêtre).
   * L269 : jamais recentré. L273 : aucun défilement — la carte ajoutée prend la place du bouton (`focusSurPlace`), et
   * l'ancrage de Chromium, coupé le temps du rendu, ne déplace plus la page (183 px bouton juste sous la barre).
   */
  private revealMore(limit: WritableSignal<number>, page: number, selector: string, carte?: string): void {
    const before = limit(), rendreAncrage = couperAncrage();
    limit.set(before + page);
    afterNextRender(() => { focusSurPlace(this.host.nativeElement.querySelectorAll<HTMLElement>(selector)[before], carte); rendreAncrage(); }, { injector: this.injector });
  }

  /** R2/R4/R7 : (re)charge la liste ; après un échec le flux est mort, d'où une nouvelle souscription. */
  loadVideos(retry = false): void {
    this.focusListAfterLoad = retry;
    this.videosSub?.unsubscribe();
    this.loadError.set(false);
    this.videosSub = this.service.videos$.subscribe({
      next: list => {
        const retry = this.focusListAfterLoad;
        this.focusListAfterLoad = false;
        this.videos.set(list);
        this.loaded.set(true);
        if (retry) afterNextRender(() => this.listeVideos?.nativeElement.focus(), { injector: this.injector });
      },
      error: () => { this.focusListAfterLoad = false; this.loadError.set(true); },
    });
  }

  videoHref(v: Video): string { return `/videos?video=${encodeURIComponent(v.id)}`; }

  /** Clic simple : la fenêtre s'ouvre sur place ; clic du milieu, Ctrl, Maj, Alt ou Cmd : le navigateur ouvre le lien (R9). */
  onCardClick(event: MouseEvent, v: Video): void {
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    this.openModal(v, event);
  }

  openModal(v: Video, event?: Event): void {
    this.opener = (event?.currentTarget as HTMLElement | null) ?? null;
    void this.navigateKeepingScroll(v.id);
  }
  closeModal(): void { void this.navigateKeepingScroll(null); }

  /** `scrollPositionRestoration: 'enabled'` remonterait la page à chaque navigation : on la remet où elle était. */
  private async navigateKeepingScroll(id: string | null): Promise<void> {
    const y = window.scrollY;
    await this.router.navigate([], { relativeTo: this.route, queryParams: { video: id }, queryParamsHandling: 'merge' });
    const back = () => window.scrollTo(0, y);
    back();
    setTimeout(back, 0);
  }

  private onModalToggled(open: boolean): void {
    if (open && !this.modalWasOpen) {
      this.modalWasOpen = true;
      afterNextRender(() => {
        if (!this.modalWasOpen) return;
        this.setBackgroundInert(true);
        this.host.nativeElement.querySelector<HTMLElement>('.modal .close')?.focus();
      }, { injector: this.injector });
    } else if (!open && this.modalWasOpen) {
      this.modalWasOpen = false;
      this.setBackgroundInert(false);
      const opener = this.opener;
      this.opener = null;
      (opener?.isConnected ? opener : this.pageTitle?.nativeElement)?.focus();
    }
  }

  /** La fenêtre est modale : tout le reste du document (en-tête, contenu, pied) est inerte tant qu'elle est ouverte. */
  private setBackgroundInert(on: boolean, dialog = '.modal'): void {
    for (const el of this.inerted) el.removeAttribute('inert');
    this.inerted = [];
    if (!on) return;
    let node: Element | null = this.host.nativeElement.querySelector(dialog);
    while (node && node !== document.body) {
      const parent: Element | null = node.parentElement;
      if (!parent) break;
      for (const sib of Array.from(parent.children)) {
        if (sib === node || sib.hasAttribute('inert') || ['SCRIPT', 'STYLE', 'LINK'].includes(sib.tagName)) continue;
        sib.setAttribute('inert', '');
        this.inerted.push(sib);
      }
      node = parent;
    }
  }

  /** Tab et Maj+Tab bouclent dans la fenêtre. */
  onModalKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const items = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.modal button, .modal a[href], .modal iframe'));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !items.includes(active as HTMLElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (active === last || !items.includes(active as HTMLElement))) { event.preventDefault(); first.focus(); }
  }

  onModalBackdrop(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('modal')) {
      this.closeModal();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedVideo()) this.closeModal();
    else if (this.addVideoOpen()) this.closeAddVideo();
  }

  // === Add Video flow ===
  openAddVideo(event?: Event): void {
    this.addOpener = (event?.currentTarget as HTMLElement | null) ?? null;
    this.addVideoOpen.set(true);
    afterNextRender(() => {
      if (!this.addVideoOpen()) return;
      this.setBackgroundInert(true, '.add-modal');
      this.host.nativeElement.querySelector<HTMLElement>('.add-input')?.focus();
    }, { injector: this.injector });
  }

  /** Tab et Maj+Tab bouclent dans la fenêtre « Ajouter une vidéo ». */
  onAddKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const items = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(
      '.add-stage button:not([disabled]), .add-stage input:not([disabled]), .add-stage select:not([disabled]), .add-stage textarea:not([disabled])'));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !items.includes(active as HTMLElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (active === last || !items.includes(active as HTMLElement))) { event.preventDefault(); first.focus(); }
  }

  /** Active l'édition en demandant le PIN du codex, ou la quitte en l'oubliant. */
  toggleEditMode(): void {
    if (this.editMode()) this.pinService.clear();
    else this.pinService.prompt();
  }

  closeAddVideo(): void {
    this.setBackgroundInert(false);
    const opener = this.addOpener;
    this.addOpener = null;
    this.addVideoOpen.set(false);
    if (opener?.isConnected) opener.focus();
    this.addUrl.set('');
    this.preview.set(null);
    this.addError.set(null);
    this.addDesc.set('');
    this.addFeatured.set(false);
  }

  previewVideo(): void {
    const url = this.addUrl().trim();
    if (!url) return;
    this.addError.set(null);
    this.preview.set(null);
    this.addLoading.set(true);
    this.service.previewVideo(url).subscribe({
      next: p => {
        this.preview.set(p);
        if (p.matchedChannel) {
          this.newChannelLang.set(p.matchedChannel.language);
        }
        this.addLoading.set(false);
      },
      error: err => {
        this.addError.set(err?.error?.message ?? 'URL YouTube invalide ou inaccessible');
        this.addLoading.set(false);
      },
    });
  }

  confirmAdd(): void {
    const p = this.preview();
    if (!p) return;
    this.addSaving.set(true);
    this.addError.set(null);

    const body: VideoImportBody = {
      url: this.addUrl(),
      description: this.addDesc().trim() || undefined,
      type: this.addType(),
      category: this.addCategory(),
      incontournable: this.addFeatured(),
      langue: this.newChannelLang(),
    };
    if (p.matchedChannel) {
      body.channelId = p.matchedChannel.id;
    } else {
      body.channel = {
        id: p.suggestedChannelId,
        name: p.authorName,
        language: this.newChannelLang(),
        url: p.authorUrl,
      };
    }

    this.service.importVideo(body).subscribe({
      next: () => {
        this.service.refreshVideos();
        this.service.refreshChannels();
        this.addSaving.set(false);
        this.closeAddVideo();
      },
      error: err => {
        this.addError.set(err?.error?.message ?? 'Erreur lors de l\'enregistrement');
        this.addSaving.set(false);
      },
    });
  }

  deleteVideo(v: Video, event: Event): void {
    event.stopPropagation();
    if (!confirm(`Supprimer la vidéo « ${v.titre} » du codex ?`)) return;
    this.service.deleteVideo(v.id).subscribe({
      next: () => this.service.refreshVideos(),
      error: err => alert(err?.error?.message ?? 'Suppression refusée'),
    });
  }

  /** L141 : une durée inconnue (absente, vide, « — ») n'est pas affichée ; « Série », « Chaîne », « 12:43 » le sont. */
  dureeAffichee(d?: string): string | null {
    const t = d?.trim();
    return t && !/^[-–—]+$/.test(t) ? t : null;
  }

  shortDesc(d: string): string {
    return d.length > 90 ? d.slice(0, 90).trim() + '…' : d;
  }

  categoryLabel(cat?: string): string {
    switch (cat) {
      case 'lore':      return 'Lore';
      case 'animation': return 'Animation';
      case 'official':  return 'Officiel';
      default:          return 'Autre';
    }
  }

  private isShort(duration?: string): boolean {
    if (!duration) return false;
    const m = duration.match(/^(\d{1,2}):\d{2}$/);
    return !!m && parseInt(m[1], 10) < 10;
  }

  private isLong(duration?: string): boolean {
    if (!duration) return false;
    if (/^\d+:\d{2}:\d{2}$/.test(duration)) return true;
    const m = duration.match(/^(\d{1,2}):\d{2}$/);
    return !!m && parseInt(m[1], 10) >= 30;
  }

  private durationSec(duration?: string): number {
    if (!duration) return Number.MAX_SAFE_INTEGER;
    const h = duration.match(/^(\d+):(\d{2}):(\d{2})$/);
    if (h) return parseInt(h[1], 10) * 3600 + parseInt(h[2], 10) * 60 + parseInt(h[3], 10);
    const m = duration.match(/^(\d{1,2}):(\d{2})$/);
    if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    return Number.MAX_SAFE_INTEGER - 1;
  }
}
