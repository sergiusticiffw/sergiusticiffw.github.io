import { categories } from '@shared/utils/constants';
import { extractHashtags } from '@shared/utils/utils';
import { normalizeTag } from '@shared/hooks/useTags';
import {
  INCOME_TAG_KEY,
  activeTags,
  tagGroups,
} from '../../tags/catalog';
import { getTagCatalog } from '../../tags/store';
import type { GeminiFunctionDeclaration } from '../client';
import { AI_LIMITS } from '../config';
import {
  AiItem,
  categoryLabel,
  localToday,
  normalizeText,
  round,
  visibleDescription,
} from '../data';

export interface ExpenseToolContext {
  items: AiItem[];
  shareDescriptions: boolean;
}

type Args = Record<string, any>;
type ToolResult = Record<string, unknown>;

const CATEGORY_IDS = categories.map((c) => c.value).filter(Boolean);

/** Lightweight keyword hints when history has no strong match. */
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  '1': ['haine', 'pantaloni', 'tricou', 'incaltaminte', 'pantofi', 'rochie', 'geaca', 'clothing', 'shoes'],
  '2': ['restaurant', 'cafea', 'cinema', 'concert', 'alcool', 'bere', 'vin', 'entertainment', 'happy hour'],
  '3': ['paine', 'lapte', 'market', 'mancare', 'alimente', 'glovo', 'lunch', 'apa', 'food', 'grocery'],
  '4': ['cadou', 'flori', 'gift', 'birthday', 'zi de nastere'],
  '5': [
    'covor',
    'carpet',
    'detergent',
    'curatenie',
    'lampa',
    'lamp',
    'mobilier',
    'perdele',
    'lenjerie',
    'farfurii',
    'household',
    'scutece',
  ],
  '6': ['chirie', 'rent', 'ipoteca', 'mortgage', 'rata', 'housing', 'apartament'],
  '7': ['farmacie', 'doctor', 'stomatolog', 'medic', 'asigurare', 'sport', 'pharmacy', 'dental'],
  '8': ['tunsoare', 'haircut', 'unghii', 'nails', 'abonament', 'netflix', 'spotify', 'beauty', 'subscription'],
  '9': ['benzina', 'motorina', 'taxi', 'parcare', 'troleibus', 'autobuz', 'fuel', 'car wash', 'service auto'],
  '10': ['gaz', 'lumina', 'curent', 'apa', 'orange', 'moldcell', 'internet', 'utilities', 'bloc'],
  '11': ['vacanta', 'concediu', 'travel', 'avion', 'hotel', 'romania'],
  '12': ['gradinita', 'jucarii', 'scoala', 'family', 'leo', 'copil'],
  '13': ['investitie', 'actiuni', 'fond', 'investment', 'broker'],
};

export const clampLimit = (value: unknown, fallback: number, max: number) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
};

const tokens = (text: string) =>
  text
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

export const bareDescription = (search: string) =>
  search.replace(/\s*#\S+/g, '').trim() || search;

/** 0–1 similarity: substring and token overlap. */
export const textSimilarity = (query: string, haystack: string): number => {
  const q = normalizeText(query);
  const h = normalizeText(haystack);
  if (!q || !h) return 0;
  if (q === h) return 1;
  if (h.includes(q) || q.includes(h)) return 0.92;
  const qt = tokens(q);
  const ht = tokens(h);
  if (!qt.length || !ht.length) return 0;
  const hSet = new Set(ht);
  let hit = 0;
  for (const t of qt) {
    if (hSet.has(t)) {
      hit += 1;
      continue;
    }
    if ([...hSet].some((x) => x.includes(t) || t.includes(x))) hit += 0.7;
  }
  return Math.min(1, hit / qt.length);
};

const keywordVotes = (query: string): Map<string, number> => {
  const q = normalizeText(query);
  const votes = new Map<string, number>();
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    let score = 0;
    for (const word of words) {
      const w = normalizeText(word);
      if (q.includes(w) || tokens(q).some((t) => t === w || t.includes(w) || w.includes(t))) {
        score += w.length >= 5 ? 1.2 : 1;
      }
    }
    if (score) votes.set(cat, score);
  }
  return votes;
};

export const tagsForCategory = (categoryId: string): string[] => {
  const catalog = getTagCatalog();
  return activeTags(catalog, categoryId).map((tag) => normalizeTag(tag));
};

const pickTagsForQuery = (query: string, categoryId: string, limit = 2): string[] => {
  const q = normalizeText(query);
  const tags = tagsForCategory(categoryId);
  const scored = tags
    .map((tag) => ({ tag, score: textSimilarity(q, tag) }))
    .filter((row) => row.score >= 0.5)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((row) => row.tag);
};

const confidenceOf = (score: number): 'high' | 'medium' | 'low' => {
  if (score >= 3) return 'high';
  if (score >= 1.2) return 'medium';
  return 'low';
};

