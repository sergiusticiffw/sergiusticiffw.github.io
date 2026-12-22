import { getSession } from '../crypto/encryptionState';
import { getDataProvider } from './factory';
import type { ProviderResult, UserProfile } from './types';

const TTL_MS = 30_000;

type CacheEntry = {
  uid: string;
  at: number;
  result: ProviderResult<UserProfile>;
};

let cached: CacheEntry | null = null;
let inFlight: Promise<ProviderResult<UserProfile>> | null = null;
let inFlightUid = '';

export const invalidateProfileCache = (): void => {
  cached = null;
  inFlight = null;
  inFlightUid = '';
};

export const seedProfileCache = (profile: UserProfile): void => {
  if (!profile?.uid) return;
  cached = {
    uid: String(profile.uid),
    at: Date.now(),
    result: { success: true, data: profile },
  };
};

export const getProfileCached = async (
  uid: string,
  token: string,
  options: { force?: boolean } = {}
): Promise<ProviderResult<UserProfile>> => {
  const id = String(uid || '');
  if (!id || !token) {
    return { success: false, error: new Error('Not signed in') };
  }

  if (
    !options.force &&
    cached &&
    cached.uid === id &&
    cached.result.success &&
    Date.now() - cached.at < TTL_MS
  ) {
    return cached.result;
  }

  if (!options.force && inFlight && inFlightUid === id) {
    return inFlight;
  }

  inFlightUid = id;
  inFlight = (async () => {
    const provider = getDataProvider();
    provider.configure(token);
    const result = await provider.getProfile(id);
    if (result.success && result.data) {
      cached = { uid: id, at: Date.now(), result };
    }
    return result;
  })().finally(() => {
    if (inFlightUid === id) {
      inFlight = null;
      inFlightUid = '';
    }
  });

  return inFlight;
};

/** Convenience for callers that already have a session. */
export const getSessionProfileCached = async (
  options: { force?: boolean } = {}
): Promise<ProviderResult<UserProfile>> => {
  const session = getSession();
  if (!session) {
    return { success: false, error: new Error('Not signed in') };
  }
  return getProfileCached(session.uid, session.token, options);
};
