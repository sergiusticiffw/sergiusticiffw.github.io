import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  compareLabs,
  loadAccessibleProfiles,
  loadMedicalCatalog,
  loadRecordsIndexWithClient,
  readHealthCard,
  readRecordPayload,
  searchCatalog,
  type CatalogPerson,
  type CatalogRecord,
} from "@/lib/assistant/catalog";
import { fold, matchesCategory, parsePeriodHints, resolveProfiles } from "@/lib/assistant/query";
import type { AssistantSource } from "@/lib/assistant/types";
import { RECORD_CATEGORIES } from "@/lib/record-category";
import { CONTEXT_TOOL } from "@/lib/assistant/tool-schema";

export const MEDICAL_TIME_ZONE = "Europe/Chisinau";
export {
  CONTEXT_TOOL,
  findTool,
  geminiDeclarations,
  TOOL_DECLARATIONS,
  type JsonSchema,
  type ToolDeclaration,
} from "@/lib/assistant/tool-schema";

const MAX_READ_IDS = 10;
const INDEX_PAGE = 500;

export type ToolRuntime = {
  supabase: SupabaseClient;
  familyId: string;
  profileId?: string | null;
};

export type ToolCallResult = {
  result: Record<string, unknown>;
  sources: AssistantSource[];
};

export function medicalToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MEDICAL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function asSource(record: CatalogRecord): AssistantSource {
  return {
    id: record.id,
    title: record.title,
    date: record.date,
    profile: record.profileName,
    href: record.href,
  };
}

function argString(args: Record<string, unknown>, key: string) {
  return typeof args[key] === "string" ? args[key] : "";
}

function argLimit(args: Record<string, unknown>, fallback: number) {
  return typeof args.limit === "number" ? args.limit : fallback;
}

async function loadCatalog(
  runtime: ToolRuntime,
  options: {
    question?: string;
    recordId?: string | null;
    recordIds?: string[];
    period?: { from?: string; to?: string };
  } = {},
) {
  return loadMedicalCatalog(runtime.supabase, runtime.familyId, options.period, {
    profileId: runtime.profileId,
    question: options.question,
    recordId: options.recordId,
    recordIds: options.recordIds,
  });
}

function scopedPeople(people: CatalogPerson[], profileId?: string | null) {
  return profileId ? people.filter((person) => person.id === profileId) : people;
}

async function fetchAllLabs(supabase: SupabaseClient) {
  const rows: {
    id: string;
    profile_id: string;
    source_document_id: string | null;
    test_name: string;
    sample_date: string | null;
    result_value: number | string | null;
    result_text: string | null;
    unit: string | null;
    reference_min: number | string | null;
    reference_max: number | string | null;
    reference_text: string | null;
    laboratory: string | null;
  }[] = [];
  for (let from = 0; ; from += INDEX_PAGE) {
    const result = await supabase
      .from("lab_tests")
      .select(
        "id, profile_id, source_document_id, test_name, sample_date, result_value, result_text, unit, reference_min, reference_max, reference_text, laboratory",
      )
      .order("sample_date", { ascending: false, nullsFirst: false })
      .order("id")
      .range(from, from + INDEX_PAGE - 1);
    if (result.error) {
      return { data: rows, error: result.error };
    }
    const batch = (result.data ?? []) as typeof rows;
    rows.push(...batch);
    if (batch.length < INDEX_PAGE) {
      return { data: rows, error: null };
    }
  }
}

async function getMedicalContext(runtime: ToolRuntime) {
  const [index, profiles] = await Promise.all([
    loadRecordsIndexWithClient(runtime.supabase, runtime.familyId),
    loadAccessibleProfiles(runtime.supabase, runtime.familyId),
  ]);
  if (index.error) {
    return { error: index.error };
  }
  if (profiles.error) {
    return { error: "Persoanele din dosar nu au putut fi încărcate." };
  }
  const people = scopedPeople(profiles.people, runtime.profileId);
  const records = index.records.filter(
    (record) => !runtime.profileId || record.profileId === runtime.profileId,
  );
  const labs = await fetchAllLabs(runtime.supabase);
  const labNames = [
    ...new Set(
      (labs.data ?? [])
        .filter((row) => people.some((person) => person.id === row.profile_id))
        .map((row) => row.test_name.trim())
        .filter(Boolean),
    ),
  ].sort((left, right) => left.localeCompare(right, "ro"));

  return {
    today: medicalToday(),
    timeZone: MEDICAL_TIME_ZONE,
    people: people.map((person) => {
      const own = records.filter((record) => record.profileId === person.id);
      const dates = own.map((record) => record.date).filter((date): date is string => Boolean(date)).sort();
      return {
        id: person.id,
        name: person.display_name,
        birthDate: person.birth_date ?? null,
        recordCount: own.length,
        from: dates[0] ?? null,
        to: dates.at(-1) ?? null,
      };
    }),
    categories: [...RECORD_CATEGORIES],
    labNames: labNames.slice(0, 80),
    recordCount: records.length,
  };
}

