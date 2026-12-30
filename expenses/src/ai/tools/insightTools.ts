/**
 * AI tools for merchants, income sources, subscriptions and data
 * quality (read-only). Everything is computed from the user's own rows.
 */
import { extractHashtags } from '@shared/utils/utils';
import type { GeminiFunctionDeclaration } from '../client';
import { AI_LIMITS } from '../config';
import {
  AiItem,
  categoryLabel,
  localToday,
  normalizeText,
  round,
  sumAmounts,
  visibleDescription,
} from '../data';
import { median, shiftMonth } from './budgetTools';
import {
  bareDescription,
  clampLimit,
  monthGap,
  rangeOf,
  recurringBuckets,
  textSimilarity,
  type ExpenseToolContext,
} from './expenseTools';

type Args = Record<string, any>;
type ToolResult = Record<string, unknown>;

const DAY_MS = 86_400_000;

const shiftDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS
  );

export const daysInMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** First day of the 12-month window that ends with the current month. */
const yearAgoStart = () => `${shiftMonth(localToday().slice(0, 7), -11)}-01`;

export const mean = (values: number[]) =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;

const changePct = (before: number, after: number) =>
  before > 0 ? `${round(((after - before) / before) * 100, 1)}%` : 'n/a';

export const cell = (text: string) => text.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

const categoryName = (item: AiItem) =>
  item.kind === 'income' ? 'income' : categoryLabel(item.cat) || 'Uncategorized';

// ---------------------------------------------------------------------------
// Merchants
// ---------------------------------------------------------------------------

/** Places people buy from repeatedly; never a subscription. */
const SHOPS = [
  'kaufland', 'linella', 'nr 1', 'nr1', 'lidl', 'fourchette', 'fidesco', 'local market',
  'petrom', 'lukoil', 'rompetrol', 'bemol', 'tirex', 'vento',
  'farmacia familiei', 'felicia', 'hippocrates', 'orient',
  'glovo', 'yandex', 'bolt', 'uber', 'aliexpress', 'temu', 'emag', 'ikea', 'jysk',
  'zara', 'decathlon', 'sinsay', 'pepco', 'mcdonalds', 'kfc', 'andys', 'la placinte',
  'darwin', 'bomba',
];

/** Names recognised anywhere in a description, e.g. "lapte kaufland". */
const KNOWN_MERCHANTS = [
  ...SHOPS,
  'netflix', 'spotify', 'youtube', 'google', 'amazon',
  'starnet', 'orange', 'moldcell', 'moldtelecom', 'premier energy', 'energocom',
];

const MERCHANT_ALIASES: Record<string, string> = { nr1: 'nr 1' };

export interface MerchantRef {
  key: string;
  basis: 'known' | 'description';
}

