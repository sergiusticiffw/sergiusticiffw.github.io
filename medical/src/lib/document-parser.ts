import type { RecordCategory } from "./record-category";

export type KnownValues = {
  doctors: string[];
  clinics: string[];
  specialties: string[];
};

export type DocumentSuggestions = {
  date?: string;
  category?: RecordCategory;
  doctorName?: string;
  clinicName?: string;
  specialty?: string;
};

export function foldDocumentText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const MONTHS: Record<string, number> = {
  ianuarie: 1,
  februarie: 2,
  martie: 3,
  aprilie: 4,
  mai: 5,
  iunie: 6,
  iulie: 7,
  august: 8,
  septembrie: 9,
  octombrie: 10,
  noiembrie: 11,
  decembrie: 12,
};

function isoDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

function findDate(text: string, today: string) {
  const candidates: { date: string; score: number; index: number }[] = [];
  const consider = (date: string | null, index: number) => {
    if (!date || date > today || date < "1990-01-01") {
      return;
    }
    const before = foldDocumentText(text.slice(Math.max(0, index - 40), index));
    if (/naster|nascut|birth|dob|valabil|expir|eliberat/.test(before)) {
      return;
    }
    const score = /recolt|consult|examin|intern|extern|emiter|data|din/.test(before) ? 1 : 0;
    candidates.push({ date, score, index });
  };
  for (const match of text.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g)) {
    consider(isoDate(Number(match[3]), Number(match[2]), Number(match[1])), match.index);
  }
  for (const match of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) {
    consider(isoDate(Number(match[1]), Number(match[2]), Number(match[3])), match.index);
  }
  for (const match of text.matchAll(/\b(\d{1,2})\s+(\p{L}+)\s+(\d{4})\b/gu)) {
    const month = MONTHS[foldDocumentText(match[2])];
    if (month) {
      consider(isoDate(Number(match[3]), month, Number(match[1])), match.index);
    }
  }
  candidates.sort((left, right) => right.score - left.score || left.index - right.index);
  return candidates[0]?.date;
}

const CATEGORY_RULES: [RecordCategory, RegExp][] = [
  ["Internare / Externare", /\b(bilet de iesire|scrisoare medicala|epicriz\w*|extras din fisa|data internarii|data externarii|externare|internare|foaie de observatie)\b/],
  ["Trimitere", /\b(bilet de trimitere|trimitere|bilet de internare)\b/],
  ["Rețetă", /\b(reteta|retetei|prescriptie|prescriptia)\b/],
  ["Analiză", /\b(buletin de analize|analize medicale|buletin de analiza|rezultate analize|hemoleucograma|hemoglobina|interval de referinta|valori de referinta|leucocite|glicemie|laborator de analize)\b/],
  ["Investigație", /\b(ecografi\w*|ultrasonografi\w*|radiografi\w*|radiologic\w*|tomografi\w*|rmn|rezonanta magnetica|electrocardiogra\w*|ekg|ecg|endoscopi\w*|gastroscopi\w*|colonoscopi\w*)\b/],
  ["Consultație", /\b(consultatie|consult|fisa de consult|examen clinic|diagnostic)\b/],
];

function findCategory(folded: string) {
  const head = folded.slice(0, 600);
  for (const scope of [head, folded]) {
    // A referral to hospital is still a referral.
    if (/\bbilet de (trimitere|internare)\b/.test(scope)) {
      return "Trimitere" as const;
    }
    for (const [category, rule] of CATEGORY_RULES) {
      if (rule.test(scope)) {
        return category;
      }
    }
  }
  return undefined;
}

const SPECIALTIES: [string, RegExp][] = [
  ["Pediatrie", /\bpediatr/],
  ["Cardiologie", /\bcardiolog/],
  ["Neurologie", /\bneurolog/],
  ["Dermatologie", /\bdermatolog/],
  ["Oftalmologie", /\boftalmolog/],
  ["ORL", /\b(orl|otorinolaringolog)/],
  ["Endocrinologie", /\bendocrinolog/],
  ["Gastroenterologie", /\bgastroenterolog/],
  ["Ginecologie", /\bginecolog/],
  ["Ortopedie", /\bortoped/],
  ["Pneumologie", /\b(pneumolog|pneumoftiziolog)/],
  ["Urologie", /\burolog/],
  ["Nefrologie", /\bnefrolog/],
  ["Reumatologie", /\breumatolog/],
  ["Alergologie", /\balergolog/],
  ["Stomatologie", /\bstomatolog/],
  ["Chirurgie", /\bchirurg/],
  ["Medicină de familie", /\bmedic(ina)? de familie\b/],
];

