import React, { Suspense, useMemo, useState } from 'react';
import {
  FiCalendar,
  FiChevronLeft,
  FiEdit2,
  FiList,
  FiMapPin,
  FiTrash2,
  FiTrendingUp,
} from 'react-icons/fi';
import { useAuthState } from '@shared/context/context';
import { useExpenseData } from '@stores/expenseStore';
import { useNotification } from '@shared/context/notification';
import { useLocalization } from '@shared/context/localization';
import { getCategories, notificationType } from '@shared/utils/constants';
import { deleteNode, formatMoney, getLocale } from '@shared/utils/utils';
import { countryName } from '@features/location/geo';
import {
  Trip,
  dayOf,
  hasSpendRange,
  localToday,
  periodLabel,
  spendEnd,
  spendStart,
  tripStats,
} from '@features/trips/model';
import { deleteTrip } from '@features/trips/store';
import { usePendingSyncIds } from '@shared/hooks/usePendingSyncIds';
import { TransactionsList } from '@shared/components/TransactionsList';
import TransactionForm from '@features/expenses/components/TransactionForm';
import VaulDrawer from '@shared/components/VaulDrawer';
import { DeleteConfirmDrawer, Loader } from '@shared/components/Common';
import { CategoryIcon } from '@shared/ui';
import { BTN_SUBMIT_CLASS } from '@shared/utils/layoutClasses';
import TripBudget from './TripBudget';
import TripForm from './TripForm';
import TripPicker from './TripPicker';

const TripMap = React.lazy(() => import('./TripMap'));

interface TripDetailProps {
  trip: Trip;
  onBack: () => void;
  /** Right after a past trip is created, open the expense picker automatically. */
  pickFirst: boolean;
}

