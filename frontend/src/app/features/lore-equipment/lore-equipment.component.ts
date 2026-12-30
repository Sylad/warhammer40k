import { subCategoryLabel } from '../../shared/sub-category-label';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, signal, effect, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { WarhammerService } from '../../core/services/warhammer.service';
import type { Equipment, EquipmentType, Faction } from '../../core/models/models';
import { FigureLightboxComponent, LightboxState } from '../../shared/components/figure-lightbox/figure-lightbox.component';
import { LightboxDialogDirective } from '../../shared/lightbox-dialog.directive';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { compteur, retryAll, toSafeSignal } from '../../shared/safe-signal';
import { focusAuPlusPres } from '../../core/utils/focus-au-plus-pres';
import { teinteLisible } from '../../core/utils/teinte-lisible';

const TYPE_LABEL: Record<EquipmentType, string> = {
  ranged: 'Armes à distance',
  melee: 'Armes de mêlée',
  armor: 'Armures',
  relic: 'Reliques',
};

const TYPE_SIGIL: Record<EquipmentType, string> = {
  ranged: '⌖',
  melee: '⚔',
  armor: '⛨',
  relic: '✠',
};

const TYPE_COLOR: Record<EquipmentType, string> = {
  ranged: '#c9a24a',
  melee: '#a85a3a',
  armor: '#6f86b3',
  relic: '#9b7d4a',
};

