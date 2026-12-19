import { Routes } from '@angular/router';

export const RPI_ROUTES: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'vsat' },
  { path: 'vsat', title: 'RPI — VSAT — ARTP', data: { type: 'VSAT' }, loadComponent: () => import('./pages/rpi-type').then((m) => m.RpiType) },
  { path: 'blr', title: 'RPI — BLR — ARTP', data: { type: 'BLR' }, loadComponent: () => import('./pages/rpi-type').then((m) => m.RpiType) },
  { path: 'pmr', title: 'RPI — PMR — ARTP', data: { type: 'PMR' }, loadComponent: () => import('./pages/rpi-type').then((m) => m.RpiType) },
  { path: 'statistiques', title: 'Statistiques RPI — ARTP', loadComponent: () => import('./pages/rpi-stats').then((m) => m.RpiStats) },
];