async function searchRecords(runtime: ToolRuntime, args: Record<string, unknown>) {
  const query = argString(args, "query");
  const profile = argString(args, "profile");
  const category = argString(args, "category");
  const from = argString(args, "from");
  const to = argString(args, "to");
  const period = parsePeriodHints(`${query} ${from} ${to}`);
  const index = await loadRecordsIndexWithClient(runtime.supabase, runtime.familyId);
  if (index.error) {
    return { result: { error: index.error }, sources: [] as AssistantSource[] };
  }
  const people = scopedPeople(index.people, runtime.profileId);
  let profileId = runtime.profileId ?? null;
  if (profile.trim()) {
    const resolved = resolveProfiles(people, profile);
    if (resolved.ambiguous) {
      return {
        result: {
          total: 0,
          ambiguous: true,
          message: "Mai multe persoane se potrivesc. Clarifică despre cine întrebi.",
          candidates: resolved.ambiguous.map((person) => person.display_name),
          records: [],
        },
        sources: [],
      };
    }
    if (resolved.none || !resolved.match) {
      return {
        result: {
          total: 0,
          error: `Nu am găsit persoana „${profile.trim()}” în familie.`,
          records: [],
        },
        sources: [],
      };
    }
    profileId = resolved.match.id;
  }

  const terms = fold(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length >= 3)
    .slice(0, 8);
  const matchedIds = index.records
    .filter((record) => !profileId || record.profileId === profileId)
    .filter((record) => !category || matchesCategory(record.category, record.title, category))
    .filter((record) => {
      const start = /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : period.from ?? "";
      const end = /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : period.to ?? "";
      if (start && record.date && record.date < start) return false;
      if (end && record.date && record.date > end) return false;
      if (terms.length === 0) return true;
      return terms.some(
        (term) =>
          record.search.includes(term) ||
          (term.length >= 6 && record.search.includes(term.slice(0, 5))),
      );
    })
    .slice(0, 40)
    .map((record) => record.id);

  const catalog = await loadCatalog(runtime, {
    question: query,
    recordIds: matchedIds,
    period: {
      from: /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : period.from,
      to: /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : period.to,
    },
  });
  if (catalog.error) {
    return { result: { error: catalog.error }, sources: [] };
  }
  const result = searchCatalog(
    catalog.records,
    {
      query,
      profile,
      category,
      from,
      to,
      limit: argLimit(args, 12),
    },
    catalog.people,
  );
  const sources: AssistantSource[] = [];
  for (const item of result.records) {
    const record = catalog.records.find((row) => row.id === item.id);
    if (record) sources.push(asSource(record));
  }
  return { result: result as Record<string, unknown>, sources };
}

async function readRecords(runtime: ToolRuntime, args: Record<string, unknown>) {
  const ids = [
    ...(Array.isArray(args.ids) ? args.ids : []),
    args.id,
  ]
    .filter((id): id is string => typeof id === "string" && id.length > 0)
    .slice(0, MAX_READ_IDS);
  if (ids.length === 0) {
    return { result: { error: "Trimite id sau ids." }, sources: [] };
  }
  const catalog = await loadCatalog(runtime, { recordIds: ids.filter((id) => !id.startsWith("health:")) });
  if (catalog.error) {
    return { result: { error: catalog.error }, sources: [] };
  }
  const found = ids
    .map((id) => catalog.records.find((record) => record.id === id))
    .filter((record): record is CatalogRecord => Boolean(record));
  if (found.length === 0) {
    return { result: { error: "Înregistrarea nu este în dosar." }, sources: [] };
  }
  return {
    result: {
      records: found.map(readRecordPayload),
    },
    sources: found.map(asSource),
  };
}

