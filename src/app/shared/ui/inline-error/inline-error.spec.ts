import { TestBed } from '@angular/core/testing';
import { InlineError } from './inline-error';

describe('InlineError', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  let scrollIntoView: (arg?: boolean | ScrollIntoViewOptions) => void;

  beforeEach(() => {
    scrollIntoView = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('renders an announced alert with the title and message', async () => {
    const fixture = TestBed.createComponent(InlineError);
    fixture.componentRef.setInput('title', 'Location not saved');
    fixture.componentRef.setInput('message', 'The Location name is already taken.');

    await fixture.whenStable();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(root.textContent).toContain('Location not saved');
    expect(root.textContent).toContain('The Location name is already taken.');
  });

  it('scrolls into view again when the message changes', async () => {
    const fixture = TestBed.createComponent(InlineError);
    fixture.componentRef.setInput('title', 'Deck not saved');
    fixture.componentRef.setInput('message', 'The Deck name is already taken.');

    await fixture.whenStable();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('message', 'The Deck could not be saved.');
    await fixture.whenStable();
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('shows a retry action when asked', async () => {
    const fixture = TestBed.createComponent(InlineError);
    fixture.componentRef.setInput('title', 'Deck could not be loaded');
    fixture.componentRef.setInput('message', 'The Deck is unavailable.');
    fixture.componentRef.setInput('showRetry', true);
    fixture.componentRef.setInput('retryLabel', 'Reload');

    let retried = false;
    fixture.componentInstance.retry.subscribe(() => (retried = true));

    await fixture.whenStable();

    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.textContent).toContain('Reload');
    button.click();
    expect(retried).toBe(true);
  });
});
