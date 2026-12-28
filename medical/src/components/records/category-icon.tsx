import { BedDouble, FlaskConical, Pill, ScanLine, Send, Stethoscope, type LucideIcon } from "lucide-react";

import { parseRecordCategory, type RecordCategory } from "@/lib/record-category";

const STYLES: Record<RecordCategory, { icon: LucideIcon; className: string }> = {
  Consultație: { icon: Stethoscope, className: "bg-teal-500/12 text-teal-700 dark:text-teal-300" },
  Analiză: { icon: FlaskConical, className: "bg-violet-500/12 text-violet-700 dark:text-violet-300" },
  Investigație: { icon: ScanLine, className: "bg-sky-500/12 text-sky-700 dark:text-sky-300" },
  Rețetă: { icon: Pill, className: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  "Internare / Externare": { icon: BedDouble, className: "bg-rose-500/12 text-rose-700 dark:text-rose-300" },
  Trimitere: { icon: Send, className: "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300" },
};

export function CategoryIcon({
  category,
  small = false,
}: {
  category: string | null | undefined;
  small?: boolean;
}) {
  const { icon: Icon, className } = STYLES[parseRecordCategory(category)];
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full ${small ? "size-7" : "size-10"} ${className}`}
    >
      <Icon className={small ? "size-4" : "size-5"} />
    </span>
  );
}