async function compareLabHistory(runtime: ToolRuntime, args: Record<string, unknown>) {
  const query = argString(args, "query");
  const profile = argString(args, "profile");
  const from = argString(args, "from");
  const to = argString(args, "to");
  const [profiles, labs] = await Promise.all([
    loadAccessibleProfiles(runtime.supabase, runtime.familyId),
    fetchAllLabs(runtime.supabase),
  ]);
  if (profiles.error || labs.error) {
    return { result: { error: "Analizele nu au putut fi încărcate." }, sources: [] };
  }
  const people = scopedPeople(profiles.people, runtime.profileId);
  const names = new Map(people.map((person) => [person.id, person.display_name]));
  const records: CatalogRecord[] = (labs.data ?? [])
    .filter((row) => names.has(row.profile_id))
    .map((row) => ({
      id: row.source_document_id || row.id,
      profileId: row.profile_id,
      profileName: names.get(row.profile_id) ?? "Profil",
      date: row.sample_date,
      category: "Analiză",
      title: ["Analiză", row.test_name].filter(Boolean).join(" · "),
      fields: "",
      text: "",
      fullText: "",
      files: [],
      href: `/records/${row.source_document_id || row.id}`,
      labs: [
        {
          name: row.test_name,
          value: row.result_value,
          unit: row.unit,
          text: row.result_text,
          date: row.sample_date,
          referenceMin: row.reference_min,
          referenceMax: row.reference_max,
          referenceText: row.reference_text,
          laboratory: row.laboratory,
        },
      ],
    }));
  const result = compareLabs(
    records,
    {
      query,
      profile,
      from,
      to,
      limit: argLimit(args, 20),
    },
    people,
  );
  const sources: AssistantSource[] = [];
  if ("results" in result && Array.isArray(result.results)) {
    for (const item of result.results) {
      const record = records.find((row) => row.id === item.id);
      if (record) sources.push(asSource(record));
    }
  }
  return { result: result as Record<string, unknown>, sources };
}

async function healthCard(runtime: ToolRuntime, args: Record<string, unknown>) {
  const profiles = await loadAccessibleProfiles(runtime.supabase, runtime.familyId);
  if (profiles.error) {
    return { result: { error: "Cardul de urgență nu a putut fi încărcat." }, sources: [] };
  }
  const people = scopedPeople(profiles.people, runtime.profileId);
  const catalog = await loadCatalog(runtime);
  const records = catalog.error ? [] : catalog.records;
  const result = readHealthCard(records, people, argString(args, "profile"));
  const sources: AssistantSource[] = [];
  if ("records" in result && Array.isArray(result.records)) {
    for (const item of result.records) {
      sources.push({
        id: item.id,
        title: item.title,
        date: null,
        profile: item.profile,
        href: item.href,
      });
    }
  }
  return { result: result as Record<string, unknown>, sources };
}

export async function executeTool(
  runtime: ToolRuntime,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolCallResult> {
  if (name === CONTEXT_TOOL) {
    return { result: (await getMedicalContext(runtime)) as Record<string, unknown>, sources: [] };
  }
  if (name === "search_records") {
    return searchRecords(runtime, args);
  }
  if (name === "read_record") {
    return readRecords(runtime, args);
  }
  if (name === "compare_labs") {
    return compareLabHistory(runtime, args);
  }
  if (name === "read_health_card") {
    return healthCard(runtime, args);
  }
  return { result: { error: "Unealtă necunoscută." }, sources: [] };
}

export async function resolveFamilyId(
  supabase: SupabaseClient,
  uid: string,
): Promise<{ familyId: string | null; error: string | null }> {
  const { data, error } = await supabase
    .from("family_members")
    .select("family_id")
    .eq("user_id", uid);
  if (error) {
    return { familyId: null, error: "Familia nu a putut fi încărcată." };
  }
  const memberships = (data ?? []) as { family_id: string }[];
  if (memberships.length === 0) {
    return { familyId: null, error: "Contul nu aparține unei familii." };
  }
  if (memberships.length > 1) {
    return { familyId: null, error: "Contul este în mai multe familii." };
  }
  return { familyId: memberships[0].family_id, error: null };
}
