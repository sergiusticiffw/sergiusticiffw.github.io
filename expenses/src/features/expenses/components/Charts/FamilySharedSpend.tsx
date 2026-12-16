import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useStore } from '@tanstack/react-store';
import { expenseStore } from '@stores/expenseStore';
import { useSettingsCurrency } from '@stores/settingsStore';
import { useAuthState } from '@shared/context/context';
import { useLocalization } from '@shared/context/localization';
import { useHorizontalMonthSwipe } from '@shared/hooks/useHorizontalMonthSwipe';
import { IconButton } from '@shared/ui';
import { getCategoryColor } from '@shared/ui/CategoryIcon';
import { formatNumber } from '@shared/utils/utils';
import { getCategories } from '@shared/utils/constants';
import type { TransactionOrIncomeItem } from '@shared/type/types';
import { getAiItems } from '../../../../ai/data';
import { getDataProviderKind } from '../../../../data';
import { labelToMonthKey, monthKeyLabel } from '../../budgets/model';
import CategoryDonutBreakdown from './CategoryDonutBreakdown';
import FamilyCategorySpendList from './FamilyCategorySpendList';
import {
  categorySpendForMonth,
  resolveFamilyChartItems,
  resolveFamilyMemberTotals,
} from './familyTotals';
import FamilyTotalsBanner from './FamilyTotalsBanner';
import { useFamilySharedTotals } from './useFamilySharedTotals';

export interface FamilySharedSpendProps {
  /** Initial / controlled month label ("November 2026"). Defaults to current month. */
  monthLabel?: string;
  visible?: boolean;
  /** When false, month follows `monthLabel` only (no swipe/chevrons). */
  monthNavigation?: boolean;
}

