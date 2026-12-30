import { Component, effect, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { WarhammerService } from '../../core/services/warhammer.service';
import { namedPage, PageTitleService } from '../../core/services/page-title.service';
import type { TimelineEvent, TimelineEra } from '../../core/models/models';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { toSafeSignal } from '../../shared/safe-signal';
import { tagLabel } from '../../core/utils/timeline-tags';
import { longestWord } from '../../shared/longest-word';

const ERA_LABEL: Record<TimelineEra, string> = {
  'pre-imperium': 'Pré-Imperium',
  'horus-heresy': "Hérésie d'Horus",
  'time-of-rebirth': 'Temps de la Renaissance',
  'm32-m40': 'Long Crépuscule',
  'm41': '41ᵉ Millénaire',
  'm42': 'Cicatrix & Indomitus',
};

@Component({
  selector: 'app-timeline-event-detail',
  standalone: true,
  imports: [LoadErrorComponent, RouterLink],
  template: `
    @if (event(); as e) {
      <a class="back-btn" routerLink="/lore/timeline">← RETOUR À LA CHRONOLOGIE</a>

      <section class="hero" [style.--hero-img]="heroImg()">
        <div class="hero-overlay hero-overlay-chronologie"></div>
        <div class="hero-text">
          <div class="hero-eyebrow">
            <span class="hero-era">{{ eraLabel(e.era) }}</span>
            <span class="hero-date">{{ e.date }}</span>
          </div>
          <h1 [style.--longest-word]="longestWord(e.title)">{{ e.title }}</h1>
          <p class="hero-short">{{ e.shortDescription }}</p>
        </div>
      </section>

      <section class="layout">
        <div class="main">
          <article class="panel">
            <h2>Récit Complet</h2>
            <p class="bible-text">{{ e.longDescription }}</p>
          </article>

          @if (e.tags.length) {
            <article class="panel">
              <h2>Tags</h2>
              <ul class="tags" aria-label="Tags">
                @for (t of e.tags; track t) {
                  <li><span class="tag">{{ tagLabel(t) }}</span></li>
                }
              </ul>
            </article>
          }

          @if (e.sources.length) {
            <article class="panel">
              <h2>Sources</h2>
              <ul class="sources-list">
                @for (src of e.sources; track src) {
                  <li><a [href]="src" target="_blank" rel="noopener">{{ shortenSource(src) }} →</a></li>
                }
              </ul>
            </article>
          }
        </div>

        <aside class="sidebar">
          <section class="sp">
            <h3>Données</h3>
            <div class="info-row"><strong>Ère</strong><span>{{ eraLabel(e.era) }}</span></div>
            <div class="info-row"><strong>Date</strong><span>{{ e.date }}</span></div>
          </section>

          <a class="cta" routerLink="/lore/timeline">RETOUR À LA CHRONOLOGIE</a>
        </aside>
      </section>
    } @else if (event.failed()) {
      <app-load-error [notFound]="event.notFound()" [heading]="event.notFound() ? 'Événement introuvable' : 'Événement indisponible'" backLink="/lore/timeline" backLabel="Toute la chronologie" (retry)="event.retry()" />
    } @else {
      <div class="loading"><p>Chargement de l'événement...</p></div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['../ship-detail/ship-detail.component.scss'],
})
export class TimelineEventDetailComponent {
  /** L236/t3 : `--longest-word` du h1, borné par `fit-title` (ship-detail / lore-ships .scss) à 320 px. */
  readonly longestWord = longestWord;
  private readonly service = inject(WarhammerService);
  private readonly pages = inject(PageTitleService);
  private readonly route = inject(ActivatedRoute);

  readonly heroImage = signal<string | null>(null);

  readonly event = toSafeSignal(
    this.route.paramMap, p => this.service.getTimelineEvent(p.get('id')!).pipe(namedPage(this.pages, x => x.title)), undefined);

  constructor() {
    effect(() => {
      const e = this.event();
      if (!e) return;
      this.heroImage.set(null);
      if (e.image) {
        this.service.getWikiImage(e.image).subscribe(r => {
          if (r.imageUrl) this.heroImage.set(r.imageUrl);
        });
      }
    });
  }

  heroImg(): string {
    const url = this.heroImage();
    return url ? `url('${url}')` : 'none';
  }

  tagLabel(tag: string): string { return tagLabel(tag); }

  eraLabel(era: TimelineEra): string { return ERA_LABEL[era]; }

  shortenSource(url: string): string {
    try {
      const u = new URL(url);
      return u.hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }
}
