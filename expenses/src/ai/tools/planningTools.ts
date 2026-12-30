/**
 * AI tools for planning: cash flow forecast, budget recommendations and the
 * family timeline (read-only). `scope: family` uses the household aggregates.
 */
import { NON_ESSENTIAL_CATEGORY_IDS } from '@features/goals/model';
import type { GeminiFunctionDeclaration } from '../client';
import {
  AiItem,
  categoryLabel,
  localToday,
  round,
  sumAmounts,
  visibleDescription,
} from '../data';
import type { AiLoanPayment, AiLoanSnapshot } from '../loans';
import { getLoanSimulator, type LoanSource } from '../loanScenarios';
import { median, shiftMonth } from './budgetTools';
import { clampLimit, monthGap, resolveCategoryArg } from './expenseTools';
import {
  categoryName,
  hasActiveFamilyMembership,
  requireFamily,
  withSource,
  type FamilyAiSnapshot,
} from './familyTools';
import { addMonths, cell, daysInMonth, findSubscriptions, mean } from './insightTools';

export interface PlanningToolContext {
  items: AiItem[];
  shareDescriptions: boolean;
  family: FamilyAiSnapshot | null;
  loans: AiLoanSnapshot[];
  loanPayments: AiLoanPayment[];
  loanSources?: Map<string, LoanSource>;
}

type Args = Record<string, any>;
type ToolResult = Record<string, unknown>;
type Kind = AiItem['kind'];

/** One amount of a month; family rows are monthly totals and have no date. */
interface Entry {
  month: string;
  kind: Kind;
  cat: string;
  amount: number;
  date?: string;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const familyEntries = (family: FamilyAiSnapshot): Entry[] => [
  ...family.categoryTotals.map((row) => ({
    month: row.month,
    kind: 'expense' as const,
    cat: row.category_id,
    amount: Number(row.total) || 0,
  })),
  ...family.incomeTotals.map((row) => ({
    month: row.month,
    kind: 'income' as const,
    cat: '',
    amount: Number(row.total) || 0,
  })),
];

/** Rows of the requested scope, and how to label the result with it. */
const scopeOf = (ctx: PlanningToolContext, args: Args) => {
  if (args.scope !== 'family') {
    return {
      family: null,
      entries: ctx.items as Entry[],
      wrap: (result: ToolResult): ToolResult => ({ scope: 'personal', ...result }),
    };
  }
  const family = requireFamily(ctx);
  if ('error' in family) return family;
  return {
    family,
    entries: familyEntries(family),
    wrap: (result: ToolResult): ToolResult =>
      withSource(family, { scope: 'family (shared categories and shared income)', ...result }),
  };
};

const quantile = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
};

interface Estimate {
  expected: number;
  low: number;
  high: number;
}

/** Average month with a 25th-75th percentile band that always contains it. */
const estimate = (values: number[]): Estimate => {
  const expected = mean(values);
  return {
    expected,
    low: Math.min(expected, quantile(values, 0.25)),
    high: Math.max(expected, quantile(values, 0.75)),
  };
};

const plus = (value: Estimate, amount: number): Estimate => ({
  expected: value.expected + amount,
  low: value.low + amount,
  high: value.high + amount,
});

/** Completed months with records, oldest first, without a partial first month. */
const completedMonths = (entries: Entry[], current: string) => {
  const past = entries.filter((e) => e.month < current);
  const months = [...new Set(past.map((e) => e.month))].sort();
  const firstDate = past.reduce(
    (first, e) => (e.date && (!first || e.date < first) ? e.date : first),
    ''
  );
  return months.length > 1 && firstDate && Number(firstDate.slice(8, 10)) > 7
    ? months.slice(1)
    : months;
};

// ---------------------------------------------------------------------------
// Cash flow forecast
// ---------------------------------------------------------------------------

const MAX_FORECAST_MONTHS = 36;
const MAX_PLANNED_EVENTS = 24;
const RECURRING_LOOKBACK = 36;

interface PlannedEvent {
  month: string;
  amount: number;
  kind: 'expense' | 'income';
  label: string;
}

/** Scheduled unpaid loan installments per month (from simulator when available). */
const loanInstallmentsByMonth = (
  ctx: PlanningToolContext,
  from: string,
  to: string,
  today: string
): Map<string, number> => {
  const byMonth = new Map<string, number>();
  for (const loan of ctx.loans) {
    if (loan.status !== 'active') continue;
    const source = ctx.loanSources?.get(loan.id);
    const sim = source ? getLoanSimulator(source) : null;
    if (sim) {
      const base = sim.baseline();
      for (const row of base.rows) {
        if (row.paid || row.extra) continue;
        const m = row.date.slice(0, 7);
        if (m < from || m > to) continue;
        if (m === today.slice(0, 7) && row.date <= today) continue;
        byMonth.set(m, (byMonth.get(m) || 0) + row.installment);
      }
    } else if (loan.nextInstallment > 0) {
      for (let m = from; m <= to; m = shiftMonth(m, 1)) {
        if (loan.projectedEnd && m > loan.projectedEnd.slice(0, 7)) break;
        byMonth.set(m, (byMonth.get(m) || 0) + loan.nextInstallment);
      }
    }
  }
  return byMonth;
};

