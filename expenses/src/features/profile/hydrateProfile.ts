import { getSession } from '../../crypto/encryptionState';
import { getProfileCached } from '../../data/profileCache';
import { getDataProviderKind } from '../../data';
import type { UserProfile } from '../../data/types';
import { applyEncryptionProfile } from '../../crypto/encryptionState';
import { applyTagCatalogFromProfile } from '../../tags/store';
import { applyPreferencesFromProfile } from './preferencesSync';

let hydrateInFlight: Promise<UserProfile | null> | null = null;

/**
 * One profile GET for bootstrap: encryption, tags, prefs.
 * Later callers reuse the short-TTL profile cache.
 */
export const hydrateProfileFromServer = async (
  options: { force?: boolean } = {}
): Promise<UserProfile | null> => {
  const session = getSession();
  if (!session || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return null;
  }

  if (hydrateInFlight && !options.force) return hydrateInFlight;

  hydrateInFlight = (async () => {
    const result = await getProfileCached(session.uid, session.token, options);
    if (!result.success || !result.data) return null;
    applyEncryptionProfile(result.data);
    applyTagCatalogFromProfile(session.uid, result.data);
    if (getDataProviderKind() === 'supabase') {
      applyPreferencesFromProfile(result.data);
    }
    return result.data;
  })().finally(() => {
    hydrateInFlight = null;
  });

  return hydrateInFlight;
};
