import { Routes } from '@angular/router';

export const QOS_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'suivi' },
  { path: 'suivi', title: 'Suivi des interférences — ARTP', loadComponent: () => import('./pages/qos-suivi').then((m) => m.QosSuivi) },
  { path: 'statistiques', title: 'Statistiques des interférences — ARTP', loadComponent: () => import('./pages/qos-stats').then((m) => m.QosStats) },
  { path: 'couverture', title: 'Carte de Couverture — ARTP', loadComponent: () => import('./pages/qos-carte').then((m) => m.QosCarte) },
  { path: 'qualite', title: 'Qualité de service — ARTP', loadComponent: () => import('./pages/qos-internet').then((m) => m.QosInternet) },
  { path: 'mesures', title: 'Mesures terrain — ARTP', loadComponent: () => import('./pages/qos-mesures').then((m) => m.QosMesures) },
  { path: 'localites', title: 'Localités visitées — ARTP', loadComponent: () => import('./pages/qos-localites').then((m) => m.QosLocalites) },
];
