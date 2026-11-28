import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AppConfigService } from '../runtime-config/app-config.service';
import { AuthService } from './auth.service';

/** Sends signed-out Users to sign-in and preserves where they were going. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const config = inject(AppConfigService);
  const router = inject(Router);

  if (!config.isReady()) {
    return router.parseUrl('/config-error');
  }

  const auth = inject(AuthService);
  await auth.ready();

  if (auth.isSignedIn()) {
    return true;
  }

  return router.createUrlTree(['/sign-in'], {
    queryParams: state.url === '/' ? {} : { redirectTo: state.url },
  });
};

/** Keeps signed-in Users away from the sign-in screen. */
export const guestGuard: CanActivateFn = async () => {
  const config = inject(AppConfigService);
  const router = inject(Router);

  if (!config.isReady()) {
    return router.parseUrl('/config-error');
  }

  const auth = inject(AuthService);
  await auth.ready();

  return auth.isSignedIn() ? router.parseUrl('/dashboard') : true;
};

/** Allows only an Administrator into account administration. */
export const administratorGuard: CanActivateFn = async (_route, state) => {
  const config = inject(AppConfigService);
  const router = inject(Router);

  if (!config.isReady()) {
    return router.parseUrl('/config-error');
  }

  const auth = inject(AuthService);
  await auth.ready();

  if (!auth.isSignedIn()) {
    return router.createUrlTree(['/sign-in'], {
      queryParams: state.url === '/' ? {} : { redirectTo: state.url },
    });
  }

  return auth.isAdministrator() ? true : router.parseUrl('/dashboard');
};
