import { getSession } from '../crypto/encryptionState';
import { getDataProvider, getDataProviderKind } from './factory';
import type { Household, ProviderResult } from './types';

const TTL_MS = 45_000;

type CacheEntry = {
  uid: string;
  at: number;
  result: ProviderResult<Household | null>;
};

let cached: CacheEntry | null = null;
let inFlight: Promise<ProviderResult<Household | null>> | null = null;
let inFlightUid = '';

export const invalidateHouseholdCache = (): void => {
  cached = null;
  inFlight = null;
  inFlightUid = '';
};

export const seedHouseholdCache = (
  household: Household | null
): void => {
  const session = getSession();
  if (!session?.uid) return;
  cached = {
    uid: session.uid,
    at: Date.now(),
    result: { success: true, data: household },
  };
};

/** Sync peek for UI that must not flash a stale label while the TTL is valid. */
export const peekHouseholdCache = (): Household | null => {
  const session = getSession();
  if (!session?.uid || !cached || cached.uid !== session.uid) return null;
  if (Date.now() - cached.at >= TTL_MS) return null;
  return cached.result.success ? (cached.result.data ?? null) : null;
};

export const displayNameFromHousehold = (
  household: Household | null | undefined,
  uid: string
): string => {
  const me = household?.members?.find((m) => String(m.user_id) === String(uid));
  return String(me?.display_name || '').trim();
};

/** Household load with TTL + in-flight dedupe. Drupal returns unsupported. */
export const getHouseholdCached = async (): Promise<
  ProviderResult<Household | null>
> => {
  if (getDataProviderKind() !== 'supabase') {
    return {
      success: false,
      error: new Error('Family accounts require Supabase'),
    };
  }

  const session = getSession();
  if (!session?.uid || !session.token) {
    return { success: true, data: null };
  }

  if (
    cached &&
    cached.uid === session.uid &&
    Date.now() - cached.at < TTL_MS
  ) {
    return cached.result;
  }

  if (inFlight && inFlightUid === session.uid) {
    return inFlight;
  }

  inFlightUid = session.uid;
  inFlight = (async () => {
    const provider = getDataProvider();
    provider.configure(session.token);
    const result = await provider.getHousehold();
    if (result.success) {
      cached = { uid: session.uid, at: Date.now(), result };
    }
    return result;
  })().finally(() => {
    if (inFlightUid === session.uid) {
      inFlight = null;
      inFlightUid = '';
    }
  });

  return inFlight;
};