/** Merchant of a row: a known name, else its description without tags and numbers. */
export const merchantOf = (item: AiItem): MerchantRef | null => {
  const words = bareDescription(item.search)
    .replace(/#\S+/g, ' ')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const padded = ` ${words} `;
  const known = KNOWN_MERCHANTS.find((name) => padded.includes(` ${name} `));
  if (known) return { key: MERCHANT_ALIASES[known] || known, basis: 'known' };
  const key = words
    .split(' ')
    .filter((word) => !/^\d+$/.test(word))
    .join(' ');
  return key.length >= 3 ? { key, basis: 'description' } : null;
};

const getMerchantStatistics = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  if (!ctx.shareDescriptions) {
    return {
      error:
        'The user disabled sharing descriptions, and merchants are read from them. Use hashtags or categories instead.',
    };
  }
  const range = rangeOf(args, yearAgoStart(), localToday());
  if ('error' in range) return range;
  const { from, to } = range;
  const previousTo = shiftDays(from, -1);
  const previousFrom = shiftDays(previousTo, -daysBetween(from, to));

  const needle = normalizeText(String(args.merchant || ''));
  const cats =
    Array.isArray(args.categories) && args.categories.length
      ? new Set(args.categories.map(String))
      : null;

  type Stat = MerchantRef & {
    total: number;
    count: number;
    previous: number;
    lastDate: string;
    years: Map<string, number>;
  };
  const stats = new Map<string, Stat>();
  let unidentified = 0;
  let unidentifiedTotal = 0;
  const expenses = ctx.items.filter(
    (i) => i.kind === 'expense' && (!cats || cats.has(i.cat))
  );
  for (const item of expenses) {
    const inRange = item.date >= from && item.date <= to;
    const ref: MerchantRef | null = needle
      ? bareDescription(item.search).includes(needle)
        ? { key: needle, basis: 'description' }
        : null
      : merchantOf(item);
    if (!ref) {
      if (inRange && !needle) {
        unidentified += 1;
        unidentifiedTotal += item.amount;
      }
      continue;
    }
    const stat = stats.get(ref.key) || {
      ...ref,
      total: 0,
      count: 0,
      previous: 0,
      lastDate: '',
      years: new Map<string, number>(),
    };
    const year = item.date.slice(0, 4);
    stat.years.set(year, (stat.years.get(year) || 0) + item.amount);
    if (inRange) {
      stat.total += item.amount;
      stat.count += 1;
      if (item.date > stat.lastDate) stat.lastDate = item.date;
    } else if (item.date >= previousFrom && item.date <= previousTo) {
      stat.previous += item.amount;
    }
    stats.set(ref.key, stat);
  }

  const active = [...stats.values()].filter((s) => s.count > 0 || s.previous !== 0);
  const growth = (s: Stat) => s.total - s.previous;
  active.sort((a, b) =>
    args.sort === 'growth_desc'
      ? growth(b) - growth(a)
      : args.sort === 'count_desc'
        ? b.count - a.count || b.total - a.total
        : b.total - a.total
  );
  const shown = active.slice(0, clampLimit(args.limit, 15, 60));
  const firstDate = expenses[expenses.length - 1]?.date;

  return {
    from,
    to,
    previousFrom,
    previousTo,
    previousPeriodComplete: !!firstDate && firstDate <= previousFrom,
    merchantCount: active.length,
    total: round(active.reduce((sum, s) => sum + s.total, 0)),
    truncated: active.length > shown.length,
    ...(!needle && {
      unidentifiedCount: unidentified,
      unidentifiedTotal: round(unidentifiedTotal),
    }),
    columns: 'merchant|basis|total|count|average|previousTotal|change|change%|lastDate',
    rows: shown
      .map(
        (s) =>
          `${cell(s.key)}|${s.basis}|${round(s.total)}|${s.count}|${s.count ? round(s.total / s.count) : 0}|${round(s.previous)}|${round(growth(s))}|${changePct(s.previous, s.total)}|${s.lastDate}`
      )
      .join('\n'),
    yearColumns: 'merchant|year|total (whole history)',
    years: shown
      .flatMap((s) =>
        [...s.years.entries()]
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([year, total]) => `${cell(s.key)}|${year}|${round(total)}`)
      )
      .join('\n'),
    note: 'Merchants are deduced from descriptions, because the app has no merchant field. basis=known is a recognised name; basis=description is the text itself and may be a product. unidentified rows have no usable text. When previousPeriodComplete is false, the change is not a fair comparison.',
  };
};

// ---------------------------------------------------------------------------
// Income sources
// ---------------------------------------------------------------------------

const NO_TAG = '(no tag)';

const getIncomeSources = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const range = rangeOf(args, yearAgoStart(), localToday());
  if ('error' in range) return range;
  const income = ctx.items.filter(
    (i) => i.kind === 'income' && i.date >= range.from && i.date <= range.to
  );
  const total = sumAmounts(income);

  const sources = new Map<
    string,
    { total: number; count: number; months: Map<string, number> }
  >();
  for (const item of income) {
    const tags = new Set(
      extractHashtags(item.desc).map((tag) => `#${normalizeText(tag)}`)
    );
    for (const key of tags.size ? tags : [NO_TAG]) {
      const source = sources.get(key) || { total: 0, count: 0, months: new Map() };
      source.total += item.amount;
      source.count += 1;
      source.months.set(item.month, (source.months.get(item.month) || 0) + item.amount);
      sources.set(key, source);
    }
  }
  const sorted = [...sources.entries()].sort((a, b) => b[1].total - a[1].total);
  const shown = sorted.slice(0, clampLimit(args.limit, 12, 40));
  const monthRows = shown.flatMap(([key, source]) =>
    [...source.months.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, amount]) => `${key}|${month}|${round(amount)}`)
  );

  return {
    ...range,
    total,
    count: income.length,
    sourceCount: sorted.length,
    truncated:
      sorted.length > shown.length || monthRows.length > AI_LIMITS.toolRowsMax,
    columns: 'source|total|count|percentOfIncome|monthsWithIncome',
    rows: shown
      .map(
        ([key, s]) =>
          `${key}|${round(s.total)}|${s.count}|${total > 0 ? round((s.total / total) * 100, 1) : 0}|${s.months.size}`
      )
      .join('\n'),
    monthColumns: 'source|month|total',
    months: monthRows.slice(0, AI_LIMITS.toolRowsMax).join('\n'),
    note: 'Sources are the hashtags on income rows. A row with several hashtags counts in each of them, so sources can add up to more than total; total counts each row once.',
  };
};

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