const TripDetail = ({ trip, onBack, pickFirst }: TripDetailProps) => {
  const { token } = useAuthState();
  const { data, dataDispatch } = useExpenseData();
  const showNotification = useNotification();
  const { t, language } = useLocalization();
  const locale = getLocale(language);
  const categories = getCategories();
  const pendingSyncIds = usePendingSyncIds(['expense']);

  const [drawer, setDrawer] = useState<'edit' | 'pick' | 'delete' | null>(
    pickFirst ? 'pick' : null
  );
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [isDeletingExpense, setIsDeletingExpense] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);

  const stats = useMemo(
    () => tripStats(data.raw || [], trip),
    [data.raw, trip]
  );
  const editItem = useMemo(
    () => (data.raw || []).find((item) => item.id === editId),
    [data.raw, editId]
  );
  const deleteItem = useMemo(() => {
    if (!deleteId) return null;
    const tx = (data.raw || []).find((item) => item.id === deleteId);
    return tx
      ? {
          variant: 'expense' as const,
          dt: tx.dt,
          dsc: tx.dsc,
          sum: tx.sum,
          cat: tx.cat,
        }
      : null;
  }, [data.raw, deleteId]);

  const started = trip.start <= localToday();
  const places = [
    ...stats.countries.map((cc) => countryName(cc, language)),
    ...stats.cities,
  ].join(' · ');

  const points = useMemo(
    () =>
      stats.items
        .filter(
          (item) =>
            item.loc?.lat !== undefined && item.loc?.lng !== undefined
        )
        .sort((a, b) => dayOf(a).localeCompare(dayOf(b)))
        .map((item) => ({
          id: item.id,
          lat: item.loc!.lat as number,
          lng: item.loc!.lng as number,
        })),
    [stats.items]
  );

  const confirmDeleteExpense = () => {
    if (!deleteId) return;
    setIsDeletingExpense(true);
    deleteNode(
      deleteId,
      token,
      (response: Response) => {
        setIsDeletingExpense(false);
        setDeleteId(null);
        if (response.ok) {
          showNotification(
            t('notification.transactionDeleted'),
            notificationType.SUCCESS
          );
        } else {
          showNotification(t('error.unknown'), notificationType.ERROR);
        }
      },
      dataDispatch
    );
  };

  const confirmDeleteTrip = () => {
    deleteTrip(trip.id);
    showNotification(t('trips.deleted'), notificationType.SUCCESS);
    setDrawer(null);
    onBack();
  };

  const categoryName = (id: string) =>
    categories.find((c) => c.value === id)?.label || id || t('common.other');

  return (
    <div className="flex flex-col gap-5 pt-4 pb-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('trips.backToTrips')}
            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-app-secondary hover:bg-white/[0.08] hover:text-app-primary cursor-pointer"
          >
            <FiChevronLeft size={18} />
          </button>
          <div className="min-w-0">
            <h1 className="m-0 text-xl font-semibold tracking-tight text-app-primary truncate">
              {trip.name}
            </h1>
            <p className="m-0 mt-0.5 text-xs text-app-muted">
              {periodLabel(trip.start, trip.end, locale, t('trips.since'))}
              {hasSpendRange(trip) && (
                <>
                  {' · '}
                  {t('trips.expenseWindow')}:{' '}
                  {periodLabel(
                    spendStart(trip),
                    spendEnd(trip),
                    locale,
                    t('trips.since')
                  )}
                </>
              )}
            </p>
            {places && (
              <p className="m-0 mt-1 flex items-center gap-1 text-xs text-app-secondary">
                <FiMapPin size={12} className="shrink-0 text-[var(--color-app-accent)]" aria-hidden />
                <span className="truncate">{places}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDrawer('pick')}
            title={t('trips.addOrRemove')}
            aria-label={t('trips.addOrRemove')}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-app-secondary hover:bg-white/[0.08] hover:text-app-primary cursor-pointer"
          >
            <FiList size={16} />
          </button>
          <button
            type="button"
            onClick={() => setDrawer('edit')}
            title={t('common.edit')}
            aria-label={t('common.edit')}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-app-secondary hover:bg-white/[0.08] hover:text-app-primary cursor-pointer"
          >
            <FiEdit2 size={15} />
          </button>
          <button
            type="button"
            onClick={() => setDrawer('delete')}
            title={t('common.delete')}
            aria-label={t('common.delete')}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/20 bg-red-500/5 text-red-400 hover:bg-red-500/15 cursor-pointer"
          >
            <FiTrash2 size={15} />
          </button>
        </div>
      </div>

      {/* Trip Map */}
      {(stats.countries.length > 0 || points.length > 0) && (
        <Suspense
          fallback={
            <div className="h-[220px] w-full animate-pulse rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
          }
        >
          <TripMap
            countries={stats.countries}
            points={points}
            route={points.length > 1}
            modes={['map', 'globe']}
            compact
          />
        </Suspense>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
          <div className="text-[11px] uppercase tracking-wider text-app-muted">
            {t('trips.totalSpent')}
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-app-primary">
            {formatMoney(stats.total, { whole: true })}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
          <div className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-app-muted">
            <FiCalendar size={11} aria-hidden />
            {t('trips.days')}
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-app-primary">
            {started ? stats.days : '—'}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
          <div className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-app-muted">
            <FiTrendingUp size={11} aria-hidden />
            {t('trips.perDay')}
          </div>
          <div className="mt-1 text-base font-bold tabular-nums text-app-primary">
            {started ? formatMoney(stats.perDay, { whole: true }) : '—'}
          </div>
        </div>
      </div>

      {/* Budget bar */}
      {trip.budget ? (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
          <div className="text-xs font-medium text-app-secondary">
            {t('trips.budget')}
          </div>
          <TripBudget total={stats.total} budget={trip.budget} />
        </div>
      ) : null}

      {/* Category breakdown */}
      {stats.categories.length > 0 && (
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-4 flex flex-col gap-2.5">
          <h2 className="m-0 text-xs font-semibold uppercase tracking-wider text-app-muted">
            {t('trips.byCategory')}
          </h2>
          <div className="flex flex-col gap-2">
            {stats.categories.map(({ id, total }) => {
              const pct = stats.total > 0 ? (total / stats.total) * 100 : 0;
              return (
                <div key={id || 'none'} className="flex items-center gap-2.5">
                  <CategoryIcon categoryId={id} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate text-app-secondary">
                        {categoryName(id)}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-app-primary">
                        {formatMoney(total, { whole: true })}
                      </span>
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[var(--color-app-accent)]"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Expenses list */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-xs font-semibold uppercase tracking-wider text-app-muted">
            {t('trips.expensesTitle')} ({stats.items.length})
          </h2>
          <button
            type="button"
            onClick={() => setDrawer('pick')}
            className="border-0 bg-transparent p-0 text-xs font-medium text-[var(--color-app-accent)] cursor-pointer"
          >
            {t('trips.addOrRemove')}
          </button>
        </div>

        {stats.items.length > 0 ? (
          <TransactionsList
            transactions={stats.items.map((tx) => ({
              ...tx,
              dsc: tx.dsc ?? '',
            }))}
            pendingSyncIds={pendingSyncIds}
            onEdit={(id) => setEditId(id)}
            onDelete={(id) => setDeleteId(id)}
            groupByDay
          />
        ) : (
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-8 text-center">
            <p className="m-0 text-sm text-app-muted">{t('trips.noExpensesYet')}</p>
            <button
              type="button"
              onClick={() => setDrawer('pick')}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--color-app-accent)] px-4 py-2 text-xs font-semibold text-[var(--color-btn-on-accent)] border-0 cursor-pointer"
            >
              <FiList size={14} />
              {t('trips.addOrRemove')}
            </button>
          </div>
        )}
      </div>

      {/* Edit Trip Drawer */}
      <VaulDrawer
        show={drawer === 'edit'}
        onClose={() => setDrawer(null)}
        title={t('trips.editTrip')}
        footer={
          <button
            type="submit"
            form="trip-edit-form"
            className={BTN_SUBMIT_CLASS}
          >
            {t('common.save')}
          </button>
        }
      >
        <TripForm
          formId="trip-edit-form"
          initial={trip}
          hideSubmitButton
          onSaved={() => {
            showNotification(t('trips.saved'), notificationType.SUCCESS);
            setDrawer(null);
          }}
        />
      </VaulDrawer>

      {/* Pick Expenses Drawer */}
      <VaulDrawer
        show={drawer === 'pick'}
        onClose={() => setDrawer(null)}
        title={t('trips.addOrRemove')}
      >
        <TripPicker trip={trip} onDone={() => setDrawer(null)} />
      </VaulDrawer>

      {/* Delete Trip Drawer */}
      <DeleteConfirmDrawer
        open={drawer === 'delete'}
        onClose={() => setDrawer(null)}
        onConfirm={confirmDeleteTrip}
        title={t('trips.deleteTrip')}
        message={t('trips.deleteTripConfirm').replace('{name}', trip.name)}
      />

      {/* Edit Expense Drawer */}
      <VaulDrawer
        show={!!editItem}
        onClose={() => setEditId(null)}
        title={t('transactionForm.editTransaction')}
        footer={
          <button
            type="submit"
            form="transaction-form-edit"
            disabled={editSubmitting}
            className={BTN_SUBMIT_CLASS}
          >
            {editSubmitting ? (
              <Loader variant="on-button" />
            ) : (
              <>
                <FiEdit2 />
                <span>{t('transactionForm.editTitle')}</span>
              </>
            )}
          </button>
        }
      >
        {editItem && (
          <TransactionForm
            formType="edit"
            values={{
              nid: editItem.id,
              field_date: editItem.dt,
              field_amount: editItem.sum,
              field_category: editItem.cat,
              field_description: editItem.dsc,
              loc: editItem.loc,
            }}
            hideSubmitButton
            onFormReady={(_submit, submitting) => setEditSubmitting(submitting)}
            onSuccess={() => setEditId(null)}
          />
        )}
      </VaulDrawer>

      {/* Delete Expense Drawer */}
      <DeleteConfirmDrawer
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDeleteExpense}
        title={t('transaction.deleteTransaction')}
        message={t('modal.deleteTransaction')}
        isSubmitting={isDeletingExpense}
        item={deleteItem}
      />
    </div>
  );
};

export default TripDetail;
