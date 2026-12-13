import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useStore } from '@tanstack/react-store';
import { expenseStore } from '@stores/expenseStore';
import { useLocalization } from '@shared/context/localization';
import { useHorizontalMonthSwipe } from '@shared/hooks/useHorizontalMonthSwipe';
import { IconButton } from '@shared/ui';
import type { TransactionOrIncomeItem } from '@shared/type/types';
import { getAiItems } from '../../../../ai/data';
import { getDataProviderKind } from '../../../../data';
import { resolveFamilyChartItems } from './familyTotals';
import FamilySharedBreakdown from './FamilySharedBreakdown';
import { useFamilySharedTotals } from './useFamilySharedTotals';

export interface FamilySharedYearProps {
  visible?: boolean;
}

/**
 * Family shared year chart with prev/next year navigation.
 * Prefer embedding {@link FamilySharedBreakdown} in Total Spent Per Year.
 */
const FamilySharedYear: React.FC<FamilySharedYearProps> = ({
  visible = true,
}) => {
  const { t } = useLocalization();
  const { household, familyItems, sharedCategoryIds, tagTotals, tagRpcOk } =
    useFamilySharedTotals();

  const category = useStore(expenseStore, (s) => s.category ?? '');
  const textFilter = useStore(expenseStore, (s) => s.textFilter ?? '');
  const selectedTag = useStore(expenseStore, (s) => s.selectedTag ?? '');
  const dateRange = useStore(expenseStore, (s) => s.dateRange ?? null);
  const filteredRaw = useStore(expenseStore, (s) => s.filtered_raw);

  const currentYear = String(new Date().getFullYear());
  const [viewedYear, setViewedYear] = useState<string | null>(currentYear);

  const personalFilteredItems = useMemo(() => {
    if (!textFilter.trim() && !(selectedTag.trim() && !tagRpcOk)) return [];
    return getAiItems(
      (filteredRaw as TransactionOrIncomeItem[] | undefined) ?? []
    );
  }, [filteredRaw, textFilter, selectedTag, tagRpcOk]);

  const chartItems = useMemo(
    () =>
      resolveFamilyChartItems({
        familyItems,
        shared: sharedCategoryIds,
        personalItems: personalFilteredItems,
        category,
        textFilter,
        selectedTag,
        dateRange,
        tagTotals,
        tagRpcOk,
      }),
    [
      familyItems,
      sharedCategoryIds,
      personalFilteredItems,
      category,
      textFilter,
      selectedTag,
      dateRange,
      tagTotals,
      tagRpcOk,
    ]
  );

  const yearKeys = useMemo(() => {
    const keys = new Set(
      chartItems
        .filter((i) => i.kind === 'expense' && i.month.length === 7)
        .map((i) => i.month.slice(0, 4))
    );
    if (viewedYear) keys.add(viewedYear);
    return [...keys].filter((k) => /^\d{4}$/.test(k)).sort().reverse();
  }, [chartItems, viewedYear]);

  useEffect(() => {
    if (!yearKeys.length) return;
    if (viewedYear && yearKeys.includes(viewedYear)) return;
    const preferred = yearKeys.includes(currentYear)
      ? currentYear
      : yearKeys[0];
    setViewedYear(preferred);
  }, [yearKeys, viewedYear, currentYear]);

  const yearIndex = viewedYear ? yearKeys.indexOf(viewedYear) : -1;
  const canSwipeYears = yearKeys.length > 1;

  const handleYearSwipe = useCallback(
    (direction: 'prev' | 'next') => {
      if (yearIndex < 0) return;
      if (direction === 'prev' && yearIndex < yearKeys.length - 1) {
        setViewedYear(yearKeys[yearIndex + 1]);
      } else if (direction === 'next' && yearIndex > 0) {
        setViewedYear(yearKeys[yearIndex - 1]);
      }
    },
    [yearIndex, yearKeys]
  );

  const yearSwipeHandlers = useHorizontalMonthSwipe(
    handleYearSwipe,
    canSwipeYears
  );

  if (
    !visible ||
    getDataProviderKind() !== 'supabase' ||
    !household ||
    !viewedYear
  ) {
    return null;
  }

  return (
    <section {...yearSwipeHandlers} className="relative">
      {canSwipeYears && (
        <div className="absolute top-3.5 right-3 z-10 hidden items-center gap-0.5 md:flex">
          <IconButton
            variant="ghost"
            size="sm"
            aria-label={t('common.previous')}
            disabled={yearIndex < 0 || yearIndex >= yearKeys.length - 1}
            onClick={() => handleYearSwipe('prev')}
          >
            <FiChevronLeft size={18} />
          </IconButton>
          <IconButton
            variant="ghost"
            size="sm"
            aria-label={t('common.next')}
            disabled={yearIndex <= 0}
            onClick={() => handleYearSwipe('next')}
          >
            <FiChevronRight size={18} />
          </IconButton>
        </div>
      )}
      <FamilySharedBreakdown mode="year" year={viewedYear} visible={visible} />
    </section>
  );
};

export default FamilySharedYear;