const FamilySharedSpend: React.FC<FamilySharedSpendProps> = ({
  monthLabel,
  visible = true,
  monthNavigation = true,
}) => {
  const { t } = useLocalization();
  const currency = useSettingsCurrency();
  const categories = getCategories();
  const { userDetails } = useAuthState();
  const myUid = String(userDetails?.current_user?.uid || '');
  const {
    household,
    familyItems,
    memberTotals,
    tagTotals,
    tagMemberTotals,
    tagRpcOk,
    sharedCategoryIds,
    loading,
    totalsSource,
  } = useFamilySharedTotals();

  const category = useStore(expenseStore, (s) => s.category ?? '');
  const textFilter = useStore(expenseStore, (s) => s.textFilter ?? '');
  const selectedTag = useStore(expenseStore, (s) => s.selectedTag ?? '');
  const dateRange = useStore(expenseStore, (s) => s.dateRange ?? null);
  const filteredRaw = useStore(expenseStore, (s) => s.filtered_raw);
  const personalOnly = !!(
    textFilter.trim() ||
    (selectedTag.trim() && !tagRpcOk)
  );

  const initialKey = useMemo(() => {
    if (monthLabel) return labelToMonthKey(monthLabel);
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, [monthLabel]);

  const [viewedKey, setViewedKey] = useState<string | null>(initialKey);

  useEffect(() => {
    setViewedKey(initialKey);
  }, [initialKey]);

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

  const scopedMemberTotals = useMemo(
    () =>
      resolveFamilyMemberTotals({
        memberTotals,
        tagMemberTotals,
        selectedTag,
        tagRpcOk,
      }),
    [memberTotals, tagMemberTotals, selectedTag, tagRpcOk]
  );

  const monthKeys = useMemo(() => {
    const keys = new Set(
      chartItems.filter((i) => i.kind === 'expense').map((i) => i.month)
    );
    if (viewedKey) keys.add(viewedKey);
    return [...keys].filter((k) => k.length === 7).sort().reverse();
  }, [chartItems, viewedKey]);

  const monthIndex = viewedKey ? monthKeys.indexOf(viewedKey) : -1;
  const canSwipeMonths = monthNavigation && monthKeys.length > 1;

  const handleMonthSwipe = useCallback(
    (direction: 'prev' | 'next') => {
      if (!monthNavigation || monthIndex < 0) return;
      // monthKeys are newest-first (same as Home calendar).
      if (direction === 'prev' && monthIndex < monthKeys.length - 1) {
        setViewedKey(monthKeys[monthIndex + 1]);
      } else if (direction === 'next' && monthIndex > 0) {
        setViewedKey(monthKeys[monthIndex - 1]);
      }
    },
    [monthNavigation, monthIndex, monthKeys]
  );

  const monthSwipeHandlers = useHorizontalMonthSwipe(
    handleMonthSwipe,
    canSwipeMonths
  );

  const labelFor = (id: string) =>
    categories.find((c) => c.value === id)?.label ||
    (id === '0' || id === '' ? t('common.uncategorized') : id);

  const rows = useMemo(() => {
    if (!viewedKey) return [];
    return categorySpendForMonth(
      chartItems,
      viewedKey,
      labelFor,
      getCategoryColor
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- labelFor uses categories/t
  }, [chartItems, viewedKey, categories, t]);

  const total = useMemo(
    () => rows.reduce((sum, row) => sum + row.amount, 0),
    [rows]
  );

  const avgDaily = useMemo(() => {
    if (!viewedKey || total <= 0) return 0;
    const [y, m] = viewedKey.split('-').map(Number);
    if (!y || !m) return 0;
    const daysInMonth = new Date(y, m, 0).getDate();
    const now = new Date();
    const isCurrent =
      now.getFullYear() === y && now.getMonth() + 1 === m;
    const divisor = isCurrent
      ? Math.max(now.getDate(), 1)
      : Math.max(daysInMonth, 1);
    return total / divisor;
  }, [viewedKey, total]);

  const donutData = useMemo(
    () =>
      rows.map((row) => ({
        name: row.label,
        y: row.amount,
        color: row.color,
      })),
    [rows]
  );

  if (
    !visible ||
    getDataProviderKind() !== 'supabase' ||
    !household ||
    !viewedKey
  ) {
    return null;
  }

  const hasShared = (household.shared_categories || []).length > 0;
  const titleMonth = monthKeyLabel(viewedKey).replace(/ \d{4}$/, '');

  return (
    <section {...monthSwipeHandlers}>
      {/* No card chrome — same flush surface as calendar / month chart above */}
      <div className="overflow-hidden">
        <div className="relative px-1 pt-1 pb-3 sm:px-0">
          {canSwipeMonths && (
            <div className="absolute top-3.5 right-3 hidden items-center gap-0.5 md:flex">
              <IconButton
                variant="ghost"
                size="sm"
                aria-label={t('common.previous')}
                disabled={monthIndex < 0 || monthIndex >= monthKeys.length - 1}
                onClick={() => handleMonthSwipe('prev')}
              >
                <FiChevronLeft size={18} />
              </IconButton>
              <IconButton
                variant="ghost"
                size="sm"
                aria-label={t('common.next')}
                disabled={monthIndex <= 0}
                onClick={() => handleMonthSwipe('next')}
              >
                <FiChevronRight size={18} />
              </IconButton>
            </div>
          )}
          <h3 className="m-0 text-center text-xl font-semibold uppercase tracking-wide text-[#e0e0e3]">
            {t('family.chartTitle').replace('{month}', titleMonth)}
          </h3>
          <p className="mt-1.5 mb-0 text-center text-sm text-white/60">
            {loading && rows.length === 0
              ? t('family.totalsLoading')
              : rows.length > 0
                ? `${formatNumber(total)} ${currency} · ${t('family.totalsSpent')} · ${formatNumber(avgDaily)} ${currency} ${t('family.totalsAvgDay')}`
                : hasShared
                  ? t('family.totalsEmpty')
                  : t('family.totalsNoShared')}
          </p>
        </div>

        <FamilyTotalsBanner
          totalsSource={totalsSource}
          personalOnly={personalOnly}
        />

        {rows.length > 0 && (
          <>
            {!category && (
              <CategoryDonutBreakdown data={donutData} currency={currency} />
            )}
            <FamilyCategorySpendList
              rows={rows}
              categoryTotal={total}
              memberTotals={scopedMemberTotals}
              members={household.members || []}
              myUid={myUid}
              monthKey={viewedKey}
              categoryFilter={category}
              dateRange={dateRange}
              personalOnly={personalOnly}
              personalItems={personalFilteredItems}
            />
          </>
        )}
      </div>
    </section>
  );
};

export default FamilySharedSpend;