const suggestCategory = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const query = String(args.query || args.description || args.item || '').trim();
  if (query.length < 2) return { error: 'query must be at least 2 characters' };

  const q = normalizeText(query);
  const expenses = ctx.items.filter((i) => i.kind === 'expense');
  const historyVotes = new Map<string, number>();
  const similar: {
    date: string;
    amount: number;
    categoryId: string;
    category: string;
    description: string;
    score: number;
  }[] = [];

  for (const item of expenses) {
    const score = textSimilarity(q, bareDescription(item.search));
    if (score < 0.35) continue;
    const weight = score * (1 + Math.min(2, Math.abs(item.amount) / 1000));
    historyVotes.set(item.cat, (historyVotes.get(item.cat) || 0) + weight);
    similar.push({
      date: item.date,
      amount: round(item.amount),
      categoryId: item.cat,
      category: categoryLabel(item.cat) || item.cat,
      description: visibleDescription(item.desc, ctx.shareDescriptions),
      score: round(score, 2),
    });
  }

  similar.sort((a, b) => b.score - a.score || (a.date < b.date ? 1 : -1));
  const topSimilar = similar.slice(0, clampLimit(args.limit, 5, 15));

  const keyword = keywordVotes(query);
  const combined = new Map<string, number>();
  for (const id of CATEGORY_IDS) {
    const h = historyVotes.get(id) || 0;
    const k = keyword.get(id) || 0;
    const total = h * 1.6 + k;
    if (total > 0) combined.set(id, total);
  }

  const ranked = [...combined.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length) {
    return {
      query,
      categoryId: '8',
      category: categoryLabel('8') || 'Personal',
      confidence: 'low',
      reason: 'No strong history or keyword match; Personal is the fallback category.',
      suggestedTags: [],
      similar: topSimilar,
      prefill: { categoryId: '8', description: query, tags: [] },
    };
  }

  const [bestId, bestScore] = ranked[0];
  const alt = ranked[1];
  const fromHistory = (historyVotes.get(bestId) || 0) >= (keyword.get(bestId) || 0);
  const suggestedTags = pickTagsForQuery(query, bestId);
  const description =
    topSimilar[0] && topSimilar[0].score >= 0.85 && ctx.shareDescriptions
      ? topSimilar[0].description.replace(/\s*#\S+/g, '').trim() || query
      : query;

  return {
    query,
    categoryId: bestId,
    category: categoryLabel(bestId) || bestId,
    confidence: confidenceOf(bestScore),
    reason: fromHistory
      ? `Based on similar past expenses (${topSimilar.length} match${topSimilar.length === 1 ? '' : 'es'}).`
      : 'Based on product keywords; little matching history found.',
    ...(alt
      ? {
          alternative: {
            categoryId: alt[0],
            category: categoryLabel(alt[0]) || alt[0],
            reason: 'Next-closest match',
          },
        }
      : {}),
    suggestedTags,
    similar: topSimilar,
    prefill: {
      categoryId: bestId,
      description,
      tags: suggestedTags,
    },
  };
};

export const resolveCategoryArg = (raw: unknown): string => {
  const needle = String(raw ?? '').trim();
  if (!needle) return '';
  if (CATEGORY_IDS.includes(needle)) return needle;
  const norm = normalizeText(needle);
  const found = categories.find(
    (c) => c.value && normalizeText(c.label) === norm
  );
  return found?.value || '';
};

/**
 * Builds a prefill for the Add Transaction or Add Income form. Nothing is saved:
 * the user taps the add button and confirms the form.
 */
