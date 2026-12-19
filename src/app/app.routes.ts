import { Routes } from '@angular/router';
import { adminGuard, authGuard, roleGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'connexion',
    title: 'Connexion · ARTP',
    loadComponent: () => import('./core/login').then((m) => m.LoginPage),
  },
  {
    path: 'compte-suspendu',
    title: 'Compte suspendu · ARTP',
    loadComponent: () => import('./core/suspended').then((m) => m.SuspendedPage),
  },
  {
    path: 'inscription',
    title: 'Créer un compte · ARTP',
    data: { signup: true },
    loadComponent: () => import('./core/login').then((m) => m.LoginPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./core/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'accueil' },
      {
        path: 'accueil',
        title: 'Accueil · ARTP',
        loadComponent: () => import('./core/home').then((m) => m.HomePage),
      },
      {
        path: 'administration',
        title: 'Gestion des accès · ARTP',
        canActivate: [adminGuard],
        loadComponent: () => import('./core/admin').then((m) => m.AdminPage),
      },
      {
        path: 'homologation',
        canActivate: [roleGuard('homologation')],
        loadChildren: () => import('./features/homologation/homologation.routes').then((m) => m.HOMOL_ROUTES),
      },
      {
        path: 'interferences',
        canActivate: [roleGuard('interf')],
        loadChildren: () => import('./features/interferences/interf.routes').then((m) => m.INTERF_ROUTES),
      },
      {
        path: 'qos',
        canActivate: [roleGuard('qos')],
        loadChildren: () => import('./features/qos/qos.routes').then((m) => m.QOS_ROUTES),
      },
      {
        path: 'rpi',
        canActivate: [roleGuard('rpi')],
        loadChildren: () => import('./features/rpi/rpi.routes').then((m) => m.RPI_ROUTES),
      },
      {
        path: 'fh',
        canActivate: [roleGuard('fh')],
        loadChildren: () => import('./features/fh/fh.routes').then((m) => m.FH_ROUTES),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
