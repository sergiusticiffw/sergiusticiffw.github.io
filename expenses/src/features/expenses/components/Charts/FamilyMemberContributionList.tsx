import React, { useState } from 'react';
import { FiChevronDown } from 'react-icons/fi';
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
 * One total progress bar; expand to see each member's contribution.
 * Used inside Total Spent Per Year (no category rows — filter handles that).
 */
const FamilyMemberContributionList: React.FC<
  FamilyMemberContributionListProps
> = ({ total, members, barColor = '#fbbf24' }) => {
  const { t } = useLocalization();
  const [open, setOpen] = useState(false);

  if (total <= 0) return null;

  const membersTotal = members.reduce((s, m) => s + m.amount, 0);

  return (
    <ul className="m-0 list-none border-t border-white/10">
      <li className="border-b border-white/5 last:border-b-0 hover:bg-white/[0.02]">
        <button
          type="button"
          className="w-full cursor-pointer border-0 bg-transparent px-4 py-3 text-left"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-[0.95rem] font-medium text-white">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: barColor }}
                aria-hidden
              />
              <span className="truncate">{t('charts.totalSpent')}</span>
              <FiChevronDown
                size={14}
                className={cn(
                  'shrink-0 text-white/50 transition-transform duration-200',
                  open && 'rotate-180'
                )}
                aria-hidden
              />
            </span>
            <span className="shrink-0 text-[0.95rem] font-medium tabular-nums text-white">
              {formatNumber(total)}
            </span>
          </div>
          <div
            className="h-1 overflow-hidden rounded-full bg-white/[0.06]"
            role="presentation"
          >
            <div
              className="h-full w-full rounded-full transition-[width] duration-500 ease-out"
              style={{ background: barColor }}
            />
          </div>
        </button>

        {open && (
          <div className="space-y-2 border-t border-white/5 px-4 pb-3 pt-2.5 pl-5">
            <p className="m-0 text-xs text-white/50">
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
                    membersTotal > 0
                      ? (member.amount / membersTotal) * 100
                      : 0;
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
                        </span>
                      </div>
                      <div
                        className="h-0.5 overflow-hidden rounded-full bg-white/[0.06]"
                        role="presentation"
                      >
                        <div
                          className="h-full rounded-full bg-white/35 transition-[width] duration-500 ease-out"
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
        )}
      </li>
    </ul>
  );
};

export default FamilyMemberContributionList;