export const addMonths = (date: string, count: number) => {
  const month = shiftMonth(date.slice(0, 7), count);
  const day = Math.min(Number(date.slice(8, 10)), daysInMonth(month));
  return `${month}-${String(day).padStart(2, '0')}`;
};

const cadenceName = (interval: number) =>
  ({ 1: 'monthly', 3: 'quarterly', 6: 'half-yearly', 12: 'yearly' })[interval] ||
  `every ${interval} months`;

/** Payments that repeat at a regular interval, with their estimated next date. */
export const findSubscriptions = (
  ctx: ExpenseToolContext,
  lookback: number,
  minPayments: number,
  explicitMinPayments = false
) => {
  const today = localToday();
  return recurringBuckets(ctx, lookback).flatMap((bucket) => {
    if (SHOPS.includes(merchantOf(bucket.items[0])?.key ?? '')) return [];
    const payments = bucket.items
      .filter((i) => i.amount > 0 && i.date <= today)
      .sort((a, b) => a.date.localeCompare(b.date));
    const months = [...new Set(payments.map((p) => p.month))];
    // Everyday purchases repeat too, but several times a month.
    if (months.length < 2 || payments.length / months.length > 1.34) return [];

    const gaps = months.slice(1).map((month, i) => monthGap(months[i], month));
    const interval = Math.round(median(gaps));
    const regular = gaps.filter((gap) => gap === interval).length / gaps.length;
    if (interval < 1 || interval > 12 || regular < 0.6) return [];
    const allowLongCadence = !explicitMinPayments && interval >= 6 && months.length >= 2;
    if (months.length < minPayments && !allowLongCadence) return [];

    const changes: { date: string; from: number; to: number }[] = [];
    for (let i = 1; i < payments.length; i++) {
      const before = payments[i - 1].amount;
      const after = payments[i].amount;
      if (Math.abs(after - before) / before > 0.02) {
        changes.push({ date: payments[i].date, from: before, to: after });
      }
    }
    const fixed = changes.length <= Math.floor(payments.length / 3);
    const last = payments[payments.length - 1];
    const current = fixed
      ? last.amount
      : mean(payments.slice(-3).map((p) => p.amount));
    const next = addMonths(last.date, interval);
    const overdue = daysBetween(next, today);
    const status = overdue <= 7 ? 'active' : overdue <= 31 ? 'late' : 'stopped';
    return [
      {
        name: cell(bucket.label).slice(0, 80),
        category: categoryName(last),
        categoryId: last.cat,
        items: payments,
        interval,
        type: fixed ? 'fixed' : 'variable',
        current,
        cadence: cadenceName(interval),
        yearly: (current * 12) / interval,
        payments: payments.length,
        lastDate: last.date,
        next: status === 'stopped' ? '' : next,
        status,
        changes: fixed ? changes : [],
      },
    ];
  });
};

