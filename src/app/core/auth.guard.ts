import { computed, inject } from '@angular/core';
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
  // on attend que la fiche de l'agent soit lue : un compte suspendu n'aperçoit jamais l'application
  const state = computed(() => (!auth.ready() ? 'wait' : !auth.signedIn() ? 'out' : auth.role() === undefined ? 'wait' : 'in'));
  return toObservable(state).pipe(
    filter((st) => st !== 'wait'),
    take(1),
    map((st) => (st === 'in' ? true : router.createUrlTree([auth.blocked() ? '/compte-suspendu' : '/connexion']))),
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

/** Réserve une route à l'administrateur (fiche dans la collection Firestore `admins`). */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.cloud) return router.createUrlTree(['/accueil']);
  return toObservable(auth.role).pipe(
    filter((r) => r !== undefined),
    take(1),
    // la fiche administrateur est lue juste après le rôle : on laisse un court délai de résolution
    map(() => (auth.isAdmin() ? true : router.createUrlTree(['/accueil'], { queryParams: { acces: 'refuse' } }))),
  );
};