const prepareTransaction = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const kind = args.kind === 'income' ? 'income' : 'expense';
  const description = String(args.description || '').trim().slice(0, 120);
  const amountRaw = Number(args.amount);
  const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? round(amountRaw) : null;
  const dateRaw = String(args.date || '').trim();
  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) && !Number.isNaN(Date.parse(dateRaw))
      ? dateRaw
      : null;
  if (!description && amount == null) {
    return { error: 'Give at least a description or an amount.' };
  }

  const explicitTags = Array.isArray(args.tags)
    ? args.tags
        .map((t) => normalizeTag(String(t ?? '').replace(/^#+/, '')))
        .filter(Boolean)
    : [];

  let categoryId = kind === 'income' ? '' : resolveCategoryArg(args.category);
  let tags: string[] = [...explicitTags];
  let finalDescription = description;
  let confidence: unknown = kind === 'income' ? null : categoryId ? 'given' : null;
  if (kind === 'expense') {
    if (!categoryId && description.length >= 2) {
      const suggestion = suggestCategory(ctx, { query: description });
      categoryId = String(suggestion.categoryId || '');
      confidence = suggestion.confidence;
      const prefill = suggestion.prefill as
        | { description?: string; tags?: string[] }
        | undefined;
      if (!tags.length) tags = prefill?.tags ?? [];
      finalDescription = prefill?.description || description;
    } else if (categoryId && !tags.length && description.length >= 2) {
      tags = pickTagsForQuery(description, categoryId);
    }
  } else if (!tags.length && description.length >= 2) {
    tags = pickTagsForQuery(description, INCOME_TAG_KEY);
  }

  return {
    kind,
    categoryId: categoryId || null,
    category: categoryId ? categoryLabel(categoryId) || categoryId : null,
    categoryConfidence: confidence,
    description: finalDescription,
    tags,
    amount,
    date,
    missing: [
      ...(amount == null ? ['amount'] : []),
      ...(date ? [] : ['date (the form defaults to today)']),
    ],
    prefill: {
      kind,
      categoryId,
      description: finalDescription,
      tags,
      amount,
      date,
    },
    note: 'Nothing was saved. The user must tap the add button under your answer and confirm the form.',
  };
};

const listCategoryTags = (_ctx: ExpenseToolContext, args: Args): ToolResult => {
  const catalog = getTagCatalog();
  const rawCategory = args.category ? String(args.category).trim() : '';
  const wantIncomeOnly =
    rawCategory &&
    (normalizeText(rawCategory) === 'income' || rawCategory === INCOME_TAG_KEY);
  const only = wantIncomeOnly
    ? INCOME_TAG_KEY
    : rawCategory
      ? resolveCategoryArg(rawCategory) || rawCategory
      : '';
  const includeIncome = args.includeIncome === true || wantIncomeOnly;

  const groups = tagGroups()
    .filter((group) => includeIncome || group.key !== INCOME_TAG_KEY)
    .filter((group) => !only || group.key === only)
    .map((group) => {
      const tags = activeTags(catalog, group.key).map((tag) => normalizeTag(tag));
      return {
        categoryId: group.key,
        category:
          group.key === INCOME_TAG_KEY
            ? 'Income'
            : categoryLabel(group.key) || group.label,
        tags,
      };
    })
    .filter((group) => group.tags.length > 0);

  if (only && !groups.length) {
    return {
      categoryId: only,
      category:
        only === INCOME_TAG_KEY ? 'Income' : categoryLabel(only) || only,
      tags: [],
      note: 'No tags configured for this category.',
    };
  }

  return {
    mode: catalog.mode,
    groupCount: groups.length,
    groups,
  };
};

const findSimilarExpenses = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const query = String(args.query || args.description || '').trim();
  if (query.length < 2) return { error: 'query must be at least 2 characters' };
  if (!ctx.shareDescriptions) {
    return {
      error: 'The user disabled sharing descriptions. Use hashtag filters via aggregate instead.',
    };
  }

  const minScore = typeof args.minScore === 'number' ? args.minScore : 0.35;
  const limit = clampLimit(args.limit, 10, AI_LIMITS.toolRowsMax);
  const cats = Array.isArray(args.categories)
    ? new Set(args.categories.map(String))
    : null;

  const rows = ctx.items
    .filter((i) => i.kind === 'expense')
    .filter((i) => !cats || cats.has(i.cat))
    .map((item) => ({
      item,
      score: textSimilarity(query, bareDescription(item.search)),
    }))
    .filter((row) => row.score >= minScore)
    .sort((a, b) => b.score - a.score || (a.item.date < b.item.date ? 1 : -1))
    .slice(0, limit);

  return {
    query,
    matched: rows.length,
    columns: 'date|amount|category|description|score',
    rows: rows
      .map(
        ({ item, score }) =>
          `${item.date}|${round(item.amount)}|${categoryLabel(item.cat) || item.cat}|${visibleDescription(item.desc, true)}|${round(score, 2)}`
      )
      .join('\n'),
  };
};

export const monthGap = (a: string, b: string) => {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return Math.abs(ay * 12 + am - (by * 12 + bm));
};

export type RecurringBucket = {
  key: string;
  label: string;
  cat: string;
  amounts: number[];
  months: Set<string>;
  lastDate: string;
  items: AiItem[];
};

/** Expenses of the last `lookback` months grouped by description, or by tags. */
export const recurringBuckets = (
  ctx: ExpenseToolContext,
  lookback: number
): RecurringBucket[] => {
  const today = localToday().slice(0, 7);
  const [ty, tm] = today.split('-').map(Number);
  const earliestDate = new Date(ty, tm - 1 - lookback, 1);
  const earliest = `${earliestDate.getFullYear()}-${String(earliestDate.getMonth() + 1).padStart(2, '0')}`;

  const buckets = new Map<string, RecurringBucket>();
  for (const item of ctx.items) {
    if (item.kind !== 'expense' || item.month < earliest) continue;
    if (!ctx.shareDescriptions && !extractHashtags(item.desc).length) continue;

    const bare = bareDescription(item.search);
    const tags = extractHashtags(item.desc).map((t) => normalizeText(t)).sort();
    const key = bare.length >= 3 ? `d:${bare}` : tags.length ? `t:${item.cat}:${tags.join(',')}` : '';
    if (!key) continue;

    const bucket =
      buckets.get(key) ||
      ({
        key,
        label: ctx.shareDescriptions
          ? item.desc.replace(/\s*#\S+/g, '').trim() || bare
          : tags.map((t) => `#${t}`).join(' ') || bare,
        cat: item.cat,
        amounts: [],
        months: new Set<string>(),
        lastDate: item.date,
        items: [],
      } as RecurringBucket);

    bucket.items.push(item);
    bucket.amounts.push(item.amount);
    bucket.months.add(item.month);
    if (item.date > bucket.lastDate) bucket.lastDate = item.date;
    if (!bucket.cat && item.cat) bucket.cat = item.cat;
    buckets.set(key, bucket);
  }
  return [...buckets.values()];
};

const detectRecurring = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const explicitMin = args.minMonths != null;
  const minMonths = clampLimit(args.minMonths, 3, 12);
  const lookback = clampLimit(args.months, 24, 60);
  const limit = clampLimit(args.limit, 15, 40);

  const candidates = recurringBuckets(ctx, lookback)
    .filter((b) => b.months.size >= (explicitMin ? minMonths : 2))
    .map((b) => {
      const amounts = [...b.amounts].sort((a, c) => a - c);
      const median = amounts[Math.floor(amounts.length / 2)] || 0;
      const within = amounts.filter(
        (a) => median === 0 || Math.abs(a - median) / Math.max(Math.abs(median), 1) <= 0.2
      ).length;
      const stableAmount = within / amounts.length >= 0.7;
      const months = [...b.months].sort();
      const gaps: number[] = [];
      for (let i = 1; i < months.length; i++) gaps.push(monthGap(months[i - 1], months[i]));
      const avgGap = gaps.length ? gaps.reduce((s, g) => s + g, 0) / gaps.length : 0;
      const cadence =
        avgGap > 0 && avgGap <= 1.4
          ? 'monthly'
          : avgGap <= 3.5
            ? 'quarterly'
            : avgGap >= 5 && avgGap <= 7
              ? 'half-yearly'
              : avgGap >= 10.5 && avgGap <= 13.5
                ? 'yearly'
                : 'irregular';
      return {
        description: b.label.replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 80),
        categoryId: b.cat,
        category: categoryLabel(b.cat) || b.cat,
        count: b.amounts.length,
        months: b.months.size,
        avgAmount: round(b.amounts.reduce((s, a) => s + a, 0) / b.amounts.length),
        medianAmount: round(median),
        stableAmount,
        cadence,
        lastDate: b.lastDate,
        score:
          b.months.size *
          (stableAmount ? 1.4 : 1) *
          (cadence === 'monthly' ? 1.3 : cadence === 'yearly' || cadence === 'half-yearly' ? 1.2 : 1),
      };
    })
    .filter((c) => {
      const longCadence = c.cadence === 'half-yearly' || c.cadence === 'yearly';
      if (c.months < minMonths && !(longCadence && !explicitMin && c.stableAmount)) return false;
      return c.stableAmount || c.cadence === 'monthly';
    })
    .sort((a, b) => b.score - a.score || b.avgAmount - a.avgAmount)
    .slice(0, limit)
    .map(({ score: _score, ...rest }) => rest);

  return {
    lookbackMonths: lookback,
    minMonths,
    matched: candidates.length,
    columns:
      'description|category|count|months|avgAmount|medianAmount|stableAmount|cadence|lastDate',
    rows: candidates
      .map(
        (c) =>
          `${c.description}|${c.category}|${c.count}|${c.months}|${c.avgAmount}|${c.medianAmount}|${c.stableAmount}|${c.cadence}|${c.lastDate}`
      )
      .join('\n'),
    note: 'Candidates with similar amounts across multiple months — likely subscriptions or repeating bills (monthly, quarterly, half-yearly or yearly).',
  };
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_ONLY = /^\d{4}-\d{2}$/;
const DAY_MS = 86_400_000;

/** Whole days since 1970-01-01 for a YYYY-MM-DD string (UTC, so no timezone drift). */
const dayNumber = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
};

