import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDate,
  formatMoney,
  getLocale,
  getSuggestionTranslationKey,
} from '@shared/utils/utils';
import { useLocalization } from '@shared/context/localization';
import { normalizeTag } from '@shared/hooks/useTags';
import TagDisplay from '@shared/components/Common/TagDisplay';
import { INCOME_TAG_KEY, activeTags } from '../../../tags/catalog';
import { useTagCatalog } from '../../../tags/store';
import useSwipeActions from '@shared/hooks/useSwipeActions';
import ItemSyncIndicator from '@shared/components/Common/ItemSyncIndicator';
import VaulDrawer from '@shared/components/VaulDrawer';
import { isDesktopLayout } from '@shared/utils/isDesktopLayout';
import { localTodayString } from '@shared/utils/localDate';
import { CategoryIcon, cn } from '@shared/ui';
import { useTripsEnabled } from '@stores/settingsStore';
import { hasCoordinates, type ItemLocation } from '@features/location/model';
import { countryName } from '@features/location/geo';
import {
  FiEdit2,
  FiTrash2,
  FiMove,
  FiArrowUp,
  FiArrowDown,
  FiMapPin,
  FiExternalLink,
} from 'react-icons/fi';

const PlaceMap = lazy(() => import('@features/location/PlaceMap'));

export interface TransactionRow {
  id: string;
  dsc: string;
  sum: number | string;
  cat?: string;
  dt: string;
  simulated?: boolean;
  loc?: ItemLocation;
}

export interface TransactionsListProps {
  variant?: 'expense' | 'income' | 'payment';
  transactions: TransactionRow[];
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  pendingSyncIds?: Record<string, true>;
  groupByDay?: boolean;
  /** Hides the left day/month block inside each row (used when groupByDay=false, e.g. calendar popup). */
  hideDateColumn?: boolean;
  /** Hides the sticky date header that appears when groupByDay=true. */
  hideDateHeader?: boolean;
  changedItems?: Record<string, { type?: string }>;
  hideSort?: boolean;
  initialSortField?: 'date' | 'amount';
  initialSortDirection?: 'asc' | 'desc';
  /** Renders on the same row as sort controls, aligned to the right. */
  toolbarEnd?: React.ReactNode;
}

type SortField = 'date' | 'amount' | null;
type SortDirection = 'asc' | 'desc';

