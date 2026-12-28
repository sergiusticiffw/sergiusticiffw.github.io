"use client";

import { ChevronRight, FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { AssistantSource } from "@/lib/assistant/types";
import { formatShortDate } from "@/lib/format";

const VISIBLE = 3;

export function AssistantSources({ sources }: { sources: AssistantSource[] }) {
  const [expanded, setExpanded] = useState(false);
  if (sources.length === 0) {
    return null;
  }

  const keyOf = (source: AssistantSource) =>
    `${source.profile}|${source.date ?? ""}|${source.title.toLocaleLowerCase("ro")}`;
  const totals = new Map<string, number>();
  for (const source of sources) {
    totals.set(keyOf(source), (totals.get(keyOf(source)) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const rows = sources.map((source) => {
    const key = keyOf(source);
    const position = (seen.get(key) ?? 0) + 1;
    seen.set(key, position);
    const total = totals.get(key) ?? 1;
    return {
      source,
      title: total > 1 ? `${source.title} (${position}/${total})` : source.title,
      meta: [formatShortDate(source.date), source.profile].filter(Boolean).join(" · "),
    };
  });
  const shown = expanded ? rows : rows.slice(0, VISIBLE);

  return (
    <div className="mt-3 border-t pt-2.5">
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">
        Surse ({sources.length})
      </p>
      <ul className="flex flex-col gap-1.5">
        {shown.map(({ source, title, meta }) => {
          const body = (
            <>
              <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{title}</span>
                <span className="block truncate text-xs text-muted-foreground">{meta}</span>
              </span>
            </>
          );
          return (
            <li key={source.id}>
              {source.href ? (
                <Link
                  href={source.href}
                  className="flex min-h-12 items-center gap-2.5 rounded-lg border bg-background px-2.5 py-1.5 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {body}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              ) : (
                <div className="flex min-h-12 items-center gap-2.5 rounded-lg bg-muted/50 px-2.5 py-1.5">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > VISIBLE ? (
        <button
          type="button"
          aria-expanded={expanded}
          className="mt-1 min-h-11 rounded-md px-1 text-sm font-medium text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Arată mai puține" : `Arată încă ${rows.length - VISIBLE}`}
        </button>
      ) : null}
    </div>
  );
}
