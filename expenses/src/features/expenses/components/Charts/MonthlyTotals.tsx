import React, { useMemo } from 'react';
import { expenseStore, useExpenseChartView } from '@stores/expenseStore';
import { useStore } from '@tanstack/react-store';
import { useSettingsCurrency, useSettingsTheme } from '@stores/settingsStore';
import { useLocalization } from '@shared/context/localization';
import Highcharts from 'highcharts/highstock';
import HighchartsReact from 'highcharts-react-official';
import { getCategories } from '@shared/utils/constants';
import { APP_THEMES, normalizeThemeId } from '@shared/constants/themes';
import { formatMonth, parseMonthString } from '@shared/utils/utils';

const MonthlyTotals = () => {
  const view = useExpenseChartView();
  const raw = useStore(expenseStore, (s) => s.raw);
  const category = useStore(expenseStore, (s) => s.category);
  const incomeTotals = useStore(expenseStore, (s) => s.incomeTotals);
  const currency = useSettingsCurrency();
  const theme = useSettingsTheme();
  const { t, language } = useLocalization();

  const totals = view.totals;
  const firstDayStr = raw?.[raw.length - 1]?.dt ?? '';
  const lastDayStr = raw?.[0]?.dt ?? '';

  const accent =
    APP_THEMES.find((item) => item.id === normalizeThemeId(theme))?.accent ??
    APP_THEMES[0].accent;

  const seriesData = useMemo(() => {
    if (!firstDayStr) return [];
    const firstDay = new Date(firstDayStr);
    const lastDay = new Date(lastDayStr);
    const muted = Highcharts.color(accent).setOpacity(0.45).get('rgba');

    // Initialize monthly totals with all months from the firstDay to the lastDay.
    const monthlyTotals: { [key: string]: number } = {};
    const allMonths: string[] = [];
    const date = new Date(firstDay.getUTCFullYear(), firstDay.getMonth(), 1);
    while (date <= lastDay) {
      const formattedDate = formatMonth(date);
      allMonths.push(formattedDate);
      monthlyTotals[formattedDate] = 0;
      date.setMonth(date.getMonth() + 1);
    }

    // Now fill in the totals for the available months
    if (totals) {
      Object.keys(totals).forEach((month) => {
        // Parse the month string (e.g., "January 2024") to Date
        // Safari is stricter with Date parsing, so we use a helper function
        const monthDate = parseMonthString(month);
        if (monthDate) {
          monthlyTotals[formatMonth(monthDate)] = totals[month];
        }
      });
    }

    const currentMonth = formatMonth(new Date());
    return allMonths.map((month) => ({
      y: monthlyTotals[month] || 0,
      color: month === currentMonth ? accent : muted,
    }));
  }, [firstDayStr, lastDayStr, totals, accent]);

  const allTimeOptions: Highcharts.Options = useMemo(() => {
    const fd = new Date(firstDayStr);
    const pointStart = Date.UTC(fd.getUTCFullYear(), fd.getMonth(), 1);
    return {
      chart: {
        type: 'column',
        // Overlapping translucent bars during redraws look fully colored.
        animation: false,
        zooming: {
          type: 'x',
        },
      },
      title: {
        text: t('charts.monthlyTotals'),
      },
      yAxis: {
        min: 0,
        title: {
          text: currency,
        },
      } as Highcharts.YAxisOptions,
      plotOptions: {
        series: {
          animation: false,
        },
        column: {
          pointPadding: 0.2,
          borderWidth: 0,
          stacking: 'normal',
          groupPadding: 0,
        },
      },
      credits: {
        enabled: false,
      },
      tooltip: {
        shared: true,
      },
      series: [
        {
          name: category
            ? getCategories().find((c) => c.value === category)?.label
            : t('charts.monthlyTotals'),
          data: seriesData,
          color: accent,
          pointIntervalUnit: 'month',
          pointStart,
        },
        {
          name: t('common.income'),
          pointIntervalUnit: 'month',
          pointStart,
          type: 'spline',
          color: '#4DD0E1',
          visible: false,
          data: incomeTotals ? Object.values(incomeTotals).reverse() : [],
        },
      ] as Highcharts.SeriesOptionsType[],
      legend: { enabled: true },
      rangeSelector: { selected: 4 },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- language refreshes category labels
  }, [
    t,
    language,
    currency,
    category,
    incomeTotals,
    seriesData,
    firstDayStr,
    accent,
  ]);

  if (!raw?.length) return null;

  return (
    <HighchartsReact
      highcharts={Highcharts}
      constructorType={'stockChart'}
      options={allTimeOptions}
    />
  );
};

export default React.memo(MonthlyTotals);