const getCashflowForecast = (ctx: PlanningToolContext, args: Args): ToolResult => {
  const scope = scopeOf(ctx, args);
  if ('error' in scope) return scope;
  const { entries, family, wrap } = scope;

  const today = localToday();
  const current = today.slice(0, 7);
  const from = String(args.from || current);
  const to = String(args.to || (from > current ? from : current));
  if (!MONTH.test(from) || !MONTH.test(to)) return { error: 'from and to must be YYYY-MM' };
  if (from > to) return { error: 'from must be <= to' };
  if (from < current) return { error: 'A forecast starts in the current month or later.' };
  if (monthGap(from, to) >= MAX_FORECAST_MONTHS) {
    return { error: `A forecast covers at most ${MAX_FORECAST_MONTHS} months.` };
  }
  const extra = typeof args.extraExpense === 'number' ? args.extraExpense : 0;
  if (extra < 0) return { error: 'extraExpense must be positive.' };
  const extraMonth = String(args.extraExpenseMonth || from);
  if (!MONTH.test(extraMonth) || extraMonth < from || extraMonth > to) {
    return { error: 'extraExpenseMonth must be a YYYY-MM inside the forecast.' };
  }

  const planned: PlannedEvent[] = [];
  if (Array.isArray(args.plannedEvents)) {
    if (args.plannedEvents.length > MAX_PLANNED_EVENTS) {
      return { error: `At most ${MAX_PLANNED_EVENTS} plannedEvents are allowed.` };
    }
    for (const raw of args.plannedEvents) {
      if (!raw || typeof raw !== 'object') {
        return { error: 'Each planned event must be an object with month and amount.' };
      }
      const eventMonth = String(raw.month || '').slice(0, 7);
      const amount = Number(raw.amount);
      const kind = raw.kind === 'income' ? 'income' : 'expense';
      if (!MONTH.test(eventMonth) || eventMonth < from || eventMonth > to) {
        return { error: `plannedEvents month "${eventMonth}" must be a YYYY-MM inside ${from}..${to}.` };
      }
      if (!(amount > 0)) return { error: 'Each planned event amount must be positive.' };
      planned.push({
        month: eventMonth,
        amount,
        kind,
        label: cell(String(raw.label || (kind === 'income' ? 'planned income' : 'planned expense'))).slice(0, 60),
      });
    }
  }
  if (extra > 0) {
    planned.push({ month: extraMonth, amount: extra, kind: 'expense', label: 'extra expense' });
  }

  const useSeasonality = args.useSeasonality === true;
  const includeLoanInstallments = args.includeLoanInstallments === true && !family;

  const months = completedMonths(entries, current).slice(
    -clampLimit(args.lookbackMonths, useSeasonality ? 36 : 12, 36)
  );
  if (!months.length) {
    return { error: 'A forecast needs at least one completed month of records.' };
  }

  // Fixed payments are placed on their own dates for personal scope. For family scope,
  // partner subscriptions cannot be separated from household aggregates, so keep them averaged.
  const fixed = family
    ? []
    : findSubscriptions(ctx, RECURRING_LOOKBACK, 3).filter((s) => s.type === 'fixed');
  const active = fixed.filter((s) => s.status !== 'stopped');
  const recurringRows = fixed.flatMap((s) => s.items);
  const recurringIn = (month: string) =>
    active.reduce((sum, s) => {
      let count = 0;
      for (let step = 0; ; step += 1) {
        const due = addMonths(s.next, step * s.interval).slice(0, 7);
        if (due > month) break;
        // A late payment is still expected in the current month.
        if (due === month || (due < current && month === current)) count = 1;
      }
      return sum + count * s.current;
    }, 0);

  const day = today.slice(8, 10);
  const monthlyTotalsMap = (kind: Kind, afterToday: boolean) => {
    const totals = new Map(months.map((month) => [month, 0]));
    const add = (e: Entry, sign: number) => {
      const total = totals.get(e.month);
      if (total === undefined || e.kind !== kind) return;
      if (afterToday && e.date && e.date.slice(8, 10) <= day) return;
      totals.set(e.month, total + sign * e.amount);
    };
    entries.forEach((e) => add(e, 1));
    recurringRows.forEach((e) => add(e, -1));
    return totals;
  };
  const incomeMap = monthlyTotalsMap('income', false);
  const expenseMap = monthlyTotalsMap('expense', false);
  const averages = {
    income: estimate([...incomeMap.values()]),
    expense: estimate([...expenseMap.values()]),
  };

  let seasonalMonthsUsed = 0;
  const estimateForMonth = (kind: Kind, targetMonth: string): Estimate => {
    if (!useSeasonality) return averages[kind];
    const calMonth = targetMonth.slice(5, 7);
    const sourceMap = kind === 'income' ? incomeMap : expenseMap;
    const sameCalValues = [...sourceMap.entries()]
      .filter(([m]) => m.slice(5, 7) === calMonth)
      .map(([, v]) => v);
    if (sameCalValues.length >= 2) {
      if (kind === 'expense') seasonalMonthsUsed += 1;
      return estimate(sameCalValues);
    }
    return averages[kind];
  };

  /** What is still to come this month, on top of `recorded`. */
  const restOfMonth = (kind: Kind) => {
    const rows = entries.filter((e) => e.month === current && e.kind === kind);
    const amountOf = (list: Entry[]) => list.reduce((sum, e) => sum + e.amount, 0);
    const recorded = amountOf(rows.filter((e) => !e.date || e.date <= today));
    const plannedRows = amountOf(rows.filter((e) => e.date && e.date > today));
    const left = 1 - Number(day) / daysInMonth(current);
    let rest: Estimate = { expected: 0, low: 0, high: 0 };
    if (left > 0) {
      if (!family) rest = estimate([...monthlyTotalsMap(kind, true).values()]);
      else {
        // Family totals have no dates: spend is spread evenly, income is topped up.
        const of = (value: number) =>
          kind === 'income' ? Math.max(0, value - recorded) : value * left;
        const month = estimateForMonth(kind, current);
        rest = { expected: of(month.expected), low: of(month.low), high: of(month.high) };
      }
    }
    if (kind === 'expense') rest = plus(rest, recurringIn(current));
    return {
      recorded,
      rest: {
        expected: Math.max(rest.expected, plannedRows),
        low: Math.max(rest.low, plannedRows),
        high: Math.max(rest.high, plannedRows),
      },
    };
  };

  const loanSchedule = includeLoanInstallments
    ? loanInstallmentsByMonth(ctx, from, to, today)
    : new Map<string, number>();
  const hasHousingExpenses =
    includeLoanInstallments &&
    entries.some((e) => e.kind === 'expense' && e.cat === '6' && e.amount > 0);

  const start = typeof args.startingBalance === 'number' ? args.startingBalance : null;
  const total = { income: 0, spent: 0, low: 0, high: 0 };
  // Money left: from today's balance when given, otherwise from the period's own net.
  let cash = start ?? 0;
  let cashLow = start ?? 0;
  let lowest = Infinity;
  let lowestLow = Infinity;
  let lowestAll = Infinity;
  let lowestAllLow = Infinity;
  let recorded: { income: number; spent: number } | null = null;
  const rows: string[] = [];
  for (let month = from; month <= to; month = shiftMonth(month, 1)) {
    const recurring = recurringIn(month);
    const loanDue = loanSchedule.get(month) || 0;
    let income = estimateForMonth('income', month);
    let spent = plus(estimateForMonth('expense', month), recurring);
    let done = 0;
    if (month === current) {
      const nowIncome = restOfMonth('income');
      const nowSpent = restOfMonth('expense');
      recorded = { income: nowIncome.recorded, spent: nowSpent.recorded };
      income = plus(nowIncome.rest, nowIncome.recorded);
      spent = plus(nowSpent.rest, nowSpent.recorded);
      done = nowIncome.recorded - nowSpent.recorded;
    }
    if (loanDue > 0) spent = plus(spent, loanDue);
    for (const ev of planned) {
      if (ev.month !== month) continue;
      if (ev.kind === 'income') income = plus(income, ev.amount);
      else spent = plus(spent, ev.amount);
    }
    total.income += income.expected;
    total.spent += spent.expected;
    total.low += income.low - spent.high;
    total.high += income.high - spent.low;
    // Today's balance already contains what was recorded this month.
    const counted = start === null ? 0 : done;
    cash += income.expected - spent.expected - counted;
    cashLow += income.low - spent.high - counted;
    lowestAll = Math.min(lowestAll, cash);
    lowestAllLow = Math.min(lowestAllLow, cashLow);
    if (!extra || month >= extraMonth) {
      lowest = Math.min(lowest, cash);
      lowestLow = Math.min(lowestLow, cashLow);
    }
    rows.push(
      [
        month,
        round(income.expected),
        round(spent.expected),
        round(recurring + loanDue),
        round(spent.low),
        round(spent.high),
        round(income.expected - spent.expected),
        round(cash),
      ].join('|')
    );
  }

  const installments = family
    ? 0
    : ctx.loans
        .filter((loan) => loan.status === 'active')
        .reduce((sum, loan) => sum + loan.nextInstallment, 0);

  return wrap({
    from,
    to,
    expectedIncome: round(total.income),
    expectedSpent: round(total.spent),
    expectedNet: round(total.income - total.spent),
    netLow: round(total.low),
    netHigh: round(total.high),
    startingBalance: start,
    [start === null ? 'cumulativeNetAtEnd' : 'balanceAtEnd']: round(cash),
    ...(recorded && {
      recordedIncomeThisMonth: round(recorded.income),
      recordedSpentThisMonth: round(recorded.spent),
    }),
    ...(extra > 0 && {
      extraExpense: {
        amount: extra,
        month: extraMonth,
        lowestPointAfter: round(lowest),
        lowestPointAfterInBadCase: round(lowestLow),
        coveredExpected: lowest >= 0,
        coveredInBadCase: lowestLow >= 0,
      },
    }),
    ...(Array.isArray(args.plannedEvents) && args.plannedEvents.length > 0 && {
      plannedEventsSummary: {
        count: planned.length,
        totalPlannedExpenses: round(
          planned.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0)
        ),
        totalPlannedIncome: round(
          planned.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0)
        ),
        lowestPoint: round(lowestAll),
        lowestPointInBadCase: round(lowestAllLow),
        coveredExpected: lowestAll >= 0,
        coveredInBadCase: lowestAllLow >= 0,
      },
    }),
    ...(useSeasonality && {
      seasonalityApplied: seasonalMonthsUsed > 0,
      seasonalMonthsUsed,
    }),
    ...(includeLoanInstallments && {
      loanInstallmentsIncluded: true,
      totalLoanInstallmentsAdded: round([...loanSchedule.values()].reduce((s, v) => s + v, 0)),
      ...(hasHousingExpenses && {
        loanDoubleCountWarning:
          'Housing expenses exist in history. If you already log loan installments under Housing, adding includeLoanInstallments=true may count them twice.',
      }),
    }),
    historyMonthsUsed: months.length,
    historyFrom: months[0],
    historyTo: months[months.length - 1],
    historyQuality: months.length >= 12 ? 'good' : months.length >= 6 ? 'limited' : 'short',
    columns: `month|expectedIncome|expectedSpent|ofWhichRecurring|spentLow|spentHigh|expectedNet|${start === null ? 'cumulativeNet' : 'balance'}`,
    rows: rows.join('\n'),
    recurringColumns: 'name|amount|cadence|nextExpected',
    recurring: active
      .map((s) => `${s.name}|${round(s.current)}|${s.cadence}|${s.next}`)
      .join('\n'),
    ...(installments > 0 && { nextLoanInstallments: round(installments) }),
    assumptions:
      `Fixed recurring payments are placed on their expected month at the current price; all other income and spending repeats ${
        useSeasonality && seasonalMonthsUsed > 0
          ? 'the same calendar month average from prior years where available (otherwise the history average)'
          : 'the average of the history months'
      }. In the current month ofWhichRecurring is only what is still due. No inflation or unannounced salary change. ${
        includeLoanInstallments
          ? 'Active loan scheduled installments were added to expectedSpent.'
          : 'Loan installments count only if they are recorded as expenses: nextLoanInstallments is shown for reference and is not added unless includeLoanInstallments=true.'
      }`,
    note:
      start === null
        ? 'The app stores no account balance. cumulativeNet starts at 0 and only shows how much the period adds or removes; for money left in the account, ask the user for the balance and pass startingBalance. Low/high are the 25th and 75th percentile of past months, not guarantees.'
        : 'startingBalance is the balance given by the user: as of today when the forecast starts in the current month, otherwise at the start of the first month. Low/high are the 25th and 75th percentile of past months, not guarantees.',
  });
};

