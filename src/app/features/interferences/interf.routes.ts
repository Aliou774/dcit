import { Routes } from '@angular/router';

export const INTERF_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tableau-de-bord' },
  { path: 'tableau-de-bord', title: 'Interférences · ARTP', loadComponent: () => import('./pages/if-dashboard').then((m) => m.IfDashboard) },
  { path: 'nouveau', title: 'Nouveau PV · ARTP', loadComponent: () => import('./pages/if-nouveau').then((m) => m.IfNouveau) },
  { path: 'registre', title: 'Registre des PV · ARTP', loadComponent: () => import('./pages/if-registre').then((m) => m.IfRegistre) },
  { path: 'carte', title: 'Carte des démantèlements · ARTP', loadComponent: () => import('./pages/if-carte').then((m) => m.IfCarte) },
  { path: 'statistiques', title: 'Statistiques interférences · ARTP', loadComponent: () => import('./pages/if-stats').then((m) => m.IfStats) },
  { path: 'previsions', title: 'Prévisions IA · ARTP', loadComponent: () => import('./pages/if-previsions').then((m) => m.IfPrevisions) },
  { path: 'spectre', title: 'Analyse du spectre · ARTP', loadComponent: () => import('./pages/if-spectre').then((m) => m.IfSpectre) },
];
