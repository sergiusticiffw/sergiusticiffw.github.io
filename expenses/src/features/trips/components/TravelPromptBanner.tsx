import React, { useEffect, useState } from 'react';
import { FiCompass, FiHome, FiMapPin, FiX } from 'react-icons/fi';
import { useLocalization } from '@shared/context/localization';
import { useNotification } from '@shared/context/notification';
import { notificationType } from '@shared/utils/constants';
import { countryName } from '@features/location/geo';
import {
  locateDevice,
  useLocationSettings,
} from '@features/location/position';
import { Trip, activeTrip, localToday } from '@features/trips/model';
import { saveHomeCountry, saveTrip } from '@features/trips/store';

interface TravelPromptBannerProps {
  trips: Trip[];
  home: string | null;
  onStartTrip: (draft: Partial<Trip>) => void;
}

const DISMISS_PREFIX = 'tripPromptDismissed:';

const isDismissed = (key: string): boolean => {
  try {
    return localStorage.getItem(DISMISS_PREFIX + key) === '1';
  } catch {
    return false;
  }
};

const rememberDismiss = (key: string): void => {
  try {
    localStorage.setItem(DISMISS_PREFIX + key, '1');
  } catch {
    // ignore storage errors
  }
};

const TravelPromptBanner: React.FC<TravelPromptBannerProps> = ({
  trips,
  home,
  onStartTrip,
}) => {
  const { t, language } = useLocalization();
  const showNotification = useNotification();
  const { auto: autoLocation } = useLocationSettings();
  const [detectedCc, setDetectedCc] = useState<string>('');
  const [dismissedKey, setDismissedKey] = useState<string>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!autoLocation) return;
    let cancelled = false;
    void locateDevice({ silent: true }).then((result) => {
      if (!cancelled && result.ok && result.location?.cc) {
        setDetectedCc(result.location.cc.toUpperCase());
      }
    });
    return () => {
      cancelled = true;
    };
  }, [autoLocation]);

  // Wait until we know both the detected country and the user's synced home value.
  if (!autoLocation || !detectedCc || home === null) return null;

  const today = localToday();
  const year = today.slice(0, 4);
  const currentActive = activeTrip(trips, today);
  const placeName = countryName(detectedCc, language);

  type PromptKind =
    | { kind: 'setHome'; key: string }
    | { kind: 'startTrip'; key: string; suggestedName: string }
    | { kind: 'endTrip'; key: string; trip: Trip };

  const prompt: PromptKind | null = (() => {
    if (!home) {
      return { kind: 'setHome', key: `home:${detectedCc}` };
    }
    if (
      detectedCc !== home &&
      (!currentActive || !currentActive.countries.includes(detectedCc))
    ) {
      return {
        kind: 'startTrip',
        key: `start:${detectedCc}:${today}`,
        suggestedName: `${placeName} ${year}`,
      };
    }
    if (
      detectedCc === home &&
      currentActive &&
      currentActive.end === null &&
      !currentActive.countries.includes(home)
    ) {
      return {
        kind: 'endTrip',
        key: `end:${currentActive.id}:${today}`,
        trip: currentActive,
      };
    }
    return null;
  })();

  if (!prompt || dismissedKey === prompt.key || isDismissed(prompt.key)) {
    return null;
  }

  const dismiss = () => {
    rememberDismiss(prompt.key);
    setDismissedKey(prompt.key);
  };

  if (prompt.kind === 'setHome') {
    return (
      <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--color-border-accent)] bg-[color-mix(in_srgb,var(--color-app-accent)_10%,transparent)] px-4 py-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <FiHome
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-app-accent)]"
            aria-hidden
          />
          <div className="min-w-0">
            <p className="m-0 text-sm font-medium text-app-primary">
              {t('trips.promptSetHome').replace('{country}', placeName)}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await saveHomeCountry(detectedCc);
                    showNotification(
                      t('location.homeSaved'),
                      notificationType.SUCCESS
                    );
                  } catch {
                    showNotification(t('error.unknown'), notificationType.ERROR);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="cursor-pointer rounded-lg border-0 bg-[var(--color-app-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--color-btn-on-accent)] disabled:opacity-50"
              >
                {t('trips.promptSetHomeAction')}
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="cursor-pointer rounded-lg border border-white/15 bg-transparent px-3 py-1.5 text-xs text-app-secondary hover:text-app-primary"
              >
                {t('trips.promptDismiss')}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('trips.promptDismiss')}
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-app-muted hover:text-app-primary"
        >
          <FiX size={15} />
        </button>
      </div>
    );
  }

  if (prompt.kind === 'startTrip') {
    return (
      <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--color-border-accent)] bg-[color-mix(in_srgb,var(--color-app-accent)_10%,transparent)] px-4 py-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <FiCompass
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-app-accent)]"
            aria-hidden
          />
          <div className="min-w-0">
            <p className="m-0 text-sm font-medium text-app-primary">
              {t('trips.promptStartTrip')
                .replace('{country}', placeName)
                .replace('{name}', prompt.suggestedName)}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  dismiss();
                  onStartTrip({
                    name: prompt.suggestedName,
                    countries: [detectedCc],
                    start: today,
                    end: null,
                  });
                }}
                className="cursor-pointer rounded-lg border-0 bg-[var(--color-app-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--color-btn-on-accent)]"
              >
                {t('trips.promptStartAction')}
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="cursor-pointer rounded-lg border border-white/15 bg-transparent px-3 py-1.5 text-xs text-app-secondary hover:text-app-primary"
              >
                {t('trips.promptDismiss')}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('trips.promptDismiss')}
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-app-muted hover:text-app-primary"
        >
          <FiX size={15} />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--color-border-accent)] bg-[color-mix(in_srgb,var(--color-app-accent)_10%,transparent)] px-4 py-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <FiMapPin
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-app-accent)]"
          aria-hidden
        />
        <div className="min-w-0">
          <p className="m-0 text-sm font-medium text-app-primary">
            {t('trips.promptEndTrip')
              .replace('{country}', placeName)
              .replace('{name}', prompt.trip.name)}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                saveTrip({ ...prompt.trip, end: today });
                dismiss();
                showNotification(t('trips.saved'), notificationType.SUCCESS);
              }}
              className="cursor-pointer rounded-lg border-0 bg-[var(--color-app-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--color-btn-on-accent)]"
            >
              {t('trips.promptEndAction')}
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="cursor-pointer rounded-lg border border-white/15 bg-transparent px-3 py-1.5 text-xs text-app-secondary hover:text-app-primary"
            >
              {t('trips.promptDismiss')}
            </button>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('trips.promptDismiss')}
        className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-app-muted hover:text-app-primary"
      >
        <FiX size={15} />
      </button>
    </div>
  );
};

export default TravelPromptBanner;
