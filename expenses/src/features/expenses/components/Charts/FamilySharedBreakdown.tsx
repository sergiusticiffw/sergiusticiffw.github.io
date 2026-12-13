import React, { useMemo } from 'react';
import { useStore } from '@tanstack/react-store';
import { expenseStore } from '@stores/expenseStore';
import { useSettingsCurrency } from '@stores/settingsStore';
import { useAuthState } from '@shared/context/context';
import { useLocalization } from '@shared/context/localization';
import { getCategoryColor } from '@shared/ui/CategoryIcon';
import { formatNumber } from '@shared/utils/utils';
import { getCategories } from '@shared/utils/constants';
import type { TransactionOrIncomeItem } from '@shared/type/types';
import { getAiItems } from '../../../../ai/data';
import { getDataProviderKind } from '../../../../data';
import CategoryDonutBreakdown from './CategoryDonutBreakdown';
import FamilyCategorySpendList from './FamilyCategorySpendList';
import FamilyMemberContributionList from './FamilyMemberContributionList';
import {
  categorySpendAllTime,
  categorySpendForYear,
  countExpenseMonths,
  filterMemberTotals,
  memberSpendCombined,
  monthlyAverage,
  resolveFamilyChartItems,
  resolveFamilyMemberTotals,
  type MemberCategorySpend,
} from './familyTotals';
import FamilyTotalsBanner from './FamilyTotalsBanner';
import { useFamilySharedTotals } from './useFamilySharedTotals';
import type { HouseholdMember } from '../../../../data';

export type FamilySharedBreakdownProps = {
  /** `year` = one calendar year; `all` = entire history. */
  mode: 'year' | 'all';
  /** Required when mode is `year` (YYYY). */
  year?: string;
  /** Compact layout for nesting inside Total Spent Per Year rows. */
  embedded?: boolean;
  visible?: boolean;
};

/**
 * Family shared category spend for a year or all-time.
 * Used standalone on Charts and embedded under Total Spent Per Year.
 */
const FamilySharedBreakdown: React.FC<FamilySharedBreakdownProps> = ({
  mode,
  year,
  embedded = false,
  visible = true,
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

  const labelFor = (id: string) =>
    categories.find((c) => c.value === id)?.label ||
    (id === '0' || id === '' ? t('common.uncategorized') : id);

  const rows = useMemo(() => {
    if (mode === 'year') {
      if (!year) return [];
      return categorySpendForYear(
        chartItems,
        year,
        labelFor,
        getCategoryColor
      );
    }
    return categorySpendAllTime(chartItems, labelFor, getCategoryColor);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- labelFor uses categories/t
  }, [chartItems, mode, year, categories, t]);

  const total = useMemo(
    () => rows.reduce((sum, row) => sum + row.amount, 0),
    [rows]
  );

  const avgMonthly = useMemo(() => {
    if (mode === 'year') {
      if (!year) return 0;
      return monthlyAverage(total, countExpenseMonths(chartItems, year));
    }
    return monthlyAverage(total, countExpenseMonths(chartItems));
  }, [chartItems, total, mode, year]);

  const donutData = useMemo(
    () =>
      rows.map((row) => ({
        name: row.label,
        y: row.amount,
        color: row.color,
      })),
    [rows]
  );

  const scopedMemberTotals = useMemo(
    () =>
      filterMemberTotals(
        resolveFamilyMemberTotals({
          memberTotals,
          tagMemberTotals,
          selectedTag,
          tagRpcOk,
        }),
        {
          category,
          dateRange,
          yearKey: mode === 'year' ? year : null,
        }
      ),
    [
      memberTotals,
      tagMemberTotals,
      selectedTag,
      tagRpcOk,
      category,
      dateRange,
      mode,
      year,
    ]
  );

  const scopedPersonalItems = useMemo(() => {
    if (!personalOnly) return personalFilteredItems;
    if (mode !== 'year' || !year) return personalFilteredItems;
    return personalFilteredItems.filter(
      (item) =>
        item.kind === 'expense' &&
        item.month.length === 7 &&
        item.month.startsWith(year)
    );
  }, [personalFilteredItems, personalOnly, mode, year]);

  const memberLabel = (
    userId: string,
    members: HouseholdMember[],
    youLabel: string
  ): { label: string; isYou?: boolean } => {
    if (myUid && userId === myUid) {
      return { label: youLabel, isYou: true };
    }
    const member = members.find((m) => m.user_id === userId);
    const display = (member?.display_name || '').trim();
    if (display) return { label: display };
    const email = (member?.email || '').trim();
    if (email) return { label: email };
    const name = (member?.name || '').trim();
    if (name) return { label: name };
    return { label: `${userId.slice(0, 8)}…` };
  };

  const memberRows: MemberCategorySpend[] = useMemo(() => {
    const youLabel = t('family.memberYou');
    const members = household?.members || [];
    if (personalOnly) {
      if (!myUid || total <= 0) return [];
      return [
        { userId: myUid, label: youLabel, amount: total, isYou: true },
      ];
    }
    return memberSpendCombined(scopedMemberTotals, (userId) =>
      memberLabel(userId, members, youLabel)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- memberLabel uses myUid
  }, [
    personalOnly,
    myUid,
    total,
    scopedMemberTotals,
    household?.members,
    t,
  ]);

  if (
    !visible ||
    getDataProviderKind() !== 'supabase' ||
    !household ||
    (mode === 'year' && !year)
  ) {
    return null;
  }

  const hasShared = (household.shared_categories || []).length > 0;

  const title =
    mode === 'year' && year
      ? t('family.chartTitleYear').replace('{year}', year)
      : t('family.chartTitleAllTime');

  const spentLabel =
    mode === 'year'
      ? t('family.totalsSpentYear')
      : t('family.totalsSpentAllTime');

  const emptyLabel =
    mode === 'year' ? t('family.totalsEmptyYear') : t('family.totalsEmptyAllTime');

  const summary =
    loading && rows.length === 0
      ? t('family.totalsLoading')
      : rows.length > 0
        ? `${formatNumber(total)} ${currency} · ${spentLabel} · ${formatNumber(avgMonthly)} ${currency} ${t('family.totalsAvgMonth')}`
        : hasShared
          ? emptyLabel
          : t('family.totalsNoShared');

  const body = (
    <>
      {!embedded && (
        <div className="px-4 pt-4 pb-3">
          <h3 className="m-0 text-center text-xl font-semibold uppercase tracking-wide text-[#e0e0e3]">
            {title}
          </h3>
          <p className="mt-1.5 mb-0 text-center text-sm text-white/60">
            {summary}
          </p>
        </div>
      )}

      <FamilyTotalsBanner
        totalsSource={totalsSource}
        personalOnly={personalOnly}
      />

      {rows.length > 0 &&
        (embedded ? (
          <FamilyMemberContributionList
            total={total}
            members={memberRows}
          />
        ) : (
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
              monthKey={null}
              categoryFilter={category}
              dateRange={dateRange}
              personalOnly={personalOnly}
              personalItems={scopedPersonalItems}
            />
          </>
        ))}
    </>
  );

  if (embedded) {
    if (!hasShared && rows.length === 0 && !loading) return null;
    return (
      <div className="mb-3 overflow-hidden rounded-lg border border-white/10 bg-white/[0.02]">
        {body}
      </div>
    );
  }

  return (
    <section>
      <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
        {body}
      </div>
    </section>
  );
};

export default FamilySharedBreakdown;
