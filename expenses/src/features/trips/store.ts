import { useEffect, useSyncExternalStore } from 'react';
import {
  aadFor,
  decryptText,
  encryptText,
  isEncryptedText,
} from '../../crypto/cipher';
import {
  getSession,
  isMigrationActive,
  parseStatus,
} from '../../crypto/encryptionState';
import { getCryptoKey } from '../../crypto/keyStore';
import { getDataProvider } from '../../data';
import {
  Trip,
  mergeTrips,
  parseTrips,
  registerTripsLogout,
  tripsText,
} from './model';

const CACHE_PREFIX = 'trips:';

export interface TripsSnapshot {
  uid: string;
  trips: Trip[];
  /** '' when the user has none set, null until the server has answered once. */
  home: string | null;
  /** The device has changes the server doesn't. */
  dirty: boolean;
}

const EMPTY: TripsSnapshot = { uid: '', trips: [], home: null, dirty: false };
const listeners = new Set<() => void>();
let syncInFlight: Promise<void> | null = null;
let lastSyncAt = 0;

const readCache = (uid: string): TripsSnapshot => {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_PREFIX + uid) || 'null');
    if (cached && Array.isArray(cached.trips)) {
      return {
        uid,
        trips: cached.trips,
        home: cached.home ?? null,
        dirty: !!cached.dirty,
      };
    }
  } catch {
    // Corrupt cache: server copy will overwrite it.
  }
  return { ...EMPTY, uid };
};

const loadInitial = (): TripsSnapshot => {
  const session = getSession();
  return session ? readCache(session.uid) : EMPTY;
};

let snapshot: TripsSnapshot = loadInitial();

const publish = (next: TripsSnapshot) => {
  snapshot = next;
  if (next.uid) {
    const { trips, home, dirty } = next;
    try {
      localStorage.setItem(
        CACHE_PREFIX + next.uid,
        JSON.stringify({ trips, home, dirty })
      );
    } catch {
      // ignore storage quota
    }
  }
  listeners.forEach((listener) => listener());
};

registerTripsLogout(() => {
  if (snapshot.uid && !snapshot.dirty) {
    try {
      localStorage.removeItem(CACHE_PREFIX + snapshot.uid);
    } catch {
      // ignore
    }
  }
  snapshot = EMPTY;
  lastSyncAt = 0;
  listeners.forEach((listener) => listener());
});

const ensureSessionSnapshot = () => {
  const session = getSession();
  if (!session) return null;
  if (snapshot.uid !== session.uid) {
    publish(readCache(session.uid));
  }
  return session;
};

export const getTripsSnapshot = (): TripsSnapshot => {
  const session = getSession();
  if (session && snapshot.uid !== session.uid) {
    snapshot = readCache(session.uid);
  }
  return snapshot;
};

const runSync = async (): Promise<void> => {
  const session = ensureSessionSnapshot();
  if (!session) return;
  const { uid, token } = session;
  if (!navigator.onLine) return;

  const provider = getDataProvider();
  provider.configure(token);
  const profileResult = await provider.getProfile(uid);
  if (!profileResult.success || !profileResult.data) return;
  if (getSession()?.uid !== uid) return;

  const profile = profileResult.data;
  const home = (profile.home_country || '').trim().toUpperCase();
  const stored = (profile.trips || '').trim();
  const status = parseStatus(profile.encryption_status) ?? 'off';
  const key = await getCryptoKey();

  let plain = stored;
  if (isEncryptedText(stored)) {
    // Locked account without key on this device: never overwrite encrypted trips.
    if (!key) {
      publish({ ...snapshot, uid, home });
      return;
    }
    plain = await decryptText(key, stored, aadFor(uid, 'trips'));
  }

  const remote = parseTrips(plain);
  const merged = mergeTrips(remote, snapshot.trips);
  const mergedText = tripsText(merged);
  const remoteNormalized = tripsText(mergeTrips(remote, []));
  const exposed = status === 'on' && Boolean(stored) && !isEncryptedText(stored);
  const dirty = (merged.length > 0 && mergedText !== remoteNormalized) || exposed;

  publish({ uid, trips: merged, home, dirty });
  lastSyncAt = Date.now();

  if (!dirty) return;
  if (isMigrationActive()) return;
  if (status !== 'off' && status !== 'on') return;
  if (status === 'on' && !key) return;

  const value =
    status === 'on' && key
      ? await encryptText(key, mergedText, aadFor(uid, 'trips'))
      : mergedText;

  const saved = await provider.updateProfile(uid, { trips: value });
  if (!saved.success) return;

  if (getSession()?.uid !== uid) return;
  const stillDirty = tripsText(snapshot.trips) !== mergedText;
  publish({ ...snapshot, dirty: stillDirty });
  if (stillDirty) {
    void syncTrips(true);
  }
};

export const syncTrips = async (force = false): Promise<void> => {
  if (!force && Date.now() - lastSyncAt < 30_000 && snapshot.home !== null && !snapshot.dirty) {
    return;
  }
  if (syncInFlight) return syncInFlight;
  syncInFlight = runSync()
    .catch(() => undefined)
    .finally(() => {
      syncInFlight = null;
    });
  return syncInFlight;
};

export const saveTrip = (trip: Trip): Trip => {
  const session = ensureSessionSnapshot();
  const stamped: Trip = { ...trip, updated: Date.now() };
  const merged = mergeTrips(snapshot.trips, [stamped]);
  publish({
    uid: session?.uid || snapshot.uid,
    trips: merged,
    home: snapshot.home,
    dirty: true,
  });
  void syncTrips(true);
  return stamped;
};

export const deleteTrip = (id: string): void => {
  const session = ensureSessionSnapshot();
  const existing = snapshot.trips.find((trip) => trip.id === id);
  if (!existing) return;
  const tombstone: Trip = { ...existing, deleted: true, updated: Date.now() };
  const merged = mergeTrips(snapshot.trips, [tombstone]);
  publish({
    uid: session?.uid || snapshot.uid,
    trips: merged,
    home: snapshot.home,
    dirty: true,
  });
  void syncTrips(true);
};

export const saveHomeCountry = async (cc: string): Promise<void> => {
  const session = ensureSessionSnapshot();
  const normalized = cc.trim().toUpperCase();
  if (!session) throw new Error('Not signed in');

  const provider = getDataProvider();
  provider.configure(session.token);
  const result = await provider.updateProfile(session.uid, {
    home_country: normalized || null,
  });
  if (!result.success) {
    throw result.error || new Error('Failed to save home country');
  }
  publish({ ...snapshot, uid: session.uid, home: normalized });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useTrips = (): TripsSnapshot => {
  const current = useSyncExternalStore(subscribe, getTripsSnapshot);
  useEffect(() => {
    void syncTrips(false);
    const onOnline = () => void syncTrips(true);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);
  return current;
};