const getSubscriptionDetails = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const lookback = clampLimit(args.months, 24, 60);
  const explicitMin = args.minPayments != null;
  const minPayments = Math.max(2, clampLimit(args.minPayments, 3, 12));
  const needle = normalizeText(String(args.name || ''));
  const found = findSubscriptions(ctx, lookback, minPayments, explicitMin).filter(
    (s) => !needle || normalizeText(s.name).includes(needle)
  );

  const wanted = args.includeStopped ? found : found.filter((s) => s.status !== 'stopped');
  wanted.sort((a, b) => b.yearly - a.yearly);
  const shown = wanted.slice(0, clampLimit(args.limit, 20, 60));
  const running = wanted.filter((s) => s.status !== 'stopped');

  return {
    lookbackMonths: lookback,
    matched: wanted.length,
    stoppedCount: found.filter((s) => s.status === 'stopped').length,
    truncated: wanted.length > shown.length,
    estimatedYearlyCost: round(running.reduce((sum, s) => sum + s.yearly, 0)),
    estimatedMonthlyCost: round(running.reduce((sum, s) => sum + s.yearly, 0) / 12),
    columns:
      'name|category|type|currentAmount|cadence|yearlyCost|payments|lastPayment|nextExpected|status',
    rows: shown
      .map(
        (s) =>
          `${s.name}|${s.category}|${s.type}|${round(s.current)}|${s.cadence}|${round(s.yearly)}|${s.payments}|${s.lastDate}|${s.next}|${s.status}`
      )
      .join('\n'),
    priceChangeColumns: 'name|date|from|to|change%',
    priceChanges: shown
      .flatMap((s) =>
        s.changes.map(
          (c) =>
            `${s.name}|${c.date}|${round(c.from)}|${round(c.to)}|${changePct(c.from, c.to)}`
        )
      )
      .join('\n'),
    note: 'Deduced from payments that repeat at a regular interval; the app stores no subscription list. Half-yearly and yearly payments are detected from 2+ occurrences inside the lookback window. type=variable is a regular bill whose amount changes (currentAmount is the average of the last 3). nextExpected and yearly costs are estimates and exclude stopped items.',
  };
};

// ---------------------------------------------------------------------------
// Data quality
// ---------------------------------------------------------------------------

const VAGUE_WORDS = new Set([
  'diverse', 'altele', 'altceva', 'chestii', 'ceva', 'misc', 'other', 'others',
  'stuff', 'things', 'test', 'xxx', 'necunoscut', 'unknown',
]);

const sameText = (a: AiItem, b: AiItem) => {
  const x = bareDescription(a.search);
  const y = bareDescription(b.search);
  if (!x || !y) return x === y && a.cat === b.cat;
  return Math.min(textSimilarity(x, y), textSimilarity(y, x)) >= 0.85;
};

const findDuplicates = (items: AiItem[]) => {
  const byKey = new Map<string, AiItem[]>();
  for (const item of items) {
    if (!item.amount) continue;
    const key = `${item.date}|${item.kind}|${item.amount}`;
    byKey.set(key, [...(byKey.get(key) || []), item]);
  }
  const groups: AiItem[][] = [];
  for (const rows of byKey.values()) {
    const clusters: AiItem[][] = [];
    for (const row of rows) {
      const cluster = clusters.find((c) => sameText(c[0], row));
      if (cluster) cluster.push(row);
      else clusters.push([row]);
    }
    groups.push(...clusters.filter((c) => c.length > 1));
  }
  return groups;
};

const findNearDuplicates = (items: AiItem[]) => {
  const byKindAmount = new Map<string, AiItem[]>();
  for (const item of items) {
    if (!item.amount) continue;
    const key = `${item.kind}|${item.amount}`;
    const bucket = byKindAmount.get(key);
    if (bucket) bucket.push(item);
    else byKindAmount.set(key, [item]);
  }
  const pairs: { a: AiItem; b: AiItem; dayGap: number }[] = [];
  for (const rows of byKindAmount.values()) {
    if (rows.length < 2) continue;
    const sorted = [...rows].sort((x, y) => x.date.localeCompare(y.date));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const gap = daysBetween(sorted[i].date, sorted[j].date);
        if (gap === 0) continue;
        if (gap > 1) break;
        if (sameText(sorted[i], sorted[j])) {
          pairs.push({ a: sorted[i], b: sorted[j], dayGap: gap });
        }
      }
    }
  }
  return pairs;
};

