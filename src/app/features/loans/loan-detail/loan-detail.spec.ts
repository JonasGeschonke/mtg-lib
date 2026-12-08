import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { LoanService } from '../../../core/loans/loan.service';
import { LocationService } from '../../../core/locations/location.service';
import { LoanDetailPage } from './loan-detail';

function configure(loan: unknown) {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: LoanService, useValue: { getLoan: vi.fn().mockResolvedValue(loan) } },
      { provide: LocationService, useValue: { listLocations: vi.fn().mockResolvedValue([]) } },
      { provide: AuthService, useValue: { user: () => ({ id: 'alice' }) } },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: { get: () => 'missing-loan' } } },
      },
    ],
  });
}

async function render(loan: unknown) {
  configure(loan);
  const fixture = TestBed.createComponent(LoanDetailPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('LoanDetailPage', () => {
  it('treats a missing Loan as an empty state with a way back', async () => {
    const fixture = await render(null);

    expect(fixture.nativeElement.textContent).toContain('Loan not found');
    expect(fixture.nativeElement.querySelector('app-error-state')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Try again');

    const back = fixture.nativeElement.querySelector('a[href="/loans"]');
    expect(back?.textContent).toContain('Back to Loans');
  });
});
