/** Pure catalog helpers (no server-only — safe for unit tests). */

import {
  MONTHS,
  fold,
  matchesCategory,
  parsePeriodHints,
  resolveProfiles,
} from "./query.ts";

export type CatalogPerson = {
  id: string;
  display_name: string;
  birth_date?: string | null;
  allergies?: string | null;
  chronic_conditions?: string | null;
  current_medications?: string | null;
  blood_type?: string | null;
  emergency_notes?: string | null;
  no_known_allergies?: boolean | null;
  family_doctor?: string | null;
  family_doctor_phone?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
};

export type CatalogLab = {
  name: string;
  value: number | string | null;
  unit: string | null;
  text: string | null;
  date: string | null;
  referenceMin?: number | string | null;
  referenceMax?: number | string | null;
  referenceText?: string | null;
  laboratory?: string | null;
};

export type CatalogRecord = {
  id: string;
  profileId: string;
  profileName: string;
  date: string | null;
  category: string | null;
  title: string;
  fields: string;
  text: string;
  fullText: string;
  files: string[];
  href: string | null;
  labs: CatalogLab[];
};

export function redactIndex(value: string) {
  return value
    .replace(/\bIDNP\s*:?\s*\d{13}\b/gi, " ")
    .replace(/\b\d{13}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function redactSensitive(value: string) {
  return redactIndex(value);
}

export function labFlag(
  value: number | string | null | undefined,
  min: number | string | null | undefined,
  max: number | string | null | undefined,
): "low" | "high" | "normal" | null {
  const numeric = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(numeric)) {
    return null;
  }
  const low = min === null || min === undefined || min === "" ? null : Number(min);
  const high = max === null || max === undefined || max === "" ? null : Number(max);
  if (low !== null && Number.isFinite(low) && numeric < low) {
    return "low";
  }
  if (high !== null && Number.isFinite(high) && numeric > high) {
    return "high";
  }
  if ((low !== null && Number.isFinite(low)) || (high !== null && Number.isFinite(high))) {
    return "normal";
  }
  return null;
}

export function fieldValue(fields: string, label: string) {
  const prefix = `${label}: `;
  const line = fields.split("\n").find((item) => item.startsWith(prefix));
  return line ? line.slice(prefix.length) : null;
}

export function fieldLines(entries: [string, string | number | null | undefined][]) {
  return entries
    .map(([label, value]) => {
      const text = redactIndex(String(value ?? "").trim()).slice(0, 280);
      return text ? `${label}: ${text}` : "";
    })
    .filter(Boolean)
    .join("\n");
}

const STOP_WORDS = new Set([
  "din",
  "in",
  "de",
  "la",
  "pe",
  "cu",
  "si",
  "sau",
  "ce",
  "care",
  "sunt",
  "este",
  "pentru",
  "despre",
  "document",
  "documentul",
  "documentele",
  "raport",
  "rapoarte",
  "inregistrare",
  "inregistrari",
  "analize",
  "analiza",
  "consultatie",
  "consultatii",
  "lista",
  "toate",
  "tot",
  "am",
  "avem",
  "avut",
  "arata",
  "cauta",
  "rezuma",
  "ultimele",
  "luna",
  "anul",
  "an",
  "dosar",
  "dosarul",
  "scrie",
  "text",
  "textul",
  "lui",
  "ei",
  "lor",
  "informatie",
  "informatii",
  "exista",
  "afla",
  "spune",
  ...Object.keys(MONTHS),
]);

export function matchesPeriod(record: CatalogRecord, from: string, to: string) {
  if (record.date) {
    if (from && record.date < from) {
      return false;
    }
    if (to && record.date > to) {
      return false;
    }
    return true;
  }
  if (!from && !to) {
    return true;
  }
  const haystack = fold(
    `${record.title}\n${record.fields}\n${record.text}\n${record.fullText}`,
  );
  const anchor = from || to;
  const year = anchor.slice(0, 4);
  if (year && !haystack.includes(year)) {
    return false;
  }
  const monthNum = anchor.slice(5, 7);
  const month = Number(monthNum);
  if (!month) {
    return true;
  }
  if (haystack.includes(`${year}-${monthNum}`)) {
    return true;
  }
  if (
    haystack.includes(`${monthNum}.${year}`) ||
    haystack.includes(`${monthNum}/${year}`) ||
    haystack.includes(`${Number(monthNum)}.${year}`) ||
    haystack.includes(`${Number(monthNum)}/${year}`)
  ) {
    return true;
  }
  for (const [name, value] of Object.entries(MONTHS)) {
    if (value === month && name.length > 3 && haystack.includes(name)) {
      return true;
    }
  }
  return false;
}

export function contentTerms(query: string) {
  return fold(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(
      (term) =>
        term.length >= 3 &&
        !STOP_WORDS.has(term) &&
        !/^20\d{2}$/.test(term) &&
        !/^\d{1,2}$/.test(term),
    )
    .slice(0, 8);
}

export function excerptAround(text: string, terms: string[]) {
  const folded = fold(text);
  let index = -1;
  for (const term of terms) {
    const found = folded.indexOf(term);
    if (found >= 0 && (index < 0 || found < index)) {
      index = found;
    }
  }
  if (index < 0) {
    return text.slice(0, 700);
  }
  const start = Math.max(0, index - 180);
  const end = Math.min(text.length, index + 520);
  const slice = text.slice(start, end).trim();
  return `${start > 0 ? "…" : ""}${slice}${end < text.length ? "…" : ""}`;
}

export function allergyStatus(person: CatalogPerson): "documented" | "none_known" | "unknown" {
  if (person.allergies?.trim()) {
    return "documented";
  }
  if (person.no_known_allergies) {
    return "none_known";
  }
  return "unknown";
}

function healthCardPayload(person: CatalogPerson, record?: CatalogRecord) {
  const allergies =
    person.allergies?.trim() ||
    (person.no_known_allergies ? "Fără alergii cunoscute" : null);
  const card = {
    id: record?.id ?? `health:${person.id}`,
    profile: person.display_name,
    title: record?.title ?? `Card de urgență · ${person.display_name}`,
    href: record?.href ?? `/profiles/${person.id}`,
    birthDate: person.birth_date ?? null,
    bloodType: person.blood_type ?? null,
    allergyStatus: allergyStatus(person),
    allergies: allergies ? redactIndex(allergies) : null,
    chronicConditions: person.chronic_conditions
      ? redactIndex(person.chronic_conditions)
      : null,
    currentMedications: person.current_medications
      ? redactIndex(person.current_medications)
      : null,
    emergencyNotes: person.emergency_notes ? redactIndex(person.emergency_notes) : null,
    familyDoctor: person.family_doctor ?? null,
    familyDoctorPhone: person.family_doctor_phone ?? null,
    emergencyContactName: person.emergency_contact_name ?? null,
    emergencyContactPhone: person.emergency_contact_phone ?? null,
    fields: redactIndex(record?.fields ?? ""),
  };
  if (!card.fields) {
    card.fields = fieldLines([
      ["Persoană", person.display_name],
      ["Data nașterii", person.birth_date],
      ["Grup sanguin", person.blood_type],
      ["Alergii", allergies],
      ["Medicamente curente", person.current_medications],
      ["Medic de familie", person.family_doctor],
      ["Telefon medic", person.family_doctor_phone],
      ["Contact urgență", person.emergency_contact_name],
      ["Telefon urgență", person.emergency_contact_phone],
      ["Boli cronice", person.chronic_conditions],
      ["Note urgență", person.emergency_notes],
    ]);
  }
  return card;
}

export function readHealthCard(
  records: CatalogRecord[],
  people: CatalogPerson[],
  profile?: string,
) {
  const cards = records.filter((record) => record.id.startsWith("health:"));
  const byProfile = new Map(cards.map((record) => [record.profileId, record]));
  const selected = !profile?.trim()
    ? people
    : (() => {
        const resolved = resolveProfiles(people, profile);
        if (resolved.ambiguous) {
          return resolved;
        }
        if (resolved.none || !resolved.match) {
          return { none: true as const };
        }
        return [resolved.match];
      })();

  if (!Array.isArray(selected)) {
    if ("ambiguous" in selected && selected.ambiguous) {
      return {
        ambiguous: true,
        message: "Mai multe persoane se potrivesc. Clarifică despre cine întrebi.",
        candidates: selected.ambiguous.map((person) => person.display_name),
      };
    }
    return { error: `Nu am găsit persoana „${profile?.trim()}” în familie.` };
  }

  const payload = selected.map((person) =>
    healthCardPayload(person, byProfile.get(person.id)),
  );
  if (payload.length === 0) {
    return { error: "Nu există card de urgență în dosar." };
  }
  return { total: payload.length, records: payload };
}

export function compareLabs(
  records: CatalogRecord[],
  filters: {
    query?: string;
    profile?: string;
    from?: string;
    to?: string;
    limit?: number;
  },
  people: CatalogPerson[] = [],
) {
  const query = fold((filters.query ?? "").trim()).slice(0, 80);
  if (!query) {
    return { error: "Indică numele analizei (ex. hemoglobină, TSH)." };
  }
  const terms = query
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length >= 2)
    .slice(0, 6);
  let profileFilter = fold(filters.profile ?? "").trim();
  if (filters.profile?.trim() && people.length > 0) {
    const resolved = resolveProfiles(people, filters.profile);
    if (resolved.ambiguous) {
      return {
        ambiguous: true,
        message: "Mai multe persoane se potrivesc. Clarifică despre cine întrebi.",
        candidates: resolved.ambiguous.map((person) => person.display_name),
      };
    }
    if (resolved.none) {
      return { error: `Nu am găsit persoana „${filters.profile.trim()}” în familie.` };
    }
    profileFilter = fold(resolved.match!.display_name);
  }
  const period = parsePeriodHints(filters.query ?? "");
  const from = /^\d{4}-\d{2}-\d{2}$/.test(filters.from ?? "")
    ? filters.from!
    : period.from ?? "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(filters.to ?? "")
    ? filters.to!
    : period.to ?? "";
  const limit = Math.min(Math.max(Number(filters.limit) || 20, 1), 40);

  const points = records.flatMap((record) => {
    if (profileFilter && !fold(record.profileName).includes(profileFilter)) {
      return [];
    }
    if ((from || to) && !matchesPeriod(record, from, to)) {
      return [];
    }
    return record.labs
      .filter((lab) => {
        const name = fold(lab.name);
        return terms.every((term) => name.includes(term) || term.includes(name.slice(0, 5)));
      })
      .map((lab) => ({
        id: record.id,
        profile: record.profileName,
        date: lab.date || record.date,
        title: record.title,
        href: record.href,
        name: lab.name,
        value: lab.value,
        unit: lab.unit,
        text: lab.text,
        referenceMin: lab.referenceMin ?? null,
        referenceMax: lab.referenceMax ?? null,
        referenceText: lab.referenceText ?? null,
        laboratory: lab.laboratory ?? null,
        flag: labFlag(lab.value, lab.referenceMin, lab.referenceMax),
      }));
  });

  points.sort((left, right) => {
    const leftDate = left.date ?? "";
    const rightDate = right.date ?? "";
    if (leftDate !== rightDate) {
      return leftDate.localeCompare(rightDate);
    }
    return left.name.localeCompare(right.name, "ro");
  });

  const enriched = points.map((point, index) => {
    const previous = [...points]
      .slice(0, index)
      .reverse()
      .find(
        (item) =>
          item.profile === point.profile &&
          fold(item.name) === fold(point.name) &&
          fold(item.unit ?? "") === fold(point.unit ?? ""),
      );
    const currentValue = numericValue(point.value);
    const previousValue = previous ? numericValue(previous.value) : null;
    const sameUnit = Boolean(previous) && fold(previous?.unit ?? "") === fold(point.unit ?? "");
    let changePercent: number | null = null;
    let trend: "up" | "down" | "stable" | "insufficient" = "insufficient";
    if (
      sameUnit &&
      currentValue !== null &&
      previousValue !== null &&
      previousValue !== 0
    ) {
      changePercent = Number((((currentValue - previousValue) / previousValue) * 100).toFixed(2));
      trend = currentValue > previousValue ? "up" : currentValue < previousValue ? "down" : "stable";
    } else if (sameUnit && currentValue !== null && previousValue !== null) {
      trend = currentValue > previousValue ? "up" : currentValue < previousValue ? "down" : "stable";
    }
    return {
      ...point,
      previousValue: previous?.value ?? null,
      previousDate: previous?.date ?? null,
      previousUnit: previous?.unit ?? null,
      changePercent,
      trend,
    };
  });

  const seriesTrend =
    enriched.length < 2
      ? "insufficient"
      : (enriched.at(-1)?.trend ?? "insufficient");

  return {
    total: enriched.length,
    seriesTrend,
    results: enriched.slice(0, limit),
  };
}

function numericValue(value: number | string | null | undefined) {
  const numeric = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(numeric) ? numeric : null;
}

function recordKind(category: string | null) {
  const value = fold(category ?? "");
  if (value.includes("analiz")) return "lab";
  if (value.includes("consulta")) return "consultation";
  if (value.includes("retet") || value.includes("prescrip")) return "prescription";
  if (value.includes("investiga")) return "investigation";
  if (value.includes("internar") || value.includes("externar")) return "hospitalization";
  if (value.includes("trimiter")) return "referral";
  if (value.includes("urg")) return "health_card";
  return "document";
}

export function readRecordPayload(record: CatalogRecord) {
  const kind = recordKind(record.category);
  return {
    id: record.id,
    profile: record.profileName,
    date: record.date,
    title: record.title,
    category: record.category,
    href: record.href,
    fields: redactSensitive(record.fields),
    structured: {
      kind,
      doctor: fieldValue(record.fields, "Medic"),
      clinic: fieldValue(record.fields, "Clinică"),
      specialty: fieldValue(record.fields, "Specialitate"),
      summary: fieldValue(record.fields, "Rezumat"),
      recommendations: fieldValue(record.fields, "Recomandări"),
    },
    labs: record.labs.map((lab) => ({
      name: lab.name,
      value: lab.value,
      unit: lab.unit,
      text: lab.text,
      date: lab.date,
      referenceMin: lab.referenceMin ?? null,
      referenceMax: lab.referenceMax ?? null,
      referenceText: lab.referenceText ?? null,
      laboratory: lab.laboratory ?? null,
      flag: labFlag(lab.value, lab.referenceMin, lab.referenceMax),
    })),
    ...((record.fullText || record.text)
      ? { text: redactSensitive(record.fullText || record.text) }
      : {}),
  };
}

export function searchCatalog(
  records: CatalogRecord[],
  filters: {
    query?: string;
    profile?: string;
    category?: string;
    doctor?: string;
    clinic?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  },
  people: CatalogPerson[] = [],
) {
  const query = (filters.query ?? "").trim().slice(0, 160);
  const period = parsePeriodHints(query);
  const terms = contentTerms(query);
  let profileFilter = fold(filters.profile ?? "").trim();
  if (filters.profile?.trim() && people.length > 0) {
    const resolved = resolveProfiles(people, filters.profile);
    if (resolved.ambiguous) {
      return {
        total: 0,
        ambiguous: true as const,
        message: "Mai multe persoane se potrivesc. Clarifică despre cine întrebi.",
        candidates: resolved.ambiguous.map((person) => person.display_name),
        records: [],
      };
    }
    if (resolved.none) {
      return {
        total: 0,
        error: `Nu am găsit persoana „${filters.profile.trim()}” în familie.`,
        records: [],
      };
    }
    profileFilter = fold(resolved.match!.display_name);
  }
  const category = (filters.category ?? "").trim();
  const doctor = fold(filters.doctor ?? "").trim();
  const clinic = fold(filters.clinic ?? "").trim();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(filters.from ?? "")
    ? filters.from!
    : period.from ?? "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(filters.to ?? "")
    ? filters.to!
    : period.to ?? "";
  const defaultLimit = terms.length === 0 && (from || to) ? 30 : 12;
  const limit = Math.min(
    Math.max(Number(filters.limit) || defaultLimit, 1),
    30,
  );
  const offset = Math.max(Number(filters.offset) || 0, 0);

  const scored = records
    .map((record) => {
      if (profileFilter && !fold(record.profileName).includes(profileFilter)) {
        return null;
      }
      if (category && !matchesCategory(record.category, record.title, category)) {
        return null;
      }
      if (doctor && !fold(fieldValue(record.fields, "Medic") ?? "").includes(doctor)) {
        return null;
      }
      if (clinic && !fold(fieldValue(record.fields, "Clinică") ?? "").includes(clinic)) {
        return null;
      }
      if ((from || to) && !matchesPeriod(record, from, to)) {
        return null;
      }
      if (terms.length === 0) {
        return { record, hits: 0 };
      }
      const haystack = fold(
        `${record.title}\n${record.profileName}\n${record.category ?? ""}\n${record.fields}\n${record.text}\n${record.fullText}`,
      );
      const hits = terms.filter((term) => {
        if (haystack.includes(term)) {
          return true;
        }
        return term.length >= 6 && haystack.includes(term.slice(0, 5));
      }).length;
      const needed = Math.max(1, Math.ceil(terms.length / 2));
      return hits >= needed ? { record, hits } : null;
    })
    .filter((item): item is { record: CatalogRecord; hits: number } => item !== null)
    .sort((left, right) => {
      if (right.hits !== left.hits) {
        return right.hits - left.hits;
      }
      const leftDate = left.record.date ?? "";
      const rightDate = right.record.date ?? "";
      return rightDate.localeCompare(leftDate);
    });

  return {
    total: scored.length,
    offset,
    limit,
    records: scored.slice(offset, offset + limit).map(({ record }) => ({
      id: record.id,
      profile: record.profileName,
      date: record.date,
      title: record.title,
      category: record.category,
      doctor: fieldValue(record.fields, "Medic"),
      clinic: fieldValue(record.fields, "Clinică"),
      specialty: fieldValue(record.fields, "Specialitate"),
      excerpt: excerptAround(
        record.text ? `${record.fields}\n\n${record.text}` : record.fields,
        terms,
      ),
      hasFullText: Boolean(record.fullText || record.text),
    })),
  };
}