const getDataQualityReport = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const today = localToday();
  const newest = ctx.items[0]?.date ?? today;
  const range = rangeOf(args, yearAgoStart(), newest > today ? newest : today);
  if ('error' in range) return range;
  const limit = clampLimit(args.limit, 15, 60);
  const items = ctx.items.filter((i) => i.date >= range.from && i.date <= range.to);
  const expenses = items.filter((i) => i.kind === 'expense');
  const incomes = items.filter((i) => i.kind === 'income');
  const refunds = expenses.filter((i) => i.amount < 0);
  const line = (item: AiItem, extra?: string | number) =>
    [
      item.date,
      round(item.amount),
      categoryName(item),
      visibleDescription(item.desc, ctx.shareDescriptions),
      item.id ?? '',
      ...(extra === undefined ? [] : [extra]),
    ].join('|');
  const list = (rows: string[]) => rows.slice(0, limit).join('\n');

  const duplicates = findDuplicates(items);
  const nearDuplicates = findNearDuplicates(items);
  const uncategorized = expenses.filter((i) => !categoryLabel(i.cat));
  const untaggedIncome = incomes.filter((i) => !extractHashtags(i.desc).length);
  const unclear = items.flatMap((item) => {
    const bare = bareDescription(item.search).replace(/#\S+/g, '').trim();
    if (!bare) return extractHashtags(item.desc).length ? [] : [{ item, reason: 'empty' }];
    return bare.length < 3 || VAGUE_WORDS.has(bare) ? [{ item, reason: 'vague' }] : [];
  });

  // Typical amounts and categories come from the whole history.
  const amounts = new Map<string, number[]>();
  const merchants = new Map<string, Map<string, number>>();
  for (const item of ctx.items) {
    if (item.kind !== 'expense' || !categoryLabel(item.cat)) continue;
    if (item.amount > 0) {
      const known = amounts.get(item.cat);
      if (known) known.push(item.amount);
      else amounts.set(item.cat, [item.amount]);
    }
    const merchant = merchantOf(item);
    if (!merchant) continue;
    const cats = merchants.get(merchant.key) || new Map<string, number>();
    cats.set(item.cat, (cats.get(item.cat) || 0) + 1);
    merchants.set(merchant.key, cats);
  }
  const typical = new Map(
    [...amounts.entries()]
      .filter(([, values]) => values.length >= 10)
      .map(([cat, values]) => [cat, median(values)])
  );

  const suspicious = items.flatMap((item) => {
    if (!item.amount) return [{ item, reason: 'zero or unreadable amount' }];
    if (item.date > today) return [{ item, reason: 'future date' }];
    if (item.kind === 'expense' && item.amount < 0) return [];
    const usual = item.kind === 'expense' ? typical.get(item.cat) : undefined;
    return usual && item.amount >= usual * 10
      ? [{ item, reason: `${round(item.amount / usual, 1)}x the category median` }]
      : [];
  });

  const misplaced = expenses.flatMap((item) => {
    const merchant = categoryLabel(item.cat) ? merchantOf(item) : null;
    const cats = merchant && merchants.get(merchant.key);
    if (!cats) return [];
    const count = [...cats.values()].reduce((sum, n) => sum + n, 0);
    const [usual, usualCount] = [...cats.entries()].sort((a, b) => b[1] - a[1])[0];
    return count >= 5 && usualCount / count >= 0.8 && usual !== item.cat
      ? [{ item, usual: `${categoryLabel(usual)} (${usualCount} of ${count})` }]
      : [];
  });

  return {
    ...range,
    checked: items.length,
    duplicateGroups: duplicates.length,
    duplicateExtraAmount: round(
      duplicates.reduce(
        (sum, group) =>
          sum + (group[0].kind === 'expense' ? group[0].amount * (group.length - 1) : 0),
        0
      )
    ),
    nearDuplicatePairs: nearDuplicates.length,
    uncategorizedCount: uncategorized.length,
    untaggedIncomeCount: untaggedIncome.length,
    unclearDescriptionCount: unclear.length,
    suspiciousAmountCount: suspicious.length,
    possiblyMiscategorizedCount: misplaced.length,
    refundCount: refunds.length,
    refundTotal: round(refunds.reduce((sum, item) => sum + Math.abs(item.amount), 0)),
    truncated: [
      duplicates,
      nearDuplicates,
      uncategorized,
      untaggedIncome,
      unclear,
      suspicious,
      misplaced,
    ].some((found) => found.length > limit),
    duplicateColumns: 'date|amount|category|description|ids|copies',
    duplicates: list(
      duplicates.map((group) =>
        [
          group[0].date,
          round(group[0].amount),
          categoryName(group[0]),
          visibleDescription(group[0].desc, ctx.shareDescriptions),
          group.map((i) => i.id ?? '').join(','),
          group.length,
        ].join('|')
      )
    ),
    nearDuplicateColumns: 'dateA|dateB|dayGap|amount|category|description|ids',
    nearDuplicates: list(
      nearDuplicates.map(({ a, b, dayGap }) =>
        [
          a.date,
          b.date,
          dayGap,
          round(a.amount),
          categoryName(a),
          visibleDescription(a.desc, ctx.shareDescriptions),
          `${a.id ?? ''},${b.id ?? ''}`,
        ].join('|')
      )
    ),
    uncategorizedColumns: 'date|amount|category|description|id',
    uncategorized: list(uncategorized.map((item) => line(item))),
    untaggedIncomeColumns: 'date|amount|description|id',
    untaggedIncome: list(
      untaggedIncome.map((item) =>
        [
          item.date,
          round(item.amount),
          visibleDescription(item.desc, ctx.shareDescriptions),
          item.id ?? '',
        ].join('|')
      )
    ),
    unclearColumns: 'date|amount|category|description|id|reason',
    unclear: list(unclear.map((row) => line(row.item, row.reason))),
    suspiciousColumns: 'date|amount|category|description|id|reason',
    suspicious: list(suspicious.map((row) => line(row.item, row.reason))),
    miscategorizedColumns: 'date|amount|category|description|id|usualCategory',
    miscategorized: list(misplaced.map((row) => line(row.item, row.usual))),
    note: 'These are suspicions to check, not confirmed errors: equal purchases on the same or adjacent day can be real. Negative expense amounts are tracked separately as refunds, not outliers. Nothing was changed. Counts are complete; lists stop at the limit.',
  };
};

