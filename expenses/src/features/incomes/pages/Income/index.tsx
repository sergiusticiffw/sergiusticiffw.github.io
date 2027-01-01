import PageSkeleton from '@shared/components/Common/Skeleton';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import IncomeForm from '@features/incomes/components/Income/IncomeForm';
import VoiceEntryButton from '@features/expenses/components/Home/VoiceEntryButton';
import {
  deleteNode,
  formatMoney,
  getMonthsInRange,
  getMonthsPassed,
  hasTag,
} from '@shared/utils/utils';
import { useAuthState } from '@shared/context/context';
import { useExpenseData } from '@stores/expenseStore';
import { useNotification } from '@shared/context/notification';
import { useLocalization } from '@shared/context/localization';
import { useChartsThemeSync } from '@shared/context/highcharts';
import VaulDrawer from '@shared/components/VaulDrawer';
import MonthNavBar from '@shared/components/MonthNavBar';
import IncomeTable from '@features/incomes/components/Income/IncomeTable';
import IncomeFilters from '@features/incomes/components/Income/IncomeFilters';
import CalendarView from '@features/expenses/components/CalendarView';
import YearIncomeAverageTrend from '@features/incomes/components/Income/YearIncomeAverageTrend';
import IncomeExpensesPerYearBarChart from '@features/incomes/components/Income/IncomeExpensesPerYearBarChart';
import { usePendingSyncIds } from '@shared/hooks/usePendingSyncIds';
import { useHorizontalMonthSwipe } from '@shared/hooks/useHorizontalMonthSwipe';
import { useDebouncedValue } from '@shared/hooks/useDebouncedValue';
import {
  PageHeader,
  Loader,
  StatCard,
  StatsGrid,
  DeleteConfirmDrawer,
  NoData,
} from '@shared/components/Common';
import { PAGE_CONTAINER_CLASS, BTN_SUBMIT_CLASS, FAB_CLASS } from '@shared/utils/layoutClasses';
import { IconButton, cn } from '@shared/ui';
import { notificationType } from '@shared/utils/constants';
import { TransactionOrIncomeItem } from '@shared/type/types';
import { matchesTextFilter } from '@shared/utils/filterMatch';
import {
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
  FiDollarSign,
  FiList,
  FiCalendar,
} from 'react-icons/fi';

