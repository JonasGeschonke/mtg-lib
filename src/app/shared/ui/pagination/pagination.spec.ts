import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Pagination } from './pagination';

function render(page: number, totalPages: number) {
  const fixture = TestBed.createComponent(Pagination);
  fixture.componentRef.setInput('page', page);
  fixture.componentRef.setInput('totalPages', totalPages);
  fixture.detectChanges();

  const buttons = fixture.nativeElement.querySelectorAll('button');
  return {
    fixture,
    previous: buttons[0] as HTMLButtonElement,
    next: buttons[1] as HTMLButtonElement,
  };
}

function text(fixture: { nativeElement: HTMLElement }): string {
  return (fixture.nativeElement.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('Pagination', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  });

  it('disables Previous on the first page', () => {
    const { previous, next } = render(1, 3);

    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);
  });

  it('enables both controls on a middle page', () => {
    const { previous, next } = render(2, 3);

    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(false);
  });

  it('disables Next on the last page', () => {
    const { previous, next } = render(3, 3);

    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(true);
  });

  it('disables both controls while disabled', () => {
    const { fixture, previous, next } = render(2, 3);
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();

    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(true);
  });

  it('renders the page indicator and emits paging requests', () => {
    const { fixture, previous, next } = render(2, 3);
    expect(text(fixture)).toContain('Page 2 of 3');

    const events: string[] = [];
    fixture.componentInstance.previous.subscribe(() => events.push('previous'));
    fixture.componentInstance.next.subscribe(() => events.push('next'));

    previous.click();
    next.click();

    expect(events).toEqual(['previous', 'next']);
  });

  it('supports custom labels without the chevron icons', () => {
    const { fixture, previous, next } = render(2, 3);
    fixture.componentRef.setInput('previousLabel', 'Newer');
    fixture.componentRef.setInput('nextLabel', 'Older');
    fixture.componentRef.setInput('showIcons', false);
    fixture.detectChanges();

    expect(previous.textContent?.trim()).toBe('Newer');
    expect(next.textContent?.trim()).toBe('Older');
    expect(fixture.nativeElement.querySelector('ng-icon')).toBeNull();
  });
});
