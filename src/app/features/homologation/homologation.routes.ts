import { Routes } from '@angular/router';

export const HOMOL_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tableau-de-bord' },
  { path: 'tableau-de-bord', title: 'Tableau de bord Homologation · ARTP', loadComponent: () => import('./pages/homol-dashboard').then((m) => m.HomolDashboardPage) },
  { path: 'import', title: 'Import des dossiers · ARTP', loadComponent: () => import('./pages/homol-import').then((m) => m.HomolImportPage) },
  { path: 'dossiers', title: 'Dossiers d’homologation · ARTP', loadComponent: () => import('./pages/homol-dossiers').then((m) => m.HomolDossiersPage) },
  { path: 'dossiers/:id', title: 'Fiche de synthèse · ARTP', loadComponent: () => import('./pages/homol-detail').then((m) => m.HomolDetailPage) },
  { path: 'registre', title: 'Registre des équipements homologués · ARTP', loadComponent: () => import('./pages/homol-registry').then((m) => m.HomolRegistryPage) },
  { path: 'parametres', title: 'Paramètres Homologation · ARTP', loadComponent: () => import('./pages/homol-settings').then((m) => m.HomolSettingsPage) },
];
