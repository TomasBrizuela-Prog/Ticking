import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Permission } from './auth.models';
import { AuthService } from './auth.service';

/** The admin's home is their panel: the shop's home page sends them there. */
export const adminHomeGuard: CanActivateFn = () =>
  inject(AuthService).has('report:read:all') ? inject(Router).createUrlTree(['/admin']) : true;

/**
 * Lets signed-in users through, optionally requiring a permission. Anonymous visitors go to
 * the login screen and come back afterwards; the rest see the 403 page. The session is
 * restored before the first navigation, so no waiting is needed here.
 */
export function permissionGuard(permission?: Permission): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    if (!auth.isAuthenticated()) {
      return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
    }
    return !permission || auth.has(permission) ? true : router.createUrlTree(['/403']);
  };
}
