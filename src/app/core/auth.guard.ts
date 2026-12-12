import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, map, take } from 'rxjs';
import { AuthService } from './auth.service';
import { Feature } from './roles';

/** Laisse passer les utilisateurs connectés ; en mode local (sans Firebase) tout le monde passe. */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.cloud) return true;
  return toObservable(auth.ready).pipe(
    filter((ready) => ready),
    take(1),
    map(() => (auth.signedIn() ? true : router.createUrlTree(['/connexion']))),
  );
};

/** Réserve une route aux fonctions autorisées (voir roles.ts) ; les autres sont renvoyées à l'accueil. */
export const roleGuard = (feature: Feature): CanActivateFn => () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.cloud) return true;
  return toObservable(auth.role).pipe(
    filter((r) => r !== undefined),
    take(1),
    map(() => (auth.can(feature) ? true : router.createUrlTree(['/accueil'], { queryParams: { acces: 'refuse' } }))),
  );
};
