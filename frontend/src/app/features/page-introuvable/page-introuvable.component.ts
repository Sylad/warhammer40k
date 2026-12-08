import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { toSafeSignal } from '../../shared/safe-signal';

/**
 * L236/t4 (constat C4 de la revue L236) — adresse qu'aucune route ne sert. Avant : `**` renvoyait
 * en silence vers /factions (adresse changée, aucun message). Maintenant l'adresse reste, la page
 * le dit (h1, alerte comme les fiches inconnues, titre du document « Page introuvable — … » posé par
 * `PageTitleStrategy` grâce à `data.introuvable` de la route) et propose l'accueil et les factions.
 */
@Component({
  selector: 'app-page-introuvable',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="introuvable" data-testid="page-introuvable">
      <p class="eyebrow">Erreur 404</p>
      <h1>Page introuvable</h1>
      <div class="alerte" role="alert">
        <p>Aucune page du codex ne répond à l’adresse <span class="adresse">{{ adresse() }}</span>.
          Le lien suivi est peut-être périmé, ou l’adresse mal saisie.</p>
      </div>
      <nav class="sorties" aria-label="Pages pour reprendre">
        <a routerLink="/">Retour à l’accueil</a>
        <a routerLink="/factions">Voir les factions</a>
      </nav>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .introuvable { max-width: 40rem; margin: 24px 0 48px; }
    .eyebrow {
      margin: 0 0 8px; color: var(--gold, #c9a24a); font: 700 0.75rem var(--sans, 'Inter', sans-serif);
      letter-spacing: 0.22em; text-transform: uppercase;
    }
    h1 {
      margin: 0; font: 600 1.6rem var(--serif, 'Cinzel', serif); color: var(--gold-bright, #f0d276);
      overflow-wrap: break-word;
    }
    .alerte {
      margin: 20px 0 24px; padding: 14px 22px;
      background: var(--panel, #0d0a07); border: 1px solid var(--border, #3a2f1c); color: var(--text, #e8dfc8);
    }
    .alerte p { margin: 0; line-height: 1.6; }
    .adresse { color: var(--gold-bright, #f0d276); font-family: ui-monospace, monospace; overflow-wrap: anywhere; }
    .sorties { display: flex; flex-wrap: wrap; gap: 12px 16px; }
    .sorties a {
      display: inline-flex; align-items: center; min-height: 44px; padding: 0 16px;
      border: 1px solid var(--border-strong, #6b5a2e); color: var(--gold-bright, #f0d276);
      font: 600 0.85rem var(--sans, 'Inter', sans-serif); letter-spacing: 0.08em; text-decoration: none;
    }
    .sorties a:hover { border-color: var(--gold, #c9a24a); }
    .sorties a:focus-visible { outline: 2px solid var(--gold-bright, #f0d276); outline-offset: 3px; }
  `],
})
export class PageIntrouvableComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly segments = toSafeSignal(this.route.url.pipe(map(s => s.map(x => x.path).join('/'))), '');
  /** Adresse demandée, telle que le routeur l'a reçue (sans requête ni ancre). */
  readonly adresse = computed(() => '/' + (this.segments() ?? ''));
}
