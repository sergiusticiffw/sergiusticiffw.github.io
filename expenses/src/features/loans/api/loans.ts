/**
 * Loans API Service
 * Uses the active DataProvider (Drupal | Supabase).
 */

import type { DataProvider } from '../../../data';
import {
  getLoansFromDB,
  saveLoansToDB,
  getPaymentsFromDB,
  savePaymentsToDB,
  isIndexedDBAvailable,
  hasPendingSyncOperations,
} from '@shared/utils/indexedDB';
import { processLoans } from '@shared/utils/utils';
import { updateLoansUILocally } from '@shared/utils/offlineAPI';

/**
 * Fetch payments for a loan; on API failure, reuse cached payments for this loan if present.
 */
async function fetchLoanPayments(
  dataProvider: DataProvider,
  loanId: string
): Promise<{ loanId: string; data: any[] }> {
  const response = await dataProvider.listPayments(loanId);

  if (!response.success || !response.data) {
    if (isIndexedDBAvailable()) {
      const cached = await getPaymentsFromDB();
      const row = cached?.find((p: { loanId?: string }) => p.loanId === loanId);
      if (row?.data?.length) {
        return { loanId, data: row.data };
      }
    }
    return { loanId, data: [] };
  }

  return { loanId, data: response.data };
}

/**
 * Update loans UI
 */
function updateLoansUI(
  dataDispatch: (action: any) => void,
  loans: any[] | null,
  payments: any[]
): void {
  dataDispatch({
    type: 'SET_DATA',
    loans,
    payments,
    loading: false,
  });
}

// Prevent duplicate parallel fetches (e.g. React StrictMode double-effects in dev)
let loansFetchInFlight: Promise<void> | null = null;

/**
 * Fetch loans with offline-first approach
 */
export async function fetchLoans(
  dataProvider: DataProvider,
  dataDispatch: (action: any) => void
): Promise<void> {
  if (loansFetchInFlight) {
    return loansFetchInFlight;
  }

  loansFetchInFlight = (async () => {
    // Try to load from IndexedDB first
    if (isIndexedDBAvailable()) {
      const cachedLoans = await getLoansFromDB();
      const cachedPayments = await getPaymentsFromDB();

      if (cachedLoans && cachedLoans.length > 0) {
        updateLoansUI(dataDispatch, cachedLoans, cachedPayments || []);
      }
    }

    const response = await dataProvider.listLoans();

    if (!response.success || !response.data) {
      if (isIndexedDBAvailable()) {
        await updateLoansUILocally(dataDispatch);
      } else {
        updateLoansUI(dataDispatch, null, []);
      }
      return;
    }

    if (response.data.length === 0) {
      if (isIndexedDBAvailable()) {
        await Promise.all([saveLoansToDB([]), savePaymentsToDB([])]);
      }
      updateLoansUI(dataDispatch, null, []);
      return;
    }

    const loans = response.data.map((loan: any) => {
      const {
        payload: _payload,
        field_encrypted_payload: _field,
        encrypted_payload: _enc,
        ...rest
      } = loan || {};
      return rest;
    });
    const payments = await Promise.all(
      loans.map(async (loan: any) => {
        const group = await fetchLoanPayments(dataProvider, String(loan.id));
        return {
          loanId: group.loanId,
          data: (group.data || []).map((payment: any) => {
            const {
              payload: _payload,
              field_encrypted_payload: _field,
              encrypted_payload: _enc,
              ...rest
            } = payment || {};
            return rest;
          }),
        };
      })
    );
    const processedLoans = processLoans(loans);

    if (isIndexedDBAvailable()) {
      const hasPending = await hasPendingSyncOperations(['loan', 'payment']);
      if (hasPending) {
        await updateLoansUILocally(dataDispatch);
        return;
      }
      await Promise.all([
        saveLoansToDB(processedLoans),
        savePaymentsToDB(payments),
      ]);
    }

    updateLoansUI(dataDispatch, processedLoans, payments);
  })().finally(() => {
    loansFetchInFlight = null;
  });

  return loansFetchInFlight;
}

/**
 * Create loan
 */
export async function createLoan(
  dataProvider: DataProvider,
  nodeData: any
): Promise<{ success: boolean; data?: any; error?: Error }> {
  const response = await dataProvider.createLoan(nodeData);

  return {
    success: response.success,
    data: response.data,
    error: response.error || undefined,
  };
}

/**
 * Update loan
 */
export async function updateLoan(
  dataProvider: DataProvider,
  id: string,
  nodeData: any
): Promise<{ success: boolean; data?: any; error?: Error }> {
  const response = await dataProvider.updateLoan(id, nodeData);

  return {
    success: response.success,
    data: response.data,
    error: response.error || undefined,
  };
}

/**
 * Delete loan
 */
export async function deleteLoan(
  dataProvider: DataProvider,
  id: string
): Promise<{ success: boolean; error?: Error }> {
  const response = await dataProvider.deleteLoan(id);

  return {
    success: response.success,
    error: response.error || undefined,
  };
}

/**
 * Create payment
 */
export async function createPayment(
  dataProvider: DataProvider,
  nodeData: any
): Promise<{ success: boolean; data?: any; error?: Error }> {
  const response = await dataProvider.createPayment(nodeData);

  return {
    success: response.success,
    data: response.data,
    error: response.error || undefined,
  };
}

/**
 * Update payment
 */
export async function updatePayment(
  dataProvider: DataProvider,
  id: string,
  nodeData: any
): Promise<{ success: boolean; data?: any; error?: Error }> {
  const response = await dataProvider.updatePayment(id, nodeData);

  return {
    success: response.success,
    data: response.data,
    error: response.error || undefined,
  };
}

/**
 * Delete payment
 */
export async function deletePayment(
  dataProvider: DataProvider,
  id: string
): Promise<{ success: boolean; error?: Error }> {
  const response = await dataProvider.deletePayment(id);

  return {
    success: response.success,
    error: response.error || undefined,
  };
}
