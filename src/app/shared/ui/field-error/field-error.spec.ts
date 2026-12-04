import { TestBed } from '@angular/core/testing';
import { FieldError } from './field-error';

describe('FieldError', () => {
  it('renders its message under the id the control describes', async () => {
    const fixture = TestBed.createComponent(FieldError);
    fixture.componentRef.setInput('id', 'deck-name-error');
    fixture.componentRef.setInput('message', 'A Deck needs a name.');

    await fixture.whenStable();

    const element = fixture.nativeElement.querySelector('p') as HTMLParagraphElement;
    expect(element.id).toBe('deck-name-error');
    expect(element.textContent).toContain('A Deck needs a name.');
  });
});
