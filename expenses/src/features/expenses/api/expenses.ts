/**
 * Expenses API Service
 * Uses the active DataProvider (Drupal | Supabase).
 */

import type { DataProvider } from '../../../data';
import { TransactionOrIncomeItem } from '@shared/type/types';
import {
  getExpensesFromDB,
  saveExpensesToDB,
  isIndexedDBAvailable,
  hasPendingSyncOperations,
  getPendingSyncOperations,
} from '@shared/utils/indexedDB';
import { processDataWithWorker, processDataSync } from '@shared/utils/utils';
import { decodeServerItem } from '../../../crypto/nodeCodec';
import {
  isMigrationActive,
  reportCorrupt,
} from '../../../crypto/encryptionState';
import {
  LOCATION_FIELD,
  parseLocation,
  sameLocation,
} from '../../location/model';
import {
  laterIso,
  maxUpdatedAt,
  readLastTxSyncAt,
  syncSinceWithOverlap,
  writeLastTxSyncAt,
} from '../../../data/txSyncMeta';

export interface FetchExpensesOptions {
  category?: string;
  textFilter?: string;
  showNotification?: (message: string, type: string) => void;
  /** Background refresh even when the store already has data. */
  revalidate?: boolean;
}

const REVALIDATE_COOLDOWN_MS = 60_000;

// Prevent duplicate parallel fetches (e.g. React StrictMode double-effects in dev)
let expensesFetchInFlight: Promise<void> | null = null;
let lastExpensesFetchAt = 0;

export const getLastExpensesFetchAt = () => lastExpensesFetchAt;

export const shouldRevalidateExpenses = () =>
  Date.now() - lastExpensesFetchAt >= REVALIDATE_COOLDOWN_MS;

const applyProcessed = (
  dataDispatch: (action: any) => void,
  raw: TransactionOrIncomeItem[],
  category: string,
  textFilter: string,
  processedData: any
) => {
  dataDispatch({
    type: 'SET_DATA',
    raw,
    ...processedData,
    totals: processedData.monthsTotals,
    loading: false,
  });
  if (category || textFilter) {
    dataDispatch({
      type: 'FILTER_DATA',
      category,
      textFilter,
    });
  }
};

const paintCache = async (
  dataDispatch: (action: any) => void,
  category: string,
  textFilter: string
) => {
  if (!isIndexedDBAvailable()) return false;
  const cachedData = await getExpensesFromDB();
  if (!cachedData || cachedData.length === 0) return false;
  const sortedCachedData = [...cachedData].sort((a, b) => {
    const dateA = new Date(a.dt).getTime();
    const dateB = new Date(b.dt).getTime();
    const dateComparison = dateB - dateA;
    if (dateComparison !== 0) return dateComparison;
    const crA = a.cr || new Date(a.dt).getTime();
    const crB = b.cr || new Date(b.dt).getTime();
    return crB - crA;
  });
  processDataWithWorker(sortedCachedData, (processedData) => {
    applyProcessed(
      dataDispatch,
      sortedCachedData,
      category,
      textFilter,
      processedData
    );
  });
  return true;
};

const pendingMoneyIds = async (): Promise<Set<string>> => {
  const ops = await getPendingSyncOperations();
  const ids = new Set<string>();
  for (const op of ops) {
    if (
      (op.entityType === 'expense' || op.entityType === 'income') &&
      op.localId
    ) {
      ids.add(String(op.localId));
    }
  }
  return ids;
};

