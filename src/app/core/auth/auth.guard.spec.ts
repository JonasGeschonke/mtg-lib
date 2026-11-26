import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { UrlTree, provideRouter } from '@angular/router';
import { Router } from '@angular/router';
import { AppConfigService } from '../runtime-config/app-config.service';
import { AuthService } from './auth.service';
import { authGuard, guestGuard } from './auth.guard';

const route = {} as ActivatedRouteSnapshot;

function state(url: string): RouterStateSnapshot {
  return { url } as RouterStateSnapshot;
}

function configure(configReady: boolean, signedIn: boolean): Router {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AppConfigService, useValue: { isReady: () => configReady } },
      {
        provide: AuthService,
        useValue: {
          ready: () => Promise.resolve(),
          isSignedIn: () => signedIn,
        },
      },
    ],
  });

  return TestBed.inject(Router);
}

describe('authGuard', () => {
  it('allows a signed-in User through', async () => {
    configure(true, true);

    const result = await TestBed.runInInjectionContext(() =>
      authGuard(route, state('/collection')),
    );

    expect(result).toBe(true);
  });

  it('redirects a signed-out User to sign-in with the attempted URL', async () => {
    const router = configure(true, false);

    const result = await TestBed.runInInjectionContext(() =>
      authGuard(route, state('/collection')),
    );

    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/sign-in?redirectTo=%2Fcollection');
  });

  it('does not add a redirect for the root URL', async () => {
    const router = configure(true, false);

    const result = await TestBed.runInInjectionContext(() => authGuard(route, state('/')));

    expect(router.serializeUrl(result as UrlTree)).toBe('/sign-in');
  });

  it('sends the User to the configuration error page before auth when config failed', async () => {
    const router = configure(false, false);

    const result = await TestBed.runInInjectionContext(() => authGuard(route, state('/dashboard')));

    expect(router.serializeUrl(result as UrlTree)).toBe('/config-error');
  });
});

describe('guestGuard', () => {
  it('allows a signed-out User to see sign-in', async () => {
    configure(true, false);

    await expect(
      TestBed.runInInjectionContext(() => guestGuard(route, state('/sign-in'))),
    ).resolves.toBe(true);
  });

  it('sends a signed-in User to the Dashboard', async () => {
    const router = configure(true, true);

    const result = await TestBed.runInInjectionContext(() => guestGuard(route, state('/sign-in')));

    expect(router.serializeUrl(result as UrlTree)).toBe('/dashboard');
  });
});
