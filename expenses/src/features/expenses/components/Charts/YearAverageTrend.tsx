import React, { useEffect, useMemo, useState } from 'react';
import { expenseStore, useExpenseChartView } from '@stores/expenseStore';
import { useStore } from '@tanstack/react-store';
import { useSettingsCurrency } from '@stores/settingsStore';
import { useLocalization } from '@shared/context/localization';
import Highcharts from 'highcharts';
import HighchartsReact from 'highcharts-react-official';
import { FiChevronDown } from 'react-icons/fi';
import {
  calculateDaysFrom,
  formatDataForChart,
  formatNumber,
  getDaysInRange,
  getMonthsInRange,
  getMonthsPassed,
} from '@shared/utils/utils';
import { getCategories, getMonthNames } from '@shared/utils/constants';
import { getFinancialStabilityIcon } from '@shared/utils/helper';
import {
  buildLogarithmicYAxisOptions,
  buildSharedCurrencyTooltipOptions,
  sanitizeCategorySeriesForLogScale,
  type CategoryChartPoint,
} from '@shared/utils/highchartsHelpers';
import { getCategoryColor } from '@shared/ui/CategoryIcon';
import CategoryDonutBreakdown from './CategoryDonutBreakdown';
import FamilySharedBreakdown from './FamilySharedBreakdown';
import { useFamilySharedTotals } from './useFamilySharedTotals';
import type { TransactionOrIncomeItem } from '@shared/type/types';

const savingsLabel = (
  rate: number,
  t: (key: string) => string
): string => {
  if (rate > 10) return t('charts.savingsHealthy');
  if (rate > 0) return t('charts.savingsLow');
  return t('charts.savingsNegative');
};

const seriesYearKey = (name: string): string => {
  const match = String(name).match(/^(\d{4})/);
  return match ? match[1] : String(name);
};

