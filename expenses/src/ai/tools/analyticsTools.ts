/**
 * AI analytics tools: upcoming obligations calendar, annual summary,
 * financial health scoreboard, hashtag statistics and spending patterns
 * (read-only). Everything is computed deterministically from the user's data.
 */
import { monthNames } from '@shared/utils/constants';
import { extractHashtags } from '@shared/utils/utils';
import {
  budgetChoices,
  buildBudgetBaseline,
  buildBudgets,
  countCompleteExpenseMonths,
  summarizeBudgets,
} from '@features/expenses/budgets/model';
import {
  NON_ESSENTIAL_CATEGORY_IDS,
  type EmergencyFundState,
  monthsCovered,
  progressRatio,
  resolveTarget,
} from '@features/goals/model';
import type { NetWorthSnapshot } from '@features/netWorth/model';
import type { GeminiFunctionDeclaration } from '../client';
import {
  AiItem,
  categoryLabel,
  localToday,
  normalizeText,
  round,
  sumAmounts,
  visibleDescription,
} from '../data';
import type { AiLoanPayment, AiLoanSnapshot } from '../loans';
import { getLoanSimulator, type LoanSource } from '../loanScenarios';
import { median, shiftMonth } from './budgetTools';
import {
  clampLimit,
  rangeOf,
  resolveCategoryArg,
} from './expenseTools';
import { averageEssentialSpendFromItems } from './goalTools';
import {
  addMonths,
  cell,
  findSubscriptions,
  mean,
  merchantOf,
} from './insightTools';

export interface AnalyticsToolContext {
  items: AiItem[];
  shareDescriptions: boolean;
  loans: AiLoanSnapshot[];
  loanPayments: AiLoanPayment[];
  loanSources: Map<string, LoanSource>;
  goalsEnabled: boolean;
  emergencyFund: EmergencyFundState | null;
  netWorthEnabled: boolean;
  netWorth: NetWorthSnapshot | null;
}

type Args = Record<string, any>;
type ToolResult = Record<string, unknown>;

const DAY_MS = 86_400_000;
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const shiftDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

const pctDelta = (from: number, to: number) =>
  from ? `${round(((to - from) / Math.abs(from)) * 100, 1)}%` : 'n/a';

// ---------------------------------------------------------------------------
// 1. Upcoming obligations (subscriptions + active loan installments)
// ---------------------------------------------------------------------------

interface ObligationRow {
  date: string;
  kind: 'subscription' | 'loan';
  name: string;
  category: string;
  amount: number;
  cadence: string;
  status: string;
}

