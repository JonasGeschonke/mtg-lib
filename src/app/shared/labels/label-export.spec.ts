import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppConfigService } from '../../core/runtime-config/app-config.service';
import { LabelExportPanel } from './label-export';

function setup(publicBaseUrl: string | null) {
  const config = signal(publicBaseUrl === null ? null : { publicBaseUrl });

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: AppConfigService, useValue: { config } },
    ],
  });

  const fixture = TestBed.createComponent(LabelExportPanel);
  fixture.componentRef.setInput('targets', []);
  fixture.detectChanges();
  return fixture;
}

describe('LabelExportPanel', () => {
  it('explains a missing public base URL instead of asking for a selection', () => {
    const fixture = setup(null);

    expect(fixture.componentInstance.selectionMessage()).toContain('public base URL');
    expect(fixture.nativeElement.textContent).toContain('public base URL');
  });

  it('reports when there is nothing to select', () => {
    const fixture = setup('https://mtg.example.com');

    expect(fixture.componentInstance.selectionMessage()).toContain('no Locations or Decks');
  });

  it('asks for a selection only when targets exist but none are selected', () => {
    const fixture = setup('https://mtg.example.com');
    fixture.componentRef.setInput('targets', [{ id: 'deck-1', name: 'A very long Deck name' }]);
    fixture.componentInstance.selectNone();
    fixture.detectChanges();

    expect(fixture.componentInstance.selectionMessage()).toContain('Select at least one');
  });

  it('truncates long target names in the selection list', () => {
    const fixture = setup('https://mtg.example.com');
    fixture.componentRef.setInput('targets', [
      { id: 'deck-1', name: 'A'.repeat(200) },
      { id: 'deck-2', name: 'Another Deck' },
    ]);
    fixture.componentRef.setInput('allowSelection', true);
    fixture.detectChanges();

    const name = fixture.nativeElement.querySelector('li span.font-medium');
    expect(name?.className).toContain('truncate');
  });
});
