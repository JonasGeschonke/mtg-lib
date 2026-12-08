import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { NavLinks } from './nav-links';

function createNavLinks() {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: AuthService, useValue: { isAdministrator: () => false } },
    ],
  });

  return TestBed.createComponent(NavLinks);
}

describe('NavLinks', () => {
  it('shows labels inline when expanded', () => {
    const fixture = createNavLinks();
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a') as HTMLAnchorElement;
    const label = link.querySelector('span') as HTMLSpanElement;

    expect(label.textContent?.trim()).toBe('Dashboard');
    expect(label.className).not.toContain('sr-only');
    expect(link.getAttribute('title')).toBeNull();
    expect(link.className).not.toContain('justify-center');
  });

  it('collapses to an icon rail while keeping a tooltip and accessible name', () => {
    const fixture = createNavLinks();
    fixture.componentRef.setInput('collapsed', true);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a') as HTMLAnchorElement;
    const label = link.querySelector('span') as HTMLSpanElement;

    expect(label.textContent?.trim()).toBe('Dashboard');
    expect(label.className).toContain('sr-only');
    expect(link.getAttribute('title')).toBe('Dashboard');
    expect(link.className).toContain('justify-center');
  });
});
