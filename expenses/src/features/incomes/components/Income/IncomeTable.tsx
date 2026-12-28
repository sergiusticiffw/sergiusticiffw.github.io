import React, {
  useEffect,
  useRef,
  useState,
  useMemo,
  useCallback,
} from 'react';
import useSwipeActions from '@shared/hooks/useSwipeActions';
import {
  FiEdit2,
  FiTrash2,
  FiMove,
  FiArrowUp,
  FiArrowDown,
} from 'react-icons/fi';
import { formatMoney, getLocale } from '@shared/utils/utils';
import { localTodayString } from '@shared/utils/localDate';
import { TransactionOrIncomeItem } from '@shared/type/types';
import TagDisplay from '@shared/components/Common/TagDisplay';
import ItemSyncIndicator from '@shared/components/Common/ItemSyncIndicator';
import { useLocalization } from '@shared/context/localization';
import { isDesktopLayout } from '@shared/utils/isDesktopLayout';
import { INCOME_TAG_KEY, activeTags } from '../../../../tags/catalog';
import { useTagCatalog } from '../../../../tags/store';

interface IncomeTableProps {
  items: TransactionOrIncomeItem[];
  handleEdit: (id: string) => void;
  setShowDeleteModal: (id: string) => void;
  changedItems?: any;
  handleClearChangedItem?: any;
  pendingSyncIds?: Record<string, true>;
  /** Hides the left date block (day/month/year) in each row - used in calendar day drawer. */
  hideDateColumn?: boolean;
  /** Hides the "Date" sort button. */
  hideDateSortButton?: boolean;
  /** Hides the "Amount" sort button. */
  hideAmountSortButton?: boolean;
  /** Hides the "Income Records" heading. */
  hideTitle?: boolean;
  /** Renders on the same row as sort controls, aligned to the right. */
  toolbarEnd?: React.ReactNode;
}

type SortField = 'date' | 'amount' | null;
type SortDirection = 'asc' | 'desc';