// ---------------------------------------------------------------------------
// Budget recommendations
// ---------------------------------------------------------------------------

const INVESTMENT_ID = '13';
/** Share of months with spending from which a category counts as regular. */
const REGULAR_SHARE = 0.75;

const roundUp = (value: number) => {
  const step = value >= 1000 ? 50 : 10;
  return Math.ceil(value / step - 1e-9) * step;
};

const computeCategoryRecommendations = (
  expenseEntries: Entry[],
  months: string[],
  family: FamilyAiSnapshot | null,
  only = ''
) => {
  const index = new Map(months.map((month, i) => [month, i]));
  const byCat = new Map<string, number[]>();
  for (const e of expenseEntries) {
    const i = index.get(e.month);
    if (i === undefined || !categoryLabel(e.cat) || (only && e.cat !== only)) continue;
    const values = byCat.get(e.cat) || months.map(() => 0);
    values[i] += e.amount;
    byCat.set(e.cat, values);
  }

  return [...byCat.entries()].flatMap(([id, values]) => {
    const average = mean(values);
    if (average <= 0) return [];
    const regular = values.filter((v) => v > 0).length / values.length >= REGULAR_SHARE;
    const limit = roundUp(regular ? median(values) : average);
    // Investments are not a cost to cut.
    const tight =
      id === INVESTMENT_ID
        ? limit
        : Math.min(limit, roundUp(regular ? quantile(values, 0.25) : average * 0.9));
    const goal = family?.goals.find((g) => g.category_id === id);
    return [
      {
        id,
        name: categoryLabel(id),
        average,
        recent: mean(values.slice(-3)),
        highest: Math.max(...values),
        type: regular ? 'regular' : 'irregular',
        limit,
        tight,
        saving: Math.max(0, average - tight),
        flexible: NON_ESSENTIAL_CATEGORY_IDS.has(id) && id !== INVESTMENT_ID,
        current: goal ? Number(goal.monthly_limit) || null : null,
      },
    ];
  });
};