const ENGLISH_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const getMonthKey = (dt: string) => {
  const date = new Date(dt);
  return `${ENGLISH_MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
};

const parseMonthKey = (monthKey: string) => {
  const [name, year] = monthKey.split(' ');
  const monthIndex = ENGLISH_MONTH_NAMES.indexOf(
    name as (typeof ENGLISH_MONTH_NAMES)[number]
  );
  return new Date(parseInt(year, 10), monthIndex, 1).getTime();
};
import { fetchExpenses as fetchExpensesService } from '@features/expenses/api/expenses';
import { useApiClient } from '@shared/hooks/useApiClient';

const Income = () => {
  useChartsThemeSync();
  const showNotification = useNotification();
  const { t } = useLocalization();
  const { token } = useAuthState();
  const [showDeleteModal, setShowDeleteModal] = useState<string | false>(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [isNewModal, setIsNewModal] = useState(false);
  const [addFormValues, setAddFormValues] = useState<Record<string, string>>({});
  const [incomeFormSubmitting, setIncomeFormSubmitting] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const routePrefill = (
    location.state as
      | {
          prefill?: {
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
    setIsNewModal(true);
    setShowEditModal(true);
    navigate({ to: location.pathname, replace: true, state: {} });
  }, [routePrefill, navigate, location.pathname]);
  const { data, dataDispatch } = useExpenseData();
  const noData = data.groupedData === null;
  const loading = data.loading;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [nrOfItemsToShow, setNrOfItemsToShow] = useState(10);
  const [activeView, setActiveView] = useState<'list' | 'calendar'>('list');
  const [currentMonthIndex, setCurrentMonthIndex] = useState(0);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filters, setFilters] = useState<{
    textFilter: string;
    selectedTag: string;
    dateRange: { start: string; end: string } | null;
  }>({
    textFilter: '',
    selectedTag: '',
    dateRange: null,
  });
  const debouncedTextFilter = useDebouncedValue(filters.textFilter, 280);
  const apiClient = useApiClient();

  // Event-driven pending sync tracking (no polling)
  const pendingSyncIds = usePendingSyncIds(['income']);

  useEffect(() => {
    if (noData && apiClient) {
      fetchExpensesService(apiClient, dataDispatch);
    }
  }, [noData, apiClient, dataDispatch]);

  const [focusedItem, setFocusedItem] = useState({
    nid: '',
    field_date: '',
    field_amount: '',
    field_description: '',
  });

  // Filter income data based on current filters (text debounced)
  const filteredIncomeData = useMemo(() => {
    if (!data.incomeData) return [];

    return data.incomeData.filter((item: TransactionOrIncomeItem) => {
      if (
        debouncedTextFilter &&
        !matchesTextFilter(item, debouncedTextFilter)
      ) {
        return false;
      }

      if (filters.selectedTag) {
        if (!hasTag(item, filters.selectedTag)) {
          return false;
        }
      }

      if (filters.dateRange?.start && filters.dateRange?.end) {
        if (!item.dt) return false;
        const y = new Date(item.dt).getFullYear();
        const m = String(new Date(item.dt).getMonth() + 1).padStart(2, '0');
        const d = String(new Date(item.dt).getDate()).padStart(2, '0');
        const itemDate = `${y}-${m}-${d}`;
        if (
          itemDate < filters.dateRange.start ||
          itemDate > filters.dateRange.end
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    data.incomeData,
    debouncedTextFilter,
    filters.selectedTag,
    filters.dateRange,
  ]);

  const groupedIncomeByMonth = useMemo(() => {
    const grouped: Record<string, TransactionOrIncomeItem[]> = {};
    filteredIncomeData.forEach((item: TransactionOrIncomeItem) => {
      if (!item.dt) return;
      const month = getMonthKey(item.dt);
      if (!grouped[month]) {
        grouped[month] = [];
      }
      grouped[month].push(item);
    });
    Object.values(grouped).forEach((items) => {
      items.sort(
        (a, b) => new Date(b.dt).getTime() - new Date(a.dt).getTime()
      );
    });
    return grouped;
  }, [filteredIncomeData]);

  const incomeMonths = useMemo(
    () =>
      Object.keys(groupedIncomeByMonth).sort(
        (a, b) => parseMonthKey(b) - parseMonthKey(a)
      ),
    [groupedIncomeByMonth]
  );

  useEffect(() => {
    if (incomeMonths.length > 0) {
      if (currentMonthIndex >= incomeMonths.length) {
        setCurrentMonthIndex(0);
      }
    } else {
      setCurrentMonthIndex(0);
    }
  }, [incomeMonths, currentMonthIndex]);

  const currentMonth = incomeMonths[currentMonthIndex] || incomeMonths[0] || '';
  const currentMonthIncome = groupedIncomeByMonth[currentMonth] || [];

  const hasActiveFilters = !!(
    filters.textFilter ||
    filters.selectedTag ||
    (filters.dateRange?.start && filters.dateRange?.end)
  );
  const storeFiltersActive = !!(
    debouncedTextFilter ||
    filters.selectedTag ||
    (filters.dateRange?.start && filters.dateRange?.end)
  );

  // Open on the current month once data is available, as Home does. Index 0 is
  // the newest month with data, which can be a future-dated record.
  const openedOnCurrentMonth = useRef(false);
  useEffect(() => {
    if (openedOnCurrentMonth.current || incomeMonths.length === 0) return;
    openedOnCurrentMonth.current = true;
    if (storeFiltersActive) return;
    const now = new Date();
    const todayKey = `${ENGLISH_MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`;
    const index = incomeMonths.indexOf(todayKey);
    if (index > 0) setCurrentMonthIndex(index);
  }, [incomeMonths, storeFiltersActive]);

  // With filters on, incomeMonths only has matching months — open newest hit.
  useEffect(() => {
    if (storeFiltersActive && incomeMonths.length > 0) {
      setCurrentMonthIndex(0);
    }
  }, [
    debouncedTextFilter,
    filters.selectedTag,
    filters.dateRange,
    storeFiltersActive,
    incomeMonths.length,
  ]);

  const handleFilterChange = useCallback(
    (newFilters: {
      textFilter: string;
      selectedTag: string;
      dateRange?: { start: string; end: string } | null;
    }) => {
      setFilters((prev) => {
        const hasFilterChanged =
          newFilters.textFilter !== prev.textFilter ||
          newFilters.selectedTag !== prev.selectedTag ||
          (newFilters.dateRange !== undefined && JSON.stringify(newFilters.dateRange) !== JSON.stringify(prev.dateRange));

        if (hasFilterChanged) {
          setNrOfItemsToShow(20);
        }

        return {
          textFilter: newFilters.textFilter,
          selectedTag: newFilters.selectedTag,
          dateRange: newFilters.dateRange !== undefined ? newFilters.dateRange : prev.dateRange,
        };
      });
    },
    []
  );

  const handleEdit = useCallback(
    (id: string) => {
      const item = data.incomeData.find(
        (item: TransactionOrIncomeItem) => item.id === id
      );
      setFocusedItem({
        nid: item.id,
        field_date: item.dt,
        field_amount: item.sum,
        field_description: item.dsc,
        ...(item.loc ? { loc: item.loc } : {}),
      });
      setShowEditModal(true);
    },
    [data.incomeData]
  );

  const handleDelete = useCallback(
    (id: string, token: string) => {
      setIsSubmitting(true);
      deleteNode(
        id,
        token,
        (response) => {
          if (response.ok) {
            showNotification(
              t('notification.incomeDeleted'),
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
    },
    [dataDispatch, showNotification, t]
  );

  const handleClearChangedItem = useCallback(
    (id: string) => {
      dataDispatch({ type: 'CLEAR_CHANGED_ITEM', id });
    },
    [dataDispatch]
  );

  const deleteItem = useMemo(() => {
    if (!showDeleteModal) return null;
    const income = data.incomeData?.find(
      (item: TransactionOrIncomeItem) => item.id === showDeleteModal
    );
    return income
      ? { variant: 'income' as const, dt: income.dt, dsc: income.dsc, sum: income.sum }
      : null;
  }, [showDeleteModal, data.incomeData]);

  // Calculate income statistics based on filtered data
  const totalIncome =
    filteredIncomeData?.reduce(
      (sum: number, item: TransactionOrIncomeItem) =>
        sum + parseFloat(item.sum || '0'),
      0
    ) || 0;
  const currentMonthTotal = useMemo(
    () =>
      currentMonthIncome.reduce(
        (sum, item) => sum + parseFloat(item.sum || '0'),
        0
      ),
    [currentMonthIncome]
  );
  // Newest-first months: index+1 is the prior calendar month with income.
  const previousMonthKey =
    currentMonthIndex < incomeMonths.length - 1
      ? incomeMonths[currentMonthIndex + 1]
      : '';
  const previousMonthTotal = useMemo(() => {
    if (!previousMonthKey) return null;
    const items = groupedIncomeByMonth[previousMonthKey] || [];
    return items.reduce((sum, item) => sum + parseFloat(item.sum || '0'), 0);
  }, [previousMonthKey, groupedIncomeByMonth]);
  const totalRecords = filteredIncomeData?.length || 0;

  const months = useMemo(() => {
    if (filters.dateRange?.start && filters.dateRange?.end) {
      return getMonthsInRange(filters.dateRange.start, filters.dateRange.end);
    }
    // Average over the span of the income history itself (not the oldest
    // record of any kind), otherwise the average is diluted by older expenses.
    const incomeDates: string[] = (data.incomeData || [])
      .map((item: TransactionOrIncomeItem) => String(item.dt || ''))
      .filter(Boolean);
    const firstDay = incomeDates.length
      ? incomeDates.reduce((min, d) => (d < min ? d : min), incomeDates[0])
      : data.raw[data.raw.length - 1]?.dt;
    return firstDay
      ? parseFloat(getMonthsPassed(firstDay as string).toFixed(2))
      : 1;
  }, [filters.dateRange, data.raw, data.incomeData]);

  const averageIncome = totalIncome / Math.max(1, months);

  const handleMonthSwipe = useCallback(
    (direction: 'prev' | 'next') => {
      if (direction === 'prev' && currentMonthIndex < incomeMonths.length - 1) {
        setCurrentMonthIndex(currentMonthIndex + 1);
      } else if (direction === 'next' && currentMonthIndex > 0) {
        setCurrentMonthIndex(currentMonthIndex - 1);
      }
    },
    [currentMonthIndex, incomeMonths.length]
  );

  const monthSwipeHandlers = useHorizontalMonthSwipe(
    handleMonthSwipe,
    activeView === 'calendar' && !filterPanelOpen && !noData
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
        onClick={() => setActiveView('list')}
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
        onClick={() => setActiveView('calendar')}
      >
        <FiCalendar />
      </IconButton>
    </>
  );

  const chartsSection =
    data.incomeData?.length ? (
      <>
        <div className="mb-8">
          <YearIncomeAverageTrend
            filteredIncomeData={filteredIncomeData}
            isFiltered={
              !!(
                filters.textFilter ||
                filters.selectedTag ||
                (filters.dateRange?.start && filters.dateRange?.end)
              )
            }
          />
        </div>
        <div className="mb-8">
          <IncomeExpensesPerYearBarChart
            filteredIncomeData={filteredIncomeData}
            dateRange={filters.dateRange}
          />
        </div>
      </>
    ) : null;

  if (loading) {
    return (
      <div className={PAGE_CONTAINER_CLASS}>
        <PageSkeleton />
      </div>
    );
  }

  return (
    <div className={PAGE_CONTAINER_CLASS}>
      {/* Header */}
      <PageHeader
        title={
          activeView === 'calendar' && currentMonth
            ? currentMonth
            : t('income.title')
        }
        subtitle={(() => {
          const count =
            activeView === 'calendar' && currentMonth
              ? currentMonthIncome.length
              : filters.textFilter ||
                  filters.selectedTag ||
                  (filters.dateRange?.start && filters.dateRange?.end)
                ? totalRecords
                : data.incomeData?.length || 0;
          return `${count} ${count === 1 ? t('income.incomeRecord') : t('income.incomeRecords')}`;
        })()}
      />

      {/* Income Stats Cards — calendar: month + previous month; list: all-time */}
      <StatsGrid columns={2} filtered={false} className="gap-2 mb-4 sm:gap-2">
        <StatCard
          value={formatMoney(
            activeView === 'calendar' ? currentMonthTotal : totalIncome,
            { whole: true }
          )}
          label={
            activeView === 'calendar'
              ? t('income.monthlyIncome')
              : t('income.totalIncome')
          }
        />
        <StatCard
          value={
            activeView === 'calendar'
              ? previousMonthTotal != null
                ? formatMoney(previousMonthTotal, { whole: true })
                : '—'
              : formatMoney(averageIncome, { whole: true })
          }
          label={
            activeView === 'calendar'
              ? t('income.previousMonthIncome')
              : t('income.averageIncome')
          }
        />
      </StatsGrid>

      {/* Filters */}
      <IncomeFilters
        textFilter={filters.textFilter}
        selectedTag={filters.selectedTag}
        dateRange={filters.dateRange}
        onTextFilterChange={(textFilter) =>
          handleFilterChange({ ...filters, textFilter })
        }
        onTagFilterChange={(selectedTag) =>
          handleFilterChange({ ...filters, selectedTag })
        }
        onDateRangeChange={(dateRange) =>
          handleFilterChange({ ...filters, dateRange })
        }
        onClearFilters={() =>
          handleFilterChange({
            textFilter: '',
            selectedTag: '',
            dateRange: null,
          })
        }
        onFilterPanelOpenChange={setFilterPanelOpen}
        hitTotal={filteredIncomeData.length}
        hitMonths={storeFiltersActive ? incomeMonths : undefined}
        onJumpToMonth={(monthKey) => {
          const idx = incomeMonths.indexOf(monthKey);
          if (idx >= 0) setCurrentMonthIndex(idx);
        }}
      />

      {/* Income List / Calendar — list stays above charts */}
      <div className="mb-8" {...monthSwipeHandlers}>
        {noData ? (
          <NoData
            icon={<FiDollarSign />}
            title={t('income.noIncome')}
            description={t('income.noIncomeDesc')}
          />
        ) : activeView === 'list' ? (
          filteredIncomeData && filteredIncomeData.length ? (
            <>
              <IncomeTable
                items={filteredIncomeData.slice(0, nrOfItemsToShow)}
                handleEdit={handleEdit}
                setShowDeleteModal={setShowDeleteModal}
                changedItems={data.changedItems}
                handleClearChangedItem={handleClearChangedItem}
                pendingSyncIds={pendingSyncIds}
                toolbarEnd={viewToggle}
              />
              {filteredIncomeData.length > nrOfItemsToShow && (
                <div className="flex justify-center items-center py-4 mt-2">
                  <button
                    type="button"
                    onClick={() => setNrOfItemsToShow(nrOfItemsToShow + 10)}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-[var(--color-app-accent)]/20 border border-[var(--color-app-accent)]/40 text-[var(--color-app-accent)] text-[0.95rem] font-semibold cursor-pointer transition-all duration-200 hover:bg-[var(--color-app-accent)]/30 hover:border-[var(--color-app-accent)]/50 hover:-translate-y-0.5 active:translate-y-0 shadow-[0_2px_8px_rgba(0,0,0,0.15)] [&_svg]:text-sm"
                  >
                    <FiChevronDown />
                    <span>
                      {t('common.loadMore')} ({filteredIncomeData.length - nrOfItemsToShow}{' '}
                      {t('common.remaining')})
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <NoData
              icon={<FiDollarSign />}
              title={t('income.noIncome')}
              description={t('income.noIncomeDesc')}
            />
          )
        ) : incomeMonths.length > 0 ? (
          <>
            <div className="flex items-center justify-end gap-1 mb-2">
              {viewToggle}
            </div>
            <CalendarView
              variant="income"
              transactions={currentMonthIncome.map((item) => ({
                id: item.id,
                dsc: item.dsc ?? '',
                sum: item.sum,
                cat: item.cat ?? '',
                dt: item.dt,
              }))}
              currentMonth={currentMonth}
              changedItems={data.changedItems}
              onClearChangedItem={handleClearChangedItem}
              pendingSyncIds={pendingSyncIds}
              onMonthChange={handleMonthSwipe}
              onEdit={handleEdit}
              onDelete={(id) => setShowDeleteModal(id)}
            />
          </>
        ) : (
          <NoData
            icon={<FiDollarSign />}
            title={t('income.noIncome')}
            description={t('income.noIncomeDesc')}
          />
        )}
      </div>

      {/* Month navigation — calendar only */}
      {activeView === 'calendar' &&
        !noData &&
        !filterPanelOpen &&
        incomeMonths.length > 0 && (
          <MonthNavBar
            className="hidden md:flex"
            onPrevious={() => setCurrentMonthIndex(currentMonthIndex + 1)}
            onNext={() => setCurrentMonthIndex(currentMonthIndex - 1)}
            previousDisabled={currentMonthIndex >= incomeMonths.length - 1}
            nextDisabled={currentMonthIndex <= 0}
          />
        )}

      {chartsSection}

      {/* Delete Confirmation Drawer */}
      <DeleteConfirmDrawer
        open={!!showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() =>
          showDeleteModal && handleDelete(showDeleteModal, token)
        }
        title={t('income.deleteIncome')}
        isSubmitting={isSubmitting}
        item={deleteItem}
      />

      <VaulDrawer
        show={showEditModal}
        onClose={(e) => {
          e.preventDefault();
          setShowEditModal(false);
          setIsNewModal(false);
          setAddFormValues({});
        }}
        title={
          !isNewModal ? t('incomeForm.editIncome') : t('incomeForm.addIncome')
        }
        footer={
          <div className="flex flex-col gap-2">
            <button
              type="submit"
              form={`income-form-${!isNewModal ? 'edit' : 'add'}`}
              disabled={incomeFormSubmitting}
              className={BTN_SUBMIT_CLASS}
            >
              {incomeFormSubmitting ? (
                <Loader variant="on-button" />
              ) : !isNewModal ? (
                <>
                  <FiEdit2 />
                  <span>{t('incomeForm.editIncome')}</span>
                </>
              ) : (
                <>
                  <FiPlus />
                  <span>{t('incomeForm.addIncome')}</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <IncomeForm
          formType={!isNewModal ? 'edit' : 'add'}
          // Pentru „Add income” nu vrem să preluăm datele ultimei intrări selectate.
          // Când isNewModal === true, trimitem valorile prefill (sau goale pentru initialState).
          values={isNewModal ? (addFormValues as any) : focusedItem}
          hideSubmitButton={true}
          onFormReady={(_submitHandler, isSubmitting) => {
            setIncomeFormSubmitting(isSubmitting);
          }}
          onSuccess={() => {
            setShowEditModal(false);
            setIsNewModal(false);
            setAddFormValues({});
            // Optimistic UI already applied by useFormSubmit; refetch not needed
          }}
        />
      </VaulDrawer>

      {/* FAB - hidden when filter panel is open to avoid overlap */}
      {!filterPanelOpen && (
        <>
          <button
            onClick={() => {
              setAddFormValues({});
              setShowEditModal(true);
              setIsNewModal(true);
            }}
            className={FAB_CLASS}
            title={t('incomeForm.addIncome')}
            aria-label={t('incomeForm.addIncome')}
          >
            <FiPlus />
          </button>
          <VoiceEntryButton stacked kind="income" />
        </>
      )}
    </div>
  );
};

export default Income;