function knownIn(folded: string, values: string[]) {
  const haystack = ` ${folded} `;
  let best: string | undefined;
  for (const value of values) {
    const needle = foldDocumentText(value).replace(/^(dr|doctor|medic)\s+/, "");
    if (needle.length < 4 || !haystack.includes(` ${needle} `)) {
      continue;
    }
    if (!best || value.length > best.length) {
      best = value;
    }
  }
  return best;
}

function clean(value: string) {
  return value
    .replace(/\s+/g, " ")
    .replace(/[\s,;:.\-–]+$/, "")
    .trim()
    .slice(0, 120);
}

const NAME = String.raw`\p{Lu}[\p{Ll}'’-]+(?:[ \t]+\p{Lu}[\p{Ll}'’-]+){0,2}`;

function findDoctor(text: string) {
  const patterns = [
    new RegExp(String.raw`\b[Dd]r\.?\s+(${NAME})`, "u"),
    new RegExp(String.raw`[Mm]edic(?:ul)?(?:\s+(?:curant|specialist|consultant|examinator|de familie))?\s*[:\-–]\s*(?:[Dd]r\.?\s*)?(${NAME})`, "u"),
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      return clean(match[1]);
    }
  }
  return undefined;
}

function findClinic(lines: string[]) {
  for (const line of lines.slice(0, 12)) {
    const folded = foldDocumentText(line);
    if (
      line.length >= 5 &&
      line.length <= 90 &&
      /\b(clinica|clinic|spitalul|spital|centrul medical|centru medical|centrul de sanatate|policlinica|laboratorul|laborator|cabinet medical|imsp|synevo|invitro|medpark)\b/.test(folded)
    ) {
      const generic = /^(clinica|clinic|spitalul|spital|centrul medical|centru medical|centrul de sanatate|policlinica|laboratorul|laborator|cabinet medical|imsp)$/;
      if (!generic.test(folded.replace(/[^a-z ]/g, "").trim())) {
        return clean(line);
      }
    }
  }
  return undefined;
}

export function parseDocumentText(
  text: string,
  known: KnownValues = { doctors: [], clinics: [], specialties: [] },
  today: string = new Date().toISOString().slice(0, 10),
): DocumentSuggestions {
  if (!text.trim()) {
    return {};
  }
  const folded = foldDocumentText(text);
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const specialty =
    knownIn(folded, known.specialties) ??
    SPECIALTIES.find(([, rule]) => rule.test(folded))?.[0];
  const result: DocumentSuggestions = {
    date: findDate(text, today),
    category: findCategory(folded),
    doctorName: knownIn(folded, known.doctors) ?? findDoctor(text),
    clinicName: knownIn(folded, known.clinics) ?? findClinic(lines),
    specialty,
  };
  return Object.fromEntries(
    Object.entries(result).filter(([, value]) => Boolean(value)),
  ) as DocumentSuggestions;
}

/** Distinct, most used first. */
export function knownValuesFrom(
  rows: { doctor_name?: string | null; clinic_name?: string | null; specialty?: string | null }[],
): KnownValues {
  const collect = (pick: (row: (typeof rows)[number]) => string | null | undefined) => {
    const counts = new Map<string, { value: string; count: number }>();
    for (const row of rows) {
      const value = pick(row)?.trim();
      if (!value) continue;
      const key = foldDocumentText(value);
      const current = counts.get(key);
      if (current) current.count += 1;
      else counts.set(key, { value, count: 1 });
    }
    return [...counts.values()]
      .sort((left, right) => right.count - left.count)
      .slice(0, 80)
      .map((item) => item.value);
  };
  return {
    doctors: collect((row) => row.doctor_name),
    clinics: collect((row) => row.clinic_name),
    specialties: collect((row) => row.specialty),
  };
}