// ---------------------------------------------------------------------------

const rangeProperties = {
  from: { type: 'string', description: 'Start YYYY-MM-DD or YYYY-MM. Default: last 12 months.' },
  to: { type: 'string', description: 'End YYYY-MM-DD or YYYY-MM. Default today.' },
};

export const insightToolDeclarations: GeminiFunctionDeclaration[] = [
  {
    name: 'get_merchant_statistics',
    description:
      'Spending per merchant or shop (Kaufland, Linella, Petrom...): total, visits, average, change versus the previous period of equal length, and totals per year. Use for "how much did I spend at X", "which shop costs me most" and "where did my spending grow most" (sort=growth_desc).',
    parameters: {
      type: 'object',
      properties: {
        merchant: { type: 'string', description: 'One merchant name. Omit to rank all.' },
        ...rangeProperties,
        categories: {
          type: 'array',
          items: { type: 'string' },
          description: 'Category ids from CATEGORIES.',
        },
        sort: { type: 'string', enum: ['total_desc', 'growth_desc', 'count_desc'] },
        limit: { type: 'integer', description: 'Max merchants, default 15.' },
      },
    },
  },
  {
    name: 'get_income_sources',
    description:
      'Income per source (hashtags on income rows) with the evolution of each source month by month.',
    parameters: {
      type: 'object',
      properties: {
        ...rangeProperties,
        limit: { type: 'integer', description: 'Max sources, default 12.' },
      },
    },
  },
  {
    name: 'get_subscription_details',
    description:
      'Subscriptions and regular bills: current amount, price changes, cadence, next expected payment, yearly cost and whether they seem stopped. Prefer this for subscription costs; detect_recurring is a broader scan for repeating expenses.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Part of the name, e.g. "netflix". Omit for all.' },
        includeStopped: { type: 'boolean', description: 'Also list ones that seem stopped.' },
        months: { type: 'integer', description: 'Lookback in months, default 24, max 60.' },
        minPayments: { type: 'integer', description: 'Minimum months with a payment, default 3.' },
        limit: { type: 'integer', description: 'Max rows, default 20.' },
      },
    },
  },
  {
    name: 'get_data_quality_report',
    description:
      'Records worth checking: possible duplicates, missing categories, empty or vague descriptions, suspicious amounts or dates, and expenses in a different category than usual for the same merchant.',
    parameters: {
      type: 'object',
      properties: {
        ...rangeProperties,
        limit: { type: 'integer', description: 'Max rows per list, default 15.' },
      },
    },
  },
];

export const insightToolExecutors: Record<
  string,
  (ctx: ExpenseToolContext, args: Args) => ToolResult
> = {
  get_merchant_statistics: getMerchantStatistics,
  get_income_sources: getIncomeSources,
  get_subscription_details: getSubscriptionDetails,
  get_data_quality_report: getDataQualityReport,
};

export const INSIGHT_TOOL_LABELS: Record<string, string> = {
  get_merchant_statistics: 'Analyzing merchants',
  get_income_sources: 'Reviewing income sources',
  get_subscription_details: 'Reviewing subscriptions',
  get_data_quality_report: 'Checking data quality',
};
