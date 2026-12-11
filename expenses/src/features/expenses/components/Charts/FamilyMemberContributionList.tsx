import React from 'react';
import { useLocalization } from '@shared/context/localization';
import { cn } from '@shared/ui';
import { formatNumber } from '@shared/utils/utils';
import type { MemberCategorySpend } from './familyTotals';

export type FamilyMemberContributionListProps = {
  total: number;
  members: MemberCategorySpend[];
  /** Accent color for the single total bar. */
  barColor?: string;
};

/**
 * Family shared total + member contributions — always visible (no nested click).
 * Shown when a year / Total Spent row is expanded in the year table.
 */
const FamilyMemberContributionList: React.FC<
  FamilyMemberContributionListProps
> = ({ total, members, barColor = '#fbbf24' }) => {
  const { t } = useLocalization();

  if (total <= 0) return null;

  const membersTotal = members.reduce((s, m) => s + m.amount, 0);

  return (
    <div className="border-t border-white/10 px-4 py-3">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 text-[0.95rem] font-medium text-white">
          <span
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ background: barColor }}
            aria-hidden
          />
          <span className="truncate">{t('charts.familySharedTotal')}</span>
        </span>
        <span className="shrink-0 text-[0.95rem] font-medium tabular-nums text-white">
          {formatNumber(total)}
        </span>
      </div>
      <div
        className="mb-3 h-1 overflow-hidden rounded-full bg-white/[0.06]"
        role="presentation"
      >
        <div
          className="h-full w-full rounded-full"
          style={{ background: barColor }}
        />
      </div>

      <p className="m-0 mb-2 text-xs text-white/50">
        {t('family.memberBreakdown')}
      </p>
      {members.length === 0 ? (
        <p className="m-0 text-xs text-white/50">
          {t('family.memberBreakdownEmpty')}
        </p>
      ) : (
        <ul className="m-0 list-none space-y-2">
          {members.map((member) => {
            const memberPct =
              membersTotal > 0 ? (member.amount / membersTotal) * 100 : 0;
            return (
              <li key={member.userId}>
                <div className="mb-1 flex items-baseline justify-between gap-3">
                  <span
                    className={cn(
                      'min-w-0 truncate text-xs text-white/70',
                      member.isYou && 'font-semibold text-white'
                    )}
                  >
                    {member.label}
                  </span>
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-white">
                    {formatNumber(member.amount)}
                    <span className="text-white/40 font-normal">
                      {` · ${Math.round(memberPct)}%`}
                    </span>
                  </span>
                </div>
                <div
                  className="h-0.5 overflow-hidden rounded-full bg-white/[0.06]"
                  role="presentation"
                >
                  <div
                    className="h-full rounded-full bg-white/35"
                    style={{
                      width: `${Math.min(100, memberPct)}%`,
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default FamilyMemberContributionList;
