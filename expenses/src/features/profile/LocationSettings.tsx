import React, { useMemo, useState } from 'react';
import { FiChevronDown, FiChevronUp, FiMapPin } from 'react-icons/fi';
import { useLocalization } from '@shared/context/localization';
import { useNotification } from '@shared/context/notification';
import { notificationType } from '@shared/utils/constants';
import { Switch } from '@shared/ui';
import { countryOptions } from '@features/location/geo';
import {
  locateDevice,
  setAutoLocation,
  setManualLocation,
  useLocationSettings,
} from '@features/location/position';
import {
  flushPreferencesPush,
  schedulePreferencesPush,
} from '@features/profile/preferencesSync';
import { saveHomeCountry, useTrips } from '@features/trips/store';

const LocationSettings: React.FC = () => {
  const { t, language } = useLocalization();
  const showNotification = useNotification();
  const { auto, manual } = useLocationSettings();
  const { home } = useTrips();
  const [open, setOpen] = useState(false);
  const [savingHome, setSavingHome] = useState(false);
  const [checkingGps, setCheckingGps] = useState(false);

  const countries = useMemo(() => countryOptions(language), [language]);

  const homeName = useMemo(
    () => (home ? countries.find((c) => c.cc === home)?.name || home : ''),
    [countries, home]
  );

  const summary = useMemo(() => {
    const parts: string[] = [];
    if (homeName) parts.push(homeName);
    if (auto) parts.push('GPS');
    return parts.join(' · ');
  }, [homeName, auto]);

  const handleHomeChange = async (cc: string) => {
    setSavingHome(true);
    try {
      await saveHomeCountry(cc);
      showNotification(t('location.homeSaved'), notificationType.SUCCESS);
    } catch {
      showNotification(t('error.unknown'), notificationType.ERROR);
    } finally {
      setSavingHome(false);
    }
  };

  const handleAutoToggle = async (checked: boolean) => {
    if (!checked) {
      setAutoLocation(false);
      schedulePreferencesPush({ locationAuto: false });
      void flushPreferencesPush();
      return;
    }
    setCheckingGps(true);
    try {
      const result = await locateDevice({ force: true });
      if (result.ok) {
        setAutoLocation(true);
        schedulePreferencesPush({ locationAuto: true });
        void flushPreferencesPush();
        showNotification(t('location.gpsEnabled'), notificationType.SUCCESS);
      } else {
        setAutoLocation(false);
        showNotification(
          result.reason === 'denied'
            ? t('location.permissionDenied')
            : t('location.unavailable'),
          notificationType.ERROR
        );
      }
    } finally {
      setCheckingGps(false);
    }
  };

  const handleManualToggle = (checked: boolean) => {
    setManualLocation(checked);
    schedulePreferencesPush({ locationManual: checked });
    void flushPreferencesPush();
  };

  return (
    <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl overflow-hidden md:rounded-[10px] transition-colors active:border-white/10">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="w-full flex items-center justify-between gap-2.5 py-5 px-5 md:py-4 md:px-4 text-left bg-transparent border-none cursor-pointer [&_svg]:text-lg md:[&_svg]:text-base [&_svg]:shrink-0"
        aria-expanded={open}
      >
        <div className="flex items-center gap-2.5 min-w-0 [&_svg]:text-[var(--color-app-accent)]">
          <FiMapPin aria-hidden />
          <h3 className="text-base md:text-sm font-semibold text-app-primary m-0 tracking-tight">
            {t('location.settingsTitle')}
          </h3>
        </div>
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          {!open && summary && (
            <span className="max-w-[150px] truncate text-xs text-app-muted">
              {summary}
            </span>
          )}
          {open ? (
            <FiChevronUp className="text-app-muted" aria-hidden />
          ) : (
            <FiChevronDown className="text-app-muted" aria-hidden />
          )}
        </div>
      </button>

      {open && (
        <div className="px-5 pb-4 pt-0 md:px-4 md:pb-4 border-t border-white/[0.06]">
          <div className="pt-3.5 md:pt-3 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="home-country-select"
                  className="block text-sm font-medium text-app-primary"
                >
                  {t('location.homeCountry')}
                </label>
                <p className="m-0 mt-0.5 text-xs text-app-muted leading-snug">
                  {t('location.homeCountryDesc')}
                </p>
              </div>
              <select
                id="home-country-select"
                value={home || ''}
                disabled={savingHome}
                onChange={(e) => void handleHomeChange(e.target.value)}
                className="min-h-9 w-36 shrink-0 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 text-sm text-app-primary outline-none focus:border-[var(--color-app-accent)] disabled:opacity-50"
              >
                <option value="">{t('location.selectCountry')}</option>
                {countries.map((c) => (
                  <option key={c.cc} value={c.cc}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <div className="min-w-0 flex-1">
                <span
                  id="auto-location-label"
                  className="block text-sm font-medium text-app-primary"
                >
                  {t('location.autoGpsTitle')}
                </span>
                <p className="m-0 mt-0.5 text-xs text-app-muted leading-snug">
                  {t('location.autoGpsDesc')}
                </p>
              </div>
              <Switch
                checked={auto}
                onCheckedChange={(v) => void handleAutoToggle(v)}
                disabled={checkingGps}
                aria-labelledby="auto-location-label"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
              <div className="min-w-0 flex-1">
                <span
                  id="manual-location-label"
                  className="block text-sm font-medium text-app-primary"
                >
                  {t('location.manualTitle')}
                </span>
                <p className="m-0 mt-0.5 text-xs text-app-muted leading-snug">
                  {t('location.manualDesc')}
                </p>
              </div>
              <Switch
                checked={manual}
                onCheckedChange={handleManualToggle}
                aria-labelledby="manual-location-label"
              />
            </div>

            <p className="m-0 pt-2 border-t border-white/[0.06] text-[11px] text-app-muted/75 leading-snug">
              {t('location.attribution')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default LocationSettings;
