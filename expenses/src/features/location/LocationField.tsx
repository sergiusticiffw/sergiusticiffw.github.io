import React, { useEffect, useMemo, useState } from 'react';
import { FiCompass, FiMapPin, FiRefreshCw, FiX } from 'react-icons/fi';
import { useLocalization } from '@shared/context/localization';
import { citiesOf, countryName, countryOptions, type City } from './geo';
import type { ItemLocation } from './model';
import type { LocationStatus } from './useItemLocation';
import type { Trip } from '@features/trips/model';

interface TripChipsProps {
  trips: Trip[];
  selectedTripId?: string;
  onSelect: (tripId: string | undefined) => void;
}

/** Compact pill chips to attach or detach an expense to a Trip. */
export const TripChips: React.FC<TripChipsProps> = ({
  trips,
  selectedTripId,
  onSelect,
}) => {
  const { t } = useLocalization();
  if (trips.length === 0) return null;

  return (
    <div className="mb-3 flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-app-secondary">
        <FiCompass className="h-3.5 w-3.5 text-[var(--color-app-accent)]" aria-hidden />
        <span>{t('location.tripLabel')}</span>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {trips.map((trip) => {
          const active = trip.id === selectedTripId;
          return (
            <button
              key={trip.id}
              type="button"
              onClick={() => onSelect(active ? undefined : trip.id)}
              aria-pressed={active}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-transparent bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)]'
                  : 'border-white/12 bg-white/[0.05] text-app-secondary hover:bg-white/[0.1] hover:text-app-primary'
              }`}
            >
              <span>{trip.name}</span>
              {active && <FiX className="h-3 w-3 opacity-80" aria-hidden />}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface LocationFieldProps {
  location?: ItemLocation;
  status: LocationStatus;
  autoEnabled: boolean;
  manualEnabled: boolean;
  /** True only for new entries dated today, where grabbing live GPS makes sense. */
  allowGpsRefresh?: boolean;
  onManualChange: (cc: string, city?: string) => void;
  onClear: () => void;
  onRetryGps: () => void;
}

export const LocationField: React.FC<LocationFieldProps> = ({
  location,
  status,
  autoEnabled,
  manualEnabled,
  allowGpsRefresh = false,
  onManualChange,
  onClear,
  onRetryGps,
}) => {
  const { t, language } = useLocalization();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cities, setCities] = useState<City[]>([]);

  const hasPlace = !!(
    location &&
    location.src !== 'trip' &&
    (location.cc || location.city || Number.isFinite(location.lat))
  );

  const selectedCc = hasPlace ? location?.cc || '' : '';
  const selectedCity = hasPlace ? location?.city || '' : '';

  const countries = useMemo(() => countryOptions(language), [language]);

  const showPicker = manualEnabled || pickerOpen;

  useEffect(() => {
    if (!showPicker || !selectedCc) {
      setCities([]);
      return;
    }
    let cancelled = false;
    void citiesOf(selectedCc)
      .then((list) => {
        if (!cancelled) setCities(list);
      })
      .catch(() => {
        if (!cancelled) setCities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [showPicker, selectedCc]);

  // Hide completely unless the item has a place, GPS is actively locating/errored,
  // or the user explicitly enabled the manual place picker.
  if (!manualEnabled && !hasPlace && status === 'idle') {
    return null;
  }

  const placeLabel = (() => {
    if (!hasPlace || !location) return '';
    const parts: string[] = [];
    if (location.city) parts.push(location.city);
    if (location.cc) parts.push(countryName(location.cc, language));
    if (parts.length > 0) return parts.join(', ');
    if (Number.isFinite(location.lat) && Number.isFinite(location.lng)) {
      return `${location.lat!.toFixed(4)}, ${location.lng!.toFixed(4)}`;
    }
    return '';
  })();

  return (
    <div className="mb-3 flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-xs text-app-secondary">
          <FiMapPin
            className="h-3.5 w-3.5 shrink-0 text-[var(--color-app-accent)]"
            aria-hidden
          />
          {status === 'locating' ? (
            <span className="truncate text-app-muted">
              {t('location.locating')}
            </span>
          ) : placeLabel ? (
            <span className="truncate font-medium text-app-primary">
              {placeLabel}
            </span>
          ) : status === 'denied' ? (
            <span className="truncate text-amber-300/90">
              {t('location.permissionDenied')}
            </span>
          ) : status === 'unavailable' ? (
            <span className="truncate text-app-muted">
              {t('location.unavailable')}
            </span>
          ) : (
            <span className="truncate text-app-muted">
              {t('location.none')}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {autoEnabled && allowGpsRefresh && (
            <button
              type="button"
              onClick={onRetryGps}
              disabled={status === 'locating'}
              title={t('location.refreshGps')}
              aria-label={t('location.refreshGps')}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-app-muted transition-colors hover:bg-white/[0.08] hover:text-app-primary disabled:opacity-40"
            >
              <FiRefreshCw
                className={`h-3.5 w-3.5 ${status === 'locating' ? 'animate-spin' : ''}`}
                aria-hidden
              />
            </button>
          )}
          {!manualEnabled && !pickerOpen && (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="cursor-pointer rounded-lg border border-white/12 bg-white/[0.05] px-2 py-1 text-[11px] font-medium text-app-secondary hover:bg-white/[0.1] hover:text-app-primary"
            >
              {t('location.pickPlace')}
            </button>
          )}
          {hasPlace && (
            <button
              type="button"
              onClick={onClear}
              title={t('common.clear')}
              aria-label={t('common.clear')}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-app-muted transition-colors hover:bg-white/[0.08] hover:text-app-primary"
            >
              <FiX className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      {showPicker && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            value={selectedCc}
            onChange={(e) => onManualChange(e.target.value, '')}
            aria-label={t('location.country')}
            className="min-h-9 w-full rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 text-xs text-app-primary outline-none focus:border-[var(--color-app-accent)]"
          >
            <option value="">{t('location.selectCountry')}</option>
            {countries.map((c) => (
              <option key={c.cc} value={c.cc}>
                {c.name}
              </option>
            ))}
          </select>

          {selectedCc && (
            <div>
              <input
                type="text"
                list={`cities-${selectedCc}`}
                value={selectedCity}
                onChange={(e) => onManualChange(selectedCc, e.target.value)}
                placeholder={t('location.cityPlaceholder')}
                aria-label={t('location.city')}
                className="min-h-9 w-full rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 text-xs text-app-primary outline-none placeholder:text-app-placeholder focus:border-[var(--color-app-accent)]"
              />
              {cities.length > 0 && (
                <datalist id={`cities-${selectedCc}`}>
                  {cities.slice(0, 200).map((city) => (
                    <option key={city.name} value={city.name} />
                  ))}
                </datalist>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