const dateOfDayNumber = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** `YYYY-MM` becomes the first or last day of that month; `YYYY-MM-DD` is kept. */
export const boundOf = (value: unknown, end: boolean): string | null => {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (DATE_ONLY.test(v)) return v;
  if (MONTH_ONLY.test(v)) {
    if (!end) return `${v}-01`;
    const [y, m] = v.split('-').map(Number);
    // Day 0 of the next month index is the last day of month m.
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  }
  return null;
};

/**
 * Longest stretches with no transaction. Runs on every item (full history by
 * default), so the answer is exact rather than estimated from monthly totals.
 */
const findSpendingGaps = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const kind = args.kind === 'expense' || args.kind === 'income' ? args.kind : 'any';
  const fromBound = boundOf(args.from, false);
  const toBound = boundOf(args.to, true);
  const today = localToday();
  const endDate = !toBound || toBound > today ? today : toBound;
  const n = Math.floor(Number(args.limit));
  const limit = Number.isFinite(n) && n > 0 ? Math.min(n, 20) : 5;
  const cats =
    Array.isArray(args.categories) && args.categories.length
      ? new Set(args.categories.map(String))
      : null;

  const days = new Set<number>();
  for (const item of ctx.items) {
    if (!DATE_ONLY.test(item.date)) continue;
    if (kind !== 'any' && item.kind !== kind) continue;
    if (cats && !cats.has(item.cat)) continue;
    if (fromBound && item.date < fromBound) continue;
    if (toBound && item.date > toBound) continue;
    days.add(dayNumber(item.date));
  }
  const sorted = [...days].sort((a, b) => a - b);
  if (!sorted.length) {
    return { transactionDays: 0, note: 'No transactions in this period.' };
  }

  type Gap = { start: string; end: string | null; days: number; ongoing: boolean };
  const gaps: Gap[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const empty = sorted[i] - sorted[i - 1] - 1;
    if (empty > 0) {
      gaps.push({
        start: dateOfDayNumber(sorted[i - 1]),
        end: dateOfDayNumber(sorted[i]),
        days: empty,
        ongoing: false,
      });
    }
  }

  const last = sorted[sorted.length - 1];
  const currentEmptyDays = Math.max(0, dayNumber(endDate) - last - 1);
  if (currentEmptyDays > 0) {
    gaps.push({
      start: dateOfDayNumber(last),
      end: null,
      days: currentEmptyDays,
      ongoing: true,
    });
  }

  const ranked = gaps.sort((a, b) => b.days - a.days).slice(0, limit);
  const longest = ranked[0];
  return {
    kind,
    categories: cats ? [...cats] : null,
    windowStart: dateOfDayNumber(sorted[0]),
    windowEnd: endDate,
    transactionDays: sorted.length,
    longestEmptyDays: longest?.days ?? 0,
    longestFrom: longest?.start ?? null,
    longestTo: longest?.end ?? null,
    currentEmptyDays,
    lastTransactionDate: dateOfDayNumber(last),
    columns: 'lastTransactionBefore|firstTransactionAfter|emptyDays|ongoing',
    rows: ranked
      .map((g) => `${g.start}|${g.end ?? ''}|${g.days}|${g.ongoing ? 'yes' : 'no'}`)
      .join('\n'),
    note: 'emptyDays counts the full days with no matching transaction between two transaction days. Days before the first transaction in the window are not counted. With categories set, only the user\'s own rows in those categories count (for household shared gaps use find_family_spending_gaps).',
  };
};

