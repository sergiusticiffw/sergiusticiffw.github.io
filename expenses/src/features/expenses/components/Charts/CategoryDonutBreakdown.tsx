import { useId, useMemo } from 'react';
import Highcharts from 'highcharts';
import HighchartsReact from 'highcharts-react-official';
import {
  buildCategoryDonutChartOptions,
  type CategoryChartPoint,
} from '@shared/utils/highchartsHelpers';
import { formatNumber } from '@shared/utils/utils';

type CategoryDonutBreakdownProps = {
  data: CategoryChartPoint[];
  currency: string;
  /** Accessible name for the chart region. */
  ariaLabel?: string;
};

export default function CategoryDonutBreakdown({
  data,
  currency,
  ariaLabel,
}: CategoryDonutBreakdownProps) {
  const listId = useId();
  const options = useMemo(
    () =>
      buildCategoryDonutChartOptions(data, currency, {
        formatNumber,
        height: 280,
      }),
    [data, currency]
  );

  if (!data.length) return null;

  return (
    <div
      className="pt-2"
      role="region"
      aria-label={ariaLabel}
      aria-describedby={listId}
    >
      <HighchartsReact highcharts={Highcharts} options={options} />
      {/* Text fallback for screen readers (chart is visual). */}
      <ul id={listId} className="sr-only">
        {data.map((point) => (
          <li key={point.name}>
            {point.name}: {formatNumber(point.y)} {currency}
          </li>
        ))}
      </ul>
    </div>
  );
}
