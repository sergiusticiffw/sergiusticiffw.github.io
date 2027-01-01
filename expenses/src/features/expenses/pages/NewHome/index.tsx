import { lazy, Suspense, useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useAuthState } from '@shared/context/context';
import { useExpenseData } from '@stores/expenseStore';
import { useTripsEnabled } from '@stores/settingsStore';
import { useNotification } from '@shared/context/notification';
import { useLocalization } from '@shared/context/localization';
import { useChartsThemeSync } from '@shared/context/highcharts';
import {
  buildNavigableMonths,
  deleteNode,
  formatMoney,
  hasTag,
  parseMonthString,
} from '@shared/utils/utils';
import { getCategories, notificationType } from '@shared/utils/constants';
import { localizeMonthKey } from '@shared/utils/monthLabel';
import { usePendingSyncIds } from '@shared/hooks/usePendingSyncIds';
import { useHorizontalMonthSwipe } from '@shared/hooks/useHorizontalMonthSwipe';
import { useDebouncedValue } from '@shared/hooks/useDebouncedValue';
import TransactionFilters, { DateRangeValue } from '@features/expenses/components/Home/TransactionFilters';
import { matchesTextFilter } from '@shared/utils/filterMatch';
import VoiceEntryButton from '@features/expenses/components/Home/VoiceEntryButton';
import { TransactionsList } from '@shared/components/TransactionsList';
import { HeroSpendCard } from '@shared/components/HeroSpendCard';
import MonthNavBar from '@shared/components/MonthNavBar';
import BudgetRings from '@features/expenses/components/budgets/BudgetRings';
import CalendarView from '@features/expenses/components/CalendarView';
import FamilySharedSpend from '@features/expenses/components/Charts/FamilySharedSpend';
import FamilyGoalsProgress from '@features/expenses/components/Charts/FamilyGoalsProgress';
import VaulDrawer from '@shared/components/VaulDrawer';
import TransactionForm from '@features/expenses/components/TransactionForm';
import {
  Loader,
  DeleteConfirmDrawer,
  NoData,
} from '@shared/components/Common';
import PageSkeleton from '@shared/components/Common/Skeleton';
import { PAGE_CONTAINER_CLASS, BTN_SUBMIT_CLASS, FAB_CLASS } from '@shared/utils/layoutClasses';
import { IconButton, cn } from '@shared/ui';
import {
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiDollarSign,
  FiList,
  FiCalendar,
  FiMap,
} from 'react-icons/fi';
import { TransactionOrIncomeItem } from '@shared/type/types';
import { fetchExpenses as fetchExpensesService } from '@features/expenses/api/expenses';
import { useApiClient } from '@shared/hooks/useApiClient';
import { hasCoordinates, inMapView, type MapViewBox } from '@features/location/model';

const SpendHeat = lazy(() => import('@features/location/SpendHeat'));

/**
 * Month to open on. `months` is newest first, so future-dated records sit at
 * the front; pick the current calendar month, or the closest month before it.
 */
const defaultMonthIndex = (months: string[]): number => {
  if (months.length === 0) return 0;
  const now = new Date();
  const current = now.getFullYear() * 12 + now.getMonth();
  const index = months.findIndex((label) => {
    const date = parseMonthString(label);
    return !!date && date.getFullYear() * 12 + date.getMonth() <= current;
  });
  // Only future months exist: the last one is the closest to today.
  return index === -1 ? months.length - 1 : index;
};

/**
 * With filters on, jump to the newest month that still has matching rows.
 * Without filters, keep the calendar "today" month even when that month has
 * no registrations — do not fall back to the newest recorded month.
 */
const resolveMonthIndex = (
  months: string[],
  groupedData: Record<string, unknown[]> | null | undefined,
  filtersActive: boolean
): number => {
  if (!filtersActive) return defaultMonthIndex(months);
  if (!groupedData) return defaultMonthIndex(months);
  const index = months.findIndex((key) => {
    const rows = groupedData[key];
    return Array.isArray(rows) && rows.length > 0;
  });
  return index === -1 ? defaultMonthIndex(months) : index;
};