const IncomeTable: React.FC<IncomeTableProps> = ({
  items,
  handleEdit,
  setShowDeleteModal,
  handleClearChangedItem,
  changedItems,
  pendingSyncIds,
  hideDateColumn = false,
  hideDateSortButton = false,
  hideAmountSortButton = false,
  hideTitle = false,
  toolbarEnd,
}) => {
  const listRef = useRef<any>(null);
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const { t, language } = useLocalization();
  const catalog = useTagCatalog();
  const incomeTags = useMemo(
    () => activeTags(catalog, INCOME_TAG_KEY),
    [catalog]
  );
  const isDesktop = isDesktopLayout();

  const {
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    deleteVisible,
    editVisible,
    swipedItemId,
  } = useSwipeActions();

  useEffect(() => {
    Object.keys(changedItems).forEach((id) => {
      const timer = setTimeout(() => {
        handleClearChangedItem(id);
      }, 2000);
      return () => clearTimeout(timer);
    });
  }, [changedItems, handleClearChangedItem]);

  const allItems = useMemo(
    () => [
      ...items,
      ...Object.values(changedItems || {})
        .filter(
          (item: any) => item.type === 'removed' && item.data.type === 'incomes'
        )
        .map((item: any) => item.data),
    ],
    [items, changedItems]
  );

  const handleSort = useCallback(
    (field: SortField) => {
      if (sortField === field) {
        setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
      } else {
        setSortField(field);
        setSortDirection('desc');
      }
    },
    [sortField, sortDirection]
  );

  // Sort items
  const sortedItems = useMemo(() => {
    return [...allItems].sort((a, b) => {
      if (!sortField) {
        // Default sort by date descending
        return new Date(b.dt).getTime() - new Date(a.dt).getTime();
      }

      if (sortField === 'date') {
        const dateA = new Date(a.dt).getTime();
        const dateB = new Date(b.dt).getTime();
        return sortDirection === 'asc' ? dateA - dateB : dateB - dateA;
      }

      if (sortField === 'amount') {
        const amountA = typeof a.sum === 'string' ? parseFloat(a.sum) : a.sum;
        const amountB = typeof b.sum === 'string' ? parseFloat(b.sum) : b.sum;
        return sortDirection === 'asc' ? amountA - amountB : amountB - amountA;
      }

      return 0;
    });
  }, [allItems, sortField, sortDirection]);

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <FiMove />;
    return sortDirection === 'asc' ? <FiArrowUp /> : <FiArrowDown />;
  };

  const sortBtn =
    'rounded-lg py-2 px-4 text-white/60 text-sm cursor-pointer flex items-center gap-2 transition-all duration-200 bg-white/[0.05] border-none hover:bg-white/10 hover:text-white/80 [&_svg]:text-sm';
  const sortBtnActive =
    'bg-[var(--color-app-accent)]/20 text-[var(--color-app-accent)] font-medium';

  const showSortRow =
    !hideDateSortButton || !hideAmountSortButton || !!toolbarEnd;
  const showHeader = !hideTitle || showSortRow;

  return (
    <div
      className="flex flex-col gap-2 w-full relative overflow-x-hidden overflow-y-auto touch-pan-y"
      style={{ WebkitOverflowScrolling: 'touch' }}
      ref={listRef}
    >
      {showHeader && (
        <div className="mb-3">
          {!hideTitle && (
            <h3 className="text-lg font-semibold text-white m-0 mb-2 tracking-tight text-center">
              {t('income.incomeRecords')}
            </h3>
          )}
          {showSortRow && (
            <div className="flex items-center gap-2">
              <div className="flex gap-2 min-w-0">
                {!hideDateSortButton && (
                  <button
                    type="button"
                    className={`${sortBtn} ${sortField === 'date' ? sortBtnActive : ''}`}
                    onClick={() => handleSort('date')}
                  >
                    {t('common.date')} {getSortIcon('date')}
                  </button>
                )}
                {!hideAmountSortButton && (
                  <button
                    type="button"
                    className={`${sortBtn} ${sortField === 'amount' ? sortBtnActive : ''}`}
                    onClick={() => handleSort('amount')}
                  >
                    {t('common.amount')} {getSortIcon('amount')}
                  </button>
                )}
              </div>
              {toolbarEnd && (
                <div className="ml-auto flex items-center gap-1 shrink-0">
                  {toolbarEnd}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2">
        {sortedItems.map((income) => {
          const changeType = changedItems[income.id]?.type;
          const scheduled = String(income.dt ?? '').slice(0, 10) > localTodayString();
          const date = new Date(income.dt);
          const day = date.getDate();
          const year = date.getFullYear();
          const locale = getLocale(language);
          const month = date
            .toLocaleDateString(locale, { month: 'short' })
            .toUpperCase();

          const isThisItemSwiped = swipedItemId === income.id;
          const isPending =
            !!pendingSyncIds?.[income.id] ||
            (typeof income.id === 'string' && income.id.startsWith('temp_'));

          return (
            <div
              key={income.id}
              className={`relative w-full rounded-2xl overflow-visible ${changeType === 'added' ? 'animate-[slideIn_0.3s_ease]' : ''} ${changeType === 'removed' ? 'animate-[slideOut_0.3s_ease] opacity-50' : ''}`}
            >
              {!isDesktop && (
                <div
                  data-swipe-actions
                  className={`absolute inset-0 flex items-center justify-between pointer-events-none z-[1] rounded-2xl opacity-0 transition-opacity duration-200 ${isThisItemSwiped && (deleteVisible || editVisible) ? 'opacity-100' : ''}`}
                >
                  {isThisItemSwiped && deleteVisible && (
                    <div className="absolute left-5 w-[50px] h-[50px] rounded-full flex items-center justify-center text-white text-lg bg-gradient-to-br from-red-500 to-red-600 shadow-[0_2px_12px_rgba(239,68,68,0.4)] transition-transform duration-300 [&_svg]:text-[1.25rem] [&_svg]:text-white">
                      <FiTrash2 />
                    </div>
                  )}
                  {isThisItemSwiped && editVisible && (
                    <div className="absolute right-5 w-[50px] h-[50px] rounded-full flex items-center justify-center text-white text-lg bg-gradient-to-br from-[var(--color-app-accent)] to-[var(--color-app-accent-hover)] shadow-[0_2px_12px_var(--color-app-accent-shadow)] transition-transform duration-300 [&_svg]:text-[1.25rem] [&_svg]:text-white">
                      <FiEdit2 />
                    </div>
                  )}
                </div>
              )}

              <div
                data-id={income.id}
                className="bg-white/[0.05] rounded-2xl py-4 pr-6 pl-4 flex items-start gap-4 cursor-pointer transition-all duration-200 relative z-[1] w-full min-h-0 touch-pan-y overflow-hidden hover:bg-white/10 hover:translate-x-1 active:scale-[0.98]"
                style={{ touchAction: 'pan-y pan-x pinch-zoom' }}
                // Tap a row to open it (the edit sheet also offers delete).
                onClick={() => handleEdit(income.id)}
                onTouchStart={
                  !isDesktop ? (e) => handleTouchStart(e, income.id, listRef) : undefined
                }
                onTouchMove={!isDesktop ? (e) => handleTouchMove(e, listRef) : undefined}
                onTouchEnd={
                  !isDesktop
                    ? (e) =>
                        handleTouchEnd(
                          e,
                          listRef,
                          income.id,
                          handleEdit,
                          setShowDeleteModal
                        )
                    : undefined
                }
              >
                {!hideDateColumn && (
                  <div className="flex flex-col items-center justify-center min-w-[50px] shrink-0">
                    <div className="text-2xl font-bold text-white leading-none">
                      {day}
                    </div>
                    <div className="text-xs font-semibold text-white/50 mt-1 tracking-wide">
                      {month}
                    </div>
                    <div className="text-xs font-semibold text-white/50 tracking-wide">
                      {year}
                    </div>
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="text-base font-medium text-white/90 leading-snug break-words">
                    <TagDisplay
                      description={income.dsc || ''}
                      suggestions={incomeTags}
                      getTagLabel={(tag) => t(`income.tags.${tag}`) || tag}
                      translationKey="income.tags"
                    />
                  </div>
                  {scheduled && (
                    <span className="mt-1.5 inline-flex items-center rounded-full border border-[var(--color-border-accent)] bg-[color-mix(in_srgb,var(--color-app-accent)_14%,transparent)] px-2 py-0.5 text-[0.68rem] font-semibold text-[var(--color-app-accent)]">
                      {t('income.scheduled')}
                    </span>
                  )}
                </div>

                <div className="text-lg font-bold text-white whitespace-nowrap pr-2 shrink-0 flex items-center gap-1">
                  {formatMoney(income.sum)}
                  <ItemSyncIndicator
                    status={isPending ? 'pending' : undefined}
                  />
                </div>

                {isDesktop && (
                  <div className="flex items-center gap-1.5 shrink-0 pl-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleEdit(income.id);
                      }}
                      className="p-1.5 rounded-md text-white/45 hover:text-white/80 hover:bg-white/10 transition-colors [&_svg]:text-[0.95rem]"
                      aria-label={t('common.edit')}
                      title={t('common.edit')}
                    >
                      <FiEdit2 />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setShowDeleteModal(income.id);
                      }}
                      className="p-1.5 rounded-md text-white/45 hover:text-white/80 hover:bg-white/10 transition-colors [&_svg]:text-[0.95rem]"
                      aria-label={t('common.delete')}
                      title={t('common.delete')}
                    >
                      <FiTrash2 />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default React.memo(IncomeTable);
