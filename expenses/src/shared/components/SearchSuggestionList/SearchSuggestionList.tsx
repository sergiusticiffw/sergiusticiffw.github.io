import React from 'react';
import { FiHash, FiSearch, FiGrid } from 'react-icons/fi';
import type { SearchSuggestion } from '@shared/utils/searchSuggestions';
import { useLocalization } from '@shared/context/localization';

interface SearchSuggestionListProps {
  suggestions: SearchSuggestion[];
  activeIndex: number;
  onSelect: (suggestion: SearchSuggestion) => void;
  onHoverIndex: (index: number) => void;
}

const kindIcon = {
  description: FiSearch,
  tag: FiHash,
  category: FiGrid,
} as const;

const SearchSuggestionList: React.FC<SearchSuggestionListProps> = ({
  suggestions,
  activeIndex,
  onSelect,
  onHoverIndex,
}) => {
  const { t } = useLocalization();

  if (suggestions.length === 0) return null;

  return (
    <ul
      className="absolute left-0 right-0 top-[calc(100%+6px)] z-[1200] m-0 max-h-[min(280px,42vh)] list-none overflow-y-auto rounded-2xl border border-white/[0.12] bg-[var(--color-app-bg)] p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
      role="listbox"
      aria-label={t('filters.suggestions')}
    >
      {suggestions.map((suggestion, index) => {
        const Icon = kindIcon[suggestion.kind];
        const active = index === activeIndex;
        return (
          <li key={suggestion.id} role="option" aria-selected={active}>
            <button
              type="button"
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                active
                  ? 'bg-white/[0.12] text-app-primary'
                  : 'text-app-secondary hover:bg-white/[0.08] hover:text-app-primary'
              }`}
              onMouseDown={(e) => {
                // Keep input focus until we apply the value.
                e.preventDefault();
              }}
              onClick={() => onSelect(suggestion)}
              onMouseEnter={() => onHoverIndex(index)}
            >
              <Icon
                className="size-4 shrink-0 opacity-70"
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate font-medium">
                {suggestion.kind === 'tag' ? `#${suggestion.label}` : suggestion.label}
              </span>
              {suggestion.count > 1 ? (
                <span className="shrink-0 text-[11px] tabular-nums text-app-muted">
                  {suggestion.count}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
};

export default SearchSuggestionList;