const getCategoryBudgetRecommendations = (
  ctx: PlanningToolContext,
  args: Args
): ToolResult => {
  const scope = scopeOf(ctx, args);
  if ('error' in scope) return scope;
  const { family, wrap } = scope;
  const only = resolveCategoryArg(args.category);
  if (args.category && !only) {
    return { error: `Unknown category "${String(args.category).slice(0, 40)}".` };
  }
  if (only && family && !family.sharedCategoryIds.includes(only)) {
    return { error: `${categoryLabel(only)} is not a shared category. Use scope=personal.` };
  }

  const entries = scope.entries.filter((e) => e.kind === 'expense');
  const months = completedMonths(entries, localToday().slice(0, 7)).slice(
    -clampLimit(args.lookbackMonths, 12, 36)
  );
  if (!months.length) {
    return { error: 'Recommendations need at least one completed month of expenses.' };
  }

  const list = computeCategoryRecommendations(entries, months, family, only);
  if (!list.length) return { error: 'No spending in this period for the requested category.' };
  list.sort((a, b) => b.limit - a.limit);

  return wrap({
    historyMonthsUsed: months.length,
    historyFrom: months[0],
    historyTo: months[months.length - 1],
    recommendedMonthlyTotal: list.reduce((sum, c) => sum + c.limit, 0),
    averageMonthlyTotal: round(list.reduce((sum, c) => sum + c.average, 0)),
    columns:
      'category|type|average|last3MonthsAverage|highestMonth|recommendedMonthly|recommendedYearly|tighterMonthly|currentFamilyLimit',
    rows: list
      .map(
        (c) =>
          `${c.name}|${c.type}|${round(c.average)}|${round(c.recent)}|${round(c.highest)}|${c.limit}|${c.limit * 12}|${c.tight}|${c.current ?? '-'}`
      )
      .join('\n'),
    savingsColumns: 'category|monthlySavingAtTighterLimit|yearlySaving|flexible',
    savings: [...list]
      .filter((c) => c.saving >= 1)
      .sort((a, b) => Number(b.flexible) - Number(a.flexible) || b.saving - a.saving)
      .map((c) => `${c.name}|${round(c.saving)}|${round(c.saving * 12)}|${c.flexible ? 'yes' : 'no'}`)
      .join('\n'),
    note: 'regular = spending in most months: recommended is the median month, tighter is a cheap month (25th percentile). irregular (travel, gifts): recommended is the average, so plan it as the yearly amount; tighter is 10% less. flexible = leisure, gifts and travel, the easiest to cut. Future price changes are not included. Nothing is saved: limits are set by the user in the app.',
  });
};

