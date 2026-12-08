import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';
import { ConfigError } from './config-error/config-error';
import { NotFound } from './not-found/not-found';
import { SignIn } from './auth/sign-in/sign-in';
import { ScanLanding } from './scan/scan-landing';

function configure(): Router {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: AuthService, useValue: {} },
    ],
  });

  return TestBed.inject(Router);
}

describe('standalone screens', () => {
  it('gives the not-found page an h1', () => {
    configure();
    const fixture = TestBed.createComponent(NotFound);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent?.trim()).toBe('Page not found');
  });

  it('gives the config-error page an h1', () => {
    configure();
    const fixture = TestBed.createComponent(ConfigError);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent?.trim()).toBe(
      'Configuration could not be loaded',
    );
  });

  it('gives the sign-in page an h1', () => {
    configure();
    const fixture = TestBed.createComponent(SignIn);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent?.trim()).toBe('Sign in');
  });

  it('shows a way back when a scan cannot navigate', async () => {
    const router = configure();
    vi.spyOn(router, 'navigate').mockResolvedValue(false);

    const fixture = TestBed.createComponent(ScanLanding);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Location could not be opened');
    const back = fixture.nativeElement.querySelector('a[href="/dashboard"]');
    expect(back?.textContent).toContain('Back to Dashboard');
  });
});
