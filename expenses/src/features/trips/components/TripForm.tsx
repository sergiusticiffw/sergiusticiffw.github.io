import React, { useMemo, useState } from 'react';
import { FiX } from 'react-icons/fi';
import { countryName, countryOptions } from '@features/location/geo';
import {
  Trip,
  localToday,
  newTripId,
  suggestTripName,
} from '@features/trips/model';
import { saveTrip } from '@features/trips/store';
import { useLocalization } from '@shared/context/localization';
import { BTN_SUBMIT_CLASS } from '@shared/utils/layoutClasses';

interface TripFormProps {
  initial?: Partial<Trip>;
  submitLabel?: string;
  formId?: string;
  hideSubmitButton?: boolean;
  onSaved: (trip: Trip) => void;
}

const inputClass =
  'w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2.5 text-sm text-app-primary outline-none transition-colors focus:border-[var(--color-app-accent)]/60 focus:ring-2 focus:ring-[var(--color-app-accent)]/25 [&_option]:bg-[var(--color-app-bg)] [&_option]:text-app-primary';

const labelClass = 'block text-xs font-medium text-app-secondary mb-1.5';

const TripForm: React.FC<TripFormProps> = ({
  initial,
  submitLabel,
  formId = 'trip-form',
  hideSubmitButton = false,
  onSaved,
}) => {
  const { t, language } = useLocalization();
  const options = useMemo(() => countryOptions(language), [language]);
  const [countries, setCountries] = useState<string[]>(
    initial?.countries || []
  );
  const [start, setStart] = useState(initial?.start || localToday());
  const [end, setEnd] = useState(initial?.end ?? '');
  const [from, setFrom] = useState(initial?.from || initial?.start || localToday());
  const [to, setTo] = useState(initial?.to ?? initial?.end ?? '');
  const [budget, setBudget] = useState(
    initial?.budget ? String(initial.budget) : ''
  );
  const [typedName, setTypedName] = useState(initial?.name || '');
  const [error, setError] = useState('');

  const suggestedName = suggestTripName(countries[0] || '', start, language);
  const name = typedName || suggestedName;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!name.trim()) {
      setError(t('trips.errorNameRequired'));
      return;
    }
    if (!start) {
      setError(t('trips.errorStartRequired'));
      return;
    }
    if (end && end < start) {
      setError(t('trips.errorEndBeforeStart'));
      return;
    }
    const spendFrom = from || start;
    const spendTo = to || end || '';
    if (spendFrom > start) {
      setError(t('trips.errorFromAfterStart'));
      return;
    }
    if (spendTo && spendTo < spendFrom) {
      setError(t('trips.errorToBeforeFrom'));
      return;
    }
    const amount = budget.trim() ? parseFloat(budget) : 0;
    if (budget.trim() && (!Number.isFinite(amount) || amount < 0)) {
      setError(t('trips.errorBudgetInvalid'));
      return;
    }

    const trip: Trip = {
      id: initial?.id || newTripId(),
      name: name.trim(),
      countries,
      start,
      end: end || null,
      ...(spendFrom !== start ? { from: spendFrom } : {}),
      ...(spendTo && spendTo !== (end || '') ? { to: spendTo } : {}),
      ...(amount > 0 ? { budget: amount } : {}),
      updated: 0,
    };
    const saved = saveTrip(trip);
    onSaved(saved);
  };

  return (
    <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <label htmlFor="trip-name" className={labelClass}>
          {t('trips.formName')}
        </label>
        <input
          id="trip-name"
          type="text"
          value={typedName}
          maxLength={80}
          placeholder={suggestedName || t('trips.formNamePlaceholder')}
          onChange={(e) => setTypedName(e.target.value)}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="trip-country" className={labelClass}>
          {t('trips.formCountries')}
        </label>
        {countries.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {countries.map((cc) => (
              <button
                key={cc}
                type="button"
                aria-label={`${t('common.delete')} ${countryName(cc, language)}`}
                onClick={() =>
                  setCountries(countries.filter((other) => other !== cc))
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-border-accent)] bg-[var(--color-app-accent)]/15 px-2.5 py-1 text-xs font-medium text-[var(--color-app-accent)] cursor-pointer"
              >
                <span>{countryName(cc, language)}</span>
                <FiX size={13} aria-hidden />
              </button>
            ))}
          </div>
        )}
        <select
          id="trip-country"
          value=""
          onChange={(e) => {
            if (e.target.value && !countries.includes(e.target.value)) {
              setCountries([...countries, e.target.value]);
            }
          }}
          className={inputClass}
        >
          <option value="">{t('trips.formAddCountry')}</option>
          {options
            .filter((country) => !countries.includes(country.cc))
            .map((country) => (
              <option key={country.cc} value={country.cc}>
                {country.name}
              </option>
            ))}
        </select>
      </div>

      <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 flex flex-col gap-3">
        <p className="m-0 text-xs font-semibold uppercase tracking-wider text-app-muted">
          {t('trips.formTripDates')}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="trip-start" className={labelClass}>
              {t('trips.formFirstDay')}
            </label>
            <input
              id="trip-start"
              type="date"
              required
              value={start}
              onChange={(e) => {
                const next = e.target.value;
                if (from === start) setFrom(next);
                setStart(next);
              }}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="trip-end" className={labelClass}>
              {t('trips.formLastDay')}
            </label>
            <input
              id="trip-end"
              type="date"
              value={end}
              min={start}
              onChange={(e) => {
                const next = e.target.value;
                if (to === end) setTo(next);
                setEnd(next);
              }}
              className={inputClass}
            />
          </div>
        </div>
        <p className="m-0 text-xs text-app-muted">{t('trips.formTripDatesHint')}</p>
      </div>

      <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5 flex flex-col gap-3">
        <p className="m-0 text-xs font-semibold uppercase tracking-wider text-app-muted">
          {t('trips.formExpenseDates')}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="trip-from" className={labelClass}>
              {t('trips.formFrom')}
            </label>
            <input
              id="trip-from"
              type="date"
              value={from}
              max={start}
              onChange={(e) => setFrom(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="trip-to" className={labelClass}>
              {t('trips.formUntil')}
            </label>
            <input
              id="trip-to"
              type="date"
              value={to}
              min={from || start}
              onChange={(e) => setTo(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
        <p className="m-0 text-xs text-app-muted">
          {t('trips.formExpenseDatesHint')}
        </p>
      </div>

      <div>
        <label htmlFor="trip-budget" className={labelClass}>
          {t('trips.formBudget')}
        </label>
        <input
          id="trip-budget"
          type="number"
          min="0"
          step="any"
          inputMode="decimal"
          placeholder="0"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          className={inputClass}
        />
      </div>

      {error && (
        <p className="m-0 text-xs text-[var(--color-expense)]" role="alert">
          {error}
        </p>
      )}

      {!hideSubmitButton && (
        <button type="submit" className={BTN_SUBMIT_CLASS}>
          {submitLabel || t('common.save')}
        </button>
      )}
    </form>
  );
};

export default TripForm;