// ---------------------------------------------------------------------------
// Savings goal planner
// ---------------------------------------------------------------------------

const planSavingsGoal = (ctx: PlanningToolContext, args: Args): ToolResult => {
  const scope = scopeOf(ctx, args);
  if ('error' in scope) return scope;
  const { entries, family, wrap } = scope;

  const targetAmount = Number(args.targetAmount);
  if (!(targetAmount > 0)) return { error: 'targetAmount must be positive.' };
  const currentSaved = typeof args.currentSaved === 'number' ? args.currentSaved : 0;
  if (currentSaved < 0) return { error: 'currentSaved must be >= 0.' };

  const remaining = round(Math.max(0, targetAmount - currentSaved));
  if (remaining === 0) {
    return wrap({
      targetAmount: round(targetAmount),
      currentSaved: round(currentSaved),
      remaining: 0,
      alreadyMet: true,
    });
  }

  const today = localToday();
  const current = today.slice(0, 7);
  const rawTargetDate = args.targetDate ? String(args.targetDate).trim().slice(0, 7) : '';
  if (args.targetDate && !MONTH.test(rawTargetDate)) {
    return { error: 'targetDate must be YYYY-MM or YYYY-MM-DD.' };
  }
  if (rawTargetDate && rawTargetDate <= current) {
    return { error: 'targetDate must be after the current month.' };
  }

  const monthlySavingArg =
    args.monthlySaving != null ? Number(args.monthlySaving) : null;
  if (monthlySavingArg !== null && !(monthlySavingArg > 0)) {
    return { error: 'monthlySaving must be positive.' };
  }

  const months = completedMonths(entries, current).slice(
    -clampLimit(args.lookbackMonths, 12, 36)
  );
  if (!months.length) {
    return { error: 'Planning a savings goal needs at least one completed month of records.' };
  }

  const monthSet = new Set(months);
  const pastRows = entries.filter((e) => monthSet.has(e.month));
  const avgIncome =
    pastRows.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0) /
    months.length;
  const avgSpent =
    pastRows.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0) /
    months.length;
  const avgSurplus = avgIncome - avgSpent;

  const expenseEntries = entries.filter((e) => e.kind === 'expense');
  const cuts = computeCategoryRecommendations(expenseEntries, months, family)
    .filter((c) => c.saving >= 1)
    .sort((a, b) => Number(b.flexible) - Number(a.flexible) || b.saving - a.saving);
  const totalFlexibleCuts = cuts
    .filter((c) => c.flexible)
    .reduce((s, c) => s + c.saving, 0);
  const totalAllCuts = cuts.reduce((s, c) => s + c.saving, 0);

  let monthsAvailable: number | null = null;
  let requiredMonthlySaving: number | null = null;
  let estimatedMonths: number | null = null;
  let estimatedCompletionMonth: string | null = null;
  let gapVsSurplus: number | null = null;
  let feasibleAtCurrentSurplus: boolean | null = null;
  let coveredWithFlexibleCuts: boolean | null = null;
  let coveredWithAllCuts: boolean | null = null;

  if (rawTargetDate) {
    monthsAvailable = monthGap(current, rawTargetDate);
    requiredMonthlySaving = round(remaining / Math.max(1, monthsAvailable));
    gapVsSurplus = round(requiredMonthlySaving - Math.max(0, avgSurplus));
    feasibleAtCurrentSurplus = avgSurplus >= requiredMonthlySaving;
    coveredWithFlexibleCuts =
      Math.max(0, avgSurplus) + totalFlexibleCuts >= requiredMonthlySaving;
    coveredWithAllCuts =
      Math.max(0, avgSurplus) + totalAllCuts >= requiredMonthlySaving;
  }

  const pace = monthlySavingArg ?? (avgSurplus > 0 ? avgSurplus : null);
  if (pace && pace > 0) {
    estimatedMonths = round(remaining / pace, 1);
    estimatedCompletionMonth = shiftMonth(current, Math.ceil(remaining / pace));
  }

  return wrap({
    targetAmount: round(targetAmount),
    currentSaved: round(currentSaved),
    remaining,
    ...(rawTargetDate && {
      targetDate: rawTargetDate,
      monthsAvailable,
      requiredMonthlySaving,
      gapVsCurrentSurplus: gapVsSurplus,
      feasibleAtCurrentSurplus,
      coveredWithFlexibleCuts,
      coveredWithAllCuts,
    }),
    ...(monthlySavingArg !== null && { plannedMonthlySaving: round(monthlySavingArg) }),
    ...(estimatedMonths !== null && {
      estimatedMonthsAtPace: estimatedMonths,
      estimatedCompletionMonth,
      paceBasis: monthlySavingArg !== null ? 'given monthlySaving' : 'average monthly surplus',
    }),
    historyMonthsUsed: months.length,
    avgMonthlyIncome: round(avgIncome),
    avgMonthlyExpenses: round(avgSpent),
    avgMonthlySurplus: round(avgSurplus),
    potentialFlexibleMonthlyCuts: round(totalFlexibleCuts),
    potentialTotalMonthlyCuts: round(totalAllCuts),
    cutCandidatesColumns: 'category|currentAverage|tighterMonthly|monthlySaving|flexible',
    cutCandidates: cuts
      .slice(0, 10)
      .map(
        (c) =>
          `${c.name}|${round(c.average)}|${c.tight}|${round(c.saving)}|${c.flexible ? 'yes' : 'no'}`
      )
      .join('\n'),
    note: 'Surplus is average monthly income minus expenses over completed months. Cut candidates come from tighter historical spending per category (flexible = leisure, gifts and travel).',
  });
};

