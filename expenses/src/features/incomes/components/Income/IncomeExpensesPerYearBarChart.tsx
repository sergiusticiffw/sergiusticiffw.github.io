import React, { useMemo } from 'react';
import Highcharts from 'highcharts';
import HighchartsReact from 'highcharts-react-official';
import { useExpenseData } from '@stores/expenseStore';
import { useSettingsCurrency } from '@stores/settingsStore';
import { useLocalization } from '@shared/context/localization';
import type { TransactionOrIncomeItem } from '@shared/type/types';
import { formatNumber, formatMoney } from '@shared/utils/utils';

type DateRange = { start: string; end: string } | null;

interface IncomeExpensesPerYearBarChartProps {
  filteredIncomeData: TransactionOrIncomeItem[];
  dateRange: DateRange;
}

function isDateInRange(
  dateIso: string,
  dateRange: { start: string; end: string }
) {
  // Compare via YYYY-MM-DD strings to match the filter format.
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return false;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const key = `${y}-${m}-${day}`;
  return key >= dateRange.start && key <= dateRange.end;
}

/** Yearly net savings (income − spent) — complements the totals table instead of duplicating it. */
export default function IncomeExpensesPerYearBarChart({
  filteredIncomeData,
  dateRange,
}: IncomeExpensesPerYearBarChartProps) {
  const { data } = useExpenseData();
  const currency = useSettingsCurrency();
  const { t } = useLocalization();

  const { years, savings, rates } = useMemo(() => {
    const expenseTotalsAcc: Record<string, number> = {};
    const incomeTotalsAcc: Record<string, number> = {};

    const raw = data.raw || [];
    for (const item of raw) {
      if (!item || item.type !== 'transaction') continue;
      const dt = item.dt;
      if (!dt) continue;
      if (dateRange?.start && dateRange?.end && !isDateInRange(dt, dateRange))
        continue;
      const year = new Date(dt).getFullYear();
      if (!expenseTotalsAcc[String(year)]) expenseTotalsAcc[String(year)] = 0;
      expenseTotalsAcc[String(year)] += parseFloat(item.sum || '0');
    }

    for (const item of filteredIncomeData) {
      const dt = item.dt;
      if (!dt) continue;
      if (dateRange?.start && dateRange?.end && !isDateInRange(dt, dateRange))
        continue;
      const year = new Date(dt).getFullYear();
      if (!incomeTotalsAcc[String(year)]) incomeTotalsAcc[String(year)] = 0;
      incomeTotalsAcc[String(year)] += parseFloat(item.sum || '0');
    }

    const yearsSorted = Array.from(
      new Set([
        ...Object.keys(expenseTotalsAcc),
        ...Object.keys(incomeTotalsAcc),
      ])
    ).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

    const savingsValues = yearsSorted.map((y) => {
      const income = incomeTotalsAcc[y] || 0;
      const spent = expenseTotalsAcc[y] || 0;
      return income - spent;
    });
    const rateValues = yearsSorted.map((y) => {
      const income = incomeTotalsAcc[y] || 0;
      if (income <= 0) return null;
      const spent = expenseTotalsAcc[y] || 0;
      return ((income - spent) / income) * 100;
    });

    return {
      years: yearsSorted,
      savings: savingsValues,
      rates: rateValues,
    };
  }, [data.raw, filteredIncomeData, dateRange]);

  const options: Highcharts.Options = useMemo(() => {
    // Match YearIncomeAverageTrend / table semantics (Highcharts needs concrete colors).
    const positive = '#4ade80';
    const negative = '#f87171';

    return {
      chart: {
        type: 'column',
        height: 320,
      },
      title: {
        text: t('income.savingsPerYear'),
      },
      credits: { enabled: false },
      legend: { enabled: false },
      xAxis: {
        categories: years,
        crosshair: true,
        title: { text: t('income.year') },
      },
      yAxis: {
        title: { text: currency },
        labels: {
          enabled: true,
          formatter() {
            return formatNumber(Number(this.value));
          },
        },
        plotLines: [
          {
            value: 0,
            width: 1,
            color: 'rgba(255,255,255,0.25)',
            zIndex: 4,
          },
        ],
      },
      tooltip: {
        // Shared + stickyTracking: tap/hover anywhere in the year column, not only on the bar.
        shared: true,
        useHTML: true,
        followTouchMove: true,
        formatter() {
          const point = (this as Highcharts.TooltipFormatterContextObject)
            .points?.[0];
          const idx =
            typeof point?.x === 'number'
              ? point.x
              : typeof this.x === 'number'
                ? this.x
                : years.indexOf(String(point?.key ?? this.x));
          const yearLabel =
            (point as { key?: string } | undefined)?.key ??
            years[idx] ??
            this.x;
          const amount = Number(point?.y ?? this.y ?? 0);
          const rate = idx >= 0 ? rates[idx] : null;
          const rateRow =
            rate != null && Number.isFinite(rate)
              ? `<div style="margin-top:4px;opacity:.85"><b>${formatNumber(Number(rate.toFixed(1)))}%</b></div>`
              : '';
          return `
            <div style="min-width:140px">
              <div style="margin-bottom:4px"><b>${yearLabel}</b></div>
              <div>${t('income.savings')}: <b>${formatMoney(amount, { whole: true })} ${currency}</b></div>
              ${rateRow}
            </div>
          `;
        },
      },
      plotOptions: {
        column: {
          borderWidth: 0,
          borderRadius: 4,
          colorByPoint: true,
          colors: savings.map((v) => (v >= 0 ? positive : negative)),
          stickyTracking: true,
          findNearestPointBy: 'x',
        },
      },
      series: [
        {
          type: 'column',
          name: t('income.savings'),
          data: savings,
        },
      ],
    };
  }, [t, years, currency, savings, rates]);

  if (years.length === 0) return null;

  return <HighchartsReact highcharts={Highcharts} options={options} />;
}
