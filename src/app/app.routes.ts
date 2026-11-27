import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'connexion',
    title: 'Connexion · ARTP',
    loadComponent: () => import('./core/login').then((m) => m.LoginPage),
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
        path: 'homologation',
        loadChildren: () => import('./features/homologation/homologation.routes').then((m) => m.HOMOL_ROUTES),
      },
      {
        path: 'interferences',
        loadChildren: () => import('./features/interferences/interf.routes').then((m) => m.INTERF_ROUTES),
      },
      {
        path: 'fh',
        loadChildren: () => import('./features/fh/fh.routes').then((m) => m.FH_ROUTES),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