function TransactionsList({
  variant = 'expense',
  transactions,
  onEdit,
  onDelete,
  pendingSyncIds,
  groupByDay = false,
  hideDateColumn = false,
  hideDateHeader = false,
  changedItems = {},
  hideSort = false,
  initialSortField = null,
  initialSortDirection = 'desc',
  toolbarEnd,
}: TransactionsListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [sortField, setSortField] = useState<SortField>(initialSortField);
  const [sortDirection, setSortDirection] =
    useState<SortDirection>(initialSortDirection);
  const { language, t } = useLocalization();
  const catalog = useTagCatalog();
  const tripsEnabled = useTripsEnabled();
  const isDesktop = isDesktopLayout();
  const [mapTx, setMapTx] = useState<TransactionRow | null>(null);
  // Keep internal sort state aligned with prop-driven defaults (optional).
  useEffect(() => {
    setSortField(initialSortField);
  }, [initialSortField]);

  useEffect(() => {
    setSortDirection(initialSortDirection);
  }, [initialSortDirection]);

  const {
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    deleteVisible,
    editVisible,
    swipedItemId,
  } = useSwipeActions();

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  // Amount sort is global; keep day grouping only for date / default order.
  const showDayGroups = groupByDay && sortField !== 'amount';

  const sortedTransactions = useMemo(() => {
    return [...transactions].sort((a, b) => {
      if (!sortField) return 0;
      if (sortField === 'date') {
        const dateA = new Date(a.dt).getTime();
        const dateB = new Date(b.dt).getTime();
        return sortDirection === 'asc' ? dateA - dateB : dateB - dateA;
      }
      const amountA = typeof a.sum === 'string' ? parseFloat(a.sum) : a.sum;
      const amountB = typeof b.sum === 'string' ? parseFloat(b.sum) : b.sum;
      return sortDirection === 'asc' ? amountA - amountB : amountB - amountA;
    });
  }, [transactions, sortField, sortDirection]);

  const grouped = useMemo(() => {
    if (!showDayGroups) return { '': sortedTransactions };
    const map: Record<string, TransactionRow[]> = {};
    for (const tx of sortedTransactions) {
      const key = tx.dt;
      if (!map[key]) map[key] = [];
      map[key].push(tx);
    }
    return map;
  }, [sortedTransactions, showDayGroups]);

  const dayKeys = useMemo(() => {
    const keys = Object.keys(grouped);
    if (!showDayGroups) return keys;

    if (sortField === 'date') {
      return keys.sort((a, b) =>
        sortDirection === 'asc' ? a.localeCompare(b) : b.localeCompare(a)
      );
    }

    // Default: newest day first
    return keys.sort((a, b) => b.localeCompare(a));
  }, [showDayGroups, sortField, sortDirection, grouped]);

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <FiMove aria-hidden />;
    return sortDirection === 'asc' ? (
      <FiArrowUp aria-hidden />
    ) : (
      <FiArrowDown aria-hidden />
    );
  };

  const sortBtnBase =
    'inline-flex items-center gap-1.5 rounded-lg py-1.5 px-3 text-caption transition-colors duration-150 motion-safe border bg-app-surface border-app-subtle hover:bg-app-surface-hover [&_svg]:w-3.5 [&_svg]:h-3.5 [&_svg]:shrink-0';
  const sortBtnActive =
    'bg-[color-mix(in_srgb,var(--color-app-accent)_18%,transparent)] text-[var(--color-app-accent)] border-[var(--color-border-accent)] font-medium';
  const sortBtnInactive = 'text-app-muted hover:text-app-secondary';

  const desktopActionBtn =
    'p-1.5 rounded-md text-app-muted/70 hover:text-app-primary hover:bg-app-surface-hover transition-colors [&_svg]:w-4 [&_svg]:h-4';

  const today = localTodayString();

  const renderRow = (transaction: TransactionRow) => {
    const date = new Date(transaction.dt);
    const day = date.getDate();
    const locale = getLocale(language);
    const month = date
      .toLocaleDateString(locale, { month: 'short' })
      .toUpperCase();

    const isThisItemSwiped = swipedItemId === transaction.id;
    const isPending =
      !!pendingSyncIds?.[transaction.id] ||
      (typeof transaction.id === 'string' && transaction.id.startsWith('temp_'));
    const changeType = changedItems[transaction.id]?.type;
    const scheduled =
      variant !== 'payment' &&
      String(transaction.dt ?? '').slice(0, 10) > today;

    const amountClass =
      variant === 'income'
        ? 'text-[var(--color-income)]'
        : 'text-app-primary';

    const amountPrefix =
      variant === 'expense' ? '−' : variant === 'income' ? '+' : null;

    return (
      <div
        key={transaction.id}
        className={cn(
          'relative w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[var(--color-app-bg)]',
          transaction.simulated && 'border-l-4 border-l-[#ff9800]',
          changeType === 'new' &&
            'animate-[slideIn_var(--duration-base)_ease-out] motion-safe',
          changeType === 'removed' &&
            'animate-[slideOut_var(--duration-base)_ease-out] opacity-50 motion-safe'
        )}
      >
        {!isDesktop && (onEdit || onDelete) && (
          <div
            data-swipe-actions
            className={cn(
              'absolute inset-0 flex items-center justify-between pointer-events-none z-[1] opacity-0 transition-opacity duration-200',
              isThisItemSwiped &&
                (deleteVisible || editVisible) &&
                'opacity-100'
            )}
            aria-hidden
          >
            {isThisItemSwiped && deleteVisible && (
              <div className="absolute left-4 w-11 h-11 rounded-full flex items-center justify-center bg-[var(--color-error)] shadow-lg [&_svg]:w-5 [&_svg]:h-5">
                <FiTrash2 className="text-white" />
              </div>
            )}
            {isThisItemSwiped && editVisible && (
              <div className="absolute right-4 w-11 h-11 rounded-full flex items-center justify-center bg-[var(--color-app-accent)] shadow-lg [&_svg]:w-5 [&_svg]:h-5">
                <FiEdit2 className="text-white" />
              </div>
            )}
          </div>
        )}

        <div
          data-id={transaction.id}
          className={cn(
            'bg-[color-mix(in_srgb,white_6.5%,var(--color-app-bg))] flex items-start gap-3 cursor-pointer transition-[background-color] duration-200 relative z-[1] w-full touch-pan-y',
            'hover:bg-[color-mix(in_srgb,white_10%,var(--color-app-bg))] motion-safe',
            'px-3 py-2.5 sm:px-4 sm:py-3'
          )}
          style={{ touchAction: 'pan-y pan-x pinch-zoom' }}
          // Tap a row to open it (edit also offers delete); swipe stays a shortcut.
          onClick={onEdit ? () => onEdit(transaction.id) : undefined}
          onTouchStart={
            !isDesktop
              ? (e) => handleTouchStart(e, transaction.id, listRef)
              : undefined
          }
          onTouchMove={
            !isDesktop ? (e) => handleTouchMove(e, listRef) : undefined
          }
          onTouchEnd={
            !isDesktop
              ? (e) =>
                  handleTouchEnd(
                    e,
                    listRef,
                    transaction.id,
                    onEdit || (() => {}),
                    onDelete || (() => {})
                  )
              : undefined
          }
        >
          {!showDayGroups && !hideDateColumn && (
            <div className="flex flex-col items-center justify-center min-w-[50px] shrink-0">
              <div className="text-2xl font-bold tabular-nums text-app-primary leading-none">
                {day}
              </div>
              <div className="text-xs font-semibold text-app-muted mt-1 tracking-wide">
                {month}
              </div>
            </div>
          )}

          {variant === 'expense' && (
            <CategoryIcon categoryId={transaction.cat} size="md" />
          )}

          <div className="flex-1 min-w-0">
            {variant === 'payment' ? (
              <div className="flex items-center gap-2 flex-wrap text-[0.9375rem] sm:text-body text-app-primary leading-tight break-words">
                <span>{transaction.dsc}</span>
                {transaction.simulated && (
                  <span className="inline-block text-[0.7rem] font-semibold text-[#ff9800] bg-[rgba(255,152,0,0.15)] px-2 py-0.5 rounded-full uppercase tracking-wide">
                    {t('payment.simulated')}
                  </span>
                )}
              </div>
            ) : (
              <>
                <div className="text-[0.9375rem] sm:text-body text-app-primary leading-snug break-words">
                  <TagDisplay
                    description={transaction.dsc || ''}
                    suggestions={
                      variant === 'income'
                        ? activeTags(catalog, INCOME_TAG_KEY)
                        : activeTags(catalog, transaction.cat || '')
                    }
                    normalizeTag={
                      variant === 'income' ? undefined : normalizeTag
                    }
                    getTagLabel={(suggestion) => {
                      if (variant === 'income') {
                        const key = `income.tags.${suggestion}`;
                        const translated = t(key);
                        return translated !== key ? translated : suggestion;
                      }
                      const translationKey = getSuggestionTranslationKey(
                        suggestion,
                        transaction.cat
                      );
                      const translated = t(translationKey);
                      return translated !== translationKey
                        ? translated
                        : suggestion;
                    }}
                  />
                </div>
                {scheduled && (
                  <span className="mt-1.5 inline-flex items-center rounded-full border border-[var(--color-border-accent)] bg-[color-mix(in_srgb,var(--color-app-accent)_14%,transparent)] px-2 py-0.5 text-[0.68rem] font-semibold text-[var(--color-app-accent)]">
                    {t('income.scheduled')}
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex flex-col items-end gap-0.5 shrink-0 pt-0.5">
            <div
              className={cn(
                'font-bold tabular-nums whitespace-nowrap flex items-center gap-1',
                'text-[0.95rem] sm:text-base',
                amountClass
              )}
            >
              <span>
                {amountPrefix != null && (
                  <span aria-hidden>{amountPrefix}</span>
                )}
                {formatMoney(transaction.sum)}
              </span>
              {tripsEnabled && hasCoordinates(transaction.loc) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setMapTx(transaction);
                  }}
                  title={t('location.viewOnMap')}
                  aria-label={t('location.viewOnMap')}
                  className="ml-0.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-[var(--color-app-accent)] opacity-80 transition-opacity hover:bg-white/[0.08] hover:opacity-100"
                >
                  <FiMapPin className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
              {isPending && <ItemSyncIndicator status="pending" />}
            </div>
          </div>

          {isDesktop && (onEdit || onDelete) && (
            <div className="flex items-center gap-1 shrink-0">
              {onEdit && (
                <button
                  type="button"
                  className={desktopActionBtn}
                  aria-label={t('common.edit')}
                  title={t('common.edit')}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onEdit(transaction.id);
                  }}
                >
                  <FiEdit2 />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  className={desktopActionBtn}
                  aria-label={t('common.delete')}
                  title={t('common.delete')}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onDelete(transaction.id);
                  }}
                >
                  <FiTrash2 />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="flex flex-col gap-2 w-full relative overflow-x-hidden"
      ref={listRef}
    >
      {(!hideSort || toolbarEnd) && (
        <div className="flex items-center gap-2 mb-2">
          {!hideSort && (
            <div className="flex gap-2 min-w-0">
              <button
                type="button"
                className={cn(
                  sortBtnBase,
                  sortField === 'date' ? sortBtnActive : sortBtnInactive
                )}
                onClick={() => handleSort('date')}
                aria-pressed={sortField === 'date'}
              >
                {t('common.date')} {getSortIcon('date')}
              </button>
              <button
                type="button"
                className={cn(
                  sortBtnBase,
                  sortField === 'amount' ? sortBtnActive : sortBtnInactive
                )}
                onClick={() => handleSort('amount')}
                aria-pressed={sortField === 'amount'}
              >
                {t('common.amount')} {getSortIcon('amount')}
              </button>
            </div>
          )}
          {toolbarEnd && (
            <div className="ml-auto flex items-center gap-1 shrink-0">
              {toolbarEnd}
            </div>
          )}
        </div>
      )}

      {dayKeys.map((dayKey) => (
        <div key={dayKey || 'all'} className="mb-2">
          {showDayGroups && dayKey && !hideDateHeader && (
            <h3 className="text-micro text-app-muted mb-1.5 px-1 sticky top-0 bg-[var(--color-app-bg)]/95 py-1 z-[2] backdrop-blur-sm">
              {formatDate(dayKey, { weekday: true })}
            </h3>
          )}
          <div className="flex flex-col gap-2">
            {(grouped[dayKey] ?? []).map(renderRow)}
          </div>
        </div>
      ))}

      <VaulDrawer
        show={!!mapTx}
        onClose={() => setMapTx(null)}
        title={t('location.placeTitle')}
      >
        {mapTx && hasCoordinates(mapTx.loc) && (
          <div className="flex flex-col gap-3">
            <Suspense
              fallback={
                <div className="h-[260px] w-full animate-pulse rounded-xl bg-white/[0.05]" />
              }
            >
              <PlaceMap
                lat={mapTx.loc!.lat as number}
                lng={mapTx.loc!.lng as number}
                acc={mapTx.loc!.acc}
              />
            </Suspense>

            <div className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-3">
              <div className="min-w-0 flex-1">
                {(mapTx.loc?.city || mapTx.loc?.cc) && (
                  <div className="text-sm font-semibold text-app-primary">
                    {[
                      mapTx.loc.city,
                      mapTx.loc.cc ? countryName(mapTx.loc.cc, language) : '',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                )}
                {mapTx.dsc && (
                  <div className="mt-0.5 truncate text-xs text-app-secondary">
                    {mapTx.dsc}
                  </div>
                )}
                <div className="mt-1 text-xs text-app-muted">
                  {formatDate(mapTx.dt, { weekday: true })}
                </div>
              </div>
              <div className="shrink-0 text-sm font-bold tabular-nums text-app-primary">
                {formatMoney(mapTx.sum)}
              </div>
            </div>

            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${mapTx.loc!.lat},${mapTx.loc!.lng}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-sm font-medium text-app-primary no-underline transition-colors hover:bg-white/[0.1]"
            >
              <FiExternalLink className="h-4 w-4 text-[var(--color-app-accent)]" aria-hidden />
              <span>{t('location.openGoogleMaps')}</span>
            </a>
          </div>
        )}
      </VaulDrawer>
    </div>
  );
}

export default React.memo(TransactionsList);