async function loadServerTransactions(
  dataProvider: DataProvider,
  cached: TransactionOrIncomeItem[]
): Promise<{
  records: any[] | null;
  mergedFromDelta: boolean;
  watermark: string | null;
}> {
  const lastSync = readLastTxSyncAt();
  const canDelta =
    dataProvider.kind === 'supabase' &&
    cached.length > 0 &&
    !!lastSync &&
    !isMigrationActive();

  if (!canDelta) {
    const response = await dataProvider.listTransactions();
    if (!response.success || !response.data) {
      return { records: null, mergedFromDelta: false, watermark: null };
    }
    return {
      records: response.data,
      mergedFromDelta: false,
      watermark: maxUpdatedAt(response.data as Array<{ upd?: string }>),
    };
  }

  const since = syncSinceWithOverlap(lastSync!);
  const [changed, idsResult] = await Promise.all([
    dataProvider.listTransactions({ since }),
    dataProvider.listTransactions({ idsOnly: true }),
  ]);

  if (
    !changed.success ||
    !changed.data ||
    !idsResult.success ||
    !idsResult.data
  ) {
    const full = await dataProvider.listTransactions();
    if (!full.success || !full.data) {
      return { records: null, mergedFromDelta: false, watermark: null };
    }
    return {
      records: full.data,
      mergedFromDelta: false,
      watermark: maxUpdatedAt(full.data as Array<{ upd?: string }>),
    };
  }

  const decodedChanged = await decodeExpenseRecords(changed.data);
  reportCorrupt('expenses', decodedChanged.corrupt);
  const pendingIds = isIndexedDBAvailable()
    ? await pendingMoneyIds()
    : new Set<string>();
  const serverIds = new Set(idsResult.data.map((row) => String(row.id)));
  const merged = new Map(cached.map((item) => [String(item.id), item]));

  for (const item of decodedChanged.items) {
    if (pendingIds.has(item.id)) continue;
    merged.set(item.id, item);
  }
  for (const id of decodedChanged.preserveIds) {
    const local = cached.find((item) => item.id === id);
    if (local && !merged.has(id)) merged.set(id, local);
  }
  for (const id of [...merged.keys()]) {
    if (pendingIds.has(id) || id.startsWith('temp_')) continue;
    if (!serverIds.has(id)) merged.delete(id);
  }

  const watermark = laterIso(
    maxUpdatedAt(decodedChanged.items as Array<{ upd?: string }>),
    lastSync
  );

  return {
    records: Array.from(merged.values()),
    mergedFromDelta: true,
    watermark,
  };
}

/**
 * Fetch expenses with offline-first approach
 */
export async function fetchExpenses(
  dataProvider: DataProvider,
  dataDispatch: (action: any) => void,
  options: FetchExpensesOptions = {}
): Promise<void> {
  if (expensesFetchInFlight) {
    return expensesFetchInFlight;
  }

  expensesFetchInFlight = (async () => {
    const { category = '', textFilter = '', revalidate = false } = options;

    if (!revalidate) {
      await paintCache(dataDispatch, category, textFilter);
    }

    if (isMigrationActive()) {
      return;
    }

    const cachedForPreserve = isIndexedDBAvailable()
      ? (await getExpensesFromDB()) || []
      : [];

    const loaded = await loadServerTransactions(
      dataProvider,
      cachedForPreserve
    );

    if (!loaded.records) {
      if (isIndexedDBAvailable()) {
        const cachedData = await getExpensesFromDB();
        if (cachedData && cachedData.length > 0) {
          const processedData = processDataSync(cachedData);
          applyProcessed(
            dataDispatch,
            cachedData,
            category,
            textFilter,
            processedData
          );
        } else {
          dataDispatch({ type: 'SET_DATA', raw: [], loading: false });
        }
      } else {
        dataDispatch({ type: 'SET_DATA', raw: [], loading: false });
      }
      return;
    }

    let dataWithTimestamp: TransactionOrIncomeItem[];
    if (loaded.mergedFromDelta) {
      dataWithTimestamp = loaded.records as TransactionOrIncomeItem[];
    } else {
      const decoded = await decodeExpenseRecords(loaded.records);
      reportCorrupt('expenses', decoded.corrupt);
      if (decoded.locked > 0 && decoded.items.length === 0) {
        if (cachedForPreserve.length === 0) {
          dataDispatch({ type: 'SET_DATA', raw: [], loading: false });
        }
        return;
      }

      const merged = new Map(decoded.items.map((item) => [item.id, item]));
      for (const id of decoded.preserveIds) {
        const local = cachedForPreserve.find((item) => item.id === id);
        if (local && !merged.has(id)) merged.set(id, local);
      }
      dataWithTimestamp = Array.from(merged.values());
    }

    if (isIndexedDBAvailable()) {
      const hasPending = await hasPendingSyncOperations(['expense', 'income']);
      if (hasPending && !loaded.mergedFromDelta) {
        const cachedData = await getExpensesFromDB();
        if (cachedData && cachedData.length > 0) {
          processDataWithWorker(cachedData, (processedData) => {
            applyProcessed(
              dataDispatch,
              cachedData,
              category,
              textFilter,
              processedData
            );
          });
        } else {
          dataDispatch({ type: 'SET_DATA', raw: [], loading: false });
        }
        return;
      }
      await saveExpensesToDB(dataWithTimestamp);
    }

    lastExpensesFetchAt = Date.now();
    if (dataProvider.kind === 'supabase' && loaded.watermark) {
      writeLastTxSyncAt(loaded.watermark);
    }

    processDataWithWorker(dataWithTimestamp, (processedData) => {
      applyProcessed(
        dataDispatch,
        dataWithTimestamp,
        category,
        textFilter,
        processedData
      );
    });

    if (revalidate) {
      const previousById = new Map(
        cachedForPreserve.map((item) => [String(item.id), item])
      );
      const rawChanged =
        previousById.size !== dataWithTimestamp.length ||
        dataWithTimestamp.some((item) => {
          const prev = previousById.get(String(item.id));
          return (
            !prev ||
            prev.sum !== item.sum ||
            prev.dt !== item.dt ||
            prev.cat !== item.cat ||
            prev.dsc !== item.dsc ||
            prev.type !== item.type ||
            !sameLocation(prev.loc, item.loc)
          );
        });
      if (rawChanged) {
        void import('../components/Charts/useFamilySharedTotals').then((m) =>
          m.clearFamilySharedTotalsCache()
        );
      }
    }
  })().finally(() => {
    expensesFetchInFlight = null;
  });

  return expensesFetchInFlight;
}