@Component({
  selector: 'app-lore-equipment',
  standalone: true,
  imports: [LoadErrorComponent, FormsModule, RouterLink, FigureLightboxComponent, LightboxDialogDirective],
  template: `
    <a class="back-link" routerLink="/lore">← Retour aux archives lore</a>

    <section class="hero">
      <div class="hero-bg" [style.background-image]="heroImg()"></div>
      <div class="hero-overlay"></div>
      <div class="hero-content">
        <div class="badge">⚒ Codex de l'arsenal</div>
        <h1>Armement &amp; Reliques</h1>
        <p class="lede">
          Du bolter sacré au marteau-tonnerre, du wraithbone Aeldari à la lame démone d'Abaddon —
          voici les armes, armures et reliques qui forgent et défont les destins du 41<sup>e</sup> millénaire.
          Chaque entrée porte le poids d'une histoire, d'une foi ou d'une damnation.
        </p>
        <div class="counters">
          <div class="counter"><strong>{{ nb(items().length) }}</strong><span>Pièces archivées</span></div>
          <div class="counter"><strong>{{ nb(countByType('ranged')) }}</strong><span>Armes à distance</span></div>
          <div class="counter"><strong>{{ nb(countByType('melee')) }}</strong><span>Armes de mêlée</span></div>
          <div class="counter"><strong>{{ nb(countByType('armor')) }}</strong><span>Armures</span></div>
          <div class="counter"><strong>{{ nb(countByType('relic')) }}</strong><span>Reliques</span></div>
        </div>
      </div>
    </section>

    @if (items.failed() || factions.failed()) {
      <app-load-error (retry)="retryAll(items, factions)" />
    }

    <section class="filters">
      <div class="filter-row">
        <button type="button" class="filter" [class.active]="filterType() === 'all'" [attr.aria-pressed]="filterType() === 'all'" (click)="filterType.set('all')">
          Tous · {{ nb(items().length) }}
        </button>
        @for (t of typeKeys; track t) {
          <button type="button" class="filter" [class.active]="filterType() === t" [attr.aria-pressed]="filterType() === t" [style.--t-color]="typeColor(t)" [style.--t-text]="typeText(t)" (click)="filterType.set(t)">
            <span class="filter-sigil">{{ typeSigil(t) }}</span>{{ typeLabel(t) }} · {{ nb(countByType(t)) }}
          </button>
        }
      </div>
      <div class="filter-row second">
        <select class="faction-select" aria-label="Filtrer par faction" [ngModel]="filterFaction()" (ngModelChange)="filterFaction.set($event)">
          <option value="all">Toutes les factions</option>
          @for (f of factionList(); track f.id) {
            <option [value]="f.id">{{ f.nom }} · {{ countByFaction(f.id) }}</option>
          }
        </select>
        <input class="search" type="text" aria-label="Rechercher dans l'arsenal" placeholder="Rechercher : bolter, plasma, mjalnar…"
               [ngModel]="searchQuery()" (ngModelChange)="searchQuery.set($event)" />
      </div>
    </section>

    <!-- L236/t7 (WCAG 4.1.3) : région persistante, vide tant qu'il y a des cartes ; le message est annoncé quand il y entre. -->
    <div role="status">
      @if (items().length > 0 && filtered().length === 0) {
        <div class="empty">
          <p>Aucune pièce ne correspond {{ filtresActifs() }}.</p>
          <button type="button" class="filter" data-testid="effacer-etat-vide" (click)="effacerFiltres()">Effacer les filtres</button>
        </div>
      } @else if (items().length === 0 && !items.pending() && !items.failed()) {
        <div class="empty"><p>Aucune pièce dans l'arsenal pour le moment.</p></div>
      }
    </div>

    <section class="grid">
      @for (item of filtered(); track item.id) {
        <article class="card" [class.expanded]="expandedId() === item.id" [style.--t-color]="typeColor(item.type)" [style.--t-text]="typeText(item.type)" (click)="toggle(item.id)">
          <div class="card-bg" [style.background-image]="itemImg(item.id)"></div>
          <div class="card-overlay"></div>
          @if (hasImg(item.id)) {
            <button class="card-zoom" type="button" (click)="$event.stopPropagation(); openLightbox(item, $event)" [attr.aria-label]="'Voir en grand : ' + item.name">⛶</button>
          }
          <div class="card-head" [class.with-zoom]="hasImg(item.id)">
            <span class="card-sigil" [style.color]="typeColor(item.type)">{{ item.sigil || typeSigil(item.type) }}</span>
            <span class="card-type">{{ subCategoryLabel(item) }}</span>
          </div>
          <div class="card-body">
            <h2><button type="button" class="card-toggle" [attr.aria-expanded]="expandedId() === item.id" (click)="$event.stopPropagation(); toggle(item.id)">{{ item.name }}</button></h2>
            @if (item.nameVO && item.nameVO !== item.name) {
              <div class="card-vo">{{ item.nameVO }}</div>
            }
            <p class="card-desc">{{ item.description }}</p>
            <div class="card-factions">
              @for (fid of item.factionIds; track fid) {
                <span class="faction-pill">{{ factionName(fid) }}</span>
              }
            </div>

            @if (expandedId() === item.id) {
              <div class="card-detail" (click)="$event.stopPropagation()">
                <p class="lore-long">{{ item.loreLong }}</p>
                @if (item.specs) {
                  <div class="detail-block">
                    <div class="detail-label">Spécifications</div>
                    <div class="detail-value mono">{{ item.specs }}</div>
                  </div>
                }
                @if (item.notable && item.notable.length > 0) {
                  <div class="detail-block">
                    <div class="detail-label">Porteurs / variantes notables</div>
                    <ul class="notable-list">
                      @for (n of item.notable; track n) {
                        <li>{{ n }}</li>
                      }
                    </ul>
                  </div>
                }
                @if (item.citation) {
                  <blockquote class="citation">
                    <span class="quote">«</span> {{ item.citation }} <span class="quote">»</span>
                  </blockquote>
                }
                <a class="fiche-link" [routerLink]="['/lore/equipment', item.id]" (click)="$event.stopPropagation()">
                  Lire la fiche complète →
                </a>
              </div>
            }
          </div>
          <div class="card-arrow" aria-hidden="true" [class.flipped]="expandedId() === item.id">›</div>
        </article>
      }
    </section>

    <app-figure-lightbox [state]="lightbox()" (closed)="closeLightbox()" (thumbSelected)="selectThumb($event)"
                         [appLightboxDialog]="lightbox() ? 'Visionneuse — ' + lightbox()!.title : null" />
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./lore-equipment.component.scss'],
})
export class LoreEquipmentComponent {
  private readonly service = inject(WarhammerService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);
  private opener: HTMLElement | null = null;

  readonly typeKeys: EquipmentType[] = ['ranged', 'melee', 'armor', 'relic'];

  protected readonly retryAll = retryAll;
  readonly items = toSafeSignal(this.service.equipment$, [] as Equipment[]);
  readonly factions = toSafeSignal(this.service.factions$, [] as Faction[]);

  readonly filterType = signal<'all' | EquipmentType>('all');
  readonly filterFaction = signal<string>('all');
  readonly searchQuery = signal('');
  readonly expandedId = signal<string | null>(null);
  readonly lightbox = signal<LightboxState | null>(null);

  readonly heroImage = signal<string | null>(null);
  private readonly imgCache = signal<Record<string, string>>({});
  private readonly imgInflight = new Set<string>();

  readonly filtered = computed<Equipment[]>(() => {
    const t = this.filterType();
    const f = this.filterFaction();
    const q = this.searchQuery().trim().toLowerCase();
    let list = this.items().slice();
    if (t !== 'all') list = list.filter(i => i.type === t);
    if (f !== 'all') list = list.filter(i => i.factionIds.includes(f));
    if (q) {
      list = list.filter(i =>
        i.name.toLowerCase().includes(q) ||
        (i.nameVO ?? '').toLowerCase().includes(q) ||
        i.subCategory.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q),
      );
    }
    return list;
  });

  /** L236/t7 : ce qui a vidé la liste, nommé comme sur Factions ; chaque élément porte sa préposition (« au filtre », jamais « à le filtre »). */
  readonly filtresActifs = computed(() => {
    const parts: string[] = [];
    const q = this.searchQuery().trim();
    const t = this.filterType();
    const f = this.filterFaction();
    if (q) parts.push(`à la recherche «\u202f${q}\u202f»`);
    if (t !== 'all') parts.push(`au filtre ${TYPE_LABEL[t]}`);
    if (f !== 'all') parts.push(`à la faction ${this.factionName(f)}`);
    const dernier = parts.pop();
    return parts.length ? `${parts.join(', ')} et ${dernier}` : dernier ?? 'à ces filtres';
  });

  readonly factionList = computed(() => {
    const ids = new Set<string>();
    for (const i of this.items()) {
      for (const f of i.factionIds) ids.add(f);
    }
    return this.factions().filter(f => ids.has(f.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  });

  /** L115 : « — » tant que la liste d'équipement est en échec. */
  nb(n: number): string { return compteur(n, this.items.failed()); }

  countByType(t: EquipmentType): number {
    return this.items().filter(i => i.type === t).length;
  }

  countByFaction(fid: string): number {
    return this.items().filter(i => i.factionIds.includes(fid)).length;
  }

  typeLabel(t: EquipmentType): string { return TYPE_LABEL[t]; }
  typeSigil(t: EquipmentType): string { return TYPE_SIGIL[t]; }
  typeColor(t: EquipmentType): string { return TYPE_COLOR[t]; }
  /** Teinte du texte du filtre actif et du ⛶ : la couleur du type, éclaircie jusqu'à 4,5:1 (WCAG 1.4.3) ; l'originale reste sur
   *  bordures et sigils. Type inconnu (hors seed) : `null`, comme `typeColor` ne pose rien. */
  typeText(t: EquipmentType): string | null { return TYPE_COLOR[t] ? teinteLisible(TYPE_COLOR[t]) : null; }

  hasImg(id: string): boolean { return !!this.imgCache()[`eq:${id}`]; }

  subCategoryLabel(item: Equipment): string {
    return subCategoryLabel(item.subCategory);
  }

  factionName(fid: string): string {
    return this.factions().find(f => f.id === fid)?.nom ?? fid;
  }

  /** L236/t7 : le bouton disparaît avec l'état vide ; le focus va à la première carte revenue, jamais à body (WCAG 2.4.3). */
  effacerFiltres(): void {
    this.filterType.set('all');
    this.filterFaction.set('all');
    this.searchQuery.set('');
    afterNextRender(() => {
      const page = this.hote.nativeElement;
      focusAuPlusPres(page.querySelector<HTMLElement>('.card-toggle'), page.querySelector<HTMLElement>('.filters'));
    }, { injector: this.injector });
  }

  toggle(id: string): void {
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  openLightbox(item: Equipment, ev?: Event): void {
    const baseUrl = this.imgCache()[`eq:${item.id}`];
    if (!baseUrl) return;
    this.opener = ev?.currentTarget instanceof HTMLElement ? ev.currentTarget : null;
    const subtitle = `${this.subCategoryLabel(item)} — ${TYPE_LABEL[item.type]}`;
    this.lightbox.set({
      title: item.name,
      subtitle,
      description: item.description,
      contextName: 'Codex de l\'Arsenal',
      contextColor: TYPE_COLOR[item.type],
      contextSigil: item.sigil || TYPE_SIGIL[item.type],
      searchQuery: item.nameVO || item.name,
      mainUrl: baseUrl,
      thumbUrls: [baseUrl],
      selectedIdx: 0,
    });
    const baseQuery = item.wikiQuery;
    const variants = [
      `${baseQuery} art`,
      `${baseQuery} concept art`,
      `${item.nameVO || item.name} warhammer 40k`,
      `${baseQuery} miniature`,
    ];
    for (const q of variants) {
      this.service.getWikiImage(q).subscribe({
        next: r => {
          if (!r.imageUrl) return;
          const cur = this.lightbox();
          if (!cur || cur.title !== item.name) return;
          if (cur.thumbUrls.includes(r.imageUrl)) return;
          this.lightbox.set({ ...cur, thumbUrls: [...cur.thumbUrls, r.imageUrl] });
        },
        error: () => {},
      });
    }
  }

  selectThumb(idx: number): void {
    const cur = this.lightbox();
    if (!cur) return;
    const url = cur.thumbUrls[idx];
    if (!url) return;
    this.lightbox.set({ ...cur, mainUrl: url, selectedIdx: idx });
  }

  closeLightbox(): void {
    this.lightbox.set(null);
    const origine = this.opener;
    this.opener = null;
    // Après le rendu : la visionneuse est encore dans le DOM tant qu'il n'a pas eu lieu, et rendre le focus plus tôt
    // le lui ferait reprendre (LightboxDialogDirective garde le focus dans un dialogue encore ouvert).
    afterNextRender(() => { if (origine?.isConnected) origine.focus(); }, { injector: this.injector });
  }

  itemImg(id: string): string {
    const url = this.imgCache()[`eq:${id}`];
    return url ? `url('${url}')` : 'linear-gradient(135deg, #1a0a08 0%, #050403 100%)';
  }

  heroImg(): string {
    const url = this.heroImage();
    return url ? `url('${url}')` : 'linear-gradient(135deg, #2a1c10 0%, #050403 100%)';
  }

  constructor() {
    this.service.getWikiImage('Warhammer 40k armoury weapons forge').subscribe({
      next: r => { if (r.imageUrl) this.heroImage.set(r.imageUrl); },
      error: () => {},
    });

    effect(() => {
      const list = this.items();
      const cache = this.imgCache();
      for (const item of list) {
        const key = `eq:${item.id}`;
        if (cache[key] || this.imgInflight.has(key)) continue;
        this.imgInflight.add(key);
        this.service.getWikiImage(item.wikiQuery).subscribe({
          next: r => {
            if (r.imageUrl) this.imgCache.update(c => ({ ...c, [key]: r.imageUrl! }));
            this.imgInflight.delete(key);
          },
          error: () => { this.imgInflight.delete(key); },
        });
      }
    });

    // L236/t8 (WCAG 2.4.11) : hauteur des filtres (elle change avec la largeur et la taille du texte), lue par la feuille
    // de styles pour arrêter le focus clavier sous eux.
    afterNextRender(() => {
      const page = this.hote.nativeElement;
      const filtres = page.querySelector<HTMLElement>('.filters');
      if (!filtres || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => page.style.setProperty('--filtres-h', `${filtres.offsetHeight}px`));
      ro.observe(filtres);
      this.destroyRef.onDestroy(() => ro.disconnect());
    });
  }
}