// ---------------------------------------------------------------------------
// Family timeline
// ---------------------------------------------------------------------------

interface TimelineEvent {
  date: string;
  type: string;
  detail: string;
  /** Used to rank events; loans use their principal. */
  impact: number;
}

const INCOME_CHANGE = 0.2;
const INCOME_WINDOW = 3;

const incomeEvents = (months: string[], income: number[]): TimelineEvent[] => {
  const changes: { index: number; before: number; after: number }[] = [];
  for (let i = INCOME_WINDOW; i + INCOME_WINDOW <= months.length; i++) {
    const before = mean(income.slice(i - INCOME_WINDOW, i));
    const after = mean(income.slice(i, i + INCOME_WINDOW));
    if (before > 0 && Math.abs(after - before) / before >= INCOME_CHANGE) {
      changes.push({ index: i, before, after });
    }
  }
  // One real change shows up in several windows: keep the strongest one.
  const kept: typeof changes = [];
  for (const change of changes.sort(
    (a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before)
  )) {
    if (kept.every((k) => Math.abs(k.index - change.index) >= INCOME_WINDOW)) kept.push(change);
  }
  return kept.map(({ index, before, after }) => ({
    date: months[index],
    type: after > before ? 'income_up' : 'income_down',
    detail: `monthly average ${round(before)} -> ${round(after)} (${round(((after - before) / before) * 100, 1)}%)`,
    impact: Math.abs(after - before) * INCOME_WINDOW,
  }));
};

const spendingEvents = (
  months: string[],
  spent: number[],
  entries: Entry[]
): TimelineEvent[] => {
  const byMonth = new Map<string, Map<string, number>>();
  for (const e of entries) {
    if (e.kind !== 'expense') continue;
    const cats = byMonth.get(e.month) || new Map<string, number>();
    cats.set(e.cat, (cats.get(e.cat) || 0) + e.amount);
    byMonth.set(e.month, cats);
  }
  return months.flatMap((month, i) => {
    const before = months.slice(Math.max(0, i - 12), i);
    if (before.length < 4) return [];
    const usual = median(spent.slice(i - before.length, i));
    const ratio = usual > 0 ? spent[i] / usual : 1;
    if (ratio < 1.5 && ratio > 0.5) return [];
    const high = ratio >= 1.5;
    const [driver] = [...(byMonth.get(month) || [])]
      .map(([cat, amount]) => ({
        cat,
        over: amount - mean(before.map((m) => byMonth.get(m)?.get(cat) || 0)),
      }))
      .sort((a, b) => b.over - a.over);
    return [
      {
        date: month,
        type: high ? 'high_spending' : 'low_spending',
        detail: `${round(spent[i])} vs usual ${round(usual)}${high && driver ? `, mostly ${categoryName(driver.cat)} (+${round(driver.over)})` : ''}`,
        impact: Math.abs(spent[i] - usual),
      },
    ];
  });
};

const loanEvents = (ctx: PlanningToolContext): TimelineEvent[] => [
  ...ctx.loans.flatMap((loan) => [
    {
      date: loan.start,
      type: 'loan_started',
      detail: `${loan.name}, principal ${loan.principal}, rate ${loan.rate}%`,
      impact: loan.principal,
    },
    ...(loan.status === 'completed'
      ? [
          {
            // The app stores no closing date: use the last recorded payment.
            date:
              ctx.loanPayments.find((p) => p.loanId === loan.id && !p.simulated)?.date || loan.end,
            type: 'loan_completed',
            detail: loan.name,
            impact: loan.principal,
          },
        ]
      : []),
  ]),
  ...ctx.loanPayments
    .filter((p) => !p.simulated)
    .flatMap((p) => [
      ...(p.extra && p.installment > 0
        ? [
            {
              date: p.date,
              type: 'loan_extra_payment',
              detail: `${p.loan}, ${p.installment}`,
              impact: p.installment,
            },
          ]
        : []),
      ...(p.rate !== null
        ? [{ date: p.date, type: 'loan_rate_change', detail: `${p.loan}, ${p.rate}%`, impact: 0 }]
        : []),
      ...(p.newPrincipal !== null
        ? [
            {
              date: p.date,
              type: 'loan_new_principal',
              detail: `${p.loan}, ${p.newPrincipal}`,
              impact: p.newPrincipal,
            },
          ]
        : []),
    ]),
];