const daysInMonthUtc = (yearMonth: string): number => {
  const [y, m] = yearMonth.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const shiftMonthYm = (month: string, delta: number): string => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/**
 * Rank calendar months by how many days had no matching transaction.
 * Window starts at the first month with data (or `from`), so empty history
 * before the first transaction does not inflate early months.
 */
const rankEmptyDaysByMonth = (
  ctx: ExpenseToolContext,
  args: Args
): ToolResult => {
  const kind =
    args.kind === 'income' || args.kind === 'any' ? args.kind : 'expense';
  const fromBound = boundOf(args.from, false);
  const toBound = boundOf(args.to, true);
  const today = localToday();
  const endDate = !toBound || toBound > today ? today : toBound;
  const cats =
    Array.isArray(args.categories) && args.categories.length
      ? new Set(args.categories.map(String))
      : null;
  const n = Math.floor(Number(args.limit));
  const limit = Number.isFinite(n) && n > 0 ? Math.min(n, 36) : 12;

  const daysByMonth = new Map<string, Set<string>>();
  let firstDate = '';
  for (const item of ctx.items) {
    if (!DATE_ONLY.test(item.date)) continue;
    if (kind !== 'any' && item.kind !== kind) continue;
    if (cats && !cats.has(item.cat)) continue;
    if (fromBound && item.date < fromBound) continue;
    if (item.date > endDate) continue;
    const month = item.date.slice(0, 7);
    let set = daysByMonth.get(month);
    if (!set) {
      set = new Set();
      daysByMonth.set(month, set);
    }
    set.add(item.date);
    if (!firstDate || item.date < firstDate) firstDate = item.date;
  }

  if (!firstDate) {
    return {
      kind,
      categories: cats ? [...cats] : null,
      monthCount: 0,
      note: 'No matching transactions in this period.',
    };
  }

  const startMonth = fromBound
    ? fromBound.slice(0, 7)
    : firstDate.slice(0, 7);
  const endMonth = endDate.slice(0, 7);
  const todayDay = Number(today.slice(8, 10));

  type MonthRow = {
    month: string;
    daysInMonth: number;
    daysCounted: number;
    daysWithTx: number;
    emptyDays: number;
  };
  const rows: MonthRow[] = [];
  for (
    let month = startMonth;
    month <= endMonth && rows.length < 120;
    month = shiftMonthYm(month, 1)
  ) {
    const dim = daysInMonthUtc(month);
    const daysCounted =
      month === today.slice(0, 7) ? Math.min(dim, todayDay) : dim;
    const daysWithTx = daysByMonth.get(month)?.size || 0;
    const emptyDays = Math.max(0, daysCounted - daysWithTx);
    rows.push({
      month,
      daysInMonth: dim,
      daysCounted,
      daysWithTx,
      emptyDays,
    });
  }

  const ranked = [...rows].sort((a, b) => {
    if (b.emptyDays !== a.emptyDays) return b.emptyDays - a.emptyDays;
    return a.month < b.month ? 1 : a.month > b.month ? -1 : 0;
  });
  const top = ranked.slice(0, limit);
  const winner = top[0];

  return {
    kind,
    categories: cats ? [...cats] : null,
    windowStart: startMonth,
    windowEnd: endMonth,
    monthCount: rows.length,
    mostEmptyMonth: winner?.month ?? null,
    mostEmptyDays: winner?.emptyDays ?? 0,
    mostEmptyDaysWithTx: winner?.daysWithTx ?? 0,
    columns: 'month|emptyDays|daysWithTx|daysCounted|daysInMonth',
    rows: top
      .map(
        (r) =>
          `${r.month}|${r.emptyDays}|${r.daysWithTx}|${r.daysCounted}|${r.daysInMonth}`
      )
      .join('\n'),
    note: 'emptyDays = daysCounted − distinct days with a matching transaction. For the current month, daysCounted stops at today so future days are not counted as empty. Window starts at the first month with data unless from is set.',
  };
};

/** Inclusive date range from `from`/`to`; an omitted bound uses the default. */
export const rangeOf = (
  args: Args,
  defaultFrom: string,
  defaultTo: string
): { from: string; to: string } | { error: string } => {
  const from = args.from ? boundOf(args.from, false) : defaultFrom;
  const to = args.to ? boundOf(args.to, true) : defaultTo;
  if (!from || !to) return { error: 'from and to must be YYYY-MM-DD or YYYY-MM' };
  if (from > to) return { error: 'from must be <= to' };
  return { from, to };
};

const recordedAt = (ms?: number): string | null => {
  if (!ms) return null;
  const local = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16).replace('T', ' ');
};

const MAX_CANDIDATES = 10;

