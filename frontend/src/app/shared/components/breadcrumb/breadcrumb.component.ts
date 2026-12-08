import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map, startWith } from 'rxjs/operators';
import { Crumb, crumbsFor, pagePaths } from './breadcrumb.utils';
import { PageTitleService } from '../../../core/services/page-title.service';
import { toSafeSignal } from '../../safe-signal';

@Component({
  selector: 'app-breadcrumb',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (crumbs().length > 1) {
      <nav class="bc" aria-label="Fil d'Ariane">
        <ol class="bc-list">
          @for (c of crumbs(); track $index; let last = $last) {
            <li class="bc-item">
              @if (last) {
                <span class="bc-current" aria-current="page">{{ c.label }}</span>
              } @else if (c.link) {
                <a class="bc-link" [routerLink]="c.link">{{ c.label }}</a>
              } @else {
                <!-- Préfixe sans page (/units, /subfactions) : texte neutre, ni lien ni « courant ». -->
                <span class="bc-text">{{ c.label }}</span>
              }
              @if (!last) {
                <span class="bc-sep" aria-hidden="true">›</span>
              }
            </li>
          }
        </ol>
      </nav>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .bc {
      /* L236/t6 : 10 px avant ; les liens prennent 24 px de haut (15 px de texte) — la barre garde sa hauteur */
      padding: 5.5px 34px;
      font-size: 0.75rem;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      font-weight: 700;
      color: var(--muted);
      background: rgba(8, 7, 6, 0.55);
      border-bottom: 1px solid var(--border);
    }
    .bc-list {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .bc-item { display: flex; align-items: center; gap: 8px; }
    /* L39 : --gold-soft donnait 3,7:1 sur ce fond ; --gold dépasse 4,5:1. */
    /* Revue UX L39 (WCAG 1.4.1) : un lien se reconnaît sans la couleur — souligné au repos ;
       survol / focus : trait épaissi et texte clair, jamais l'aspect de l'élément courant. */
    .bc-link {
      /* L236/t6 (C6) : cible d'au moins 24 px de haut (15 px avant) */
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      color: var(--gold);
      text-decoration: underline 1px;
      text-underline-offset: 3px;
      transition: color 0.15s;
    }
    .bc-link:hover, .bc-link:focus-visible { color: var(--text); text-decoration-thickness: 2px; }
    .bc-sep { color: var(--gold-soft); opacity: 0.65; font-weight: 400; }
    .bc-text { color: var(--muted); }
    .bc-current { color: var(--gold-bright); }
  `],
})
export class BreadcrumbComponent {
  private readonly router = inject(Router);
  private readonly pages = inject(PageTitleService);

  private readonly url = toSafeSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(e => (e as NavigationEnd).urlAfterRedirects),
      startWith(this.router.url),
    ), this.router.url);

  /** Chemins des pages (enfants de la mise en page, redirections exclues). */
  private readonly isPage = pagePaths(
    this.router.config
      .flatMap(r => (r.path === '' && r.children ? r.children : [r]))
      .filter(r => r.path !== undefined && r.path !== '**' && !r.redirectTo)
      .map(r => r.path!),
  );

  /** L36 : le dernier élément porte le nom de la page (titre du document) dès qu'il est connu. */
  readonly crumbs = computed<Crumb[]>(() => {
    const list = crumbsFor(this.url() ?? '/', this.isPage);
    const name = this.pages.entityName();
    if (name && list.length > 1) list[list.length - 1] = { ...list[list.length - 1], label: name };
    return list;
  });
}
