import { Routes } from '@angular/router';

export const QOS_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'suivi' },
  { path: 'suivi', title: 'Suivi QoS/QoE — ARTP', loadComponent: () => import('./pages/qos-suivi').then((m) => m.QosSuivi) },
  { path: 'statistiques', title: 'Statistiques QoS/QoE — ARTP', loadComponent: () => import('./pages/qos-stats').then((m) => m.QosStats) },
];