const NewHome = () => {
  useChartsThemeSync();
  const showNotification = useNotification();
  const { t, language } = useLocalization();
  const { token } = useAuthState();
  const { data, dataDispatch } = useExpenseData();
  const noData = data.groupedData === null;
  const loading = data.loading;
  const [searchText, setSearchText] = useState(data.textFilter ?? '');
  const debouncedSearchText = useDebouncedValue(searchText, 280);
  const [selectedCategory, setSelectedCategory] = useState(data.category ?? '');
  const [selectedTag, setSelectedTag] = useState(data.selectedTag ?? '');
  const [selectedTrip, setSelectedTrip] = useState(data.tripFilter ?? '');
  const [dateRange, setDateRange] = useState<DateRangeValue>(data.dateRange ?? null);
  const [showDeleteModal, setShowDeleteModal] = useState<string | false>(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addFormValues, setAddFormValues] = useState<Record<string, string>>(
    {}
  );
  const [focusedItem, setFocusedItem] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [transactionFormSubmitting, setTransactionFormSubmitting] =
    useState(false);
  const [activeView, setActiveView] = useState<'list' | 'calendar' | 'map'>('list');
  const [mapViewBox, setMapViewBox] = useState<MapViewBox | null>(null);
  const tripsEnabled = useTripsEnabled();
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  useEffect(() => {
    if (!tripsEnabled && activeView === 'map') {
      setActiveView('list');
    }
  }, [tripsEnabled, activeView]);
  const apiClient = useApiClient();
  const location = useLocation();
  const navigate = useNavigate();
  const routePrefill = (
    location.state as
      | {
          prefill?: {
            field_category?: string;
            field_description?: string;
            field_amount?: string;
            field_date?: string;
          };
        }
      | undefined
  )?.prefill;

  useEffect(() => {
    if (!routePrefill) return;
    setAddFormValues({
      ...(routePrefill.field_category
        ? { field_category: routePrefill.field_category }
        : {}),
      ...(routePrefill.field_description
        ? { field_description: routePrefill.field_description }
        : {}),
      ...(routePrefill.field_amount
        ? { field_amount: routePrefill.field_amount }
        : {}),
      ...(routePrefill.field_date
        ? { field_date: routePrefill.field_date }
        : {}),
    });
    setShowAddModal(true);
    navigate({ to: location.pathname, replace: true, state: {} });
  }, [routePrefill, navigate, location.pathname]);

  // Event-driven pending sync tracking (no polling) - for expenses
  const pendingSyncIds = usePendingSyncIds(['expense']);

  useEffect(() => {
    if (noData && apiClient) {
      fetchExpensesService(apiClient, dataDispatch);
    }
  }, [noData, apiClient, dataDispatch]);

  // Update filters in context (text is debounced to avoid refiltering every keystroke)
  useEffect(() => {
    dataDispatch({
      type: 'FILTER_DATA',
      category: selectedCategory,
      textFilter: debouncedSearchText,
      selectedTag: selectedTag,
      tripFilter: selectedTrip,
      dateRange: dateRange ?? null,
    });
  }, [
    debouncedSearchText,
    selectedCategory,
    selectedTag,
    selectedTrip,
    dateRange,
    dataDispatch,
  ]);

  const items = data.filtered || data;
  const localizedCategories = getCategories();

  // Contiguous months (newest first), including future empty months for calendar nav
  const months = useMemo(
    () =>
      buildNavigableMonths(
        items.groupedData ? Object.keys(items.groupedData) : []
      ),
    [items.groupedData]
  );
  const [currentMonthIndex, setCurrentMonthIndex] = useState(() =>
    defaultMonthIndex(months)
  );
  // True until the month list has loaded (or after a filter change), so the
  // first non-empty list opens on the current month, not the newest record.
  const pendingMonthReset = useRef(true);

  // Ensure currentMonthIndex is valid when months array changes
  useEffect(() => {
    if (months.length > 0) {
      // If current index is out of bounds, reset to 0
      if (currentMonthIndex >= months.length) {
        setCurrentMonthIndex(0);
      }
    } else {
      setCurrentMonthIndex(0);
    }
  }, [months, currentMonthIndex]);

  const currentMonth = months[currentMonthIndex] || months[0] || '';

  const hasDateRangeFilter = !!(dateRange?.start && dateRange?.end);
  const storeHasDateRange = !!(data.dateRange?.start && data.dateRange?.end);
  // Immediate for UI (empty states / hero); store uses debouncedSearchText.
  const filtersActive = !!(
    searchText ||
    selectedCategory ||
    selectedTag ||
    selectedTrip ||
    hasDateRangeFilter
  );
  // Keys that actually have rows — used so a filter jump still runs when the
  // contiguous nav range is unchanged (e.g. match only in the oldest month).
  const dataMonthsSignature = useMemo(() => {
    const gd = items.groupedData;
    if (!gd) return '';
    return Object.keys(gd)
      .filter((key) => (gd[key]?.length ?? 0) > 0)
      .sort()
      .join('|');
  }, [items.groupedData]);

  // Mark a month jump after store filters settle (FILTER_DATA), not on every
  // keystroke before the filtered groupedData is ready.
  useEffect(() => {
    pendingMonthReset.current = true;
  }, [
    data.textFilter,
    data.category,
    data.selectedTag,
    data.tripFilter,
    data.dateRange?.start,
    data.dateRange?.end,
  ]);

  const monthsSignature = months.join('|');
  useEffect(() => {
    if (!pendingMonthReset.current || months.length === 0) return;

    const storeFiltersActive = !!(
      data.textFilter ||
      data.category ||
      data.selectedTag ||
      data.tripFilter ||
      storeHasDateRange
    );
    // Wait until debounced/local filter inputs match the store so we resolve
    // against the filtered (or cleared) groupedData, not a stale snapshot.
    const storeReady =
      (data.textFilter ?? '') === debouncedSearchText &&
      (data.category ?? '') === selectedCategory &&
      (data.selectedTag ?? '') === selectedTag &&
      (data.tripFilter ?? '') === selectedTrip &&
      storeHasDateRange === hasDateRangeFilter;
    if (!storeReady) return;

    pendingMonthReset.current = false;
    setCurrentMonthIndex(
      resolveMonthIndex(months, items.groupedData, storeFiltersActive)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on month/filter signatures
  }, [
    monthsSignature,
    dataMonthsSignature,
    data.textFilter,
    data.category,
    data.selectedTag,
    data.tripFilter,
    data.dateRange?.start,
    data.dateRange?.end,
    debouncedSearchText,
    selectedCategory,
    selectedTag,
    selectedTrip,
    hasDateRangeFilter,
    storeHasDateRange,
  ]);

  const handleEdit = (id: string) => {
    const item = items.groupedData[currentMonth].find(
      (item: TransactionOrIncomeItem) => item.id === id
    );
    setFocusedItem({
      nid: item.id,
      field_date: item.dt,
      field_amount: item.sum,
      field_category: item.cat,
      field_description: item.dsc,
      ...(item.loc ? { loc: item.loc } : {}),
    });
    setShowEditModal(true);
  };

  const handleDelete = (id: string, token: string) => {
    setIsSubmitting(true);
    deleteNode(
      id,
      token,
      (response: Response) => {
        if (response.ok) {
          showNotification(
            t('notification.transactionDeleted'),
            notificationType.SUCCESS
          );
          setIsSubmitting(false);
        } else {
          showNotification(t('error.unknown'), notificationType.ERROR);
          setIsSubmitting(false);
        }
        setShowDeleteModal(false);
        // Don't fetch - UI already updated by deleteNode
      },
      dataDispatch
    );
  };

  // Month slice: store already filtered by category/text/date; keep a local
  // pass for live (pre-debounce) search and tag safety.
  const filteredTransactions = useMemo(() => {
    const monthTransactions = items.groupedData?.[currentMonth] || [];
    const liveSearch = searchText.trim();

    return monthTransactions.filter((transaction: TransactionOrIncomeItem) => {
      if (
        liveSearch &&
        !matchesTextFilter(transaction, liveSearch, localizedCategories)
      ) {
        return false;
      }

      if (selectedTag && !hasTag(transaction, selectedTag)) {
        return false;
      }

      return true;
    });
  }, [
    items.groupedData,
    currentMonth,
    searchText,
    selectedTag,
    localizedCategories,
  ]);

  const hasFilters = filtersActive;

  // Calculate stats based on filtered transactions
  const filteredTotal = filteredTransactions.reduce(
    (sum, transaction) =>
      sum +
      (typeof transaction.sum === 'string'
        ? parseFloat(transaction.sum)
        : transaction.sum),
    0
  );

  // Get income for current month (only shown when no filters are active)
  const incomeTotals = data.incomeTotals;
  const monthIncome = incomeTotals ? incomeTotals[currentMonth] || 0 : 0;

  const displayTotal = hasFilters
    ? filteredTotal
    : items.totals?.[currentMonth] || 0;
  const displayIncome = monthIncome;
  const displayProfit = parseFloat(
    (monthIncome - (items.totals?.[currentMonth] || 0)).toFixed(2)
  );

  const prevMonthKey =
    currentMonthIndex < months.length - 1 ? months[currentMonthIndex + 1] : null;
  const prevMonthTotal = prevMonthKey
    ? items.totals?.[prevMonthKey] || 0
    : 0;

  const monthDate = currentMonth ? new Date(`${currentMonth} 1`) : new Date();
  const now = new Date();
  const isCurrentMonth =
    monthDate.getFullYear() === now.getFullYear() &&
    monthDate.getMonth() === now.getMonth();
  const daysInMonth = new Date(
    monthDate.getFullYear(),
    monthDate.getMonth() + 1,
    0
  ).getDate();
  const today = now.getDate();
  const daysLeft = isCurrentMonth ? Math.max(0, daysInMonth - today) : null;

  // Month-over-month change. While the month is still running, compare against
  // the previous month up to the same day, otherwise a partial month is always
  // compared with a full one and looks like a big saving.
  const sumUpToDay = (txs: TransactionOrIncomeItem[], maxDay: number) =>
    txs.reduce((sum, tx) => {
      const day = parseInt(String(tx.dt || '').slice(8, 10), 10);
      if (!day || day > maxDay) return sum;
      return sum + (parseFloat(String(tx.sum)) || 0);
    }, 0);
  const paceAdjusted = isCurrentMonth && !hasFilters;
  const deltaCurrent = paceAdjusted
    ? sumUpToDay(items.groupedData?.[currentMonth] || [], today)
    : displayTotal;
  const deltaPrevious =
    paceAdjusted && prevMonthKey
      ? sumUpToDay(items.groupedData?.[prevMonthKey] || [], today)
      : prevMonthTotal;
  const deltaPct =
    deltaPrevious > 0 && !hasFilters
      ? (((deltaCurrent - deltaPrevious) / deltaPrevious) * 100).toFixed(1)
      : null;
  const deltaSuffix = paceAdjusted
    ? t('ux.vsLastMonthSoFar')
    : t('ux.vsLastMonth');

  const deleteItem = useMemo(() => {
    if (!showDeleteModal) return null;
    const tx = filteredTransactions.find(
      (item: TransactionOrIncomeItem) => item.id === showDeleteModal
    );
    return tx
      ? { variant: 'expense' as const, dt: tx.dt, dsc: tx.dsc, sum: tx.sum, cat: tx.cat }
      : null;
  }, [showDeleteModal, filteredTransactions]);

  const handleMonthSwipe = useCallback(
    (direction: 'prev' | 'next') => {
      if (direction === 'prev' && currentMonthIndex < months.length - 1) {
        setCurrentMonthIndex(currentMonthIndex + 1);
      } else if (direction === 'next' && currentMonthIndex > 0) {
        setCurrentMonthIndex(currentMonthIndex - 1);
      }
    },
    [currentMonthIndex, months.length]
  );

  const monthSwipeHandlers = useHorizontalMonthSwipe(
    handleMonthSwipe,
    activeView === 'calendar' && !filterPanelOpen && !showAddModal && !showEditModal && !showDeleteModal
  );

  const viewToggle = (
    <>
      <IconButton
        size="sm"
        aria-label={t('ux.listView')}
        aria-pressed={activeView === 'list'}
        className={cn(
          activeView === 'list' &&
            'bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)] hover:bg-[var(--color-app-accent-hover)] hover:text-[var(--color-btn-on-accent)]'
        )}
        onClick={() => {
          setMapViewBox(null);
          setActiveView('list');
        }}
      >
        <FiList />
      </IconButton>
      <IconButton
        size="sm"
        aria-label={t('ux.calendarView')}
        aria-pressed={activeView === 'calendar'}
        className={cn(
          activeView === 'calendar' &&
            'bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)] hover:bg-[var(--color-app-accent-hover)] hover:text-[var(--color-btn-on-accent)]'
        )}
        onClick={() => {
          setMapViewBox(null);
          setActiveView('calendar');
        }}
      >
        <FiCalendar />
      </IconButton>
      {tripsEnabled && (
        <IconButton
          size="sm"
          aria-label={t('ux.mapView')}
          aria-pressed={activeView === 'map'}
          className={cn(
            activeView === 'map' &&
              'bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)] hover:bg-[var(--color-app-accent-hover)] hover:text-[var(--color-btn-on-accent)]'
          )}
          onClick={() => {
            setMapViewBox(null);
            setActiveView('map');
          }}
        >
          <FiMap />
        </IconButton>
      )}
    </>
  );

  const mapPinnedTransactions = useMemo(
    () => filteredTransactions.filter((tx) => hasCoordinates(tx.loc)),
    [filteredTransactions]
  );

  const mapVisibleTransactions = useMemo(
    () =>
      mapViewBox
        ? mapPinnedTransactions.filter((tx) => inMapView(tx.loc, mapViewBox))
        : mapPinnedTransactions,
    [mapPinnedTransactions, mapViewBox]
  );

  useEffect(() => {
    setMapViewBox(null);
  }, [currentMonth]);

  return (
    <div className={PAGE_CONTAINER_CLASS}>
      {/* Delete Drawer (Vaul) */}
      <DeleteConfirmDrawer
        open={!!showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() =>
          showDeleteModal && handleDelete(showDeleteModal, token)
        }
        title={t('transaction.deleteTransaction')}
        message={t('modal.deleteTransaction')}
        isSubmitting={isSubmitting}
        item={deleteItem}
      />

      {/* Edit Transaction Drawer */}
      <VaulDrawer
        show={showEditModal}
        onClose={(e) => {
          e.preventDefault();
          setShowEditModal(false);
          setFocusedItem({});
        }}
        title={t('transactionForm.editTransaction')}
        footer={
          <div className="flex flex-col gap-2">
            <button
              type="submit"
              form="transaction-form-edit"
              disabled={transactionFormSubmitting}
              className={BTN_SUBMIT_CLASS}
            >
              {transactionFormSubmitting ? (
                <Loader variant="on-button" />
              ) : (
                <>
                  <FiEdit2 />
                  <span>{t('transactionForm.editTitle')}</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <TransactionForm
          formType="edit"
          values={focusedItem}
          hideSubmitButton={true}
          onFormReady={(_submitHandler, submitting) => {
            setTransactionFormSubmitting(submitting);
          }}
          onSuccess={() => {
            setShowEditModal(false);
            setFocusedItem({});
          }}
        />
      </VaulDrawer>

      {/* Add Drawer */}
      <VaulDrawer
        show={showAddModal}
        onClose={(e) => {
          e.preventDefault();
          setShowAddModal(false);
          setAddFormValues({});
        }}
        title={t('transactionForm.addTransaction')}
        footer={
          <button
            type="submit"
            form="transaction-form-add"
            disabled={transactionFormSubmitting}
            className={BTN_SUBMIT_CLASS}
          >
            {transactionFormSubmitting ? (
              <Loader variant="on-button" />
            ) : (
              <>
                <FiPlus />
                <span>{t('transactionForm.title')}</span>
              </>
            )}
          </button>
        }
      >
        <TransactionForm
          key={`add-${addFormValues.field_category || ''}-${addFormValues.field_description || ''}`}
          formType="add"
          values={addFormValues}
          hideSubmitButton={true}
          onFormReady={(_submitHandler, isSubmitting) => {
            setTransactionFormSubmitting(isSubmitting);
          }}
          onSuccess={() => {
            setShowAddModal(false);
            setAddFormValues({});
          }}
        />
      </VaulDrawer>

      {loading ? (
        <PageSkeleton />
      ) : noData ? (
        <NoData
          icon={<FiDollarSign />}
          title={t('home.noData')}
          description={t('home.noDataDesc')}
        />
      ) : (
        <>
          <div {...monthSwipeHandlers}>
            <div className="pt-6">
              <HeroSpendCard
                title={
                  currentMonth
                    ? localizeMonthKey(currentMonth, language)
                    : t('home.title')
                }
                meta={`${filteredTransactions.length} ${filteredTransactions.length === 1 ? t('common.transaction') : t('common.transactions')}`}
                label={
                  isCurrentMonth ? t('home.spentThisMonth') : t('ux.spent')
                }
                amount={formatMoney(displayTotal, { whole: true })}
                deltaLabel={
                  deltaPct != null
                    ? `${Number(deltaPct) >= 0 ? '+' : ''}${deltaPct}% ${deltaSuffix}`
                    : undefined
                }
                deltaPositive={
                  deltaPct != null ? Number(deltaPct) <= 0 : undefined
                }
                footer={
                  !hasFilters && isCurrentMonth && daysLeft != null
                    ? `${daysLeft} ${t('home.daysLeft')}`
                    : undefined
                }
                // Income/Net are month totals — hide while expense filters are on
                // so they are not read as filtered savings.
                balance={
                  hasFilters
                    ? undefined
                    : {
                        incomeLabel: t('common.income'),
                        income: formatMoney(displayIncome, { whole: true }),
                        netLabel: t('ux.net'),
                        net: `${Math.round(displayProfit) > 0 ? '+' : ''}${formatMoney(displayProfit, { whole: true })}`,
                        netHint:
                          displayIncome > 0
                            ? `${Math.round((displayProfit / displayIncome) * 100)}% ${t('home.saved')}`
                            : undefined,
                      }
                }
              />
            </div>

            <BudgetRings monthLabel={currentMonth} visible={!hasFilters} />

            {/* Search / filters — before view tabs */}
            <div className="mb-6">
              <TransactionFilters
                searchValue={searchText}
                categoryValue={selectedCategory}
                selectedTag={selectedTag}
                tripValue={selectedTrip}
                dateRange={dateRange}
                onDateRangeChange={setDateRange}
                categories={localizedCategories}
                onSearchChange={setSearchText}
                onCategoryChange={setSelectedCategory}
                onTagChange={setSelectedTag}
                onTripChange={setSelectedTrip}
                onClearFilters={() => {
                  setSearchText('');
                  setSelectedCategory('');
                  setSelectedTag('');
                  setSelectedTrip('');
                  setDateRange(null);
                }}
                onFilterPanelOpenChange={setFilterPanelOpen}
                onJumpToMonth={(monthKey) => {
                  const idx = months.indexOf(monthKey);
                  if (idx >= 0) setCurrentMonthIndex(idx);
                }}
              />
            </div>

            {/* Content - List, Calendar, or Map */}
            {activeView === 'list' ? (
              filteredTransactions.length === 0 ? (
                <div>
                  <div className="flex items-center justify-end gap-1 mb-2">
                    {viewToggle}
                  </div>
                  <NoData
                    icon={<FiDollarSign />}
                    title={t('home.noTransactionsFound')}
                    description={
                      hasFilters
                        ? t('home.tryDifferentFilters')
                        : t('home.noDataDesc')
                    }
                    action={
                      hasFilters
                        ? {
                            label: t('common.clearFilters'),
                            onClick: () => {
                              setSearchText('');
                              setSelectedCategory('');
                              setSelectedTag('');
                              setSelectedTrip('');
                              setDateRange(null);
                            },
                          }
                        : undefined
                    }
                  />
                </div>
              ) : (
                <div>
                  <TransactionsList
                    transactions={filteredTransactions.map((tx) => ({
                      ...tx,
                      dsc: tx.dsc ?? '',
                    }))}
                    pendingSyncIds={pendingSyncIds}
                    onEdit={handleEdit}
                    onDelete={(id) => setShowDeleteModal(id)}
                    groupByDay
                    toolbarEnd={viewToggle}
                  />
                </div>
              )
            ) : activeView === 'map' ? (
              <div className="mb-8 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  {mapPinnedTransactions.length > 0 ? (
                    <span className="text-xs text-app-muted">
                      {t('location.mapInView')
                        .replace('{shown}', String(mapVisibleTransactions.length))
                        .replace('{total}', String(mapPinnedTransactions.length))}
                    </span>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center justify-end gap-1">
                    {viewToggle}
                  </div>
                </div>
                <Suspense
                  fallback={
                    <div className="h-[300px] sm:h-[340px] w-full animate-pulse rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
                  }
                >
                  <SpendHeat
                    items={filteredTransactions}
                    onViewChange={setMapViewBox}
                  />
                </Suspense>
                {mapVisibleTransactions.length > 0 && (
                  <TransactionsList
                    transactions={mapVisibleTransactions.map((tx) => ({
                      ...tx,
                      dsc: tx.dsc ?? '',
                    }))}
                    pendingSyncIds={pendingSyncIds}
                    onEdit={handleEdit}
                    onDelete={(id) => setShowDeleteModal(id)}
                    groupByDay
                  />
                )}
              </div>
            ) : (
              <div className="mb-8">
                <div className="flex items-center justify-end gap-1 mb-2">
                  {viewToggle}
                </div>
                {filteredTransactions.length === 0 &&
                (hasFilters || !currentMonth) ? (
                  <NoData
                    icon={<FiDollarSign />}
                    title={t('home.noTransactionsFound')}
                    description={
                      hasFilters
                        ? t('home.tryDifferentFilters')
                        : t('home.noDataDesc')
                    }
                    action={
                      hasFilters
                        ? {
                            label: t('common.clearFilters'),
                            onClick: () => {
                              setSearchText('');
                              setSelectedCategory('');
                              setSelectedTag('');
                              setSelectedTrip('');
                              setDateRange(null);
                            },
                          }
                        : undefined
                    }
                  />
                ) : (
                  <CalendarView
                    transactions={filteredTransactions}
                    currentMonth={currentMonth}
                    pendingSyncIds={pendingSyncIds}
                    onMonthChange={handleMonthSwipe}
                    onEdit={handleEdit}
                    onDelete={(id) => setShowDeleteModal(id)}
                    categoryFilter={selectedCategory}
                    dateRange={dateRange}
                    selectedTag={selectedTag}
                    hidePartnerSpend={searchText !== ''}
                  />
                )}
                <div className="mt-8 flex flex-col gap-8">
                  <FamilySharedSpend
                    monthLabel={currentMonth}
                    monthNavigation={false}
                  />
                  <FamilyGoalsProgress monthLabel={currentMonth} />
                </div>
              </div>
            )}
          </div>

          {/* Month nav: always on list/map; on calendar only md+ (mobile uses swipe). Hidden when filter panel open */}
          {!filterPanelOpen &&
            (activeView === 'list' ||
              activeView === 'calendar' ||
              activeView === 'map') && (
            <MonthNavBar
              className={activeView === 'calendar' ? 'hidden md:flex' : 'flex'}
              onPrevious={() => setCurrentMonthIndex(currentMonthIndex + 1)}
              onNext={() => setCurrentMonthIndex(currentMonthIndex - 1)}
              previousDisabled={currentMonthIndex >= months.length - 1}
              nextDisabled={currentMonthIndex <= 0}
            />
          )}

          {/* FAB - hidden when filter panel is open to avoid overlap */}
          {!filterPanelOpen && (
            <button
              className={FAB_CLASS}
              onClick={() => {
                setAddFormValues({});
                setShowAddModal(true);
              }}
              title={t('transactionForm.addTransaction')}
              aria-label={t('transactionForm.addTransaction')}
            >
              <FiPlus />
            </button>
          )}
        </>
      )}

      {!loading && !filterPanelOpen && (
        <VoiceEntryButton stacked={!noData} kind="expense" />
      )}
    </div>
  );
};

export default NewHome;
