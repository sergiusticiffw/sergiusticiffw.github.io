import { getDataProviderKind } from './factory';
import { getSession } from '../crypto/encryptionState';

const keyFor = (uid: string) =>
  `expenses.txSyncAt.${getDataProviderKind()}.${uid}`;

export const readLastTxSyncAt = (): string | null => {
  const uid = getSession()?.uid;
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(keyFor(uid));
    return raw && raw.trim() ? raw : null;
  } catch {
    return null;
  }
};

export const writeLastTxSyncAt = (iso: string): void => {
  const uid = getSession()?.uid;
  if (!uid || !iso) return;
  try {
    localStorage.setItem(keyFor(uid), iso);
  } catch {
    // ignore quota / private mode
  }
};

export const clearLastTxSyncAt = (): void => {
  const uid = getSession()?.uid;
  try {
    if (uid) localStorage.removeItem(keyFor(uid));
    // Also drop the other provider key for this uid if present.
    if (uid) {
      localStorage.removeItem(`expenses.txSyncAt.supabase.${uid}`);
      localStorage.removeItem(`expenses.txSyncAt.drupal.${uid}`);
    }
  } catch {
    // ignore
  }
};

export const laterIso = (
  a: string | null | undefined,
  b: string | null | undefined
): string | null => {
  if (!a) return b || null;
  if (!b) return a;
  const aMs = Date.parse(a);
  const bMs = Date.parse(b);
  if (!Number.isFinite(aMs)) return b;
  if (!Number.isFinite(bMs)) return a;
  return aMs >= bMs ? a : b;
};

export const maxUpdatedAt = (
  rows: Array<{ upd?: string; updated_at?: string } | null | undefined>
): string | null => {
  let max: string | null = null;
  for (const row of rows) {
    const value = String(row?.upd || row?.updated_at || '');
    if (value) max = laterIso(max, value);
  }
  return max;
};

/** Subtract a small overlap so concurrent writes near the watermark are not missed. */
export const syncSinceWithOverlap = (
  iso: string,
  overlapMs = 2000
): string => {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms - overlapMs).toISOString();
};
