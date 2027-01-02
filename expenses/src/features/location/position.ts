import { useSyncExternalStore } from 'react';
import { resolvePlace } from './geo';
import type { ItemLocation } from './model';

const AUTO_KEY = 'location:auto';
const MANUAL_KEY = 'location:manual';
const GPS_CACHE_MS = 10 * 60 * 1000;
const GPS_TIMEOUT_MS = 8_000;

export interface LocationSettingsState {
  auto: boolean;
  manual: boolean;
}

const readFlag = (key: string): boolean => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};

let settingsSnapshot: LocationSettingsState = {
  auto: readFlag(AUTO_KEY),
  manual: readFlag(MANUAL_KEY),
};

const listeners = new Set<() => void>();

const publish = (next: LocationSettingsState) => {
  settingsSnapshot = next;
  listeners.forEach((l) => l());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getLocationSettings = (): LocationSettingsState => settingsSnapshot;

export const useLocationSettings = (): LocationSettingsState =>
  useSyncExternalStore(subscribe, getLocationSettings);

export const isAutoLocationOn = (): boolean => settingsSnapshot.auto;
export const isManualLocationOn = (): boolean => settingsSnapshot.manual;

const pushLocationPref = (patch: { locationAuto?: boolean; locationManual?: boolean }) => {
  void import('../profile/preferencesSync')
    .then((m) => m.schedulePreferencesPush(patch))
    .catch(() => undefined);
};

export const setAutoLocation = (on: boolean, sync = true): void => {
  try {
    localStorage.setItem(AUTO_KEY, on ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  publish({ ...settingsSnapshot, auto: on });
  if (sync) pushLocationPref({ locationAuto: on });
};

export const setManualLocation = (on: boolean, sync = true): void => {
  try {
    localStorage.setItem(MANUAL_KEY, on ? '1' : '0');
  } catch {
    // ignore storage errors
  }
  publish({ ...settingsSnapshot, manual: on });
  if (sync) pushLocationPref({ locationManual: on });
};

export interface LocateResult {
  ok: boolean;
  location?: ItemLocation;
  reason?: 'unsupported' | 'denied' | 'unavailable' | 'timeout';
}

interface CachedFix {
  at: number;
  location: ItemLocation;
}

let cachedFix: CachedFix | null = null;
let inFlight: Promise<LocateResult> | null = null;

export const clearCachedPosition = (): void => {
  cachedFix = null;
};

const roundCoord = (n: number): number => Math.round(n * 1e5) / 1e5;

const getPosition = (): Promise<GeolocationPosition> =>
  new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: GPS_TIMEOUT_MS,
      maximumAge: 60_000,
    });
  });

const permissionGranted = async (): Promise<boolean> => {
  try {
    if (!navigator.permissions?.query) return false;
    const status = await navigator.permissions.query({
      name: 'geolocation' as PermissionName,
    });
    return status.state === 'granted';
  } catch {
    return false;
  }
};

/**
 * Fetches current device coordinates (cached 10 min) and resolves country/city
 * 100% locally via `geo.ts`. When `silent` is true, never prompts the user.
 */
export const locateDevice = async (options?: {
  force?: boolean;
  silent?: boolean;
}): Promise<LocateResult> => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { ok: false, reason: 'unsupported' };
  }

  const now = Date.now();
  if (!options?.force && cachedFix && now - cachedFix.at < GPS_CACHE_MS) {
    return { ok: true, location: { ...cachedFix.location } };
  }

  if (options?.silent) {
    const granted = await permissionGranted();
    if (!granted) return { ok: false, reason: 'denied' };
  }

  if (inFlight && !options?.force) return inFlight;

  const task = (async (): Promise<LocateResult> => {
    try {
      const pos = await getPosition();
      const lat = roundCoord(pos.coords.latitude);
      const lng = roundCoord(pos.coords.longitude);
      const acc = Number.isFinite(pos.coords.accuracy)
        ? Math.round(pos.coords.accuracy)
        : undefined;

      let cc: string | undefined;
      let city: string | undefined;
      try {
        const place = await resolvePlace(lat, lng);
        cc = place.cc;
        city = place.city;
      } catch {
        // Offline before geo assets were cached: still keep coordinates.
      }

      const location: ItemLocation = {
        v: 1,
        lat,
        lng,
        ...(acc !== undefined ? { acc } : {}),
        ...(cc ? { cc } : {}),
        ...(city ? { city } : {}),
        src: 'gps',
      };
      cachedFix = { at: Date.now(), location };
      return { ok: true, location: { ...location } };
    } catch (err: unknown) {
      const code = (err as { code?: number } | null)?.code;
      if (code === 1) return { ok: false, reason: 'denied' };
      if (code === 3) return { ok: false, reason: 'timeout' };
      return { ok: false, reason: 'unavailable' };
    }
  })().finally(() => {
    if (inFlight === task) inFlight = null;
  });

  inFlight = task;
  return task;
};
