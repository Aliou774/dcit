import { Routes } from '@angular/router';
import { roleGuard } from '../../core/auth.guard';
import { IfTabs } from './pages/if-tabs';

export const INTERF_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tableau-de-bord' },
  { path: 'tableau-de-bord', title: 'Interférences · ARTP', loadComponent: () => import('./pages/if-dashboard').then((m) => m.IfDashboard) },
  {
    path: '', component: IfTabs,
    data: { tabs: [
      { path: 'plainte', label: 'Plainte', perm: 'interfWrite', icon: 'M5 4h14v12H9l-4 4zM9 9h6M9 12h4' },
      { path: 'nouveau', label: 'Nouveau PV', perm: 'interfWrite', icon: 'M12 5v14M5 12h14' },
    ] },
    children: [
      { path: 'plainte', canActivate: [roleGuard('interfWrite')], title: 'Plaintes · ARTP', loadComponent: () => import('./pages/if-plainte').then((m) => m.IfPlainte) },
      { path: 'nouveau', canActivate: [roleGuard('interfWrite')], title: 'Nouveau PV · ARTP', loadComponent: () => import('./pages/if-nouveau').then((m) => m.IfNouveau) },
    ],
  },
  {
    path: '', component: IfTabs,
    data: { tabs: [
      { path: 'statistiques', label: 'Statistiques', icon: 'M5 20V10M12 20V4M19 20v-7' },
      { path: 'previsions', label: 'Prévisions IA', perm: 'interfWrite', icon: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
      { path: 'modele-ia', label: 'Mémoire IA', perm: 'interfWrite', icon: 'M12 3a4 4 0 00-4 4v1a3 3 0 00-2 5 3 3 0 002 4 4 4 0 008 0 3 3 0 002-4 3 3 0 00-2-5V7a4 4 0 00-4-4zM12 3v18' },
    ] },
    children: [
      { path: 'statistiques', title: 'Statistiques interférences · ARTP', loadComponent: () => import('./pages/if-stats').then((m) => m.IfStats) },
      { path: 'modele-ia', canActivate: [roleGuard('interfWrite')], title: 'Mémoire IA · ARTP', loadComponent: () => import('./pages/if-modele').then((m) => m.IfModele) },
      { path: 'previsions', canActivate: [roleGuard('interfWrite')], title: 'Prévisions IA · ARTP', loadComponent: () => import('./pages/if-previsions').then((m) => m.IfPrevisions) },
    ],
  },
  { path: 'registre', title: 'Registre des PV · ARTP', loadComponent: () => import('./pages/if-registre').then((m) => m.IfRegistre) },
  { path: 'carte', title: 'Carte des démantèlements · ARTP', loadComponent: () => import('./pages/if-carte').then((m) => m.IfCarte) },
  { path: 'spectre', canActivate: [roleGuard('interfWrite')], title: 'Analyse du spectre et Interférences · ARTP', loadComponent: () => import('./pages/if-analyse').then((m) => m.IfAnalyse) },
];
