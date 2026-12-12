import { Routes } from '@angular/router';

export const FH_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tableau-de-bord' },
  // Surveillance et détection d'anomalies (cahier des charges)
  { path: 'tableau-de-bord', title: 'Tableau de bord FH · ARTP', loadComponent: () => import('./poc/pages/poc-dashboard').then((m) => m.PocDashboardPage) },
  { path: 'import', title: 'Import des données FH · ARTP', loadComponent: () => import('./poc/pages/poc-import').then((m) => m.PocImportPage) },
  { path: 'saisie', title: 'Saisie directe FH · ARTP', loadComponent: () => import('./saisie/fh-saisie.page').then((m) => m.FhSaisiePage) },
  { path: 'doublons', title: 'Doublons FH · ARTP', loadComponent: () => import('./poc/pages/poc-duplicates').then((m) => m.PocDuplicatesPage) },
  { path: 'geographie', title: 'Contrôle géographique FH · ARTP', loadComponent: () => import('./poc/pages/poc-geo').then((m) => m.PocGeoPage) },
  { path: 'commentaires', title: 'Commentaires IA · ARTP', loadComponent: () => import('./poc/pages/poc-comments').then((m) => m.PocCommentsPage) },
  { path: 'scores', title: 'Scores de conformité · ARTP', loadComponent: () => import('./poc/pages/poc-scores').then((m) => m.PocScoresPage) },
  { path: 'rapport', title: 'Rapport FH · ARTP', loadComponent: () => import('./poc/pages/poc-report').then((m) => m.PocReportPage) },
  { path: 'parametres', title: 'Paramètres FH · ARTP', loadComponent: () => import('./poc/pages/poc-settings').then((m) => m.PocSettingsPage) },
  // Conformité base opérateur / mesures terrain
  { path: 'analyse', title: 'Nouvelle analyse FH · ARTP', loadComponent: () => import('./pages/fh-analyse').then((m) => m.FhAnalysePage) },
  { path: 'resultats', title: 'Résultats FH · ARTP', loadComponent: () => import('./pages/fh-results').then((m) => m.FhResultsPage) },
  { path: 'historique', title: 'Historique FH · ARTP', loadComponent: () => import('./pages/fh-history').then((m) => m.FhHistoryPage) },
];