const YearAverageTrend = () => {
  const view = useExpenseChartView();
  const raw = useStore(expenseStore, (s) => s.raw);
  const totalIncomePerYear =
    useStore(expenseStore, (s) => s.totalIncomePerYear) ?? {};
  const filteredRaw = useStore(expenseStore, (s) => s.filtered_raw);
  const dateRange = useStore(expenseStore, (s) => s.dateRange);
  const categoryFilter = useStore(expenseStore, (s) => s.category ?? '');
  const textFilter = useStore(expenseStore, (s) => s.textFilter ?? '');
  const selectedTag = useStore(expenseStore, (s) => s.selectedTag ?? '');
  const currency = useSettingsCurrency();
  const { t } = useLocalization();
  const monthNames = getMonthNames();
  const localizedCategories = getCategories();
  const { household, sharedCategoryIds } = useFamilySharedTotals();
  const [openYear, setOpenYear] = useState<string | null>(null);
  const [openTotalSpent, setOpenTotalSpent] = useState(false);

  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth();

  const hasDateRange = !!(dateRange?.start && dateRange?.end);
  const hasFilters = !!(
    categoryFilter ||
    textFilter.trim() ||
    selectedTag.trim() ||
    hasDateRange
  );
  // With filters: only expand when the filter maps to a family shared category.
  const canExpand = useMemo(() => {
    if (!hasFilters) return true;
    if (!household || sharedCategoryIds.size === 0) return false;
    if (categoryFilter && !sharedCategoryIds.has(String(categoryFilter))) {
      return false;
    }
    return true;
  }, [hasFilters, household, sharedCategoryIds, categoryFilter]);
  const showDonut = !hasFilters;

  useEffect(() => {
    if (!canExpand) {
      setOpenYear(null);
      setOpenTotalSpent(false);
    }
  }, [canExpand]);

  const items = view?.totalsPerYearAndMonth ?? null;
  const totalPerYear = view?.totalPerYear ?? {};
  const totalSpent = view?.totalSpent ?? 0;

  const chartSeries = useMemo(() => {
    const base = formatDataForChart(items, false, monthNames, true);
    const scaled = sanitizeCategorySeriesForLogScale(base);

    return scaled.map((s) => {
      const year = seriesYearKey(s.name);
      const isCurrent = parseInt(year, 10) === currentYear;

      // Future months stay null; also null months after "today" for current year.
      let data = s.data;
      if (isCurrent) {
        data = s.data.map(([month, value], idx) => [
          month,
          idx > currentMonthIndex ? null : value,
        ]);
      }

      const displayName = isCurrent
        ? `${year} (${t('charts.ytd')})`
        : year;

      return {
        ...s,
        name: displayName,
        data,
        type: 'line' as const,
        lineWidth: isCurrent ? 3.5 : 1.75,
        zIndex: isCurrent ? 6 : 1,
        marker: {
          enabled: true,
          radius: isCurrent ? 4 : 3,
          symbol: isCurrent ? 'circle' : undefined,
        },
        custom: { year },
      };
    });
  }, [items, monthNames, currentYear, currentMonthIndex, t]);

  const categoryLabelById = useMemo(() => {
    const map: Record<string, string> = {};
    localizedCategories.forEach((cat) => {
      map[cat.value] = cat.label;
    });
    return map;
  }, [localizedCategories]);

  const categoryPieByYear = useMemo(() => {
    const source =
      (filteredRaw as TransactionOrIncomeItem[] | undefined) ??
      (raw as TransactionOrIncomeItem[] | undefined) ??
      [];

    const byYear: Record<string, Record<string, number>> = {};

    source.forEach((item) => {
      if (item.type !== 'transaction' || !item.dt || !item.cat) return;
      const year = String(new Date(item.dt).getFullYear());
      if (!byYear[year]) byYear[year] = {};
      byYear[year][item.cat] =
        (byYear[year][item.cat] || 0) + (parseFloat(item.sum) || 0);
    });

    const result: Record<string, CategoryChartPoint[]> = {};
    Object.entries(byYear).forEach(([year, cats]) => {
      result[year] = Object.entries(cats)
        .map(([catId, y]) => ({
          name: categoryLabelById[catId] || catId,
          y: parseFloat(y.toFixed(2)),
          color: getCategoryColor(catId),
        }))
        .filter((p) => p.y > 0)
        .sort((a, b) => b.y - a.y);
    });
    return result;
  }, [raw, filteredRaw, categoryLabelById]);

  const categoryPieAllTime = useMemo(() => {
    const source =
      (filteredRaw as TransactionOrIncomeItem[] | undefined) ??
      (raw as TransactionOrIncomeItem[] | undefined) ??
      [];

    const totalsByCat: Record<string, number> = {};

    source.forEach((item) => {
      if (item.type !== 'transaction' || !item.cat) return;
      totalsByCat[item.cat] =
        (totalsByCat[item.cat] || 0) + (parseFloat(item.sum) || 0);
    });

    return Object.entries(totalsByCat)
      .map(([catId, y]) => ({
        name: categoryLabelById[catId] || catId,
        y: parseFloat(y.toFixed(2)),
        color: getCategoryColor(catId),
      }))
      .filter((p) => p.y > 0)
      .sort((a, b) => b.y - a.y);
  }, [raw, filteredRaw, categoryLabelById]);

  const options: Highcharts.Options = useMemo(
    () => ({
      chart: {
        type: 'line',
        zooming: { type: 'x' },
      },
      boost: { useGPUTranslations: true },
      title: { text: t('charts.yearsInReview') },
      xAxis: {
        type: 'category',
        categories: monthNames,
        crosshair: true,
        plotLines: [
          {
            value: currentMonthIndex,
            color: 'rgba(255,255,255,0.4)',
            width: 1,
            dashStyle: 'ShortDash',
            zIndex: 5,
            label: {
              text: t('charts.today'),
              align: 'left',
              verticalAlign: 'top',
              rotation: 0,
              y: 14,
              x: 4,
              style: {
                color: 'rgba(255,255,255,0.55)',
                fontSize: '10px',
                fontWeight: '500',
              },
            },
          },
        ],
      },
      yAxis: buildLogarithmicYAxisOptions(currency, formatNumber),
      tooltip: buildSharedCurrencyTooltipOptions(currency, formatNumber),
      legend: {
        itemStyle: { color: 'rgba(255,255,255,0.75)' },
        itemHoverStyle: { color: '#fff' },
      },
      credits: { enabled: false },
      series: chartSeries as Highcharts.SeriesOptionsType[],
    }),
    [t, monthNames, currency, chartSeries, currentMonthIndex]
  );

  const firstDay = raw?.[raw.length - 1]?.dt;
  const monthsForAverage =
    dateRange?.start && dateRange?.end
      ? getMonthsInRange(dateRange.start, dateRange.end)
      : firstDay
        ? getMonthsPassed(firstDay as string)
        : 0;

  const totalDaysForDisplay =
    dateRange?.start && dateRange?.end
      ? getDaysInRange(dateRange.start, dateRange.end)
      : firstDay
        ? calculateDaysFrom(firstDay)
        : 0;
  const monthlyAverage: number =
    totalSpent && monthsForAverage ? totalSpent / monthsForAverage : 0;
  let sumIncome = 0;
  const isFiltered = !!filteredRaw;
  const itms = Object.values(filteredRaw || raw || []).filter(
    (item: { type?: string }) => item.type === 'transaction'
  );

  const toggleYear = (year: string) => {
    if (!canExpand) return;
    setOpenTotalSpent(false);
    setOpenYear((prev) => (prev === year ? null : year));
  };

  const toggleTotalSpent = () => {
    if (!canExpand) return;
    setOpenYear(null);
    setOpenTotalSpent((prev) => !prev);
  };

  const formatAmount = (amount: number | string) => formatNumber(amount);

  const totalPanelId = 'year-total-spent-panel';

  return (
    <>
      <HighchartsReact highcharts={Highcharts} options={options} />
      <h3 className="m-0 block text-[#e0e0e3] text-xl uppercase tracking-wide mt-5 mb-4 font-semibold text-center">
        {t('charts.totalSpentPerYear')}
      </h3>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
        <table className="w-full border-collapse">
          <caption className="sr-only">{t('charts.totalSpentPerYear')}</caption>
          <thead>
            <tr className="border-b border-white/10">
              <th
                scope="col"
                className="py-2.5 px-4 text-left text-xs font-semibold uppercase tracking-wide text-white/50"
              >
                {t('charts.colYear')}
              </th>
              <th
                scope="col"
                className="py-2.5 px-4 text-right text-xs font-semibold uppercase tracking-wide text-white/50"
              >
                {t('charts.colAmount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(totalPerYear).map(([year, amount]) => {
              const savingsPercent =
                ((amount as number) / (totalIncomePerYear[year] as number) -
                  1) *
                -100;
              sumIncome += parseFloat(totalIncomePerYear[year] as string);
              const isOpen = canExpand && openYear === year;
              const isCurrentRow = parseInt(year, 10) === currentYear;
              const pieData = categoryPieByYear[year] ?? [];
              const panelId = `year-panel-${year}`;
              const stability = savingsLabel(savingsPercent, t);
              return (
                <React.Fragment key={year}>
                  <tr
                    className={`border-b border-white/5 last:border-b-0 hover:bg-white/[0.02] ${
                      canExpand ? 'cursor-pointer' : ''
                    }`}
                    onClick={() => toggleYear(year)}
                    onKeyDown={(e) => {
                      if (!canExpand) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleYear(year);
                      }
                    }}
                    tabIndex={canExpand ? 0 : undefined}
                    aria-expanded={canExpand ? isOpen : undefined}
                    aria-controls={isOpen ? panelId : undefined}
                    aria-label={
                      canExpand
                        ? `${isOpen ? t('charts.collapseYear') : t('charts.expandYear')}`.replace(
                            '{year}',
                            year
                          ) + `, ${formatAmount(amount as number)}`
                        : undefined
                    }
                    title={
                      canExpand ? undefined : t('charts.expandDisabledHint')
                    }
                  >
                    <th
                      scope="row"
                      className="py-3 px-4 text-left text-[0.95rem] font-medium text-white align-middle"
                    >
                      <div className="flex items-center gap-2">
                        {getFinancialStabilityIcon(
                          savingsPercent,
                          isFiltered,
                          stability
                        )}
                        <span aria-hidden>{year}</span>
                        {isCurrentRow ? (
                          <span
                            className="text-[10px] font-semibold uppercase tracking-wide text-white/45"
                            aria-hidden
                          >
                            {t('charts.ytd')}
                          </span>
                        ) : null}
                        {canExpand ? (
                          <FiChevronDown
                            className={`text-white/50 shrink-0 transition-transform duration-200 ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                            aria-hidden
                          />
                        ) : null}
                      </div>
                    </th>
                    <td className="py-3 px-4 text-right text-white font-medium text-[0.95rem] tabular-nums align-middle">
                      <span aria-hidden>{formatAmount(amount as number)}</span>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-white/5">
                      <td colSpan={2} className="px-2 pb-6 pt-0">
                        <div
                          id={panelId}
                          role="region"
                          aria-label={t('charts.yearDetails').replace(
                            '{year}',
                            year
                          )}
                          className="flex flex-col gap-3"
                        >
                          {showDonut ? (
                            <CategoryDonutBreakdown
                              data={pieData}
                              currency={currency}
                              ariaLabel={t('charts.categoryBreakdown')}
                            />
                          ) : null}
                          <FamilySharedBreakdown
                            mode="year"
                            year={year}
                            embedded
                          />
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            <tr
              className={`border-b border-white/5 last:border-b-0 hover:bg-white/[0.02] bg-white/[0.02] ${
                canExpand ? 'cursor-pointer' : ''
              }`}
              onClick={toggleTotalSpent}
              onKeyDown={(e) => {
                if (!canExpand) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleTotalSpent();
                }
              }}
              tabIndex={canExpand ? 0 : undefined}
              aria-expanded={canExpand ? openTotalSpent : undefined}
              aria-controls={openTotalSpent ? totalPanelId : undefined}
              aria-label={
                canExpand
                  ? `${openTotalSpent ? t('charts.collapseTotal') : t('charts.expandTotal')}, ${formatAmount(totalSpent)}`
                  : undefined
              }
              title={canExpand ? undefined : t('charts.expandDisabledHint')}
            >
              <th
                scope="row"
                className="py-3 px-4 text-left text-[0.95rem] font-medium text-white align-middle"
              >
                <div className="flex items-center gap-2">
                  {getFinancialStabilityIcon(
                    (totalSpent / sumIncome - 1) * -100,
                    isFiltered,
                    savingsLabel((totalSpent / sumIncome - 1) * -100, t)
                  )}
                  <span aria-hidden>{t('charts.totalSpent')}</span>
                  {canExpand ? (
                    <FiChevronDown
                      className={`text-white/50 shrink-0 transition-transform duration-200 ${
                        openTotalSpent ? 'rotate-180' : ''
                      }`}
                      aria-hidden
                    />
                  ) : null}
                </div>
              </th>
              <td className="py-3 px-4 text-right text-white font-semibold text-[0.95rem] tabular-nums align-middle">
                <span aria-hidden>{formatAmount(totalSpent)}</span>
              </td>
            </tr>
            {canExpand && openTotalSpent && (
              <tr className="border-b border-white/5">
                <td colSpan={2} className="px-2 pb-6 pt-0">
                  <div
                    id={totalPanelId}
                    role="region"
                    aria-label={t('charts.totalDetails')}
                    className="flex flex-col gap-3"
                  >
                    {showDonut ? (
                      <CategoryDonutBreakdown
                        data={categoryPieAllTime}
                        currency={currency}
                        ariaLabel={t('charts.categoryBreakdown')}
                      />
                    ) : null}
                    <FamilySharedBreakdown mode="all" embedded />
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <h3 className="m-0 block text-[#e0e0e3] text-xl uppercase tracking-wide mt-6 mb-4 font-semibold text-center">
        {t('charts.periodSummary')}
      </h3>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
        <table className="w-full border-collapse">
          <caption className="sr-only">{t('charts.periodSummary')}</caption>
          <tbody>
            <tr className="border-b border-white/5 hover:bg-white/[0.02]">
              <th
                scope="row"
                className="py-3 px-4 text-white/90 font-medium text-[0.95rem] align-middle text-left"
              >
                {t('charts.monthlyAverage')}
              </th>
              <td className="py-3 px-4 text-right text-white font-medium text-[0.95rem] tabular-nums align-middle">
                <span aria-label={formatAmount(monthlyAverage)}>
                  {formatAmount(monthlyAverage)}
                </span>
              </td>
            </tr>
            <tr className="border-b border-white/5 hover:bg-white/[0.02]">
              <th
                scope="row"
                className="py-3 px-4 text-white/90 font-medium text-[0.95rem] align-middle text-left"
              >
                {t('charts.totalDaysMonths')}
              </th>
              <td className="py-3 px-4 text-right text-white font-medium text-[0.95rem] tabular-nums align-middle">
                <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-1 sm:gap-3">
                  <span>
                    {formatNumber(totalDaysForDisplay)} {t('charts.days')}
                  </span>
                  <span>
                    {monthsForAverage.toFixed(2)} {t('charts.months')} (
                    {(monthsForAverage / 12).toFixed(2)} {t('charts.years')})
                  </span>
                </div>
              </td>
            </tr>
            <tr className="hover:bg-white/[0.02]">
              <th
                scope="row"
                className="py-3 px-4 text-white/90 font-medium text-[0.95rem] align-middle text-left"
              >
                {t('charts.totalItems')}
              </th>
              <td className="py-3 px-4 text-right text-white font-medium text-[0.95rem] tabular-nums align-middle">
                {formatNumber(itms.length)} {t('charts.items')}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
};

export default React.memo(YearAverageTrend);
