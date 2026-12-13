import type { AiItem } from '../../../../ai/data';
import type {
  FamilyCategoryDailyTotal,
  FamilyCategoryMemberTotal,
  FamilyCategoryTotal,
  FamilyTagMemberTotal,
  FamilyTagTotal,
} from '../../../../data';

export type MemberCategorySpend = {
  userId: string;
  label: string;
  amount: number;
  isYou?: boolean;
};

/** Turn RPC month×category totals into AiItems (no partner row details). */
export const totalsToAiItems = (totals: FamilyCategoryTotal[]): AiItem[] =>
  totals
    .filter((row) => row.month?.length === 7 && row.total > 0)
    .map((row) => ({
      date: `${row.month}-01`,
      month: row.month,
      amount: row.total,
      kind: 'expense' as const,
      cat: row.category_id,
      desc: '',
      search: '',
    }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

/** Own expenses in shared categories (works offline / with encryption). */
export const sharedTotalsFromItems = (
  items: AiItem[],
  shared: Set<string>
): AiItem[] => {
  const map = new Map<string, number>();
  for (const item of items) {
    const cat = item.cat != null ? String(item.cat) : '';
    if (item.kind !== 'expense' || !cat || !shared.has(cat)) continue;
    if (item.month.length !== 7) continue;
    const key = `${item.month}\0${cat}`;
    map.set(key, (map.get(key) || 0) + item.amount);
  }
  return [...map.entries()]
    .map(([key, amount]) => {
      const [month, cat] = key.split('\0');
      return {
        date: `${month}-01`,
        month,
        amount,
        kind: 'expense' as const,
        cat,
        desc: '',
        search: '',
      };
    })
    .filter((row) => row.amount > 0)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
};

export type SharedCategorySpend = {
  id: string;
  label: string;
  amount: number;
  color?: string;
};

export type FamilyAggregateFilters = {
  category?: string;
  dateRange?: { start: string; end: string } | null;
};

/** Filter month×category aggregates by category and YYYY-MM overlap with dateRange. */
export const filterFamilyAggregateItems = (
  items: AiItem[],
  filters: FamilyAggregateFilters = {}
): AiItem[] => {
  const category = filters.category?.trim() || '';
  const range = filters.dateRange;
  const hasRange = !!(range?.start && range?.end);
  const startMonth = hasRange ? range!.start.slice(0, 7) : '';
  const endMonth = hasRange ? range!.end.slice(0, 7) : '';

  return items.filter((item) => {
    if (item.kind !== 'expense' || item.month.length !== 7) return false;
    if (category && String(item.cat || '') !== category) return false;
    if (hasRange && (item.month < startMonth || item.month > endMonth)) {
      return false;
    }
    return true;
  });
};

/** Hashtag token as stored on family aggregates (`travel-funds`). */
export const normalizeFamilyTag = (tag: string): string =>
  String(tag || '')
    .replace(/^#/, '')
    .trim()
    .toLowerCase();

export const itemHasFamilyTag = (item: AiItem, tag: string): boolean => {
  const normalized = normalizeFamilyTag(tag);
  if (!normalized) return false;
  const source = `${item.desc || ''} ${item.search || ''}`;
  const pattern = new RegExp(
    `#${normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
    'i'
  );
  return pattern.test(source);
};

export const tagTotalsToAiItems = (
  totals: FamilyTagTotal[],
  tag: string
): AiItem[] => {
  const normalized = normalizeFamilyTag(tag);
  if (!normalized) return [];
  return totalsToAiItems(
    totals
      .filter((row) => row.tag === normalized)
      .map((row) => ({
        category_id: row.category_id,
        month: row.month,
        total: row.total,
      }))
  );
};

export const memberTotalsForTag = (
  rows: FamilyTagMemberTotal[],
  tag: string
): FamilyCategoryMemberTotal[] => {
  const normalized = normalizeFamilyTag(tag);
  if (!normalized) return [];
  return rows
    .filter((row) => row.tag === normalized)
    .map((row) => ({
      category_id: row.category_id,
      month: row.month,
      user_id: row.user_id,
      total: row.total,
    }));
};

/**
 * Resolve items for family charts.
 * Free-text search needs personal row details → personalItems.
 * Tag filter uses household hashtag aggregates when RPC succeeded.
 */
export const resolveFamilyChartItems = (options: {
  familyItems: AiItem[];
  shared: Set<string>;
  personalItems: AiItem[];
  category?: string;
  textFilter?: string;
  selectedTag?: string;
  dateRange?: { start: string; end: string } | null;
  tagTotals?: FamilyTagTotal[];
  tagRpcOk?: boolean;
}): AiItem[] => {
  const {
    familyItems,
    shared,
    personalItems,
    category = '',
    textFilter = '',
    selectedTag = '',
    dateRange = null,
    tagTotals = [],
    tagRpcOk = false,
  } = options;

  if (textFilter.trim()) {
    return sharedTotalsFromItems(personalItems, shared);
  }

  if (selectedTag.trim()) {
    if (tagRpcOk) {
      return filterFamilyAggregateItems(tagTotalsToAiItems(tagTotals, selectedTag), {
        category,
        dateRange,
      });
    }
    return sharedTotalsFromItems(
      personalItems.filter((item) => itemHasFamilyTag(item, selectedTag)),
      shared
    );
  }

  return filterFamilyAggregateItems(familyItems, { category, dateRange });
};

export const resolveFamilyMemberTotals = (options: {
  memberTotals: FamilyCategoryMemberTotal[];
  tagMemberTotals?: FamilyTagMemberTotal[];
  selectedTag?: string;
  tagRpcOk?: boolean;
}): FamilyCategoryMemberTotal[] => {
  const {
    memberTotals,
    tagMemberTotals = [],
    selectedTag = '',
    tagRpcOk = false,
  } = options;
  if (!selectedTag.trim()) return memberTotals;
  if (!tagRpcOk) return [];
  return memberTotalsForTag(tagMemberTotals, selectedTag);
};

/** Collapse AiItems to category spend for one YYYY-MM month. */
export const categorySpendForMonth = (
  items: AiItem[],
  monthKey: string,
  labelFor: (id: string) => string,
  colorFor?: (id: string) => string | undefined
): SharedCategorySpend[] => {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (item.kind !== 'expense' || item.month !== monthKey) continue;
    const id = item.cat || '0';
    totals.set(id, (totals.get(id) || 0) + item.amount);
  }
  return [...totals.entries()]
    .map(([id, amount]) => ({
      id,
      label: labelFor(id),
      amount,
      color: colorFor?.(id),
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
};

/** Collapse AiItems to category spend across all months. */
export const categorySpendAllTime = (
  items: AiItem[],
  labelFor: (id: string) => string,
  colorFor?: (id: string) => string | undefined
): SharedCategorySpend[] => {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (item.kind !== 'expense') continue;
    const id = item.cat || '0';
    totals.set(id, (totals.get(id) || 0) + item.amount);
  }
  return [...totals.entries()]
    .map(([id, amount]) => ({
      id,
      label: labelFor(id),
      amount,
      color: colorFor?.(id),
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
};

const isMemberUid = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(id || '').trim()
  );

export const sameUserId = (a: string, b: string): boolean => {
  const x = String(a || '')
    .trim()
    .toLowerCase();
  const y = String(b || '')
    .trim()
    .toLowerCase();
  return !!x && !!y && x === y;
};

/** True when the row belongs to another household member (not me). */
export const isOtherMemberRow = (
  row: Pick<FamilyCategoryDailyTotal, 'user_id' | 'total'>,
  myUid: string
): boolean => {
  if (row.total <= 0) return false;
  if (!isMemberUid(row.user_id)) return false;
  if (!myUid || !isMemberUid(myUid)) return false;
  return !sameUserId(row.user_id, myUid);
};

/**
 * Other members' category spend for one YYYY-MM-DD (excludes current user).
 * Aggregates only — no transaction details.
 */
export const partnerCategorySpendForDay = (
  rows: FamilyCategoryDailyTotal[],
  dayKey: string,
  myUid: string,
  labelFor: (id: string) => string,
  colorFor?: (id: string) => string | undefined
): SharedCategorySpend[] => {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.day !== dayKey) continue;
    if (!isOtherMemberRow(row, myUid)) continue;
    const id = row.category_id || '0';
    totals.set(id, (totals.get(id) || 0) + row.total);
  }
  return [...totals.entries()]
    .map(([id, amount]) => ({
      id,
      label: labelFor(id),
      amount,
      color: colorFor?.(id),
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
};

/**
 * Daily rows that match the calendar filters: one category (empty = all) and an
 * inclusive YYYY-MM-DD date range (null = any).
 */
export const filterDailyRows = (
  rows: FamilyCategoryDailyTotal[],
  filters: {
    category?: string;
    dateRange?: { start: string; end: string } | null;
  }
): FamilyCategoryDailyTotal[] => {
  const category = filters.category || '';
  const range =
    filters.dateRange?.start && filters.dateRange?.end
      ? filters.dateRange
      : null;
  if (!category && !range) return rows;
  return rows.filter((row) => {
    if (category && (row.category_id || '0') !== category) return false;
    if (range && (row.day < range.start || row.day > range.end)) return false;
    return true;
  });
};

/** Days where another member has shared-category spend (excludes myUid). */
export const partnerDaysWithSpend = (
  rows: FamilyCategoryDailyTotal[],
  myUid: string
): Set<string> => {
  const days = new Set<string>();
  for (const row of rows) {
    if (!isOtherMemberRow(row, myUid)) continue;
    days.add(row.day);
  }
  return days;
};

export const partnerDayTotal = (
  rows: FamilyCategoryDailyTotal[],
  dayKey: string,
  myUid: string
): number => {
  let total = 0;
  for (const row of rows) {
    if (row.day !== dayKey) continue;
    if (!isOtherMemberRow(row, myUid)) continue;
    total += row.total;
  }
  return total;
};

/** Other member user_ids with spend on a given day. */
export const partnerUserIdsForDay = (
  rows: FamilyCategoryDailyTotal[],
  dayKey: string,
  myUid: string
): string[] => {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.day !== dayKey) continue;
    if (!isOtherMemberRow(row, myUid)) continue;
    ids.add(String(row.user_id).trim().toLowerCase());
  }
  return [...ids];
};

/** Collapse AiItems to category spend for one calendar year (YYYY). */
export const categorySpendForYear = (
  items: AiItem[],
  yearKey: string,
  labelFor: (id: string) => string,
  colorFor?: (id: string) => string | undefined
): SharedCategorySpend[] => {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (item.kind !== 'expense' || item.month.length !== 7) continue;
    if (item.month.slice(0, 4) !== yearKey) continue;
    const id = item.cat || '0';
    totals.set(id, (totals.get(id) || 0) + item.amount);
  }
  return [...totals.entries()]
    .map(([id, amount]) => ({
      id,
      label: labelFor(id),
      amount,
      color: colorFor?.(id),
    }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
};

/** Distinct YYYY-MM months with expense amount > 0 (optionally scoped to a year). */
export const countExpenseMonths = (
  items: AiItem[],
  yearKey?: string
): number => {
  const months = new Set<string>();
  for (const item of items) {
    if (item.kind !== 'expense' || item.month.length !== 7) continue;
    if (item.amount <= 0) continue;
    if (yearKey && item.month.slice(0, 4) !== yearKey) continue;
    months.add(item.month);
  }
  return months.size;
};

/** Monthly average from a period total and month count. */
export const monthlyAverage = (total: number, monthCount: number): number =>
  monthCount > 0 ? total / monthCount : 0;

/** Filter member aggregates by category + dateRange (YYYY-MM overlap). */
export const filterMemberTotals = (
  rows: FamilyCategoryMemberTotal[],
  filters: FamilyAggregateFilters & {
    monthKey?: string | null;
    yearKey?: string | null;
  } = {}
): FamilyCategoryMemberTotal[] => {
  const category = filters.category?.trim() || '';
  const range = filters.dateRange;
  const hasRange = !!(range?.start && range?.end);
  const startMonth = hasRange ? range!.start.slice(0, 7) : '';
  const endMonth = hasRange ? range!.end.slice(0, 7) : '';
  const monthKey = filters.monthKey || '';
  const yearKey = filters.yearKey || '';

  return rows.filter((row) => {
    if (row.month.length !== 7 || row.total <= 0) return false;
    if (category && row.category_id !== category) return false;
    if (monthKey && row.month !== monthKey) return false;
    if (yearKey && !row.month.startsWith(yearKey)) return false;
    if (hasRange && (row.month < startMonth || row.month > endMonth)) {
      return false;
    }
    return true;
  });
};

/** Per-member spend for one category (optionally one month, or summed all-time). */
export const memberSpendForCategory = (
  rows: FamilyCategoryMemberTotal[],
  categoryId: string,
  labelFor: (userId: string) => { label: string; isYou?: boolean },
  options: { monthKey?: string | null } = {}
): MemberCategorySpend[] => {
  const monthKey = options.monthKey || '';
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.category_id !== categoryId) continue;
    if (monthKey && row.month !== monthKey) continue;
    totals.set(row.user_id, (totals.get(row.user_id) || 0) + row.total);
  }
  return [...totals.entries()]
    .map(([userId, amount]) => {
      const meta = labelFor(userId);
      return {
        userId,
        label: meta.label,
        amount,
        isYou: meta.isYou,
      };
    })
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
};

/** Per-member spend across all (already scoped) category rows. */
export const memberSpendCombined = (
  rows: FamilyCategoryMemberTotal[],
  labelFor: (userId: string) => { label: string; isYou?: boolean }
): MemberCategorySpend[] => {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.total <= 0) continue;
    totals.set(row.user_id, (totals.get(row.user_id) || 0) + row.total);
  }
  return [...totals.entries()]
    .map(([userId, amount]) => {
      const meta = labelFor(userId);
      return {
        userId,
        label: meta.label,
        amount,
        isYou: meta.isYou,
      };
    })
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
};

/** Personal-only member breakdown when Charts search/tag filters are active. */
export const personalMemberSpendForCategory = (
  items: AiItem[],
  categoryId: string,
  myUid: string,
  myLabel: string
): MemberCategorySpend[] => {
  let amount = 0;
  for (const item of items) {
    if (item.kind !== 'expense') continue;
    if (String(item.cat || '') !== categoryId) continue;
    amount += item.amount;
  }
  if (amount <= 0 || !myUid) return [];
  return [{ userId: myUid, label: myLabel, amount, isYou: true }];
};
