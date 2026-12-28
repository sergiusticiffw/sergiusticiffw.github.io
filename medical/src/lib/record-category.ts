export const RECORD_CATEGORIES = [
  "Consultație",
  "Analiză",
  "Investigație",
  "Rețetă",
  "Internare / Externare",
  "Trimitere",
] as const;

export type RecordCategory = (typeof RECORD_CATEGORIES)[number];

export const DEFAULT_RECORD_CATEGORY: RecordCategory = "Consultație";

export function parseRecordCategory(value: unknown): RecordCategory {
  const raw = String(value ?? "").trim();
  if ((RECORD_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as RecordCategory;
  }
  // Older values / plurals from Drive folders
  if (/^analize$/i.test(raw)) return "Analiză";
  if (/^investiga|^imagistic/i.test(raw)) return "Investigație";
  if (/^consulta/i.test(raw)) return "Consultație";
  if (/^re[tțţ]et|^prescrip/i.test(raw)) return "Rețetă";
  if (/^(internare|externare)/i.test(raw)) return "Internare / Externare";
  if (/^trimiter/i.test(raw)) return "Trimitere";
  return DEFAULT_RECORD_CATEGORY;
}