/** One of the user's own rows, by id or by date / amount / text. */
const getTransactionDetails = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const id = String(args.id || '').trim();
  const text = normalizeText(String(args.text || ''));
  const amount = typeof args.amount === 'number' ? args.amount : null;
  const date = args.date ? String(args.date).trim() : '';
  if (date && !DATE_ONLY.test(date)) return { error: 'date must be YYYY-MM-DD' };
  if (!id && !text && amount === null && !date) {
    return { error: 'Give an id, or at least one of date, amount and text.' };
  }

  const matches = ctx.items.filter((item) =>
    id
      ? item.id === id
      : (!date || item.date === date) &&
        (amount === null || Math.abs(item.amount - amount) < 0.005) &&
        (!text || item.search.includes(text))
  );
  if (!matches.length) return { matched: 0, note: 'No own transaction matches.' };

  const categoryOf = (item: AiItem) =>
    item.kind === 'income' ? 'income' : categoryLabel(item.cat) || 'Uncategorized';
  if (matches.length > 1) {
    return {
      matched: matches.length,
      truncated: matches.length > MAX_CANDIDATES,
      columns: 'date|amount|category|description|id',
      candidates: matches
        .slice(0, MAX_CANDIDATES)
        .map(
          (item) =>
            `${item.date}|${round(item.amount)}|${categoryOf(item)}|${visibleDescription(item.desc, ctx.shareDescriptions)}|${item.id ?? ''}`
        )
        .join('\n'),
      note: 'Several rows match. Ask which one, or call again with its id.',
    };
  }

  const item = matches[0];
  return {
    matched: 1,
    id: item.id ?? null,
    kind: item.kind,
    amount: round(item.amount),
    isRefund: item.kind === 'expense' && item.amount < 0,
    date: item.date,
    categoryId: item.cat || null,
    category: categoryOf(item),
    description: visibleDescription(item.desc, ctx.shareDescriptions),
    hashtags: extractHashtags(item.desc).map((tag) => `#${tag}`),
    recordedAt: recordedAt(item.createdAt),
    enteredBy: 'You',
    note: "recordedAt is when the row was added. Only the user's own rows are readable, so they are always entered by the user. Earlier values of an edited row are not kept.",
  };
};

/** Income, expenses and net per day, with the running net of the period. */
const getDailySummary = (ctx: ExpenseToolContext, args: Args): ToolResult => {
  const today = localToday();
  const defaultTo =
    typeof args.from === 'string' && args.from.slice(0, 7) > today.slice(0, 7)
      ? boundOf(args.from.slice(0, 7), true) || today
      : today;
  const range = rangeOf(args, `${String(args.to || today).slice(0, 7)}-01`, defaultTo);
  if ('error' in range) return range;

  const days = new Map<string, { income: number; spent: number; count: number }>();
  for (const item of ctx.items) {
    if (item.date < range.from || item.date > range.to) continue;
    const day = days.get(item.date) || { income: 0, spent: 0, count: 0 };
    if (item.kind === 'income') day.income += item.amount;
    else day.spent += item.amount;
    day.count += 1;
    days.set(item.date, day);
  }

  let income = 0;
  let spent = 0;
  const rows = [...days.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, day]) => {
      income += day.income;
      spent += day.spent;
      return `${date}|${round(day.income)}|${round(day.spent)}|${round(day.income - day.spent)}|${round(income - spent)}|${day.count}`;
    });
  const limit = clampLimit(args.limit, 62, AI_LIMITS.toolRowsMax);
  const busiest = [...days.entries()].sort((a, b) => b[1].spent - a[1].spent)[0];

  return {
    ...range,
    income: round(income),
    spent: round(spent),
    net: round(income - spent),
    daysWithTransactions: rows.length,
    highestSpendDay:
      busiest && busiest[1].spent > 0 ? `${busiest[0]}|${round(busiest[1].spent)}` : null,
    truncated: rows.length > limit,
    columns: 'date|income|spent|net|cumulativeNet|count',
    rows: rows.slice(-limit).join('\n'),
    note: 'Days with no transaction are left out. cumulativeNet starts at 0 on the first day of the period; it is not an account balance. When truncated, the latest days are shown and the totals still cover the whole period.',
  };
};

