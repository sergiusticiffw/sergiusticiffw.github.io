import React, {
  useMemo,
  memo,
  useCallback,
  useState,
  useRef,
  useEffect,
} from 'react';
import { useLocalization } from '@shared/context/localization';
import { useExpenseData } from '@stores/expenseStore';
import { FiCalendar, FiFilter, FiSearch, FiTag, FiX } from 'react-icons/fi';
import { hasTag, parseMonthString } from '@shared/utils/utils';
import { sanitizeText } from '@shared/utils/sanitization';
import { INCOME_TAG_KEY, activeTags } from '../../../../tags/catalog';
import { useTagCatalog } from '../../../../tags/store';
import VaulDrawer from '@shared/components/VaulDrawer';
import { localizeMonthKey } from '@shared/utils/monthLabel';
import SearchSuggestionList from '@shared/components/SearchSuggestionList';
import {
  buildSearchSuggestions,
  type SearchSuggestion,
} from '@shared/utils/searchSuggestions';
import { normalizeTag } from '@shared/hooks/useTags';

export type DateRangeValue = { start: string; end: string } | null;

interface IncomeFiltersProps {
  textFilter: string;
  selectedTag: string;
  dateRange: DateRangeValue;
  onTextFilterChange: (value: string) => void;
  onTagFilterChange: (value: string) => void;
  onDateRangeChange: (value: DateRangeValue) => void;
  onClearFilters: () => void;
  onFilterPanelOpenChange?: (open: boolean) => void;
  /** Months that still have matches (newest first preferred). */
  hitMonths?: string[];
  hitTotal?: number;
  onJumpToMonth?: (monthKey: string) => void;
}

const TAG_PREVIEW_COUNT = 12;
const MONTH_PREVIEW_COUNT = 6;

const toIsoDate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const presetLast7Days = (): DateRangeValue => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 6);
  return { start: toIsoDate(start), end: toIsoDate(end) };
};

