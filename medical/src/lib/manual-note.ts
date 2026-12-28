/**
 * Manual notes without a file live in `consultations`. Older rows keep the
 * title as the first paragraph of `summary`; newer rows have a `title` column.
 */
export function manualNote(row: {
  title?: string | null;
  summary?: string | null;
  doctor_name?: string | null;
  category?: string | null;
}) {
  const summary = row.summary?.trim() ?? "";
  const stored = row.title?.trim();
  if (stored) {
    return { title: stored, body: summary };
  }
  if (summary.includes("\n\n")) {
    const cut = summary.indexOf("\n\n");
    return { title: summary.slice(0, cut).trim(), body: summary.slice(cut + 2).trim() };
  }
  if (summary && !summary.includes("\n") && summary.length <= 160) {
    return { title: summary, body: "" };
  }
  const fallback = [row.category?.trim() || "Consultație", row.doctor_name?.trim()]
    .filter(Boolean)
    .join(" · ");
  return { title: fallback, body: summary };
}
