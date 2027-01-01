import { useMemo, useState } from 'react';
import { FiCheck } from 'react-icons/fi';
import { useAuthState } from '@shared/context/context';
import { useExpenseData } from '@stores/expenseStore';
import { useNotification } from '@shared/context/notification';
import { useLocalization } from '@shared/context/localization';
import { getCategories, notificationType } from '@shared/utils/constants';
import { formatDate, formatMoney } from '@shared/utils/utils';
import { assignToTrip } from '@features/trips/assign';
import { Trip, tripCandidates } from '@features/trips/model';
import { useTrips } from '@features/trips/store';
import { countryName } from '@features/location/geo';
import { CategoryIcon, cn } from '@shared/ui';
import { Loader } from '@shared/components/Common';
import { BTN_SUBMIT_CLASS } from '@shared/utils/layoutClasses';

interface TripPickerProps {
  trip: Trip;
  onDone: () => void;
}

/** Chooses which expenses belong to a trip. Nothing changes until saved. */
const TripPicker = ({ trip, onDone }: TripPickerProps) => {
  const { token } = useAuthState();
  const { data, dataDispatch } = useExpenseData();
  const { trips } = useTrips();
  const showNotification = useNotification();
  const { t, language } = useLocalization();
  const categories = getCategories();

  const [includeAll, setIncludeAll] = useState(false);
  const [snapshotRaw] = useState(() => data.raw || []);
  const candidates = useMemo(
    () => tripCandidates(snapshotRaw, trip, trips, includeAll),
    [snapshotRaw, trip, trips, includeAll]
  );

  const [picked, setPicked] = useState<Set<string>>(() => {
    const initial = tripCandidates(snapshotRaw, trip, trips, false);
    return new Set(
      initial.filter((entry) => entry.checked).map((entry) => entry.item.id)
    );
  });
  const [saving, setSaving] = useState(false);

  const chosen = candidates.filter(({ item }) => picked.has(item.id));
  const total = chosen.reduce(
    (sum, { item }) => sum + (parseFloat(item.sum) || 0),
    0
  );
  const allSelected =
    candidates.length > 0 && chosen.length === candidates.length;

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };

  const toggleAll = () => {
    if (allSelected) {
      const next = new Set(picked);
      candidates.forEach(({ item }) => next.delete(item.id));
      setPicked(next);
    } else {
      const next = new Set(picked);
      candidates.forEach(({ item }) => next.add(item.id));
      setPicked(next);
    }
  };

  const save = async () => {
    const allCandidates = tripCandidates(snapshotRaw, trip, trips, true);
    const changes = allCandidates
      .map(({ item }) => ({
        id: item.id,
        inTrip: picked.has(item.id),
        was: item.loc?.trip === trip.id,
      }))
      .filter((change) => change.inTrip !== change.was);
    if (!changes.length) {
      onDone();
      return;
    }

    setSaving(true);
    try {
      await assignToTrip(trip, changes, token, dataDispatch, snapshotRaw);
      showNotification(t('trips.expensesSaved'), notificationType.SUCCESS);
      onDone();
    } catch (error) {
      showNotification(
        (error as Error)?.message || t('error.unknown'),
        notificationType.ERROR
      );
      setSaving(false);
    }
  };

  const categoryLabel = (cat?: string) =>
    categories.find((c) => c.value === cat)?.label || '';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 text-sm font-medium text-app-secondary truncate">
          {trip.name}
        </p>
        <button
          type="button"
          onClick={() => setIncludeAll((v) => !v)}
          className="shrink-0 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-app-secondary hover:bg-white/[0.1] cursor-pointer"
        >
          {includeAll ? t('trips.pickerTravelOnly') : t('trips.pickerAllCategories')}
        </button>
      </div>

      {candidates.length > 0 ? (
        <>
          <div className="flex items-center justify-between text-xs text-app-muted">
            <span className="tabular-nums">
              {t('trips.pickerSelected')
                .replace('{picked}', String(chosen.length))
                .replace('{total}', String(candidates.length))}
              {chosen.length > 0 ? ` · ${formatMoney(total)}` : ''}
            </span>
            <button
              type="button"
              onClick={toggleAll}
              className="border-0 bg-transparent p-0 text-xs font-medium text-[var(--color-app-accent)] cursor-pointer"
            >
              {allSelected ? t('trips.pickerClearAll') : t('trips.pickerSelectAll')}
            </button>
          </div>

          <div className="flex max-h-[52vh] flex-col divide-y divide-white/[0.07] overflow-y-auto rounded-2xl border border-white/[0.08] bg-[var(--color-app-bg)]">
            {candidates.map(({ item }) => {
              const selected = picked.has(item.id);
              const place = [
                item.loc?.city,
                item.loc?.cc && countryName(item.loc.cc, language),
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggle(item.id)}
                  className={cn(
                    'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors cursor-pointer border-0',
                    selected
                      ? 'bg-[var(--color-app-accent)]/12'
                      : 'bg-transparent hover:bg-white/[0.04]'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                      selected
                        ? 'border-[var(--color-app-accent)] bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)]'
                        : 'border-white/25 bg-transparent text-transparent'
                    )}
                    aria-hidden
                  >
                    <FiCheck size={13} />
                  </span>
                  <CategoryIcon categoryId={item.cat} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-app-primary">
                      {item.dsc || categoryLabel(item.cat) || t('common.noDescription')}
                    </div>
                    <div className="mt-0.5 text-xs text-app-muted">
                      {formatDate(item.dt)}
                      {place ? ` · ${place}` : ''}
                    </div>
                  </div>
                  <div className="shrink-0 text-sm font-semibold tabular-nums text-app-primary">
                    {formatMoney(item.sum)}
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={save}
            className={BTN_SUBMIT_CLASS}
          >
            {saving ? <Loader variant="on-button" /> : t('common.save')}
          </button>
        </>
      ) : (
        <p className="m-0 py-6 text-center text-sm text-app-muted">
          {t('trips.pickerEmpty')}
        </p>
      )}
    </div>
  );
};

export default TripPicker;
