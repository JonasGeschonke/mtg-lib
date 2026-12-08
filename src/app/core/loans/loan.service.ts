import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../supabase/supabase.service';
import type { CardCondition, CardFinish } from '../catalog/catalog-search.service';
import type { MovementType, PersonRef } from '../collection/collection.service';

export type LoanState = 'active' | 'returned';
export type LoanRole = 'all' | 'lent' | 'borrowed';
export type LoanListState = 'active' | 'returned' | 'all';

export interface LoanParty {
  readonly id: string;
  readonly displayName: string | null;
}

export interface LoanCardSummary {
  readonly copyId: string;
  readonly cardName: string;
  readonly setCode: string | null;
  readonly collectorNumber: string | null;
  readonly returnedAt: string | null;
}

export interface LoanSummary {
  readonly id: string;
  readonly state: LoanState;
  readonly loanedAt: string;
  readonly returnedAt: string | null;
  readonly note: string | null;
  readonly owner: LoanParty;
  readonly custodian: LoanParty;
  readonly itemCount: number;
  readonly outstandingCount: number;
  readonly items: LoanCardSummary[];
}

export interface LoanItemCard {
  readonly id: string;
  readonly name: string;
  readonly typeLine: string | null;
}

export interface LoanItemPrinting {
  readonly id: string;
  readonly setCode: string;
  readonly setName: string | null;
  readonly collectorNumber: string;
  readonly rarity: string;
  readonly language: string;
}

export interface LoanItem {
  readonly copyId: string;
  readonly returnedAt: string | null;
  readonly card: LoanItemCard;
  readonly printing: LoanItemPrinting | null;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly isProxy: boolean;
  readonly location: { readonly id: string; readonly name: string };
  readonly custodian: LoanParty;
}

export interface LoanMovement {
  readonly id: string;
  readonly copyId: string;
  readonly cardName: string;
  readonly movementType: MovementType;
  readonly fromLocationName: string | null;
  readonly toLocationName: string | null;
  readonly fromCustodianName: string | null;
  readonly toCustodianName: string | null;
  readonly actorName: string | null;
  readonly note: string | null;
  readonly createdAt: string;
}

export interface LoanDetail {
  readonly id: string;
  readonly state: LoanState;
  readonly loanedAt: string;
  readonly returnedAt: string | null;
  readonly note: string | null;
  readonly createdAt: string;
  readonly owner: LoanParty;
  readonly custodian: LoanParty;
  readonly createdBy: LoanParty | null;
  readonly items: LoanItem[];
  readonly movements: LoanMovement[];
}

export interface LoanFilters {
  readonly state: LoanListState;
  readonly role: LoanRole;
  readonly q: string;
}

export interface LoanResult {
  readonly items: LoanSummary[];
  readonly total: number;
  readonly truncated: boolean;
}

export interface LoanableCopy {
  readonly id: string;
  readonly cardId: string;
  readonly cardName: string;
  readonly finish: CardFinish | null;
  readonly condition: CardCondition | null;
  readonly language: string | null;
  readonly isProxy: boolean;
  readonly createdAt: string;
  readonly printing: {
    readonly id: string;
    readonly setCode: string;
    readonly setName: string | null;
    readonly collectorNumber: string;
  } | null;
  readonly location: {
    readonly id: string;
    readonly name: string;
    readonly parentId: string | null;
  };
}

export interface NewLoanInput {
  readonly borrowerId: string;
  readonly copyIds: readonly string[];
  readonly destinationId: string;
  readonly note: string | null;
}

export function defaultLoanFilters(): LoanFilters {
  return { state: 'active', role: 'all', q: '' };
}

/** Converts the Loan filter state into the JSON payload the database function reads. */
export function toLoanRpcFilters(filters: LoanFilters, limit = 500): Record<string, unknown> {
  const body: Record<string, unknown> = {
    state: filters.state,
    role: filters.role,
    limit,
  };

  const query = filters.q.trim();
  if (query.length > 0) body['q'] = query;

  return body;
}

/** The other party from the signed-in User's point of view. */
export function loanCounterparty(loan: LoanSummary | LoanDetail, userId: string | null): LoanParty {
  return loan.owner.id === userId ? loan.custodian : loan.owner;
}

/** The direction badge, using the same vocabulary as the role filter that selects it. */
export function loanDirectionLabel(loan: LoanSummary | LoanDetail, userId: string | null): string {
  if (loan.owner.id === userId) return 'Lent by me';
  if (loan.custodian.id === userId) return 'Borrowed by me';
  return 'Between others';
}

@Injectable({ providedIn: 'root' })
export class LoanService {
  private readonly _client = inject(SupabaseService).client;

  async listLoans(filters: LoanFilters): Promise<LoanResult> {
    const { data, error } = await this._client.rpc('list_loans', {
      filters: toLoanRpcFilters(filters),
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    if (data === null) {
      throw new Error('The Loan query returned no data.');
    }

    return data as LoanResult;
  }

  async getLoan(id: string): Promise<LoanDetail | null> {
    const { data, error } = await this._client.rpc('loan_detail', { target_loan_id: id });

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data as LoanDetail | null) ?? null;
  }

  async listLoanableCopies(): Promise<LoanableCopy[]> {
    const { data, error } = await this._client.rpc('list_loanable_copies');

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data ?? []) as LoanableCopy[];
  }

  /** Everyone on the instance, for choosing a borrower. */
  async listPeople(): Promise<LoanParty[]> {
    const { data, error } = await this._client
      .from('profiles')
      .select('id, display_name')
      .order('display_name');

    if (error !== null) {
      throw new Error(error.message);
    }

    return (data ?? []).map((row) => ({
      id: row.id as string,
      displayName: row.display_name as string | null,
    }));
  }

  async createLoan(input: NewLoanInput): Promise<LoanDetail> {
    if (input.copyIds.length === 0) {
      throw new Error('Choose at least one Card Copy to lend.');
    }

    if (input.borrowerId.length === 0) {
      throw new Error('Choose the User borrowing the Card Copies.');
    }

    if (input.destinationId.length === 0) {
      throw new Error('Choose a destination Location for the borrowed Card Copies.');
    }

    const { data, error } = await this._client.rpc('create_loan', {
      target_borrower_id: input.borrowerId,
      target_copy_ids: [...input.copyIds],
      destination_id: input.destinationId,
      note: input.note,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    if (data === null) {
      throw new Error('The Loan was not recorded.');
    }

    return data as LoanDetail;
  }

  /** Returns the selected outstanding copies, or every outstanding copy when none are selected. */
  async returnLoan(
    loanId: string,
    copyIds: readonly string[] | null,
    destinationId: string,
  ): Promise<LoanDetail> {
    if (destinationId.length === 0) {
      throw new Error('Choose a destination Location for the returned Card Copies.');
    }

    const { data, error } = await this._client.rpc('return_loan_items', {
      target_loan_id: loanId,
      target_copy_ids: copyIds === null ? null : [...copyIds],
      destination_id: destinationId,
    });

    if (error !== null) {
      throw new Error(error.message);
    }

    if (data === null) {
      throw new Error('The return was not recorded.');
    }

    return data as LoanDetail;
  }
}

/** Re-exported so pages can share the collection person shape. */
export type LoanPerson = PersonRef;
