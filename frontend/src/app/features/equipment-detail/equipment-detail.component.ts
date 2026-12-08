import { Component, computed, effect, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { WarhammerService } from '../../core/services/warhammer.service';
import { namedPage, PageTitleService } from '../../core/services/page-title.service';
import type { Equipment, EquipmentType, Faction } from '../../core/models/models';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { toSafeSignal } from '../../shared/safe-signal';
import { subCategoryLabel } from '../../shared/sub-category-label';
import { SectionAnchorDirective } from '../../shared/section-anchor.directive';
import { longestWord } from '../../shared/longest-word';

const TYPE_LABEL: Record<EquipmentType, string> = {
  ranged: 'Arme à distance',
  melee: 'Arme de mêlée',
  armor: 'Armure',
  relic: 'Relique',
};

@Component({
  selector: 'app-equipment-detail',
  standalone: true,
  imports: [SectionAnchorDirective, LoadErrorComponent, RouterLink],
  template: `
    @if (equipment(); as e) {
      <a class="back-btn" routerLink="/lore/equipment">← RETOUR À L'ARSENAL</a>

      <section class="hero" [style.--hero-img]="heroImg()">
        <div class="hero-overlay hero-overlay-releve"></div>
        <div class="hero-text">
          <div class="hero-eyebrow">
            <span class="hero-class">{{ typeLabel(e.type) }} · {{ souscategorie(e.subCategory) }}</span>
            @if (e.sigil) { <span class="hero-size">{{ e.sigil }}</span> }
          </div>
          <h1 [style.--longest-word]="longestWord(e.name)">{{ e.name }}</h1>
          @if (e.nameVO) { <p class="hero-epithet">{{ e.nameVO }}</p> }
          <p class="hero-faction">{{ factionsLabel(e) }}</p>
        </div>
      </section>

      <nav class="anchor-nav">
        <a sectionAnchor="description">Description</a>
        @if (e.loreLong) { <a sectionAnchor="histoire">Histoire</a> }
        @if (e.specs) { <a sectionAnchor="specs">Spécifications</a> }
        @if (e.notable?.length) { <a sectionAnchor="notable">Porteurs notables</a> }
        @if (e.citation) { <a sectionAnchor="citation">Citation</a> }
      </nav>

      <section class="layout">
        <div class="main">
          <article class="panel" id="description">
            <h2>Description</h2>
            <p class="lead">{{ e.description }}</p>
          </article>

          @if (e.loreLong) {
            <article class="panel" id="histoire">
              <h2>Histoire & Lore</h2>
              <p class="bible-text">{{ e.loreLong }}</p>
            </article>
          }

          @if (e.specs) {
            <article class="panel" id="specs">
              <h2>Spécifications</h2>
              <p class="bible-text">{{ e.specs }}</p>
            </article>
          }

          @if (e.notable?.length) {
            <article class="panel" id="notable">
              <h2>Porteurs / Variantes Notables</h2>
              <ul class="specs-list">
                @for (n of e.notable; track n) { <li>{{ n }}</li> }
              </ul>
            </article>
          }

          @if (e.citation) {
            <article class="panel" id="citation">
              <h2>Citation</h2>
              <blockquote class="lead">« {{ e.citation }} »</blockquote>
            </article>
          }
        </div>

        <aside class="sidebar">
          <section class="sp">
            <h3>Données</h3>
            <div class="info-row"><strong>Type</strong><span>{{ typeLabel(e.type) }}</span></div>
            <div class="info-row"><strong>Sous-catégorie</strong><span>{{ souscategorie(e.subCategory) }}</span></div>
            @if (e.nameVO) { <div class="info-row"><strong>Nom VO</strong><span>{{ e.nameVO }}</span></div> }
          </section>

          @if (e.factionIds.length) {
            <section class="sp">
              <h3>Factions liées</h3>
              @for (fid of e.factionIds; track fid) {
                <a class="row-link" [routerLink]="['/factions', fid]">
                  <span class="rl-label">{{ factionName(fid) }}</span>
                  <span class="rl-arrow">›</span>
                </a>
              }
            </section>
          }

          <a class="cta" routerLink="/lore/equipment">VOIR TOUT L'ARSENAL</a>
        </aside>
      </section>
    } @else if (equipment.failed()) {
      <app-load-error [notFound]="equipment.notFound()" [heading]="equipment.notFound() ? 'Équipement introuvable' : 'Équipement indisponible'" backLink="/lore/equipment" backLabel="Tout l’équipement" (retry)="equipment.retry()" />
    } @else {
      <div class="loading"><p>Chargement de l'équipement...</p></div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['../ship-detail/ship-detail.component.scss'],
})
export class EquipmentDetailComponent {
  /** L236/t3 : `--longest-word` du h1, borné par `fit-title` (ship-detail / lore-ships .scss) à 320 px. */
  readonly longestWord = longestWord;
  private readonly service = inject(WarhammerService);
  private readonly pages = inject(PageTitleService);
  private readonly route = inject(ActivatedRoute);

  readonly heroImage = signal<string | null>(null);

  readonly equipment = toSafeSignal(
    this.route.paramMap, p => this.service.getEquipmentItem(p.get('id')!).pipe(namedPage(this.pages, x => x.name)), undefined);

  private readonly factions = toSafeSignal(this.service.factions$, [] as Faction[]);
  private readonly noms = computed(() => new Map(this.factions().map(f => [f.id, f.nom])));

  constructor() {
    effect(() => {
      const e = this.equipment();
      if (!e) return;
      this.heroImage.set(null);
      if (e.wikiQuery) {
        this.service.getWikiImage(e.wikiQuery).subscribe(r => {
          if (r.imageUrl) this.heroImage.set(r.imageUrl);
        });
      }
    });
  }

  heroImg(): string {
    const url = this.heroImage();
    return url ? `url('${url}')` : 'none';
  }

  typeLabel(t: EquipmentType): string { return TYPE_LABEL[t]; }
  readonly souscategorie = subCategoryLabel;

  factionsLabel(e: Equipment): string {
    return (e.factionIds ?? []).map(id => this.factionName(id)).join(' · ');
  }

  /** Nom de la faction ; l'identifiant du seed tant que la liste n'est pas là ou si la faction est inconnue. */
  factionName(id: string): string { return this.noms().get(id) ?? id; }
}
