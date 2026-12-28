import { Paperclip } from "lucide-react";
import Link from "next/link";

import { CategoryIcon } from "@/components/records/category-icon";
import { formatShortDate, maskIdnpInText } from "@/lib/format";

export type RecordRowData = {
  id: string;
  title: string;
  date: string | null;
  category?: string | null;
  snippet?: string | null;
  doctorName?: string | null;
  specialty?: string | null;
  fileCount?: number;
  profileName?: string | null;
};

/**
 * One record in any list (overview, person page, search). The date comes
 * first because medical history is read chronologically.
 */
export function RecordRow({
  record,
  showPerson = false,
}: {
  record: RecordRowData;
  showPerson?: boolean;
}) {
  const meta = [
    record.date ? formatShortDate(record.date) : "Fără dată",
    showPerson ? record.profileName : null,
    record.category,
  ].filter(Boolean);
  const clinician = [record.doctorName, record.specialty]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(" · ");
  const detail = clinician || (record.snippet ? maskIdnpInText(record.snippet) : "");

  return (
    <Link
      href={`/records/${record.id}`}
      className="flex min-h-16 items-start gap-3 rounded-xl border bg-card px-3 py-2.5 hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <CategoryIcon category={record.category} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="line-clamp-2 text-base leading-snug font-medium">
          {record.title || "Fără titlu"}
        </span>
        <span className="truncate text-sm text-muted-foreground">{meta.join(" · ")}</span>
        {detail ? (
          <span className="line-clamp-1 text-sm text-muted-foreground">{detail}</span>
        ) : null}
      </span>
      {record.fileCount && record.fileCount > 0 ? (
        <span
          className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground"
          title={record.fileCount === 1 ? "1 fișier" : `${record.fileCount} fișiere`}
        >
          <Paperclip className="size-3.5" aria-hidden />
          <span aria-hidden>{record.fileCount}</span>
          <span className="sr-only">
            {record.fileCount === 1 ? "1 fișier" : `${record.fileCount} fișiere`}
          </span>
        </span>
      ) : null}
    </Link>
  );
}