async function decodeExpenseRecords(records: any[]): Promise<{
  items: TransactionOrIncomeItem[];
  preserveIds: string[];
  locked: number;
  corrupt: number;
}> {
  const items: TransactionOrIncomeItem[] = [];
  const preserveIds: string[] = [];
  let locked = 0;
  let corrupt = 0;

  for (const record of records) {
    const {
      payload,
      field_encrypted_payload,
      encrypted_payload,
      location,
      [LOCATION_FIELD]: fieldLocation,
      ...rest
    } = record || {};
    const dt = rest.dt ? String(rest.dt) : '';
    const rawFieldLoc = Array.isArray(fieldLocation)
      ? fieldLocation[0]?.value ?? fieldLocation[0]
      : fieldLocation?.value ?? fieldLocation;
    const loc = parseLocation(rest.loc ?? location ?? rawFieldLoc);
    const base: TransactionOrIncomeItem = {
      ...rest,
      id: String(rest.id ?? ''),
      dt,
      sum: rest.sum === undefined || rest.sum === null ? '' : String(rest.sum),
      type: rest.type || 'transaction',
      cr: rest.cr || (dt ? new Date(dt).getTime() : Date.now()),
      ...(loc ? { loc } : {}),
    };
    const result = await decodeServerItem(
      { ...record, payload, field_encrypted_payload, encrypted_payload },
      base
    );
    if (result.kind === 'ok') {
      items.push(result.item);
    } else {
      preserveIds.push(result.id);
      if (result.kind === 'locked') locked += 1;
      else corrupt += 1;
    }
  }

  return { items, preserveIds, locked, corrupt };
}

/**
 * Create expense/income
 */
export async function createExpense(
  dataProvider: DataProvider,
  nodeData: any
): Promise<{ success: boolean; data?: any; error?: Error }> {
  const response = await dataProvider.createTransaction(nodeData);

  return {
    success: response.success,
    data: response.data,
    error: response.error || undefined,
  };
}

/**
 * Update expense/income
 */
export async function updateExpense(
  dataProvider: DataProvider,
  id: string,
  nodeData: any
): Promise<{ success: boolean; data?: any; error?: Error }> {
  const response = await dataProvider.updateTransaction(id, nodeData);

  return {
    success: response.success,
    data: response.data,
    error: response.error || undefined,
  };
}

/**
 * Delete expense/income
 */
export async function deleteExpense(
  dataProvider: DataProvider,
  id: string
): Promise<{ success: boolean; error?: Error }> {
  const response = await dataProvider.deleteTransaction(id);

  return {
    success: response.success,
    error: response.error || undefined,
  };
}
