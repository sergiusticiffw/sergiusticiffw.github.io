import { extractHashtags } from '@shared/utils/utils';
import {
  CATEGORY_SEARCH_LABELS,
  normalizeSearchText,
} from '@shared/utils/filterMatch';

export type SearchSuggestionKind = 'description' | 'tag' | 'category';

export type SearchSuggestion = {
  id: string;
  label: string;
  kind: SearchSuggestionKind;
  count: number;
  /** Tag name or category id — used when applying as a structured filter. */
  value?: string;
};

type SuggestableItem = {
  dsc?: string;
  cat?: string;
  type?: string;
};

const stripHashtags = (text: string) =>
  text
    .replace(/#[\w-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Ranked autocomplete candidates from local history:
 * frequent descriptions (without hashtags), tags, and category labels.
 */
export const buildSearchSuggestions = (
  items: SuggestableItem[] | null | undefined,
  query: string,
  options?: {
    categoryLabels?: Array<{ value: string; label: string }>;
    limit?: number;
    /** When set, only items of this type are indexed. */
    itemType?: 'transaction' | 'income';
  }
): SearchSuggestion[] => {
  const q = normalizeSearchText(query.trim());
  if (q.length < 2 || !items?.length) return [];

  const limit = options?.limit ?? 6;
  const itemType = options?.itemType;

  const descCounts = new Map<string, { label: string; count: number }>();
  const tagCounts = new Map<string, { label: string; count: number }>();

  for (const item of items) {
    if (itemType && item.type) {
      const matchesType =
        itemType === 'transaction'
          ? item.type === 'transaction'
          : item.type === 'income' || item.type === 'incomes';
      if (!matchesType) continue;
    }

    const dsc = (item.dsc || '').trim();
    if (!dsc) continue;

    const plain = stripHashtags(dsc);
    if (plain.length >= 2) {
      const key = normalizeSearchText(plain);
      const prev = descCounts.get(key);
      if (prev) prev.count += 1;
      else descCounts.set(key, { label: plain, count: 1 });
    }

    for (const tag of extractHashtags(dsc)) {
      const key = normalizeSearchText(tag);
      const prev = tagCounts.get(key);
      if (prev) prev.count += 1;
      else tagCounts.set(key, { label: tag, count: 1 });
    }
  }

  const ranked: SearchSuggestion[] = [];

  for (const [key, entry] of descCounts) {
    if (!key.includes(q)) continue;
    if (key === q) continue;
    ranked.push({
      id: `d:${key}`,
      label: entry.label,
      kind: 'description',
      count: entry.count,
    });
  }

  for (const [key, entry] of tagCounts) {
    if (!key.includes(q) && !`#${key}`.includes(q)) continue;
    ranked.push({
      id: `t:${key}`,
      label: entry.label,
      kind: 'tag',
      count: entry.count,
      value: entry.label,
    });
  }

  if (options?.categoryLabels?.length) {
    const seenCats = new Set<string>();
    for (const cat of options.categoryLabels) {
      if (!cat.value || seenCats.has(cat.value)) continue;
      seenCats.add(cat.value);
      const aliases = [
        cat.label,
        ...(CATEGORY_SEARCH_LABELS[cat.value] ?? []),
      ];
      const hit = aliases.some((a) => normalizeSearchText(a).includes(q));
      if (!hit) continue;
      if (normalizeSearchText(cat.label) === q) continue;
      ranked.push({
        id: `c:${cat.value}`,
        label: cat.label,
        kind: 'category',
        count: 1,
        value: cat.value,
      });
    }
  }

  ranked.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const aStarts = normalizeSearchText(a.label).startsWith(q) ? 0 : 1;
    const bStarts = normalizeSearchText(b.label).startsWith(q) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return a.label.localeCompare(b.label);
  });

  return ranked.slice(0, limit);
};