const getFamilyFinancialTimeline = (ctx: PlanningToolContext, args: Args): ToolResult => {
  const defaultScope = hasActiveFamilyMembership(ctx.family) ? 'family' : 'personal';
  const requestedScope =
    args.scope === 'personal' || args.scope === 'family' ? args.scope : defaultScope;
  const scope = scopeOf(ctx, { scope: requestedScope });
  if ('error' in scope) return scope;
  const { entries, family, wrap } = scope;
  const today = localToday();
  const current = today.slice(0, 7);

  const recorded = [
    ...entries.map((e) => e.month),
    ...ctx.items.map((i) => i.month),
  ].filter((month) => month <= current);
  const first = recorded.reduce((a, b) => (b < a ? b : a), current);
  const from = String(args.from || first);
  const to = String(args.to || current);
  if (!MONTH.test(from) || !MONTH.test(to)) return { error: 'from and to must be YYYY-MM' };
  if (from > to) return { error: 'from must be <= to' };

  const complete = completedMonths(entries, current);
  const sumOf = (kind: Kind) => {
    const totals = new Map<string, number>();
    for (const e of entries) {
      if (e.kind === kind) totals.set(e.month, (totals.get(e.month) || 0) + e.amount);
    }
    return totals;
  };
  const income = sumOf('income');
  const spent = sumOf('expense');
  // Leading months without any income are missing data, not a change.
  const incomeMonths = complete.slice(
    Math.max(0, complete.findIndex((m) => (income.get(m) || 0) > 0))
  );

  const ownExpenses = ctx.items.filter((i) => i.kind === 'expense');
  const ownMonths = [...new Set(ownExpenses.map((i) => i.month))].filter((m) => m < current);
  const usualOwn = median(
    ownMonths.map((m) => sumAmounts(ownExpenses.filter((i) => i.month === m)))
  );
  const threshold =
    typeof args.minAmount === 'number' && args.minAmount > 0
      ? args.minAmount
      : Math.max(1, usualOwn * 0.25);

  const all: TimelineEvent[] = [
    ...incomeEvents(incomeMonths, incomeMonths.map((m) => income.get(m) || 0)),
    ...spendingEvents(complete, complete.map((m) => spent.get(m) || 0), entries),
    ...loanEvents(ctx),
    ...ownExpenses
      .filter((i) => i.date <= today && i.amount >= threshold)
      .map((i) => ({
        date: i.date,
        type: 'large_purchase',
        detail: `${round(i.amount)}, ${categoryName(i.cat)}, ${visibleDescription(i.desc, ctx.shareDescriptions)}`,
        impact: i.amount,
      })),
  ].filter((e) => e.date && e.date.slice(0, 7) >= from && e.date.slice(0, 7) <= to);

  const limit = clampLimit(args.limit, 40, 150);
  const kept = [...all]
    .sort((a, b) => b.impact - a.impact)
    .slice(0, limit)
    .sort((a, b) => a.date.localeCompare(b.date));

  const years = new Map<string, { income: number; spent: number }>();
  for (const e of entries) {
    if (e.month < from || e.month > to) continue;
    const year = years.get(e.month.slice(0, 4)) || { income: 0, spent: 0 };
    if (e.kind === 'income') year.income += e.amount;
    else year.spent += e.amount;
    years.set(e.month.slice(0, 4), year);
  }

  return wrap({
    from,
    to,
    matched: all.length,
    truncated: all.length > kept.length,
    largePurchaseThreshold: round(threshold),
    yearColumns: family ? 'year|sharedIncome|sharedSpend|difference' : 'year|income|spent|saved',
    years: [...years.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([year, y]) => `${year}|${round(y.income)}|${round(y.spent)}|${round(y.income - y.spent)}`)
      .join('\n'),
    columns: 'date|type|detail|impact',
    rows: kept.map((e) => `${e.date}|${e.type}|${cell(e.detail)}|${round(e.impact)}`).join('\n'),
    note: family
      ? "Income changes and unusual months use the household totals (shared categories and shared income). Large purchases and loans are the user's own: single purchases of other members are private, so say the list is partial. impact ranks events within a type and is not comparable between a loan principal and a purchase. When truncated, the biggest events are kept."
      : "Chronology of the user's own financial events (income changes, unusual spending months, large purchases and loans). impact ranks events within a type and is not comparable between a loan principal and a purchase. When truncated, the biggest events are kept.",
  });
};

// ---------------------------------------------------------------------------

const scopeProperty = {
  type: 'string',
  enum: ['personal', 'family'],
  description:
    'Default personal. Use family for "we" / "our" questions when the user is in a household; it covers shared categories and shared income.',
};

