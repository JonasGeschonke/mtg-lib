import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmptyState } from './empty-state/empty-state';
import { ErrorState } from './error-state/error-state';
import { LoadingState } from './loading-state/loading-state';
import { PageHeader } from './page-header/page-header';

describe('shared UI primitives', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  });

  it('renders the empty-state title as an h2 under the page h1', () => {
    const fixture = TestBed.createComponent(EmptyState);
    fixture.componentRef.setInput('title', 'No Decks yet');
    fixture.componentRef.setInput('description', 'Create one to get started.');
    fixture.detectChanges();

    const title = fixture.nativeElement.querySelector('h2');
    expect(title?.textContent?.trim()).toBe('No Decks yet');
    expect(fixture.nativeElement.querySelector('h3')).toBeNull();
  });

  it('renders a standalone empty state as the page h1', () => {
    const fixture = TestBed.createComponent(EmptyState);
    fixture.componentRef.setInput('title', 'Page not found');
    fixture.componentRef.setInput('description', 'This page has moved.');
    fixture.componentRef.setInput('headingLevel', 'h1');
    fixture.detectChanges();

    const title = fixture.nativeElement.querySelector('h1');
    expect(title?.textContent?.trim()).toBe('Page not found');
    expect(fixture.nativeElement.querySelector('h2')).toBeNull();
  });

  it('renders the error-state title at the same h2 level and separates it from the message', () => {
    const fixture = TestBed.createComponent(ErrorState);
    fixture.componentRef.setInput('title', 'Decks could not be loaded');
    fixture.componentRef.setInput('message', 'The server is unavailable.');
    fixture.detectChanges();

    const title = fixture.nativeElement.querySelector('h2');
    expect(title?.textContent?.trim()).toBe('Decks could not be loaded');
    expect(title?.className).toContain('text-base');
    expect(title?.className).toContain('font-semibold');
    expect(fixture.nativeElement.querySelector('h3')).toBeNull();
  });

  it('renders a standalone error state as the page h1', () => {
    const fixture = TestBed.createComponent(ErrorState);
    fixture.componentRef.setInput('title', 'Configuration could not be loaded');
    fixture.componentRef.setInput('message', 'config.json is missing.');
    fixture.componentRef.setInput('headingLevel', 'h1');
    fixture.detectChanges();

    const title = fixture.nativeElement.querySelector('h1');
    expect(title?.textContent?.trim()).toBe('Configuration could not be loaded');
    expect(fixture.nativeElement.querySelector('h2')).toBeNull();
  });

  it('announces the loading label once and treats the spinner as decorative', () => {
    const fixture = TestBed.createComponent(LoadingState);
    fixture.componentRef.setInput('label', 'Loading Decks…');
    fixture.detectChanges();

    const status = fixture.nativeElement.querySelector('[role="status"]');
    const spinner = fixture.nativeElement.querySelector('hlm-spinner');

    expect(status?.textContent?.trim()).toBe('Loading Decks…');
    expect(spinner?.getAttribute('aria-hidden')).toBe('true');
  });

  it('lets long page-header titles break instead of overflowing', () => {
    const fixture = TestBed.createComponent(PageHeader);
    fixture.componentRef.setInput('title', 'A'.repeat(200));
    fixture.detectChanges();

    const title = fixture.nativeElement.querySelector('h1');
    expect(title?.className).toContain('break-words');
    expect(title?.className).toContain('[overflow-wrap:anywhere]');
  });
});