const presetThisMonth = (): DateRangeValue => {
  const now = new Date();
  return {
    start: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`,
    end: toIsoDate(now),
  };
};

const presetLast3Months = (): DateRangeValue => {
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth() - 2, 1);
  return { start: toIsoDate(start), end: toIsoDate(end) };
};

const IncomeFilters: React.FC<IncomeFiltersProps> = ({
  textFilter,
  selectedTag,
  dateRange,
  onTextFilterChange,
  onTagFilterChange,
  onDateRangeChange,
  onClearFilters,
  onFilterPanelOpenChange,
  hitMonths,
  hitTotal,
  onJumpToMonth,
}) => {
  const { t, language } = useLocalization();
  const { data } = useExpenseData();
  const catalog = useTagCatalog();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const [monthsExpanded, setMonthsExpanded] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const blurTimerRef = useRef<number | null>(null);

  const incomeTags = useMemo(
    () => activeTags(catalog, INCOME_TAG_KEY),
    [catalog]
  );

  const setOpen = useCallback(
    (open: boolean) => {
      setSheetOpen(open);
      onFilterPanelOpenChange?.(open);
      if (!open) setTagsExpanded(false);
    },
    [onFilterPanelOpenChange]
  );

  const suggestions = useMemo(
    () =>
      // incomeData is already income-only; still pass itemType for safety
      // (rows use type "incomes").
      buildSearchSuggestions(data.incomeData, textFilter, {
        itemType: 'income',
        limit: 6,
      }),
    [data.incomeData, textFilter]
  );

  const showSuggestions =
    searchFocused && !sheetOpen && suggestions.length > 0;

  useEffect(() => {
    setActiveSuggestion(-1);
  }, [textFilter]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current != null) window.clearTimeout(blurTimerRef.current);
    };
  }, []);

  const applySuggestion = useCallback(
    (suggestion: SearchSuggestion) => {
      if (suggestion.kind === 'tag') {
        onTagFilterChange(normalizeTag(suggestion.value || suggestion.label));
        onTextFilterChange('');
      } else {
        onTextFilterChange(suggestion.label);
      }
      setSearchFocused(false);
      setActiveSuggestion(-1);
    },
    [onTextFilterChange, onTagFilterChange]
  );

  useEffect(() => {
    setMonthsExpanded(false);
  }, [textFilter, selectedTag, dateRange]);

  const hasDateRange = !!(dateRange?.start && dateRange?.end);
  const sheetFilterCount = (selectedTag ? 1 : 0) + (hasDateRange ? 1 : 0);
  const hasActiveFilters = !!(textFilter || selectedTag || hasDateRange);

  const dateRangeLabel = useMemo(() => {
    if (!dateRange?.start || !dateRange?.end) return '';
    const fmt = (s: string) => {
      const d = new Date(s + 'T12:00:00');
      return d.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    };
    return `${fmt(dateRange.start)} – ${fmt(dateRange.end)}`;
  }, [dateRange]);

  const availableTags = useMemo(() => {
    if (
      !data.incomeData ||
      data.incomeData.length === 0 ||
      incomeTags.length === 0
    ) {
      return [];
    }

    const tagsCount: Record<string, number> = {};
    data.incomeData.forEach((item) => {
      incomeTags.forEach((tag) => {
        if (hasTag(item, tag)) {
          tagsCount[tag] = (tagsCount[tag] || 0) + 1;
        }
      });
    });

    return incomeTags
      .filter((tag) => tagsCount[tag] > 0)
      .sort((a, b) => (tagsCount[b] || 0) - (tagsCount[a] || 0));
  }, [data.incomeData, incomeTags]);

  const visibleTags = tagsExpanded
    ? availableTags
    : availableTags.slice(0, TAG_PREVIEW_COUNT);

  const selectedTagLabel = selectedTag
    ? t(`income.tags.${selectedTag}`) || selectedTag
    : '';

  const handleTagClick = useCallback(
    (tag: string) => {
      onTagFilterChange(tag === selectedTag ? '' : tag);
      setOpen(false);
    },
    [selectedTag, onTagFilterChange, setOpen]
  );

  const applyDatePreset = useCallback(
    (range: DateRangeValue) => {
      onDateRangeChange(range);
      setOpen(false);
    },
    [onDateRangeChange, setOpen]
  );

  const sortedHitMonths = useMemo(() => {
    if (!hitMonths?.length) return [];
    return [...hitMonths].sort((a, b) => {
      const da = parseMonthString(a);
      const db = parseMonthString(b);
      if (!da || !db) return 0;
      return db.getTime() - da.getTime();
    });
  }, [hitMonths]);

  const showHitSummary =
    hasActiveFilters && typeof hitTotal === 'number' && hitTotal >= 0;

  const chipActive =
    'rounded-xl py-2.5 px-4 text-sm font-medium cursor-pointer transition-all duration-200 border-0 bg-gradient-to-br from-[var(--color-app-accent)] to-[var(--color-app-accent-hover)] text-[var(--color-btn-on-accent)] shadow-[0_2px_8px_var(--color-app-accent-shadow)]';
  const chipInactive =
    'rounded-xl py-2.5 px-4 text-sm cursor-pointer transition-all duration-200 border border-white/[0.12] bg-white/[0.06] text-app-secondary hover:bg-white/[0.1] hover:text-app-primary';
  const pillChip =
    'inline-flex items-center gap-1.5 max-w-full text-xs font-medium py-1.5 px-2.5 rounded-xl whitespace-nowrap shrink-0 border-0 bg-gradient-to-br from-[var(--color-app-accent)] to-[var(--color-app-accent-hover)] text-[var(--color-btn-on-accent)]';
  const presetChip =
    'rounded-xl py-2 px-3 text-xs font-medium cursor-pointer border border-white/[0.12] bg-white/[0.06] text-app-secondary hover:bg-white/[0.1] hover:text-app-primary';

  return (
    <div
      className="relative w-full flex flex-col gap-2.5 mb-2 max-w-full"
      role="search"
    >
      <div className="flex items-center gap-2 w-full">
        <div className="relative flex-1 min-w-0">
          <div className="flex items-center w-full bg-white/[0.05] rounded-2xl px-3 gap-2 border border-white/[0.08] focus-within:bg-white/[0.08] focus-within:ring-2 focus-within:ring-white/20 focus-within:ring-inset focus-within:border-white/20 transition-all duration-200">
            <FiSearch
              className="pointer-events-none text-app-placeholder/70 text-lg shrink-0"
              aria-hidden
            />
            <input
              type="search"
              value={textFilter}
              onChange={(e) =>
                onTextFilterChange(sanitizeText(e.target.value))
              }
              onFocus={() => {
                if (blurTimerRef.current != null) {
                  window.clearTimeout(blurTimerRef.current);
                  blurTimerRef.current = null;
                }
                setSearchFocused(true);
              }}
              onBlur={() => {
                blurTimerRef.current = window.setTimeout(() => {
                  setSearchFocused(false);
                  setActiveSuggestion(-1);
                }, 150);
              }}
              onKeyDown={(e) => {
                if (!showSuggestions) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveSuggestion((i) =>
                    i < suggestions.length - 1 ? i + 1 : 0
                  );
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveSuggestion((i) =>
                    i <= 0 ? suggestions.length - 1 : i - 1
                  );
                } else if (e.key === 'Enter' && activeSuggestion >= 0) {
                  e.preventDefault();
                  applySuggestion(suggestions[activeSuggestion]);
                } else if (e.key === 'Escape') {
                  setSearchFocused(false);
                  setActiveSuggestion(-1);
                }
              }}
              placeholder={t('income.search')}
              className="flex-1 bg-transparent border-none py-3.5 text-app-primary text-[0.95rem] outline-none min-w-0 placeholder:text-app-placeholder focus:outline-none"
              aria-label={t('income.search')}
              aria-autocomplete="list"
              aria-expanded={showSuggestions}
              autoComplete="off"
              enterKeyHint="search"
            />
            {textFilter ? (
              <button
                type="button"
                onClick={() => onTextFilterChange('')}
                className="flex size-9 shrink-0 items-center justify-center rounded-xl text-app-muted hover:text-app-primary hover:bg-white/10"
                aria-label={t('common.clear')}
              >
                <FiX className="text-lg" aria-hidden />
              </button>
            ) : null}
          </div>
          {showSuggestions ? (
            <SearchSuggestionList
              suggestions={suggestions}
              activeIndex={activeSuggestion}
              onSelect={applySuggestion}
              onHoverIndex={setActiveSuggestion}
            />
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`relative flex size-12 shrink-0 items-center justify-center rounded-2xl border transition-colors ${
            sheetFilterCount > 0
              ? 'border-[var(--color-app-accent)]/50 bg-[var(--color-app-accent)]/20 text-[var(--color-app-accent)]'
              : 'border-white/[0.12] bg-white/[0.06] text-app-secondary hover:bg-white/[0.1] hover:text-app-primary'
          }`}
          aria-label={t('filters.openFilters')}
          aria-expanded={sheetOpen}
        >
          <FiFilter className="text-lg" aria-hidden />
          {sheetFilterCount > 0 ? (
            <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-[var(--color-app-accent)] text-[10px] font-bold text-[var(--color-btn-on-accent)]">
              {sheetFilterCount}
            </span>
          ) : null}
        </button>

        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onClearFilters}
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-transparent text-app-muted hover:text-app-primary hover:bg-app-surface-hover sm:w-auto sm:px-3 sm:gap-1.5"
            title={t('filters.clearAll')}
            aria-label={t('filters.clearAll')}
          >
            <FiX className="text-lg" aria-hidden />
            <span className="text-xs font-medium hidden sm:inline">
              {t('filters.clear')}
            </span>
          </button>
        ) : null}
      </div>

      {(selectedTag || hasDateRange) && (
        <div className="flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {selectedTag ? (
            <div className={pillChip}>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 min-w-0 bg-transparent border-0 p-0 text-inherit cursor-pointer"
                onClick={() => setOpen(true)}
                aria-label={selectedTagLabel}
              >
                <FiTag className="opacity-80 shrink-0" aria-hidden />
                <span className="truncate max-w-[120px]">{selectedTagLabel}</span>
              </button>
              <button
                type="button"
                className="shrink-0 opacity-80 bg-transparent border-0 p-0 text-inherit cursor-pointer"
                onClick={() => onTagFilterChange('')}
                aria-label={t('common.clear')}
              >
                <FiX />
              </button>
            </div>
          ) : null}
          {hasDateRange ? (
            <div className={pillChip}>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 min-w-0 bg-transparent border-0 p-0 text-inherit cursor-pointer"
                onClick={() => setOpen(true)}
                aria-label={dateRangeLabel}
              >
                <FiCalendar className="opacity-80 shrink-0" aria-hidden />
                <span className="truncate max-w-[140px]">{dateRangeLabel}</span>
              </button>
              <button
                type="button"
                className="shrink-0 opacity-80 bg-transparent border-0 p-0 text-inherit cursor-pointer"
                onClick={() => onDateRangeChange(null)}
                aria-label={t('common.clear')}
              >
                <FiX />
              </button>
            </div>
          ) : null}
        </div>
      )}

      {showHitSummary && (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-xs text-app-muted">
            {`${hitTotal} ${
              hitTotal === 1
                ? t('income.incomeRecord')
                : t('income.incomeRecords')
            } · ${sortedHitMonths.length} ${
              sortedHitMonths.length === 1
                ? t('filters.monthSingular')
                : t('filters.months')
            }`}
          </p>
          {sortedHitMonths.length > 1 && onJumpToMonth ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(monthsExpanded
                  ? sortedHitMonths
                  : sortedHitMonths.slice(0, MONTH_PREVIEW_COUNT)
                ).map((monthKey) => (
                  <button
                    key={monthKey}
                    type="button"
                    className={presetChip}
                    onClick={() => onJumpToMonth(monthKey)}
                  >
                    {localizeMonthKey(monthKey, language)}
                  </button>
                ))}
              </div>
              {sortedHitMonths.length > MONTH_PREVIEW_COUNT ? (
                <button
                  type="button"
                  className="self-start text-xs font-medium text-[var(--color-app-accent)]"
                  onClick={() => setMonthsExpanded((v) => !v)}
                >
                  {monthsExpanded
                    ? t('filters.showLessMonths')
                    : t('filters.showMoreMonths')}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      <VaulDrawer
        show={sheetOpen}
        onClose={() => setOpen(false)}
        title={t('filters.title')}
      >
        <div className="flex flex-col gap-6">
          {availableTags.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-app-muted [&_svg]:size-3.5 [&_svg]:text-[var(--color-app-accent)]">
                <FiTag aria-hidden />
                {t('filters.tags')}
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => handleTagClick('')}
                  className={!selectedTag ? chipActive : chipInactive}
                  aria-pressed={!selectedTag}
                >
                  {t('filters.all')}
                </button>
                {visibleTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleTagClick(tag)}
                    className={
                      selectedTag === tag ? chipActive : chipInactive
                    }
                    aria-pressed={selectedTag === tag}
                  >
                    {t(`income.tags.${tag}`) || tag}
                  </button>
                ))}
              </div>
              {availableTags.length > TAG_PREVIEW_COUNT ? (
                <button
                  type="button"
                  className="self-start text-xs font-medium text-[var(--color-app-accent)]"
                  onClick={() => setTagsExpanded((v) => !v)}
                >
                  {tagsExpanded
                    ? t('filters.showLessTags')
                    : t('filters.showMoreTags')}
                </button>
              ) : null}
            </section>
          )}

          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-app-muted [&_svg]:size-3.5 [&_svg]:text-[var(--color-app-accent)]">
              <FiCalendar aria-hidden />
              {t('filters.dateRange')}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={presetChip}
                onClick={() => applyDatePreset(presetLast7Days())}
              >
                {t('filters.presetLast7')}
              </button>
              <button
                type="button"
                className={presetChip}
                onClick={() => applyDatePreset(presetThisMonth())}
              >
                {t('filters.presetThisMonth')}
              </button>
              <button
                type="button"
                className={presetChip}
                onClick={() => applyDatePreset(presetLast3Months())}
              >
                {t('filters.presetLast3Months')}
              </button>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-app-secondary text-sm font-medium">
                  {t('filters.dateFrom')}
                </label>
                <input
                  type="date"
                  value={dateRange?.start ?? ''}
                  onChange={(e) => {
                    const start = e.target.value;
                    const end = dateRange?.end ?? '';
                    if (!start && !end) {
                      onDateRangeChange(null);
                      return;
                    }
                    const defaultEnd = start
                      ? start > new Date().toISOString().slice(0, 10)
                        ? start
                        : new Date().toISOString().slice(0, 10)
                      : '';
                    const next = { start, end: end || defaultEnd };
                    onDateRangeChange(next);
                    if (next.start && next.end) setOpen(false);
                  }}
                  className="min-h-11 w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3 py-2.5 text-app-primary text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-app-accent)]/40 focus:border-white/20"
                  aria-label={t('filters.dateFrom')}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-app-secondary text-sm font-medium">
                  {t('filters.dateTo')}
                </label>
                <input
                  type="date"
                  value={dateRange?.end ?? ''}
                  onChange={(e) => {
                    const end = e.target.value;
                    const start = dateRange?.start ?? '';
                    if (!start && !end) {
                      onDateRangeChange(null);
                      return;
                    }
                    const next = { start: start || end, end };
                    onDateRangeChange(next);
                    if (next.start && next.end) setOpen(false);
                  }}
                  min={dateRange?.start}
                  className="min-h-11 w-full rounded-xl border border-white/[0.12] bg-white/[0.06] px-3 py-2.5 text-app-primary text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-app-accent)]/40 focus:border-white/20"
                  aria-label={t('filters.dateTo')}
                />
              </div>
            </div>
          </section>
        </div>
      </VaulDrawer>
    </div>
  );
};

export default memo(IncomeFilters);