export const planningToolDeclarations: GeminiFunctionDeclaration[] = [
  {
    name: 'get_cashflow_forecast',
    description:
      'Expected income, spending and money left until the end of the current month (default) or for future months, e.g. the next 6 months or from=2027-01 to=2027-12. Includes known recurring payments, a low-high range and the assumptions. Pass extraExpense or plannedEvents (multiple expenses/incomes) to test affordability, useSeasonality for same-month-of-year patterns, and includeLoanInstallments to add active loan schedules. The app stores no account balance, so for "how much money will we have" ask for it and pass startingBalance.',
    parameters: {
      type: 'object',
      properties: {
        scope: scopeProperty,
        from: { type: 'string', description: 'First month YYYY-MM. Default current month.' },
        to: { type: 'string', description: 'Last month YYYY-MM. Max 36 months.' },
        startingBalance: {
          type: 'number',
          description: 'Money available today, only if the user gave it.',
        },
        extraExpense: { type: 'number', description: 'Single one-off expense to test, e.g. 10000.' },
        extraExpenseMonth: {
          type: 'string',
          description: 'Month of extraExpense YYYY-MM. Default first month.',
        },
        plannedEvents: {
          type: 'array',
          description: 'Multiple planned future expenses or incomes to include in the forecast.',
          items: {
            type: 'object',
            properties: {
              month: { type: 'string', description: 'YYYY-MM inside the forecast range.' },
              amount: { type: 'number', description: 'Positive amount.' },
              kind: { type: 'string', enum: ['expense', 'income'], description: 'Default expense.' },
              label: { type: 'string', description: 'Optional short label.' },
            },
            required: ['month', 'amount'],
          },
        },
        useSeasonality: {
          type: 'boolean',
          description: 'Use same calendar month averages from prior years when >=2 years exist. Default false.',
        },
        includeLoanInstallments: {
          type: 'boolean',
          description: 'Personal scope only: add scheduled unpaid loan installments to expected spending. Default false.',
        },
        lookbackMonths: {
          type: 'integer',
          description: 'Completed months the forecast is based on, default 12 (36 with seasonality), max 36.',
        },
      },
    },
  },
  {
    name: 'get_category_budget_recommendations',
    description:
      'Realistic monthly and yearly limits per category from real past spending, a tighter variant, and where money can be saved. Use for "how much should we allocate for food", "a realistic travel budget for 2027" and "where can we cut". For the status of current budgets use get_budget_status.',
    parameters: {
      type: 'object',
      properties: {
        scope: scopeProperty,
        category: { type: 'string', description: 'Category id or name. Omit for all.' },
        lookbackMonths: {
          type: 'integer',
          description: 'Completed months used, default 12, max 36. Use 24 or more for travel.',
        },
      },
    },
  },
  {
    name: 'get_family_financial_timeline',
    description:
      'Chronology of financial events: large purchases, loans started, completed, prepaid or repriced, income changes and months with unusual spending, plus totals per year. Supports scope=personal (user own finances) and scope=family (household shared finances; default when in a household). Use for "how did my/our finances change since 2023" and "which events affected the budget most".',
    parameters: {
      type: 'object',
      properties: {
        scope: {
          type: 'string',
          enum: ['personal', 'family'],
          description: 'Defaults to family when in a household, otherwise personal.',
        },
        from: { type: 'string', description: 'First month YYYY-MM. Default: all history.' },
        to: { type: 'string', description: 'Last month YYYY-MM. Default current month.' },
        minAmount: {
          type: 'number',
          description: 'Minimum amount of a large purchase. Default 25% of a usual month.',
        },
        limit: { type: 'integer', description: 'Max events, default 40, max 150.' },
      },
    },
  },
  {
    name: 'plan_savings_goal',
    description:
      'Plan a purchase or savings goal ("save 100,000 for a car by 2027-12" or "how long to save 50,000 at 3,000/month"): computes required monthly savings or ETA, compares against average monthly surplus, and lists concrete flexible category cuts to close any gap.',
    parameters: {
      type: 'object',
      properties: {
        scope: scopeProperty,
        targetAmount: { type: 'number', description: 'Total target amount, positive.' },
        targetDate: {
          type: 'string',
          description: 'Optional target month YYYY-MM or YYYY-MM-DD (must be after the current month).',
        },
        monthlySaving: {
          type: 'number',
          description: 'Optional planned monthly saving to compute ETA. Omit to use real average surplus.',
        },
        currentSaved: {
          type: 'number',
          description: 'Money already set aside for this goal. Default 0.',
        },
        lookbackMonths: {
          type: 'integer',
          description: 'Completed months used for surplus and cut candidates, default 12, max 36.',
        },
      },
      required: ['targetAmount'],
    },
  },
];

/** Kept empty for compatibility; timeline now supports both personal and family scope. */
export const familyPlanningToolDeclarations: GeminiFunctionDeclaration[] = [];

export const planningToolExecutors: Record<
  string,
  (ctx: PlanningToolContext, args: Args) => ToolResult
> = {
  get_cashflow_forecast: getCashflowForecast,
  get_category_budget_recommendations: getCategoryBudgetRecommendations,
  get_family_financial_timeline: getFamilyFinancialTimeline,
  plan_savings_goal: planSavingsGoal,
};

export const PLANNING_TOOL_LABELS: Record<string, string> = {
  get_cashflow_forecast: 'Preparing the forecast',
  get_category_budget_recommendations: 'Preparing budget recommendations',
  get_family_financial_timeline: 'Building the timeline',
  plan_savings_goal: 'Planning the savings goal',
};
