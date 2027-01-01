import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localTodayString } from '@shared/utils/localDate';
import {
  Trip,
  coversDay,
  coversSpendDay,
  visibleTrips,
} from '@features/trips/model';
import { useTrips } from '@features/trips/store';
import { placeOf, withTrip } from '@features/trips/assign';
import { ItemLocation, parseLocation } from './model';
import { locateDevice, useLocationSettings } from './position';

export type LocationStatus = 'idle' | 'locating' | 'denied' | 'unavailable';

interface UseItemLocationOptions {
  formType: 'add' | 'edit';
  date: string;
  initialLoc?: unknown;
  enabled: boolean;
  /** When true, auto-matches and exposes trip assignment (expenses). */
  allowTrips?: boolean;
}

export interface UseItemLocationResult {
  location: ItemLocation | undefined;
  status: LocationStatus;
  autoEnabled: boolean;
  manualEnabled: boolean;
  matchingTrips: Trip[];
  allTrips: Trip[];
  selectedTripId: string | undefined;
  setManualPlace: (cc: string, city?: string) => void;
  setTripId: (tripId: string | undefined) => void;
  clearPlace: () => void;
  retryGps: () => void;
}

export const useItemLocation = ({
  formType,
  date,
  initialLoc,
  enabled,
  allowTrips = true,
}: UseItemLocationOptions): UseItemLocationResult => {
  const { auto: autoEnabled, manual: manualEnabled } = useLocationSettings();
  const { trips: rawTrips } = useTrips();
  const allTrips = useMemo(() => visibleTrips(rawTrips), [rawTrips]);

  const parsedInitial = useMemo(
    () => (formType === 'edit' ? parseLocation(initialLoc) : undefined),
    [formType, initialLoc]
  );

  const [place, setPlace] = useState<ItemLocation | undefined>(() =>
    placeOf(parsedInitial)
  );
  const [tripId, setTripIdState] = useState<string | undefined>(
    () => parsedInitial?.trip
  );
  const [status, setStatus] = useState<LocationStatus>('idle');

  // Track whether the user manually changed trip or place so auto-fill won't overwrite.
  const userTouchedTrip = useRef(formType === 'edit');
  const userTouchedPlace = useRef(formType === 'edit');

  // Re-sync when switching the edited item.
  const prevInitialKey = useRef<string>('');
  useEffect(() => {
    const key =
      formType === 'edit' ? JSON.stringify(parsedInitial ?? null) : '__add__';
    if (key === prevInitialKey.current) return;
    prevInitialKey.current = key;
    setPlace(placeOf(parsedInitial));
    setTripIdState(parsedInitial?.trip);
    userTouchedTrip.current = formType === 'edit';
    userTouchedPlace.current = formType === 'edit';
    setStatus('idle');
  }, [formType, parsedInitial]);

  const day = String(date || '').slice(0, 10);
  const isToday = day === localTodayString();

  // Trips relevant for the selected entry date (direct trip dates first, then spend window).
  const matchingTrips = useMemo(() => {
    if (!allowTrips || !day) return [];
    const direct = allTrips.filter((trip) => coversDay(trip, day));
    if (direct.length > 0) return direct;
    return allTrips.filter((trip) => coversSpendDay(trip, day));
  }, [allowTrips, allTrips, day]);

  // On add, automatically pick the active trip covering `date` unless user already chose.
  useEffect(() => {
    if (!enabled || !allowTrips || formType !== 'add') return;
    if (userTouchedTrip.current) return;
    const direct = allTrips.filter((trip) => coversDay(trip, day));
    if (direct.length === 1) {
      setTripIdState(direct[0].id);
      return;
    }
    const spend = allTrips.filter((trip) => coversSpendDay(trip, day));
    if (spend.length === 1) {
      setTripIdState(spend[0].id);
      return;
    }
    setTripIdState(undefined);
  }, [enabled, allowTrips, formType, allTrips, day]);

  // On add, capture GPS automatically ONLY when auto GPS is on AND date is today.
  useEffect(() => {
    if (!enabled || formType !== 'add' || !autoEnabled) return;
    if (userTouchedPlace.current) return;
    if (!isToday) {
      setPlace(undefined);
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('locating');
    void locateDevice().then((result) => {
      if (cancelled || userTouchedPlace.current) return;
      if (result.ok && result.location) {
        setPlace(result.location);
        setStatus('idle');
      } else {
        setStatus(result.reason === 'denied' ? 'denied' : 'unavailable');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, formType, autoEnabled, isToday]);

  const setManualPlace = useCallback((cc: string, city?: string) => {
    userTouchedPlace.current = true;
    const normalizedCc = cc.trim().toUpperCase();
    const normalizedCity = city?.trim() || '';
    if (!normalizedCc && !normalizedCity) {
      setPlace(undefined);
      setStatus('idle');
      return;
    }
    setPlace({
      v: 1,
      ...(normalizedCc ? { cc: normalizedCc } : {}),
      ...(normalizedCity ? { city: normalizedCity } : {}),
      src: 'manual',
    });
    setStatus('idle');
  }, []);

  const clearPlace = useCallback(() => {
    userTouchedPlace.current = true;
    setPlace(undefined);
    setStatus('idle');
  }, []);

  const setTripId = useCallback((nextId: string | undefined) => {
    userTouchedTrip.current = true;
    setTripIdState(nextId || undefined);
  }, []);

  const retryGps = useCallback(() => {
    userTouchedPlace.current = true;
    setStatus('locating');
    void locateDevice({ force: true }).then((result) => {
      if (result.ok && result.location) {
        setPlace(result.location);
        setStatus('idle');
      } else {
        setStatus(result.reason === 'denied' ? 'denied' : 'unavailable');
      }
    });
  }, []);

  const selectedTrip = useMemo(
    () => (tripId ? allTrips.find((t) => t.id === tripId) : undefined),
    [allTrips, tripId]
  );

  const location = useMemo(
    () => withTrip(place, allowTrips ? selectedTrip : undefined),
    [place, allowTrips, selectedTrip]
  );

  return {
    location,
    status,
    autoEnabled,
    manualEnabled,
    matchingTrips,
    allTrips,
    selectedTripId: selectedTrip?.id,
    setManualPlace,
    setTripId,
    clearPlace,
    retryGps,
  };
};
