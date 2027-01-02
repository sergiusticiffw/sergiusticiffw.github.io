import React, { useMemo, useState } from 'react';
import { FiMapPin } from 'react-icons/fi';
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
  const [savingHome, setSavingHome] = useState(false);
  const [checkingGps, setCheckingGps] = useState(false);

  const countries = useMemo(() => countryOptions(language), [language]);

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
    <div className="bg-white/[0.02] border border-white/[0.06] rounded-xl py-5 px-5 md:py-4 md:px-4 md:rounded-[10px]">
      <div className="flex items-center gap-2.5 mb-3 [&_svg]:text-lg [&_svg]:text-[var(--color-app-accent)]">
        <FiMapPin aria-hidden />
        <h3 className="text-base md:text-sm font-semibold text-app-primary m-0">
          {t('location.settingsTitle')}
        </h3>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="home-country-select"
            className="text-sm font-medium text-app-primary"
          >
            {t('location.homeCountry')}
          </label>
          <p className="m-0 text-xs text-app-muted leading-relaxed">
            {t('location.homeCountryDesc')}
          </p>
          <select
            id="home-country-select"
            value={home || ''}
            disabled={savingHome}
            onChange={(e) => void handleHomeChange(e.target.value)}
            className="mt-1 min-h-10 w-full rounded-lg border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-sm text-app-primary outline-none focus:border-[var(--color-app-accent)] disabled:opacity-50"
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
            <p className="m-0 mt-0.5 text-xs text-app-muted leading-relaxed">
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
            <p className="m-0 mt-0.5 text-xs text-app-muted leading-relaxed">
              {t('location.manualDesc')}
            </p>
          </div>
          <Switch
            checked={manual}
            onCheckedChange={handleManualToggle}
            aria-labelledby="manual-location-label"
          />
        </div>

        <p className="m-0 pt-2 border-t border-white/[0.06] text-[11px] text-app-muted/80 leading-relaxed">
          {t('location.attribution')}
        </p>
      </div>
    </div>
  );
};

export default LocationSettings;
