import { Routes } from '@angular/router';
import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { PageIndisponibleComponent } from './features/page-indisponible/page-indisponible.component';
import { PAGE_INDISPONIBLE, attendreLeRechargement } from './core/utils/morceau-absent';

/**
 * L36 — `title` d'une fiche = son type, titre d'attente avant le nom de l'entité (voir
 * PageTitleService) ; les pages fixes tirent leur titre de la table du fil d'Ariane.
 */
export const routes: Routes = [
  {
    path: '',
    component: MainLayoutComponent,
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./features/dashboard/dashboard.component')
          .then(m => m.DashboardComponent)
      },
      {
        path: 'factions',
        loadComponent: () => import('./features/factions/factions.component')
          .then(m => m.FactionsComponent)
      },
      {
        path: 'factions/:id',
        title: 'Faction',
        loadComponent: () => import('./features/faction-detail/faction-detail.component')
          .then(m => m.FactionDetailComponent)
      },
      {
        path: 'units/:id',
        title: 'Unité',
        loadComponent: () => import('./features/unit-detail/unit-detail.component')
          .then(m => m.UnitDetailComponent)
      },
      {
        path: 'factions/:factionId/units/:unitId',
        redirectTo: (info) => `/units/${info.params['unitId']}`,
      },
      {
        path: 'subfactions/:id',
        title: 'Sous-faction',
        loadComponent: () => import('./features/subfaction-detail/subfaction-detail.component')
          .then(m => m.SubFactionDetailComponent)
      },
      {
        path: 'romans',
        loadComponent: () => import('./features/series/series.component')
          .then(m => m.SeriesComponent)
      },
      {
        path: 'videos',
        loadComponent: () => import('./features/videos/videos.component')
          .then(m => m.VideosComponent)
      },
      {
        path: 'gallery',
        loadComponent: () => import('./features/gallery/gallery.component')
          .then(m => m.GalleryComponent)
      },
      {
        path: 'jeux-video',
        title: 'Jeux vidéo',
        loadComponent: () => import('./features/jeux-video/jeux-video.component')
          .then(m => m.JeuxVideoComponent)
      },
      { path: 'galerie', redirectTo: '/gallery', pathMatch: 'full' },
      {
        path: 'lore',
        loadComponent: () => import('./features/lore-hub/lore-hub.component')
          .then(m => m.LoreHubComponent)
      },
      {
        path: 'lore/emperor',
        loadComponent: () => import('./features/lore-emperor/lore-emperor.component')
          .then(m => m.LoreEmperorComponent)
      },
      {
        path: 'lore/primarchs',
        loadComponent: () => import('./features/lore-primarchs/lore-primarchs.component')
          .then(m => m.LorePrimarchsComponent)
      },
      {
        path: 'lore/primarchs/:id',
        title: 'Primarque',
        loadComponent: () => import('./features/primarch-detail/primarch-detail.component')
          .then(m => m.PrimarchDetailComponent)
      },
      {
        path: 'lore/chaos-gods',
        loadComponent: () => import('./features/lore-chaos-gods/lore-chaos-gods.component')
          .then(m => m.LoreChaosGodsComponent)
      },
      {
        path: 'lore/civilians',
        loadComponent: () => import('./features/lore-civilians/lore-civilians.component')
          .then(m => m.LoreCiviliansComponent)
      },
      {
        path: 'lore/concepts',
        loadComponent: () => import('./features/lore-concepts/lore-concepts.component')
          .then(m => m.LoreConceptsComponent)
      },
      {
        path: 'lore/galaxy',
        loadComponent: () => import('./features/lore-galaxy/lore-galaxy.component')
          .then(m => m.LoreGalaxyComponent)
      },
      {
        path: 'lore/equipment',
        loadComponent: () => import('./features/lore-equipment/lore-equipment.component')
          .then(m => m.LoreEquipmentComponent)
      },
      {
        path: 'lore/timeline',
        loadComponent: () => import('./features/lore-timeline/lore-timeline.component')
          .then(m => m.LoreTimelineComponent)
      },
      {
        path: 'lore/ships',
        loadComponent: () => import('./features/lore-ships/lore-ships.component')
          .then(m => m.LoreShipsComponent)
      },
      {
        path: 'lore/ships/:id',
        title: 'Vaisseau',
        loadComponent: () => import('./features/ship-detail/ship-detail.component')
          .then(m => m.ShipDetailComponent)
      },
      {
        path: 'lore/titans',
        loadComponent: () => import('./features/lore-titans/lore-titans.component')
          .then(m => m.LoreTitansComponent)
      },
      {
        path: 'lore/titans/:id',
        title: 'Machine',
        loadComponent: () => import('./features/titan-detail/titan-detail.component')
          .then(m => m.TitanDetailComponent)
      },
      {
        path: 'lore/saints',
        loadComponent: () => import('./features/lore-saints/lore-saints.component')
          .then(m => m.LoreSaintsComponent)
      },
      {
        path: 'lore/saints/:id',
        title: 'Saint',
        loadComponent: () => import('./features/saint-detail/saint-detail.component')
          .then(m => m.SaintDetailComponent)
      },
      {
        path: 'lore/timeline/:id',
        title: 'Événement',
        loadComponent: () => import('./features/timeline-event-detail/timeline-event-detail.component')
          .then(m => m.TimelineEventDetailComponent)
      },
      {
        path: 'lore/equipment/:id',
        title: 'Équipement',
        loadComponent: () => import('./features/equipment-detail/equipment-detail.component')
          .then(m => m.EquipmentDetailComponent)
      },
      {
        path: 'nouveautes',
        loadComponent: () => import('./features/nouveautes/nouveautes.component')
          .then(m => m.NouveautesComponent)
      },
      {
        path: 'plan',
        loadComponent: () => import('./features/plan/plan.component')
          .then(m => m.PlanComponent)
      },
      {
        path: 'about',
        loadComponent: () => import('./features/about/about.component')
          .then(m => m.AboutComponent)
      },
      // L291 : la page visée n'a pas pu se charger à l'arrivée (morceau absent après le rechargement
      // de L52). Atteinte par `surEchecDeNavigation`, adresse visée gardée dans la barre. Chargée avec
      // l'application : son morceau ne peut pas manquer.
      {
        path: PAGE_INDISPONIBLE,
        title: 'Page indisponible',
        component: PageIndisponibleComponent,
        // L291 r1 : rien n'est affiché tant que le rechargement se décide (pas d'alerte vue puis remplacée).
        canActivate: [attendreLeRechargement],
      },
      // L236/t4 : une adresse inconnue garde son adresse et dit « Page introuvable » (plus de repli
      // silencieux vers /factions). `introuvable` : titre du document posé par PageTitleStrategy.
      {
        path: '**',
        title: 'Page',
        data: { introuvable: true },
        loadComponent: () => import('./features/page-introuvable/page-introuvable.component')
          .then(m => m.PageIntrouvableComponent)
      },
    ],
  },
];
