import { TestBed } from '@angular/core/testing';
import { SupabaseService } from '../supabase/supabase.service';
import {
  LoanDetail,
  LoanService,
  LoanSummary,
  defaultLoanFilters,
  loanCounterparty,
  loanDirectionLabel,
  toLoanRpcFilters,
} from './loan.service';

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
    outstandingCount: 1,
    items: [],
    ...overrides,
  };
}

function configure(client: unknown): LoanService {
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client } }],
  });
  return TestBed.inject(LoanService);
}

describe('toLoanRpcFilters', () => {
  it('sends the default state, role, and limit', () => {
    expect(toLoanRpcFilters(defaultLoanFilters())).toEqual({
      state: 'active',
      role: 'all',
      limit: 500,
    });
  });

  it('trims the search text and keeps an explicit state', () => {
    expect(toLoanRpcFilters({ state: 'returned', role: 'borrowed', q: '  sol ring  ' })).toEqual({
      state: 'returned',
      role: 'borrowed',
      limit: 500,
      q: 'sol ring',
    });
  });
});

describe('Loan direction helpers', () => {
  it('names the non-owner party from the owner point of view', () => {
    expect(loanCounterparty(makeLoan(), 'alice')).toEqual({ id: 'bob', displayName: 'Bob' });
  });

  it('labels the same Loan for each party', () => {
    const loan = makeLoan();
    expect(loanDirectionLabel(loan, 'alice')).toBe('Lent by me');
    expect(loanDirectionLabel(loan, 'bob')).toBe('Borrowed by me');
    expect(loanDirectionLabel(loan, 'cara')).toBe('Between others');
  });
});

describe('LoanService', () => {
  it('loads the Loan list through the database function', async () => {
    const result = { items: [makeLoan()], total: 1, truncated: false };
    const rpc = vi.fn().mockResolvedValue({ data: result, error: null });
    const service = configure({ rpc });

    await expect(service.listLoans(defaultLoanFilters())).resolves.toEqual(result);
    expect(rpc).toHaveBeenCalledWith('list_loans', {
      filters: { state: 'active', role: 'all', limit: 500 },
    });
  });

  it('creates a Loan with the borrower, copies, destination, and note', async () => {
    const detail = { ...makeLoan(), items: [], movements: [] } as unknown as LoanDetail;
    const rpc = vi.fn().mockResolvedValue({ data: detail, error: null });
    const service = configure({ rpc });

    await service.createLoan({
      borrowerId: 'bob',
      copyIds: ['copy-1', 'copy-2'],
      destinationId: 'location-1',
      note: 'Friday',
    });

    expect(rpc).toHaveBeenCalledWith('create_loan', {
      target_borrower_id: 'bob',
      target_copy_ids: ['copy-1', 'copy-2'],
      destination_id: 'location-1',
      note: 'Friday',
    });
  });

  it('returns every outstanding copy when no selection is given', async () => {
    const detail = { ...makeLoan(), items: [], movements: [] } as unknown as LoanDetail;
    const rpc = vi.fn().mockResolvedValue({ data: detail, error: null });
    const service = configure({ rpc });

    await service.returnLoan('loan-1', null, 'location-1');

    expect(rpc).toHaveBeenCalledWith('return_loan_items', {
      target_loan_id: 'loan-1',
      target_copy_ids: null,
      destination_id: 'location-1',
    });
  });

  it('rejects an empty return destination before calling the database', async () => {
    const rpc = vi.fn();
    const service = configure({ rpc });

    await expect(service.returnLoan('loan-1', null, '')).rejects.toThrow(
      'Choose a destination Location for the returned Card Copies.',
    );
    expect(rpc).not.toHaveBeenCalled();
  });
});