export const expenseToolDeclarations: GeminiFunctionDeclaration[] = [
  {
    name: 'get_transaction_details',
    description:
      "Everything known about one of the user's own transactions: amount, date, category, description, hashtags, when it was recorded and who entered it. Find it by id (from query_transactions with includeIds), or by date, amount and text. Several matches return a candidate list with ids.",
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Row id. Other filters are ignored when set.' },
        date: { type: 'string', description: 'YYYY-MM-DD.' },
        amount: { type: 'number', description: 'Exact amount.' },
        text: { type: 'string', description: 'Part of the description.' },
      },
    },
  },
  {
    name: 'get_daily_summary',
    description:
      'Income, expenses, net and running net for each day of a period (default: current month so far). Use for day-by-day cash flow. For spending only, aggregate groupBy=day is enough.',
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Start YYYY-MM-DD or YYYY-MM.' },
        to: { type: 'string', description: 'End YYYY-MM-DD or YYYY-MM. Default today.' },
        limit: { type: 'integer', description: 'Max days listed, default 62.' },
      },
    },
  },
  {
    name: 'suggest_category',
    description:
      'Suggest the best expense category for a product or purchase description, using the user\'s history when possible. Prefer this for "where should I put X" / categorization questions. Returns category, confidence, alternative, suggested tags and a prefill payload.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Product or purchase description, e.g. "covor" or "detergent de rufe".',
        },
        limit: { type: 'integer', description: 'Max similar past expenses to include, default 5.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'prepare_transaction',
    description:
      'Prepare an expense or income for the Add Transaction / Add Income form from what the user said ("add 150 for lunch yesterday" or "add 15000 salary today"). Pass kind (expense or income), amount, date (YYYY-MM-DD, resolve "today"/"yesterday" from TODAY in DATA SUMMARY), description, optional tags and optionally a category id or name (for expenses; suggested from history when omitted). This never saves anything: it shows an add button the user must tap and confirm. Use it only when the user asks to add or record an expense or income.',
    parameters: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['expense', 'income'],
          description: 'Default expense. Use income for salary/bonus/income.',
        },
        amount: { type: 'number', description: 'Amount in the user currency, positive.' },
        date: { type: 'string', description: 'YYYY-MM-DD. Omit to use today.' },
        description: { type: 'string', description: 'Short description, e.g. "lunch" or "salary".' },
        category: {
          type: 'string',
          description: 'Optional expense category id from CATEGORIES or its name. Ignored for income.',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional hashtags (with or without #) to attach to the description.',
        },
      },
    },
  },
  {
    name: 'list_category_tags',
    description:
      'Active hashtag/tag suggestions per expense category (or one category, or income tags). Use when suggesting tags to attach, or when the user asks which tags exist for a category or for income.',
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Optional category id/name from CATEGORIES, or "income" for income tags. Omit for all.',
        },
        includeIncome: {
          type: 'boolean',
          description: 'Include income tags alongside expense categories when category is omitted. Default false.',
        },
      },
    },
  },
  {
    name: 'find_similar_expenses',
    description:
      'Find past expenses similar to a description (fuzzy match). Use for "have I bought something like this" or to ground a category suggestion in concrete rows.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Description to match, e.g. "covor" or "kaufland".' },
        categories: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional category ids to restrict the search.',
        },
        minScore: { type: 'number', description: 'Minimum similarity 0–1, default 0.35.' },
        limit: { type: 'integer', description: 'Max rows, default 10.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'detect_recurring',
    description:
      'Detect likely recurring expenses / subscriptions: same description or tags repeating across months with a stable amount. Prefer this over guessing from aggregate.',
    parameters: {
      type: 'object',
      properties: {
        months: { type: 'integer', description: 'Lookback window in months, default 18.' },
        minMonths: {
          type: 'integer',
          description: 'Minimum distinct months required, default 3.',
        },
        limit: { type: 'integer', description: 'Max candidates, default 15.' },
      },
    },
  },
  {
    name: 'find_spending_gaps',
    description:
      'Longest stretches with no transactions over the whole history (or a period): the longest gap in days with the transaction days on each side, the current gap since the last transaction, and the top gaps. Use for "longest period without any transaction", "how many days in a row without spending", "when did I have nothing recorded". Optional categories (ids) restrict to those categories on the user\'s own rows — for household shared-category gaps prefer find_family_spending_gaps when available. Exact, computed from every row; do not estimate from monthly totals. Aggregates only.',
    parameters: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['any', 'expense', 'income'],
          description: 'Which rows count as a transaction. Default any.',
        },
        categories: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Optional category ids. Use shared category ids from FAMILY BUDGET for gaps on common categories in the user\'s own transactions.',
        },
        from: { type: 'string', description: 'Start YYYY-MM or YYYY-MM-DD. Default: whole history.' },
        to: { type: 'string', description: 'End YYYY-MM or YYYY-MM-DD. Default: today.' },
        limit: { type: 'integer', description: 'Top gaps to list, default 5, max 20.' },
      },
    },
  },
  {
    name: 'rank_empty_days_by_month',
    description:
      'Rank months by how many calendar days had no matching transaction (default: expenses). Returns the month with the most empty days, plus a ranking. Use for "which month had the most days without expenses", "luna cu cele mai multe zile fără cheltuieli". Exact from every row; do not guess from monthly totals. Optional categories filter. Window starts at the first month with data unless from is set; the current month only counts days up to today.',
    parameters: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['expense', 'income', 'any'],
          description: 'Which rows count. Default expense.',
        },
        categories: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional category ids to restrict which transactions count.',
        },
        from: {
          type: 'string',
          description: 'Start YYYY-MM or YYYY-MM-DD. Default: first month with data.',
        },
        to: {
          type: 'string',
          description: 'End YYYY-MM or YYYY-MM-DD. Default: today.',
        },
        limit: {
          type: 'integer',
          description: 'Top months to list, default 12, max 36.',
        },
      },
    },
  },
];

export const expenseToolExecutors: Record<
  string,
  (ctx: ExpenseToolContext, args: Args) => ToolResult
> = {
  get_transaction_details: getTransactionDetails,
  get_daily_summary: getDailySummary,
  suggest_category: suggestCategory,
  prepare_transaction: prepareTransaction,
  list_category_tags: listCategoryTags,
  find_similar_expenses: findSimilarExpenses,
  detect_recurring: detectRecurring,
  find_spending_gaps: findSpendingGaps,
  rank_empty_days_by_month: rankEmptyDaysByMonth,
};

export const EXPENSE_TOOL_LABELS: Record<string, string> = {
  get_transaction_details: 'Opening the transaction',
  get_daily_summary: 'Summarizing the days',
  suggest_category: 'Suggesting a category',
  prepare_transaction: 'Preparing the expense',
  list_category_tags: 'Listing category tags',
  find_similar_expenses: 'Finding similar expenses',
  detect_recurring: 'Detecting recurring expenses',
  find_spending_gaps: 'Finding the longest gap without transactions',
  rank_empty_days_by_month: 'Ranking months by empty days',
};

/** Compact one-line notes for follow-up context. */
const FIGURE_SKIP = new Set(['columns', 'error', 'truncated', 'rows']);
const MAX_FIGURES = 8;
const MAX_FIGURES_CHARS = 240;

