import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { Location } from '@angular/common';
import { PAGE_INDISPONIBLE } from '../../core/utils/morceau-absent';

/**
 * L291 — la page visée n'a pas pu se charger à l'arrivée (morceau d'une ancienne version encore
 * absent APRÈS le rechargement de L52, qui n'a lieu qu'une fois par minute). Depuis Angular 22 le
 * routeur remettait alors l'adresse à « / » sans rien afficher. Le gestionnaire d'échec de navigation
 * (`surEchecDeNavigation`) amène ici sans changer l'adresse visée dans la barre (`skipLocationChange`) : la page
 * le dit et propose de recharger (même adresse) ou de repartir de l'accueil.
 *
 * Composant chargé avec l'application (pas de `loadComponent`) : son propre morceau pourrait manquer.
 * L'accueil est un lien ordinaire (`href`), pas `routerLink` : il recharge l'application à jour au lieu
 * de demander un autre morceau de l'ancienne version.
 */
@Component({
  selector: 'app-page-indisponible',
  template: `
    <section class="indisponible" data-testid="page-indisponible">
      <p class="eyebrow">Chargement impossible</p>
      <h1>Page indisponible</h1>
      <div class="alerte" role="alert">
        <p>
          @if (adresse) {
            La page <span class="adresse">{{ adresse }}</span> n’a pas pu se charger.
          } @else {
            Cette page n’a pas pu se charger.
          }
          Une nouvelle version du codex vient sans doute d’être mise en ligne : rechargez la page dans
          un instant. Si elle ne s’affiche toujours pas, vérifiez votre connexion.</p>
      </div>
      <div class="sorties">
        <button type="button" (click)="recharger()">Recharger la page</button>
        <a href="/">Retour à l’accueil</a>
      </div>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .indisponible { max-width: 40rem; margin: 24px 0 48px; }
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
    .sorties a, .sorties button {
      display: inline-flex; align-items: center; min-height: 44px; padding: 0 16px; cursor: pointer;
      background: transparent; border: 1px solid var(--border-strong, #6b5a2e); color: var(--gold-bright, #f0d276);
      font: 600 0.85rem var(--sans, 'Inter', sans-serif); letter-spacing: 0.08em; text-decoration: none;
    }
    .sorties a:hover, .sorties button:hover { border-color: var(--gold, #c9a24a); }
    .sorties a:focus-visible, .sorties button:focus-visible { outline: 2px solid var(--gold-bright, #f0d276); outline-offset: 3px; }
  `],
})
export class PageIndisponibleComponent {
  /** Adresse affichée dans la barre (celle que le visiteur visait), sans requête ni ancre ; vide sur l'adresse interne. */
  readonly adresse = adresseVisee(inject(Location).path());

  recharger(): void {
    globalThis.location.reload();
  }
}

export function adresseVisee(chemin: string): string {
  const adresse = chemin.split(/[?#]/)[0] || '/';
  return adresse === '/' + PAGE_INDISPONIBLE ? '' : adresse;
}
