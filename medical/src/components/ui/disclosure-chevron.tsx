import { ChevronDown } from "lucide-react";

/** Arrow for a `<details className="group">` summary. */
export function DisclosureChevron() {
  return (
    <ChevronDown
      className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
      aria-hidden
    />
  );
}
