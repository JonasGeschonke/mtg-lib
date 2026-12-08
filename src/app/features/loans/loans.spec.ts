import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import {
  type LoanResult,
  type LoanSummary,
  LoanService,
  defaultLoanFilters,
} from '../../core/loans/loan.service';
import { LocationService } from '../../core/locations/location.service';
import { Loans } from './loans';

function makeLoan(overrides: Partial<LoanSummary> = {}): LoanSummary {
  return {
    id: 'loan-1',
    state: 'active',
    loanedAt: '2026-11-30T10:00:00.000Z',
    returnedAt: null,
    note: null,
    owner: { id: 'alice', displayName: 'Alice' },
    custodian: { id: 'bob', displayName: 'Bob' },
    itemCount: 2,
    outstandingCount: 2,
    items: [
      {
        copyId: 'copy-1',
        cardName: 'Sol Ring',
        setCode: 'LTC',
        collectorNumber: '257',
        returnedAt: null,
      },
    ],
    ...overrides,
  };
}

function configure(result: LoanResult) {
  const loans = {
    listLoans: vi.fn().mockResolvedValue(result),
    listPeople: vi.fn().mockResolvedValue([]),
    listLoanableCopies: vi.fn().mockResolvedValue([]),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: LoanService, useValue: loans },
      { provide: LocationService, useValue: { listLocations: vi.fn().mockResolvedValue([]) } },
      { provide: AuthService, useValue: { user: () => ({ id: 'alice' }) } },
    ],
  });

  return loans;
}

async function render(result: LoanResult) {
  configure(result);
  const fixture = TestBed.createComponent(Loans);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('Loans', () => {
  it('offers to record a Loan when none exist', async () => {
    const fixture = await render({ items: [], total: 0, truncated: false });

    expect(fixture.nativeElement.textContent).toContain('No Loans yet');
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    expect(buttons.some((button) => button.textContent?.includes('Record a Loan'))).toBe(true);
  });

  it('branches the empty state when filters are active', async () => {
    const fixture = await render({ items: [], total: 0, truncated: false });
    const component = fixture.componentInstance;

    component.filters.set({ ...defaultLoanFilters(), state: 'returned' });
    await component.load();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No Loans match');
    expect(fixture.nativeElement.textContent).toContain('Clear filters');
  });

  it('reports truncation instead of claiming the visible rows are the total', async () => {
    const fixture = await render({ items: [makeLoan()], total: 640, truncated: true });

    expect(fixture.nativeElement.textContent).toContain('Showing the first 1 of 640 Loans');
  });

  it('labels the parties and folds extra Card Copy badges into a count', async () => {
    const items = Array.from({ length: 5 }, (_, index) => ({
      copyId: `copy-${index}`,
      cardName: `Card ${index + 1}`,
      setCode: null,
      collectorNumber: null,
      returnedAt: null,
    }));
    const fixture = await render({
      items: [makeLoan({ items, itemCount: items.length, outstandingCount: items.length })],
      total: 1,
      truncated: false,
    });

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Owner');
    expect(text).toContain('Custodian');
    expect(text).toContain('Lent by me');
    expect(text).toContain('Card 3');
    expect(text).not.toContain('Card 4');
    expect(text).toContain('+2 more');
  });
});