const getUpcomingObligations = (
  ctx: AnalyticsToolContext,
  args: Args
): ToolResult => {
  const days = clampLimit(args.days, 30, 180);
  const includeSubscriptions = args.includeSubscriptions !== false;
  const includeLoans = args.includeLoans !== false;
  const today = localToday();
  const endDate = shiftDays(today, days);

  const rows: ObligationRow[] = [];

  if (includeSubscriptions) {
    const subs = findSubscriptions(ctx, 36, 3).filter(
      (s) => s.status !== 'stopped' && s.next
    );
    for (const sub of subs) {
      for (let step = 0; step < 24; step += 1) {
        const due = addMonths(sub.next, step * sub.interval);
        if (due > endDate) break;
        if (due < today) {
          if (step === 0 && sub.status === 'late') {
            rows.push({
              date: due,
              kind: 'subscription',
              name: sub.name,
              category: sub.category,
              amount: round(sub.current),
              cadence: sub.cadence,
              status: 'late',
            });
          }
          continue;
        }
        rows.push({
          date: due,
          kind: 'subscription',
          name: sub.name,
          category: sub.category,
          amount: round(sub.current),
          cadence: sub.cadence,
          status: 'expected',
        });
      }
    }
  }

  if (includeLoans && ctx.loans.length) {
    const seenLoanDates = new Set<string>();
    for (const loan of ctx.loans) {
      if (loan.status !== 'active') continue;
      const source = ctx.loanSources.get(loan.id);
      const sim = source ? getLoanSimulator(source) : null;
      if (sim) {
        const base = sim.baseline();
        for (const row of base.rows) {
          if (row.paid) continue;
          if (row.date < today || row.date > endDate) continue;
          const amount = round(row.installment + row.fee);
          const key = `${loan.id}|${row.date}|${amount}`;
          seenLoanDates.add(key);
          rows.push({
            date: row.date,
            kind: 'loan',
            name: cell(loan.name),
            category: 'Loan',
            amount,
            cadence: row.extra ? 'planned extra' : 'scheduled',
            status: row.extra ? 'planned' : 'scheduled',
          });
        }
      } else {
        for (const row of loan.upcoming) {
          if (!row.date || row.date < today || row.date > endDate) continue;
          const amount = round(Number(row.installment) || 0);
          if (!(amount > 0)) continue;
          seenLoanDates.add(`${loan.id}|${row.date}|${amount}`);
          rows.push({
            date: row.date,
            kind: 'loan',
            name: cell(loan.name),
            category: 'Loan',
            amount,
            cadence: 'scheduled',
            status: 'scheduled',
          });
        }
      }
    }
    for (const payment of ctx.loanPayments) {
      if (!payment.simulated) continue;
      if (payment.date < today || payment.date > endDate) continue;
      const amount = round(payment.installment + payment.fee);
      if (!(amount > 0)) continue;
      const key = `${payment.loanId}|${payment.date}|${amount}`;
      if (seenLoanDates.has(key)) continue;
      rows.push({
        date: payment.date,
        kind: 'loan',
        name: cell(payment.loan),
        category: 'Loan',
        amount,
        cadence: payment.extra ? 'planned extra' : 'planned',
        status: 'planned',
      });
    }
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const subscriptionsTotal = round(
    rows
      .filter((r) => r.kind === 'subscription')
      .reduce((s, r) => s + r.amount, 0)
  );
  const loansTotal = round(
    rows.filter((r) => r.kind === 'loan').reduce((s, r) => s + r.amount, 0)
  );

  return {
    from: today,
    to: endDate,
    days,
    count: rows.length,
    subscriptionsTotal,
    loansTotal,
    totalDue: round(subscriptionsTotal + loansTotal),
    columns: 'date|kind|name|category|amount|cadence|status',
    rows: rows
      .map((r) =>
        [
          r.date,
          r.kind,
          r.name,
          r.category,
          r.amount,
          r.cadence,
          r.status,
        ].join('|')
      )
      .join('\n'),
    note: 'Combines estimated next dates of detected recurring subscriptions and scheduled/planned loan installments. Subscription dates and variable amounts are estimates from past payments.',
  };
};

// ---------------------------------------------------------------------------
// 2. Annual financial summary (Year in Review)
// ---------------------------------------------------------------------------

const getYearSummary = (
  ctx: AnalyticsToolContext,
  args: Args
): ToolResult => {
  const year = String(args.year || localToday().slice(0, 4)).trim();
  if (!/^\d{4}$/.test(year)) return { error: 'year must be YYYY' };
  const compareWithPrevious = args.compareWithPrevious !== false;
  const prevYear = String(Number(year) - 1);

  const inYear = ctx.items.filter((i) => i.date.startsWith(year));
  const expenses = inYear.filter((i) => i.kind === 'expense');
  const incomes = inYear.filter((i) => i.kind === 'income');
  const spent = sumAmounts(expenses);
  const income = sumAmounts(incomes);
  const saved = round(income - spent);
  const savingsRatePercent =
    income > 0 ? round((saved / income) * 100, 1) : null;

  const prevItems = compareWithPrevious
    ? ctx.items.filter((i) => i.date.startsWith(prevYear))
    : [];
  const hasPrev = prevItems.length > 0;
  const prevExpenses = prevItems.filter((i) => i.kind === 'expense');
  const prevIncomes = prevItems.filter((i) => i.kind === 'income');
  const prevSpent = sumAmounts(prevExpenses);
  const prevIncome = sumAmounts(prevIncomes);
  const prevSaved = round(prevIncome - prevSpent);

  // Per-month breakdown
  const monthsData: {
    month: string;
    income: number;
    spent: number;
    saved: number;
    rate: number | null;
  }[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const key = `${year}-${String(m).padStart(2, '0')}`;
    const rows = inYear.filter((i) => i.month === key);
    if (!rows.length) continue;
    const moInc = sumAmounts(rows.filter((i) => i.kind === 'income'));
    const moSp = sumAmounts(rows.filter((i) => i.kind === 'expense'));
    const moSav = round(moInc - moSp);
    monthsData.push({
      month: key,
      income: moInc,
      spent: moSp,
      saved: moSav,
      rate: moInc > 0 ? round((moSav / moInc) * 100, 1) : null,
    });
  }

  const byCat = new Map<string, number>();
  for (const e of expenses) byCat.set(e.cat, (byCat.get(e.cat) || 0) + e.amount);
  const prevByCat = new Map<string, number>();
  for (const e of prevExpenses) {
    prevByCat.set(e.cat, (prevByCat.get(e.cat) || 0) + e.amount);
  }
  const allCats = new Set([...byCat.keys(), ...(hasPrev ? prevByCat.keys() : [])]);
  const categoryRows = [...allCats]
    .map((cat) => {
      const cur = byCat.get(cat) || 0;
      const prev = prevByCat.get(cat) || 0;
      return {
        label: `${cat}=${categoryLabel(cat) || 'Uncategorized'}`,
        cur,
        prev,
      };
    })
    .sort((a, b) => b.cur - a.cur);

  // Top merchants (only when descriptions are shared)
  const merchantTotals = new Map<string, { total: number; count: number }>();
  if (ctx.shareDescriptions) {
    for (const e of expenses) {
      const ref = merchantOf(e);
      if (!ref) continue;
      const cur = merchantTotals.get(ref.key) || { total: 0, count: 0 };
      cur.total += e.amount;
      cur.count += 1;
      merchantTotals.set(ref.key, cur);
    }
  }
  const topMerchants = [...merchantTotals.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 10);

  // Loan payments & interest paid in `year`
  let loanPaid = 0;
  let loanInterest = 0;
  let loanPrincipal = 0;
  let loanHasData = false;
  for (const loan of ctx.loans) {
    const source = ctx.loanSources.get(loan.id);
    const sim = source ? getLoanSimulator(source) : null;
    if (sim) {
      for (const row of sim.baseline().rows) {
        if (!row.paid || !row.date.startsWith(year)) continue;
        loanHasData = true;
        loanPaid += row.installment + row.fee;
        loanInterest += row.interest;
        loanPrincipal += row.principal;
      }
    }
  }
  if (!loanHasData) {
    const yearLoanPayments = ctx.loanPayments.filter(
      (p) => !p.simulated && p.date.startsWith(year)
    );
    if (yearLoanPayments.length) {
      loanHasData = true;
      loanPaid = yearLoanPayments.reduce(
        (s, p) => s + p.installment + p.fee,
        0
      );
    }
  }

  // Emergency fund movements in `year`
  let fundYear: {
    deposits: number;
    withdrawals: number;
    netChange: number;
    movements: number;
  } | null = null;
  if (ctx.goalsEnabled && ctx.emergencyFund) {
    const entries = (ctx.emergencyFund.contributions ?? []).filter((c) =>
      c.month.startsWith(year)
    );
    let deposits = 0;
    let withdrawals = 0;
    for (const c of entries) {
      if (c.amount > 0) deposits += c.amount;
      else withdrawals += Math.abs(c.amount);
    }
    fundYear = {
      deposits: round(deposits),
      withdrawals: round(withdrawals),
      netChange: round(deposits - withdrawals),
      movements: entries.length,
    };
  }

  const bestSaving = [...monthsData].sort((a, b) => b.saved - a.saved)[0];
  const worstSaving = [...monthsData].sort((a, b) => a.saved - b.saved)[0];
  const highestSpend = [...monthsData].sort((a, b) => b.spent - a.spent)[0];

  return {
    year,
    monthsWithData: monthsData.length,
    spent,
    income,
    saved,
    savingsRatePercent,
    avgMonthlySpend: monthsData.length ? round(spent / monthsData.length) : 0,
    avgMonthlyIncome: monthsData.length ? round(income / monthsData.length) : 0,
    expenseCount: expenses.length,
    incomeCount: incomes.length,
    bestSavingMonth: bestSaving
      ? `${bestSaving.month}|saved ${bestSaving.saved}`
      : null,
    worstSavingMonth: worstSaving
      ? `${worstSaving.month}|saved ${worstSaving.saved}`
      : null,
    highestSpendMonth: highestSpend
      ? `${highestSpend.month}|spent ${highestSpend.spent}`
      : null,
    ...(hasPrev && {
      previousYear: {
        year: prevYear,
        spent: prevSpent,
        income: prevIncome,
        saved: prevSaved,
        spentChange: round(spent - prevSpent),
        spentChangePct: pctDelta(prevSpent, spent),
        incomeChange: round(income - prevIncome),
        incomeChangePct: pctDelta(prevIncome, income),
        savedChange: round(saved - prevSaved),
      },
    }),
    ...(loanHasData && {
      loansInYear: {
        totalPaid: round(loanPaid),
        ...(loanPrincipal > 0 && { principalPaid: round(loanPrincipal) }),
        ...(loanInterest > 0 && { interestPaid: round(loanInterest) }),
      },
    }),
    ...(fundYear && { emergencyFundInYear: fundYear }),
    categoriesColumns: hasPrev
      ? 'category|spent|prevYear|change|change%'
      : 'category|spent|sharePercent',
    categories: categoryRows
      .map((c) =>
        hasPrev
          ? `${c.label}|${round(c.cur)}|${round(c.prev)}|${round(c.cur - c.prev)}|${pctDelta(c.prev, c.cur)}`
          : `${c.label}|${round(c.cur)}|${spent > 0 ? round((c.cur / spent) * 100, 1) : 0}`
      )
      .join('\n'),
    monthsColumns: 'month|income|spent|saved|savingsRate%',
    months: monthsData
      .map(
        (m) =>
          `${m.month}|${m.income}|${m.spent}|${m.saved}|${m.rate === null ? 'n/a' : m.rate}`
      )
      .join('\n'),
    ...(topMerchants.length > 0 && {
      topMerchantsColumns: 'merchant|total|count',
      topMerchants: topMerchants
        .map(([name, s]) => `${cell(name)}|${round(s.total)}|${s.count}`)
        .join('\n'),
    }),
  };
};

// ---------------------------------------------------------------------------
// 3. Financial health scoreboard
// ---------------------------------------------------------------------------

const getFinancialHealth = (
  ctx: AnalyticsToolContext,
  args: Args
): ToolResult => {
  const lookback = clampLimit(args.lookbackMonths, 12, 36);
  const today = localToday();
  const currentMonth = today.slice(0, 7);

  const pastMonths = [
    ...new Set(
      ctx.items.filter((i) => i.month < currentMonth).map((i) => i.month)
    ),
  ]
    .sort()
    .slice(-lookback);

  const summarizeMonths = (months: string[]) => {
    const set = new Set(months);
    const rows = ctx.items.filter((i) => set.has(i.month));
    const inc = sumAmounts(rows.filter((i) => i.kind === 'income'));
    const sp = sumAmounts(rows.filter((i) => i.kind === 'expense'));
    const n = months.length || 1;
    const rate = inc > 0 ? round(((inc - sp) / inc) * 100, 1) : null;
    return {
      months: months.length,
      avgIncome: round(inc / n),
      avgExpenses: round(sp / n),
      avgSurplus: round((inc - sp) / n),
      savingsRatePercent: rate,
    };
  };

  const period = summarizeMonths(pastMonths);
  const recent3 = summarizeMonths(pastMonths.slice(-3));

  // Essential vs discretionary spend over the lookback window
  const pastSet = new Set(pastMonths);
  const pastExpenses = ctx.items.filter(
    (i) => i.kind === 'expense' && pastSet.has(i.month)
  );
  let essentialTotal = 0;
  let discretionaryTotal = 0;
  for (const e of pastExpenses) {
    if (NON_ESSENTIAL_CATEGORY_IDS.has(String(e.cat ?? ''))) {
      discretionaryTotal += e.amount;
    } else {
      essentialTotal += e.amount;
    }
  }
  const spendSum = essentialTotal + discretionaryTotal;
  const essentialSharePercent =
    spendSum > 0 ? round((essentialTotal / spendSum) * 100, 1) : null;
  const discretionarySharePercent =
    spendSum > 0 ? round((discretionaryTotal / spendSum) * 100, 1) : null;

  // Debt-to-income (active loans)
  const activeLoans = ctx.loans.filter((l) => l.status === 'active');
  const monthlyLoanInstallments = round(
    activeLoans.reduce((s, l) => s + l.nextInstallment, 0)
  );
  const totalRemainingDebt = round(
    activeLoans.reduce((s, l) => s + l.remainingPrincipal, 0)
  );
  const debtToIncomePercent =
    period.avgIncome > 0 && monthlyLoanInstallments > 0
      ? round((monthlyLoanInstallments / period.avgIncome) * 100, 1)
      : monthlyLoanInstallments === 0
        ? 0
        : null;

  // Subscription burden
  const activeSubs = findSubscriptions(ctx, 24, 3).filter(
    (s) => s.status !== 'stopped'
  );
  const subscriptionMonthlyCost = round(
    activeSubs.reduce((s, sub) => s + sub.yearly, 0) / 12
  );
  const subscriptionShareOfIncomePercent =
    period.avgIncome > 0
      ? round((subscriptionMonthlyCost / period.avgIncome) * 100, 1)
      : null;
  const subscriptionShareOfSpendPercent =
    period.avgExpenses > 0
      ? round((subscriptionMonthlyCost / period.avgExpenses) * 100, 1)
      : null;

  // All-time cumulative savings runway
  const totalAllIncome = sumAmounts(
    ctx.items.filter((i) => i.kind === 'income')
  );
  const totalAllSpent = sumAmounts(
    ctx.items.filter((i) => i.kind === 'expense')
  );
  const cumulativeSaved = round(totalAllIncome - totalAllSpent);
  const historyRunwayMonths =
    cumulativeSaved > 0 && period.avgExpenses > 0
      ? round(cumulativeSaved / period.avgExpenses, 1)
      : null;

  // Emergency fund metrics
  let emergencyFundMetrics: Record<string, unknown> | null = null;
  if (ctx.goalsEnabled && ctx.emergencyFund) {
    const fund = ctx.emergencyFund;
    const avgEssential = averageEssentialSpendFromItems(ctx.items);
    const target = resolveTarget(fund, avgEssential);
    emergencyFundMetrics = {
      balance: round(fund.balance),
      target: round(target),
      targetProgressPercent: round(progressRatio(fund.balance, target) * 100, 1),
      monthsCoveredEssential: round(monthsCovered(fund.balance, avgEssential), 1),
      monthsCoveredTotalSpend:
        period.avgExpenses > 0
          ? round(fund.balance / period.avgExpenses, 1)
          : null,
    };
  }

  // Net worth metrics
  let netWorthMetrics: Record<string, unknown> | null = null;
  if (ctx.netWorthEnabled && ctx.netWorth) {
    const nw = ctx.netWorth;
    netWorthMetrics = {
      netWorth: nw.netWorth,
      assets: nw.assets,
      liabilities: nw.liabilities,
      debtToAssetPercent:
        nw.assets > 0 ? round((nw.liabilities / nw.assets) * 100, 1) : null,
    };
  }

  // Current month personal budget adherence
  let budgetMetrics: Record<string, unknown> | null = null;
  const completeCount = countCompleteExpenseMonths(ctx.items, currentMonth);
  const { options, defaultWindow } = budgetChoices(completeCount);
  if (options.length) {
    const baseline = buildBudgetBaseline(ctx.items, currentMonth, defaultWindow);
    if (baseline) {
      const rings = buildBudgets(baseline);
      const summary = summarizeBudgets(rings);
      budgetMetrics = {
        month: currentMonth,
        window: defaultWindow,
        spent: summary.spent,
        budget: summary.budget,
        ratio: round(summary.ratio, 3),
        categoriesTotal: rings.length,
        categoriesOverBudget: summary.over,
      };
    }
  }

  return {
    asOf: today,
    lookbackMonthsRequested: lookback,
    completedMonthsAnalyzed: pastMonths.length,
    periodFrom: pastMonths[0] ?? null,
    periodTo: pastMonths[pastMonths.length - 1] ?? null,
    cashFlow: {
      avgMonthlyIncome: period.avgIncome,
      avgMonthlyExpenses: period.avgExpenses,
      avgMonthlySurplus: period.avgSurplus,
      savingsRatePercent: period.savingsRatePercent,
      recent3MonthsSavingsRatePercent: recent3.savingsRatePercent,
      recent3MonthsAvgSurplus: recent3.avgSurplus,
    },
    spendingSplit: {
      essentialMonthlyAvg: pastMonths.length
        ? round(essentialTotal / pastMonths.length)
        : 0,
      discretionaryMonthlyAvg: pastMonths.length
        ? round(discretionaryTotal / pastMonths.length)
        : 0,
      essentialSharePercent,
      discretionarySharePercent,
    },
    debt: {
      activeLoans: activeLoans.length,
      totalRemainingPrincipal: totalRemainingDebt,
      monthlyInstallments: monthlyLoanInstallments,
      debtToIncomePercent,
    },
    subscriptions: {
      activeCount: activeSubs.length,
      estimatedMonthlyCost: subscriptionMonthlyCost,
      shareOfIncomePercent: subscriptionShareOfIncomePercent,
      shareOfSpendPercent: subscriptionShareOfSpendPercent,
    },
    savingsRunway: {
      cumulativeHistorySaved: cumulativeSaved,
      historyRunwayTotalSpendMonths: historyRunwayMonths,
    },
    ...(emergencyFundMetrics && { emergencyFund: emergencyFundMetrics }),
    ...(netWorthMetrics && { netWorth: netWorthMetrics }),
    ...(budgetMetrics && { currentMonthBudget: budgetMetrics }),
    note: 'Ratios are computed from completed months in the lookback window. Essential spend excludes Entertainment, Gifts, Travel and Investment. Loan installments are shown from active loan schedules (may overlap with Housing expenses if logged there).',
  };
};

// ---------------------------------------------------------------------------
// 4. Hashtag / Tag statistics
// ---------------------------------------------------------------------------

const getTagStatistics = (
  ctx: AnalyticsToolContext,
  args: Args
): ToolResult => {
  const kind =
    args.kind === 'income' || args.kind === 'all' ? args.kind : 'expense';
  const today = localToday();
  const firstDate = ctx.items.length
    ? ctx.items[ctx.items.length - 1].date
    : today;
  const range = rangeOf(args, firstDate, today);
  if ('error' in range) return range;

  const filtered = ctx.items.filter(
    (i) =>
      (kind === 'all' || i.kind === kind) &&
      i.date >= range.from &&
      i.date <= range.to
  );

  const rawTag = String(args.tag || '')
    .replace(/^#+/, '')
    .trim();
  const target = rawTag ? normalizeText(rawTag) : '';

  if (target) {
    const matched = filtered.filter((item) =>
      extractHashtags(item.desc)
        .map((t) => normalizeText(t))
        .includes(target)
    );
    const total = sumAmounts(matched);
    const byYear = new Map<string, { total: number; count: number }>();
    const byMonth = new Map<string, { total: number; count: number }>();
    const byCat = new Map<string, { total: number; count: number }>();

    for (const item of matched) {
      const y = item.date.slice(0, 4);
      const yCur = byYear.get(y) || { total: 0, count: 0 };
      yCur.total += item.amount;
      yCur.count += 1;
      byYear.set(y, yCur);

      const mCur = byMonth.get(item.month) || { total: 0, count: 0 };
      mCur.total += item.amount;
      mCur.count += 1;
      byMonth.set(item.month, mCur);

      const catKey =
        item.kind === 'income'
          ? 'income'
          : `${item.cat}=${categoryLabel(item.cat) || 'Uncategorized'}`;
      const cCur = byCat.get(catKey) || { total: 0, count: 0 };
      cCur.total += item.amount;
      cCur.count += 1;
      byCat.set(catKey, cCur);
    }

    const monthEntries = [...byMonth.entries()].sort((a, b) =>
      a[0].localeCompare(b[0])
    );
    const topTx = [...matched]
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
      .slice(0, 10);

    return {
      tag: `#${target}`,
      kind,
      ...range,
      matched: matched.length,
      total,
      average: matched.length ? round(total / matched.length) : 0,
      monthsWithTag: byMonth.size,
      firstDate: matched[matched.length - 1]?.date ?? null,
      lastDate: matched[0]?.date ?? null,
      yearColumns: 'year|total|count',
      years: [...byYear.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([y, s]) => `${y}|${round(s.total)}|${s.count}`)
        .join('\n'),
      monthColumns: 'month|total|count',
      months: monthEntries
        .slice(-24)
        .map(([m, s]) => `${m}|${round(s.total)}|${s.count}`)
        .join('\n'),
      categoryColumns: 'category|total|count',
      categories: [...byCat.entries()]
        .sort((a, b) => b[1].total - a[1].total)
        .map(([c, s]) => `${c}|${round(s.total)}|${s.count}`)
        .join('\n'),
      topTransactionsColumns: 'date|amount|category|description',
      topTransactions: topTx
        .map((i) =>
          [
            i.date,
            round(i.amount),
            i.kind === 'income' ? 'income' : categoryLabel(i.cat) || 'Uncategorized',
            visibleDescription(i.desc, ctx.shareDescriptions),
          ].join('|')
        )
        .join('\n'),
    };
  }

  // Overview of all tags
  const stats = new Map<
    string,
    { total: number; count: number; months: Set<string>; lastDate: string }
  >();
  let untaggedCount = 0;
  let untaggedTotal = 0;
  for (const item of filtered) {
    const tags = [
      ...new Set(extractHashtags(item.desc).map((t) => `#${normalizeText(t)}`)),
    ];
    if (!tags.length) {
      untaggedCount += 1;
      untaggedTotal += item.amount;
      continue;
    }
    for (const tag of tags) {
      const cur = stats.get(tag) || {
        total: 0,
        count: 0,
        months: new Set<string>(),
        lastDate: '',
      };
      cur.total += item.amount;
      cur.count += 1;
      cur.months.add(item.month);
      if (item.date > cur.lastDate) cur.lastDate = item.date;
      stats.set(tag, cur);
    }
  }

  const limit = clampLimit(args.limit, 20, 60);
  const ranked = [...stats.entries()].sort((a, b) => b[1].total - a[1].total);
  const shown = ranked.slice(0, limit);

  return {
    kind,
    ...range,
    totalRecords: filtered.length,
    tagCount: ranked.length,
    untaggedCount,
    untaggedTotal: round(untaggedTotal),
    truncated: ranked.length > shown.length,
    columns: 'tag|total|count|average|months|lastDate',
    rows: shown
      .map(
        ([tag, s]) =>
          `${tag}|${round(s.total)}|${s.count}|${round(s.total / s.count)}|${s.months.size}|${s.lastDate}`
      )
      .join('\n'),
    note: 'A transaction with multiple hashtags counts in each tag. Pass tag="#name" for yearly, monthly and category breakdown of one tag.',
  };
};

// ---------------------------------------------------------------------------
// 5. Spending patterns (seasonality, weekday/weekend, payday buckets, ticket size)
// ---------------------------------------------------------------------------

const getSpendingPatterns = (
  ctx: AnalyticsToolContext,
  args: Args
): ToolResult => {
  const kind = args.kind === 'income' ? 'income' : 'expense';
  const today = localToday();
  const firstDate = ctx.items.length
    ? ctx.items[ctx.items.length - 1].date
    : today;
  const range = rangeOf(args, firstDate, today);
  if ('error' in range) return range;

  const cats =
    Array.isArray(args.categories) && args.categories.length
      ? new Set(args.categories.map((c) => resolveCategoryArg(c) || String(c)))
      : null;

  const rows = ctx.items.filter(
    (i) =>
      i.kind === kind &&
      i.date >= range.from &&
      i.date <= range.to &&
      (!cats || cats.has(i.cat))
  );
  if (!rows.length) {
    return { kind, ...range, matched: 0, note: 'No matching transactions in this period.' };
  }

  // 1. Seasonality by calendar month (01..12) across distinct YYYY-MM occurrences
  const byYm = new Map<string, { total: number; count: number }>();
  for (const item of rows) {
    const cur = byYm.get(item.month) || { total: 0, count: 0 };
    cur.total += item.amount;
    cur.count += 1;
    byYm.set(item.month, cur);
  }
  const calMonths = new Map<
    number,
    { totals: number[]; counts: number[] }
  >();
  for (const [ym, data] of byYm.entries()) {
    const mo = Number(ym.slice(5, 7));
    const entry = calMonths.get(mo) || { totals: [], counts: [] };
    entry.totals.push(data.total);
    entry.counts.push(data.count);
    calMonths.set(mo, entry);
  }
  const seasonality = [...calMonths.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([mo, data]) => ({
      monthNum: mo,
      name: monthNames[mo - 1],
      years: data.totals.length,
      avgTotal: round(mean(data.totals)),
      avgCount: round(mean(data.counts), 1),
    }));
  const highestSeason = [...seasonality].sort(
    (a, b) => b.avgTotal - a.avgTotal
  )[0];
  const lowestSeason = [...seasonality].sort(
    (a, b) => a.avgTotal - b.avgTotal
  )[0];

  // 2. Weekday vs Weekend
  const byWeekday = new Map<
    number,
    { total: number; count: number; days: Set<string> }
  >();
  for (let d = 0; d < 7; d += 1) {
    byWeekday.set(d, { total: 0, count: 0, days: new Set() });
  }
  for (const item of rows) {
    const d = new Date(`${item.date}T12:00:00Z`).getUTCDay();
    const bucket = byWeekday.get(d)!;
    bucket.total += item.amount;
    bucket.count += 1;
    bucket.days.add(item.date);
  }
  let weekdayTotal = 0;
  let weekdayCount = 0;
  let weekendTotal = 0;
  let weekendCount = 0;
  for (const [d, b] of byWeekday.entries()) {
    if (d === 0 || d === 6) {
      weekendTotal += b.total;
      weekendCount += b.count;
    } else {
      weekdayTotal += b.total;
      weekdayCount += b.count;
    }
  }
  const grandTotal = weekdayTotal + weekendTotal;

  // 3. Day-of-month buckets (payday effect: 1-10, 11-20, 21-31)
  const domBuckets = [
    { label: '01-10', total: 0, count: 0 },
    { label: '11-20', total: 0, count: 0 },
    { label: '21-31', total: 0, count: 0 },
  ];
  for (const item of rows) {
    const day = Number(item.date.slice(8, 10));
    const idx = day <= 10 ? 0 : day <= 20 ? 1 : 2;
    domBuckets[idx].total += item.amount;
    domBuckets[idx].count += 1;
  }

  // 4. Average & median ticket size per year
  const byYear = new Map<string, number[]>();
  for (const item of rows) {
    if (item.amount <= 0) continue;
    const y = item.date.slice(0, 4);
    const list = byYear.get(y);
    if (list) list.push(item.amount);
    else byYear.set(y, [item.amount]);
  }
  const ticketTrend = [...byYear.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([y, values]) => ({
      year: y,
      count: values.length,
      total: round(values.reduce((s, v) => s + v, 0)),
      avg: round(mean(values)),
      med: round(median(values)),
    }));

  return {
    kind,
    ...range,
    matched: rows.length,
    total: round(grandTotal),
    highestSeasonMonth: highestSeason
      ? `${highestSeason.name}|avg ${highestSeason.avgTotal}`
      : null,
    lowestSeasonMonth: lowestSeason
      ? `${lowestSeason.name}|avg ${lowestSeason.avgTotal}`
      : null,
    seasonalityColumns: 'month|yearsObserved|avgMonthlyTotal|avgTransactions',
    seasonality: seasonality
      .map((s) => `${s.name}|${s.years}|${s.avgTotal}|${s.avgCount}`)
      .join('\n'),
    weekdayVsWeekend: {
      weekdayTotal: round(weekdayTotal),
      weekdayCount,
      weekendTotal: round(weekendTotal),
      weekendCount,
      weekendSharePercent:
        grandTotal > 0 ? round((weekendTotal / grandTotal) * 100, 1) : 0,
    },
    weekdayColumns: 'weekday|total|count|avgPerTransaction|activeDays',
    weekdays: [1, 2, 3, 4, 5, 6, 0]
      .map((d) => {
        const b = byWeekday.get(d)!;
        return `${WEEKDAYS[d]}|${round(b.total)}|${b.count}|${b.count ? round(b.total / b.count) : 0}|${b.days.size}`;
      })
      .join('\n'),
    monthPeriodColumns: 'daysOfMonth|total|sharePercent|count|avgTransaction',
    monthPeriods: domBuckets
      .map(
        (b) =>
          `${b.label}|${round(b.total)}|${grandTotal > 0 ? round((b.total / grandTotal) * 100, 1) : 0}|${b.count}|${b.count ? round(b.total / b.count) : 0}`
      )
      .join('\n'),
    ticketTrendColumns: 'year|positiveRows|total|avgTransaction|medianTransaction',
    ticketTrend: ticketTrend
      .map((t) => `${t.year}|${t.count}|${t.total}|${t.avg}|${t.med}`)
      .join('\n'),
  };
};

// ---------------------------------------------------------------------------
// Declarations, executors & labels
// ---------------------------------------------------------------------------

export const analyticsToolDeclarations: GeminiFunctionDeclaration[] = [
  {
    name: 'get_upcoming_obligations',
    description:
      'Unified calendar of upcoming fixed payments for the next N days (default 30, max 180): combines active recurring subscriptions and scheduled/planned loan installments in date order, with totals per type. Use for "what bills are coming up", "how much do I need in the next 30 days".',
    parameters: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          description: 'Horizon in days from today, default 30, max 180.',
        },
        includeSubscriptions: {
          type: 'boolean',
          description: 'Include detected recurring subscriptions. Default true.',
        },
        includeLoans: {
          type: 'boolean',
          description: 'Include active loan installments and planned payments. Default true.',
        },
      },
    },
  },
  {
    name: 'get_year_summary',
    description:
      'Complete annual financial review for one calendar year: income, spending, savings, savings rate, YoY comparison vs previous year per category, monthly breakdown, best/worst saving months, top merchants, loan payments/interest paid that year, and emergency fund net change. Prefer this for "how was my 2026" or annual review questions.',
    parameters: {
      type: 'object',
      properties: {
        year: { type: 'string', description: 'YYYY. Default current year.' },
        compareWithPrevious: {
          type: 'boolean',
          description: 'Compare totals and categories with year - 1. Default true.',
        },
      },
    },
  },
  {
    name: 'get_financial_health',
    description:
      'Deterministic personal finance health scoreboard: 3m/12m savings rate, essential vs discretionary spending split, debt-to-income ratio, subscription burden, savings runway, emergency fund coverage, net worth debt-to-asset ratio and current-month budget adherence. Prefer this for "how healthy are my finances" or financial checkup questions.',
    parameters: {
      type: 'object',
      properties: {
        lookbackMonths: {
          type: 'integer',
          description: 'Completed months to average, default 12, max 36.',
        },
      },
    },
  },
  {
    name: 'get_tag_statistics',
    description:
      'Analytics for hashtags (#vacanta, #masina, #lunch, #salary...): omit tag to rank all hashtags with totals, counts, averages and active months; pass tag for yearly, monthly and category breakdown plus top transactions.',
    parameters: {
      type: 'object',
      properties: {
        tag: {
          type: 'string',
          description: 'Optional hashtag (with or without #). Omit to rank all tags.',
        },
        kind: {
          type: 'string',
          enum: ['expense', 'income', 'all'],
          description: 'Default expense.',
        },
        from: { type: 'string', description: 'Start YYYY-MM-DD or YYYY-MM. Default: whole history.' },
        to: { type: 'string', description: 'End YYYY-MM-DD or YYYY-MM. Default today.' },
        limit: { type: 'integer', description: 'Max tags to list when tag is omitted, default 20.' },
      },
    },
  },
  {
    name: 'get_spending_patterns',
    description:
      'Behavioral spending patterns: calendar-month seasonality (Jan-Dec averages across years), weekday vs weekend split, start/mid/end-of-month (payday effect) buckets, and yearly average/median transaction size trend. Use for "when do I spend most", "seasonality", "weekend vs weekday" or "is my average purchase growing".',
    parameters: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['expense', 'income'],
          description: 'Default expense.',
        },
        categories: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional category ids or names to focus on.',
        },
        from: { type: 'string', description: 'Start YYYY-MM-DD or YYYY-MM. Default: whole history.' },
        to: { type: 'string', description: 'End YYYY-MM-DD or YYYY-MM. Default today.' },
      },
    },
  },
];

export const analyticsToolExecutors: Record<
  string,
  (ctx: AnalyticsToolContext, args: Args) => ToolResult
> = {
  get_upcoming_obligations: getUpcomingObligations,
  get_year_summary: getYearSummary,
  get_financial_health: getFinancialHealth,
  get_tag_statistics: getTagStatistics,
  get_spending_patterns: getSpendingPatterns,
};

export const ANALYTICS_TOOL_LABELS: Record<string, string> = {
  get_upcoming_obligations: 'Checking upcoming bills and payments',
  get_year_summary: 'Summarizing the year',
  get_financial_health: 'Calculating financial health',
  get_tag_statistics: 'Analyzing hashtags',
  get_spending_patterns: 'Analyzing spending patterns',
};
