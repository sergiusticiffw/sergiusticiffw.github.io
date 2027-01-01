import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  FiCalendar,
  FiChevronRight,
  FiCompass,
  FiGlobe,
  FiMapPin,
  FiPlus,
  FiX,
} from 'react-icons/fi';
import { useExpenseData } from '@stores/expenseStore';
import { useApiClient } from '@shared/hooks/useApiClient';
import { useLocalization } from '@shared/context/localization';
import { useNotification } from '@shared/context/notification';
import { fetchExpenses as fetchExpensesService } from '@features/expenses/api/expenses';
import { formatMoney, getLocale } from '@shared/utils/utils';
import { notificationType } from '@shared/utils/constants';
import { countryName } from '@features/location/geo';
import {
  Trip,
  coversDay,
  localToday,
  periodLabel,
  suggestPeriods,
  tripStats,
  visibleTrips,
} from '@features/trips/model';
import { WORLD_SIZE, travelWorld } from '@features/trips/world';
import { useTrips } from '@features/trips/store';
import PageHeader from '@shared/components/Common/PageHeader';
import PageSkeleton from '@shared/components/Common/Skeleton';
import VaulDrawer from '@shared/components/VaulDrawer';
import { NoData } from '@shared/components/Common';
import {
  BTN_SUBMIT_CLASS,
  FAB_CLASS,
  PAGE_CONTAINER_CLASS,
} from '@shared/utils/layoutClasses';
import TripBudget from '@features/trips/components/TripBudget';
import TripDetail from '@features/trips/components/TripDetail';
import TripForm from '@features/trips/components/TripForm';
import TravelPromptBanner from '@features/trips/components/TravelPromptBanner';

const TripMap = React.lazy(
  () => import('@features/trips/components/TripMap')
);

const IGNORED_KEY = 'tripPeriodsIgnored';

const readIgnored = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(IGNORED_KEY) || '[]');
  } catch {
    return [];
  }
};