/** Top-level scalar fields of a tool result ("total=1200 matched=12"), so follow-ups can reuse them. */
const keyFigures = (result: ToolResult): string => {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(result)) {
    if (parts.length >= MAX_FIGURES) break;
    if (FIGURE_SKIP.has(key) || /Columns$/.test(key)) continue;
    if (typeof value === 'number' && Number.isFinite(value)) {
      parts.push(`${key}=${Math.round(value * 100) / 100}`);
    } else if (
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 40 &&
      !value.includes('\n')
    ) {
      parts.push(`${key}=${value}`);
    }
  }
  const text = parts.join(' ');
  return text.length > MAX_FIGURES_CHARS
    ? `${text.slice(0, MAX_FIGURES_CHARS - 1)}…`
    : text;
};

export const summarizeToolResult = (
  name: string,
  args: Args | undefined,
  result: ToolResult
): string => {
  const base = describeToolCall(name, args, result);
  if (result.error) return base;
  const figures = keyFigures(result);
  return figures ? `${base} | ${figures}` : base;
};

const describeToolCall = (
  name: string,
  args: Args | undefined,
  result: ToolResult
): string => {
  if (result.error) return `${name} -> error: ${String(result.error).slice(0, 80)}`;
  switch (name) {
    case 'suggest_category':
      return `suggest_category(${JSON.stringify(args?.query || '')}) -> ${result.category} (${result.categoryId}) ${result.confidence}`;
    case 'prepare_transaction':
      return `prepare_transaction(${JSON.stringify(args?.description || '')}) -> ${result.category ?? '?'} amount=${result.amount ?? '?'}`;
    case 'list_category_tags':
      return `list_category_tags(${args?.category || 'all'}) -> ${result.groupCount ?? 0} groups`;
    case 'find_similar_expenses':
      return `find_similar_expenses(${JSON.stringify(args?.query || '')}) -> ${result.matched ?? 0} rows`;
    case 'detect_recurring':
      return `detect_recurring -> ${result.matched ?? 0} candidates`;
    case 'find_spending_gaps':
      return `find_spending_gaps(${args?.kind || 'any'}) -> longest ${result.longestEmptyDays ?? 0} empty days`;
    case 'rank_empty_days_by_month':
      return `rank_empty_days_by_month(${args?.kind || 'expense'}) -> ${result.mostEmptyMonth ?? '?'} (${result.mostEmptyDays ?? 0} empty days)`;
    case 'aggregate':
      return `aggregate(${args?.groupBy || '?'}) -> ${result.groupCount ?? '?'} groups, total=${result.total ?? '?'}`;
    case 'query_transactions':
      return `query_transactions -> ${result.shown ?? '?'}/${result.matched ?? '?'} rows`;
    case 'get_month_summary':
      return `get_month_summary(${args?.month || ''}) -> spent=${result.spent ?? '?'}`;
    case 'compare_periods':
      return `compare_periods -> Δ=${result.change ?? '?'}`;
    case 'get_budget_status':
      return `get_budget_status(${args?.month || 'current'})`;
    case 'compare_budget_vs_spend':
      return `compare_budget_vs_spend(${args?.month || 'current'})`;
    case 'detect_spend_spikes':
      return `detect_spend_spikes(${args?.month || 'current'})`;
    case 'get_savings_rate_trend':
      return `get_savings_rate_trend`;
    case 'get_emergency_fund':
      return `get_emergency_fund -> balance=${result.balance ?? '?'}`;
    case 'query_fund_movements':
      return `query_fund_movements -> ${result.shown ?? '?'}/${result.matched ?? '?'} rows`;
    case 'get_upcoming_obligations':
      return `get_upcoming_obligations(${args?.days || 30}d) -> ${result.count ?? 0} items, total=${result.totalDue ?? '?'}`;
    case 'get_year_summary':
      return `get_year_summary(${args?.year || ''}) -> spent=${result.spent ?? '?'} income=${result.income ?? '?'}`;
    case 'get_financial_health':
      return `get_financial_health -> analyzed ${result.completedMonthsAnalyzed ?? '?'} months`;
    case 'get_tag_statistics':
      return `get_tag_statistics(${args?.tag || 'all'}) -> ${args?.tag ? `total=${result.total ?? '?'}` : `${result.tagCount ?? 0} tags`}`;
    case 'get_spending_patterns':
      return `get_spending_patterns(${args?.kind || 'expense'}) -> ${result.matched ?? 0} rows`;
    case 'plan_savings_goal':
      return `plan_savings_goal(target=${args?.targetAmount ?? '?'}) -> remaining=${result.remaining ?? '?'}`;
    case 'simulate_debt_payoff_plan':
      return `simulate_debt_payoff_plan(extra=${args?.monthlyExtraBudget ?? '?'}) -> ${result.activeLoans ?? '?'} loans`;
    default:
      if (name.startsWith('simulate_') || name.startsWith('get_') || name.startsWith('solve_') || name.startsWith('allocate_') || name.startsWith('compare_') || name.startsWith('list_') || name.startsWith('query_')) {
        const loan = args?.loan ? ` loan=${args.loan}` : '';
        const given = Object.entries(args || {})
          .filter(([key, value]) => key !== 'loan' && value != null && typeof value !== 'object')
          .slice(0, 5)
          .map(([key, value]) => `${key}=${String(value).slice(0, 24)}`)
          .join(' ');
        return `${name}${loan}${given ? ` (${given})` : ''}`;
      }
      return name;
  }
};
