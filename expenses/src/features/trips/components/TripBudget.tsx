import { useLocalization } from '@shared/context/localization';
import { formatMoney } from '@shared/utils/utils';

interface TripBudgetProps {
  total: number;
  budget?: number;
}

const TripBudget = ({ total, budget }: TripBudgetProps) => {
  const { t } = useLocalization();
  if (!budget || budget <= 0) return null;

  const left = budget - total;
  const over = left < 0;
  const pct = Math.min(100, Math.max(0, (total / budget) * 100));

  return (
    <div className="mt-2.5 flex flex-col gap-1.5">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            over
              ? 'bg-[var(--color-expense)]'
              : 'bg-[var(--color-app-accent)]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="text-xs text-app-muted tabular-nums">
        <span
          className={
            over
              ? 'font-semibold text-[var(--color-expense)]'
              : 'font-medium text-app-secondary'
          }
        >
          {formatMoney(Math.abs(left), { whole: true })}
        </span>{' '}
        {over ? t('trips.budgetOver') : t('trips.budgetLeft')}{' '}
        <span className="text-app-secondary">
          {formatMoney(budget, { whole: true })}
        </span>
      </div>
    </div>
  );
};

export default TripBudget;