const Trips = () => {
  const { data, dataDispatch } = useExpenseData();
  const apiClient = useApiClient();
  const { t, language } = useLocalization();
  const showNotification = useNotification();
  const locale = getLocale(language);
  const { trips, home } = useTrips();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { trip?: string };

  const [draft, setDraft] = useState<Partial<Trip> | null>(null);
  const [createdId, setCreatedId] = useState('');
  const [ignored, setIgnored] = useState<string[]>(readIgnored);

  const noData = data.groupedData === null;
  const loading = data.loading;

  useEffect(() => {
    if (noData && apiClient) {
      fetchExpensesService(apiClient, dataDispatch);
    }
  }, [noData, apiClient, dataDispatch]);

  const today = localToday();
  const list = useMemo(
    () =>
      visibleTrips(trips).map((trip) => ({
        trip,
        stats: tripStats(data.raw || [], trip),
      })),
    [trips, data.raw]
  );

  const periods = useMemo(
    () =>
      suggestPeriods(data.raw || [], trips).filter(
        ({ start }) => !ignored.includes(start)
      ),
    [data.raw, trips, ignored]
  );

  const world = useMemo(
    () => travelWorld(data.raw || [], trips, home),
    [data.raw, trips, home]
  );

  const ignorePeriod = (start: string) => {
    const next = [...ignored, start];
    try {
      localStorage.setItem(IGNORED_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setIgnored(next);
  };

  if (loading && noData) {
    return (
      <div className={PAGE_CONTAINER_CLASS}>
        <PageSkeleton />
      </div>
    );
  }

  const selected = search?.trip
    ? list.find(({ trip }) => trip.id === search.trip)?.trip
    : undefined;

  if (selected) {
    return (
      <div className={PAGE_CONTAINER_CLASS}>
        <TripDetail
          key={selected.id}
          trip={selected}
          pickFirst={createdId === selected.id}
          onBack={() => {
            setCreatedId('');
            navigate({ to: '/expenses/trips', search: {} as never });
          }}
        />
      </div>
    );
  }

  const started = list.filter(({ trip }) => trip.start <= today);
  const totalDays = started.reduce((sum, { stats }) => sum + stats.days, 0);
  const worldPct = Math.round((world.ofWorld / WORLD_SIZE) * 100);

  return (
    <div className={PAGE_CONTAINER_CLASS}>
      <PageHeader title={t('trips.title')} />

      <div className="flex flex-col gap-6 pb-8">
        <TravelPromptBanner
          trips={trips}
          home={home}
          onStartTrip={(next) => setDraft(next)}
        />

        {/* Global Map + KPIs */}
        {started.length > 0 && (
          <div className="flex flex-col gap-4">
            <Suspense
              fallback={
                <div className="h-[280px] sm:h-[340px] w-full animate-pulse rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
              }
            >
              <TripMap countries={world.countries} points={world.points} />
            </Suspense>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-app-muted">
                  <FiCompass size={12} className="text-[var(--color-app-accent)]" aria-hidden />
                  {t('trips.title')}
                </div>
                <div className="mt-1 text-xl font-bold tabular-nums text-app-primary">
                  {started.length}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-app-muted">
                  <FiCalendar size={12} className="text-[var(--color-app-accent)]" aria-hidden />
                  {t('trips.days')}
                </div>
                <div className="mt-1 text-xl font-bold tabular-nums text-app-primary">
                  {totalDays}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-app-muted">
                  <FiGlobe size={12} className="text-[var(--color-app-accent)]" aria-hidden />
                  {t('trips.countries')}
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl font-bold tabular-nums text-app-primary">
                    {world.countries.length}
                  </span>
                  {world.ofWorld > 0 && (
                    <span className="text-xs text-app-muted tabular-nums">
                      {worldPct}%
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-app-muted">
                  <FiMapPin size={12} className="text-[var(--color-app-accent)]" aria-hidden />
                  {t('trips.cities')}
                </div>
                <div className="mt-1 text-xl font-bold tabular-nums text-app-primary">
                  {world.cities.length}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Suggested past trips from Travel category clusters */}
        {periods.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="m-0 text-xs font-semibold uppercase tracking-wider text-app-muted">
              {t('trips.suggestedTitle')}
            </h2>
            <div className="flex flex-col gap-2">
              {periods.slice(0, 4).map((period) => (
                <div
                  key={period.start}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-app-primary">
                      {periodLabel(
                        period.start,
                        period.end,
                        locale,
                        t('trips.since')
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-app-muted">
                      {t('trips.suggestedCount').replace(
                        '{n}',
                        String(period.count)
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({ start: period.start, end: period.end })
                      }
                      className="rounded-lg bg-[var(--color-app-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--color-btn-on-accent)] border-0 cursor-pointer"
                    >
                      {t('trips.createTrip')}
                    </button>
                    <button
                      type="button"
                      onClick={() => ignorePeriod(period.start)}
                      aria-label={t('trips.ignoreSuggestion')}
                      title={t('trips.ignoreSuggestion')}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] bg-transparent text-app-muted hover:text-app-primary cursor-pointer"
                    >
                      <FiX size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Trips list */}
        {list.length > 0 ? (
          <section className="flex flex-col gap-2.5">
            <h2 className="m-0 text-xs font-semibold uppercase tracking-wider text-app-muted">
              {t('trips.yourTrips')}
            </h2>
            <div className="flex flex-col gap-2.5">
              {list.map(({ trip, stats }) => {
                const isActive = coversDay(trip, today);
                const isUpcoming = trip.start > today;
                const countriesLabel = stats.countries
                  .map((cc) => countryName(cc, language))
                  .join(', ');
                return (
                  <button
                    key={trip.id}
                    type="button"
                    onClick={() =>
                      navigate({
                        to: '/expenses/trips',
                        search: { trip: trip.id } as never,
                      })
                    }
                    className={`w-full rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'border-[var(--color-border-accent)] bg-[color-mix(in_srgb,var(--color-app-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--color-app-accent)_14%,transparent)]'
                        : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-base font-semibold text-app-primary">
                            {trip.name}
                          </span>
                          {isActive && (
                            <span className="shrink-0 rounded-full bg-[var(--color-app-accent)]/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-app-accent)]">
                              {t('trips.active')}
                            </span>
                          )}
                          {isUpcoming && (
                            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-app-muted">
                              {t('trips.upcoming')}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs text-app-muted">
                          {periodLabel(
                            trip.start,
                            trip.end,
                            locale,
                            t('trips.since')
                          )}
                          {countriesLabel ? ` · ${countriesLabel}` : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <div className="text-right">
                          <div className="text-base font-bold tabular-nums text-app-primary">
                            {formatMoney(stats.total, { whole: true })}
                          </div>
                          {!isUpcoming && (
                            <div className="text-[11px] tabular-nums text-app-muted">
                              {formatMoney(stats.perDay, { whole: true })}{' '}
                              {t('trips.perDayLower')}
                            </div>
                          )}
                        </div>
                        <FiChevronRight className="text-app-muted" aria-hidden />
                      </div>
                    </div>
                    <TripBudget total={stats.total} budget={trip.budget} />
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          <NoData
            icon={<FiCompass />}
            title={t('trips.emptyTitle')}
            description={t('trips.emptyDesc')}
            action={{
              label: t('trips.newTrip'),
              onClick: () => setDraft({}),
            }}
          />
        )}
      </div>

      {/* Create Trip Drawer */}
      <VaulDrawer
        show={draft !== null}
        onClose={() => setDraft(null)}
        title={t('trips.newTrip')}
        footer={
          <button
            type="submit"
            form="trip-create-form"
            className={BTN_SUBMIT_CLASS}
          >
            {t('trips.createTrip')}
          </button>
        }
      >
        {draft !== null && (
          <TripForm
            formId="trip-create-form"
            initial={draft}
            hideSubmitButton
            onSaved={(saved) => {
              showNotification(t('trips.saved'), notificationType.SUCCESS);
              setDraft(null);
              const isPast = saved.start <= today;
              if (isPast) setCreatedId(saved.id);
              navigate({
                to: '/expenses/trips',
                search: { trip: saved.id } as never,
              });
            }}
          />
        )}
      </VaulDrawer>

      {/* FAB */}
      <button
        type="button"
        className={FAB_CLASS}
        onClick={() => setDraft({})}
        title={t('trips.newTrip')}
        aria-label={t('trips.newTrip')}
      >
        <FiPlus />
      </button>
    </div>
  );
};

export default Trips;
