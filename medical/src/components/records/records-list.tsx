"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CategoryIcon } from "@/components/records/category-icon";
import { RecordRow } from "@/components/records/record-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import {
  parseRecordCategory,
  RECORD_CATEGORIES,
  type RecordCategory,
} from "@/lib/record-category";
import { foldText, groupByMonth, monthLabel } from "@/lib/timeline";

export type RecordListItem = {
  id: string;
  profileId: string;
  profileName: string;
  date: string | null;
  title: string;
  category?: string | null;
  snippet: string;
  doctorName?: string | null;
  specialty?: string | null;
  search: string;
  fileCount: number;
};

export type RecordPerson = {
  id: string;
  display_name: string;
};

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;

type FilterKey = "q" | "person" | "type" | "month" | "page";

function parseCategory(value: string | null): "" | RecordCategory {
  return (RECORD_CATEGORIES as readonly string[]).includes(value ?? "")
    ? (value as RecordCategory)
    : "";
}

/**
 * Searchable, filterable history. Filters and the page live in the URL so the
 * back button returns to the same view and a filtered view can be bookmarked.
 */
export function RecordsList({
  records = [],
  people = [],
}: {
  records?: RecordListItem[];
  people?: RecordPerson[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlQuery = searchParams.get("q") ?? "";
  const personId = searchParams.get("person") ?? "";
  const category = parseCategory(searchParams.get("type"));
  const month = /^\d{4}-\d{2}$/.test(searchParams.get("month") ?? "")
    ? (searchParams.get("month") as string)
    : "";
  const requestedPage = Math.max(1, Number(searchParams.get("page")) || 1) - 1;

  const [query, setQuery] = useState(urlQuery);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const pushedQuery = useRef(urlQuery);

  const update = useCallback(
    (changes: Partial<Record<FilterKey, string>>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value) {
          next.set(key, value);
        } else {
          next.delete(key);
        }
      }
      const text = next.toString();
      router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Typing updates the URL after a short pause instead of on every key.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === pushedQuery.current) {
      return;
    }
    const timer = setTimeout(() => {
      pushedQuery.current = trimmed;
      update({ q: trimmed, page: "" });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, update]);

  // Back/forward navigation changes the URL; mirror it into the input.
  useEffect(() => {
    if (urlQuery !== pushedQuery.current) {
      pushedQuery.current = urlQuery;
      setQuery(urlQuery);
    }
  }, [urlQuery]);

  const peopleOptions = useMemo(() => {
    const map = new Map<string, RecordPerson>();
    for (const person of people) {
      if (person.id) {
        map.set(person.id, person);
      }
    }
    for (const record of records) {
      if (record.profileId && !map.has(record.profileId)) {
        map.set(record.profileId, {
          id: record.profileId,
          display_name: record.profileName,
        });
      }
    }
    return [...map.values()].sort((left, right) =>
      left.display_name.localeCompare(right.display_name, "ro"),
    );
  }, [people, records]);

  const matched = useMemo(() => {
    const needle = foldText(urlQuery.trim());
    return records.filter((record) => {
      if (personId && record.profileId !== personId) {
        return false;
      }
      if (category && parseRecordCategory(record.category) !== category) {
        return false;
      }
      if (month && (!record.date || !record.date.startsWith(month))) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return (
        record.search ||
        foldText(
          `${record.title} ${record.profileName} ${record.snippet} ${record.doctorName ?? ""} ${record.specialty ?? ""}`,
        )
      ).includes(needle);
    });
  }, [records, urlQuery, personId, category, month]);

  const months = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of records) {
      if (!record.date || (personId && record.profileId !== personId)) continue;
      const key = record.date.slice(0, 7);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (month && !counts.has(month)) counts.set(month, 0);
    return [...counts.entries()].sort(([left], [right]) => right.localeCompare(left));
  }, [records, personId, month]);
  const sheetCount = (category ? 1 : 0) + (month ? 1 : 0);

  const filtered = Boolean(urlQuery.trim() || personId || category || month);
  const pageCount = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const current = Math.min(requestedPage, pageCount - 1);
  const visible = matched.slice(
    current * PAGE_SIZE,
    current * PAGE_SIZE + PAGE_SIZE,
  );
  const groups = groupByMonth(visible);

  function clearFilters() {
    setQuery("");
    pushedQuery.current = "";
    router.replace(pathname, { scroll: false });
  }

  function goToPage(index: number) {
    update({ page: index === 0 ? "" : String(index + 1) });
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="search" className="flex flex-col gap-2">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Label htmlFor="records-search" className="sr-only">
              Caută în dosar
            </Label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="records-search"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              className="pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Doctor, analiză, text…"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            aria-haspopup="dialog"
            className={sheetCount > 0 ? "border-primary text-primary" : undefined}
            onClick={() => setFiltersOpen(true)}
          >
            <SlidersHorizontal aria-hidden />
            Filtre{sheetCount > 0 ? ` (${sheetCount})` : ""}
          </Button>
        </div>
        {peopleOptions.length > 1 ? (
          <div
            role="group"
            aria-label="Persoană"
            className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[{ id: "", display_name: "Toți" }, ...peopleOptions].map((person) => {
              const active = personId === person.id;
              return (
                <button
                  key={person.id || "all"}
                  type="button"
                  aria-pressed={active}
                  className={`min-h-11 shrink-0 rounded-full px-3.5 text-sm whitespace-nowrap ${
                    active
                      ? "border-2 border-primary bg-primary/10 font-semibold"
                      : "border bg-card text-muted-foreground hover:bg-muted"
                  }`}
                  onClick={() => update({ person: person.id, page: "" })}
                >
                  {person.display_name}
                </button>
              );
            })}
          </div>
        ) : null}
        {sheetCount > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {category ? (
              <FilterChip label={category} onClear={() => update({ type: "", page: "" })} />
            ) : null}
            {month ? (
              <FilterChip label={monthLabel(month)} onClear={() => update({ month: "", page: "" })} />
            ) : null}
          </div>
        ) : null}
      </div>
      <Sheet open={filtersOpen} title="Filtre" onClose={() => setFiltersOpen(false)}>
        <div className="flex flex-col gap-2">
          <p id="records-category-label" className="text-sm font-medium">
            Tip
          </p>
          <div role="group" aria-labelledby="records-category-label" className="grid grid-cols-2 gap-2">
            {(["", ...RECORD_CATEGORIES] as const).map((item) => {
              const active = category === item;
              return (
                <button
                  key={item || "all"}
                  type="button"
                  aria-pressed={active}
                  className={`flex min-h-11 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm ${
                    active ? "border-2 border-primary bg-primary/10 font-semibold" : "border hover:bg-muted"
                  }`}
                  onClick={() => update({ type: item, page: "" })}
                >
                  {item ? <CategoryIcon category={item} small /> : null}
                  {item || "Toate tipurile"}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="records-month">Lună</Label>
          <Select
            id="records-month"
            value={month}
            onChange={(event) => update({ month: event.target.value, page: "" })}
          >
            <option value="">Toate lunile</option>
            {months.map(([key, count]) => (
              <option key={key} value={key}>
                {monthLabel(key)} ({count})
              </option>
            ))}
          </Select>
        </div>
        <div className="flex gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={sheetCount === 0}
            onClick={() => update({ type: "", month: "", page: "" })}
          >
            Resetează
          </Button>
          <Button type="button" className="flex-1" onClick={() => setFiltersOpen(false)}>
            Arată {matched.length}
          </Button>
        </div>
      </Sheet>
      <div className="flex min-h-6 items-center justify-between gap-3" aria-live="polite">
        <p className="text-sm text-muted-foreground">
          {matched.length === records.length
            ? `${records.length} înregistrări`
            : `${matched.length} din ${records.length} înregistrări`}
        </p>
        {filtered ? (
          <Button type="button" variant="ghost" className="-my-2 text-primary" onClick={clearFilters}>
            Șterge filtrele
          </Button>
        ) : null}
      </div>
      {matched.length === 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed px-4 py-6">
          {records.length === 0 ? (
            <>
              <p className="text-base text-muted-foreground">
                Nicio înregistrare încă. Folosește butonul Adaugă pentru un
                document sau o notă.
              </p>
              <Link
                href="/"
                className="inline-flex min-h-11 items-center text-base font-medium underline underline-offset-4"
              >
                Mergi la Acasă
              </Link>
            </>
          ) : (
            <>
              <p className="text-base text-muted-foreground">
                Nicio înregistrare pentru aceste filtre.
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                onClick={clearFilters}
              >
                Șterge filtrele
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`month-${group.key}`}
              className="flex flex-col gap-2"
            >
              <h2
                id={`month-${group.key}`}
                className="text-sm font-semibold text-muted-foreground"
              >
                {group.label}
              </h2>
              <ul className="flex flex-col gap-2">
                {group.items.map((record) => (
                  <li key={record.id}>
                    <RecordRow
                      showPerson={!personId}
                      record={{
                        id: record.id,
                        title: record.title,
                        date: record.date,
                        category: parseRecordCategory(record.category),
                        snippet: record.snippet,
                        doctorName: record.doctorName,
                        specialty: record.specialty,
                        fileCount: record.fileCount,
                        profileName: record.profileName,
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {pageCount > 1 ? (
        <nav
          aria-label="Pagini de înregistrări"
          className="flex items-center justify-between gap-3"
        >
          <p className="text-sm text-muted-foreground">
            {current + 1} din {pageCount}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={current === 0}
              onClick={() => goToPage(current - 1)}
            >
              Înapoi
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={current >= pageCount - 1}
              onClick={() => goToPage(current + 1)}
            >
              Înainte
            </Button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}

function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Elimină filtrul ${label}`}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-sm font-medium text-primary"
      onClick={onClear}
    >
      {label}
      <X className="size-4" aria-hidden />
    </button>
  );
}
