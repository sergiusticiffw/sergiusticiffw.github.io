import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  contentTerms,
  fieldLines,
  matchesPeriod,
  redactIndex,
  type CatalogLab,
  type CatalogPerson,
  type CatalogRecord,
} from "@/lib/assistant/catalog-pure";
import { buildMedicalDigest } from "@/lib/assistant/medical-digest";
import {
  MONTHS,
  fold,
} from "@/lib/assistant/query";
import { applyRecordsIndexCache } from "@/lib/data-cache";
import { manualNote } from "@/lib/manual-note";
import { parseRecordCategory } from "@/lib/record-category";
import { createClient } from "@/lib/supabase/server";

export { parsePeriodHints, resolveProfiles } from "@/lib/assistant/query";
export {
  compareLabs,
  labFlag,
  readHealthCard,
  readRecordPayload,
  redactSensitive,
  searchCatalog,
  type CatalogLab,
  type CatalogPerson,
  type CatalogRecord,
} from "@/lib/assistant/catalog-pure";

function missingColumn(code: string | undefined) {
  return code === "42703" || code === "PGRST204";
}

function missingFunction(code: string | undefined, message?: string) {
  return (
    code === "PGRST202" ||
    code === "42883" ||
    /could not find the function/i.test(message ?? "")
  );
}

const PROFILE_SELECT =
  "id, family_id, display_name, birth_date, allergies, no_known_allergies, chronic_conditions, current_medications, blood_type, emergency_notes, emergency_contact_name, emergency_contact_phone, family_doctor, family_doctor_phone";

const PROFILE_SELECT_BASIC =
  "id, family_id, display_name, allergies, chronic_conditions, blood_type, emergency_notes";

/**
 * People the caller may see. Prefers the safe RPC so OAuth tokens (blocked from
 * `profiles` by restrictive RLS) still work; falls back to the table before that
 * migration is applied.
 */
export async function loadAccessibleProfiles(
  supabase: SupabaseClient,
  familyId: string,
): Promise<{ people: CatalogPerson[]; error: { code?: string; message?: string } | null }> {
  const rpc = await supabase.rpc("integration_profiles");
  if (!rpc.error) {
    const people = ((rpc.data ?? []) as (CatalogPerson & { family_id?: string })[])
      .filter((row) => !row.family_id || row.family_id === familyId)
      .map((row) => {
        const { family_id: _familyId, ...person } = row;
        void _familyId;
        return person;
      });
    return { people, error: null };
  }
  if (!missingFunction(rpc.error.code, rpc.error.message)) {
    console.error("loadAccessibleProfiles", rpc.error.code);
    return { people: [], error: rpc.error };
  }

  const full = await supabase
    .from("profiles")
    .select(PROFILE_SELECT)
    .eq("family_id", familyId)
    .order("display_name", { ascending: true });
  if (!full.error) {
    return { people: (full.data ?? []) as CatalogPerson[], error: null };
  }
  if (!missingColumn(full.error.code)) {
    return { people: [], error: full.error };
  }
  const basic = await supabase
    .from("profiles")
    .select(PROFILE_SELECT_BASIC)
    .eq("family_id", familyId)
    .order("display_name", { ascending: true });
  if (basic.error && !missingColumn(basic.error.code)) {
    return { people: [], error: basic.error };
  }
  if (!basic.error) {
    return { people: (basic.data ?? []) as CatalogPerson[], error: null };
  }
  const names = await supabase
    .from("profiles")
    .select("id, display_name")
    .eq("family_id", familyId)
    .order("display_name", { ascending: true });
  return {
    people: (names.data ?? []) as CatalogPerson[],
    error: names.error,
  };
}


/** Cap OCR digest used when searching the catalog. */
const MAX_SEARCH_TEXT = 3500;
/** Cap OCR digest returned when reading a record into the model. */
const MAX_READ_TEXT = 12_000;
/** Raw OCR joined before digest (keeps room for conclusions past page 1). */
const MAX_RAW_OCR = 60_000;
/** Cap catalog size for large families (newest first after sort). */
const MAX_CATALOG_RECORDS = 80;
/** Soft cap on documents fetched before grouping. */
const MAX_DOCUMENTS_FETCH = 200;

function scannedText(values: (string | null | undefined)[]) {
  return redactIndex(
    values
      .map((value) => String(value ?? "").trim())
      .filter(Boolean)
      .join("\n\n"),
  ).slice(0, MAX_RAW_OCR);
}

function digestForAssistant(values: (string | null | undefined)[], max: number) {
  return buildMedicalDigest(scannedText(values), max);
}

function inferDateFromText(value: string): string | null {
  const iso = value.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  const dmy = value.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/);
  if (!dmy) {
    return null;
  }
  const day = Number(dmy[1]);
  const month = Number(dmy[2]);
  const year = Number(dmy[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function documentHref(documentId: string) {
  return `/records/${documentId}`;
}

function profileHref(profileId: string) {
  return `/profiles/${profileId}`;
}

const MAX_MATCHED_RECORDS = 40;

export type CatalogOptions = {
  /** Only this person's records are loaded, before any limit applies. */
  profileId?: string | null;
  /** The question; older records matching its terms are added. */
  question?: string;
  /** A record that must be in the catalog. */
  recordId?: string | null;
  /** Extra record IDs that must be loaded even when older than the recent window. */
  recordIds?: string[];
};

export async function loadMedicalCatalog(
  supabase: SupabaseClient,
  familyId: string,
  period?: { from?: string; to?: string },
  options: CatalogOptions = {},
): Promise<{
  records: CatalogRecord[];
  people: CatalogPerson[];
  error: string | null;
  /** Records in the dosar that did not fit in this catalog. */
  omitted?: number;
}> {
  const scopeId = options.profileId ?? null;
  function scoped<Q>(query: Q): Q {
    if (!scopeId) return query;
    const filterable = query as unknown as { eq: (column: string, value: string) => Q };
    return filterable.eq("profile_id", scopeId);
  }
  const periodFrom =
    period?.from && /^\d{4}-\d{2}-\d{2}$/.test(period.from) ? period.from : "";
  const periodTo =
    period?.to && /^\d{4}-\d{2}-\d{2}$/.test(period.to) ? period.to : "";

  const documentSelect =
    "id, profile_id, original_filename, document_date, category, title, record_id, extracted_text, created_at";

  const recentDocumentsQuery = scoped(
    supabase.from("medical_documents").select(documentSelect),
  )
    .order("document_date", { ascending: false, nullsFirst: false })
    .limit(MAX_DOCUMENTS_FETCH);

  const periodDocumentsQuery =
    periodFrom || periodTo
      ? (() => {
          let query = scoped(
            supabase.from("medical_documents").select(documentSelect),
          )
            .order("document_date", { ascending: false })
            .limit(MAX_DOCUMENTS_FETCH);
          if (periodFrom) {
            query = query.gte("document_date", periodFrom);
          }
          if (periodTo) {
            query = query.lte("document_date", periodTo);
          }
          return query;
        })()
      : null;

  const consultationSelect =
    "id, profile_id, source_document_id, consultation_date, doctor_name, clinic_name, specialty, summary, recommendations";
  const labSelect =
    "id, profile_id, source_document_id, test_name, sample_date, result_value, result_text, unit, reference_min, reference_max, reference_text, laboratory";

  const recentConsultationsQuery = scoped(
    supabase.from("consultations").select(consultationSelect),
  )
    .order("consultation_date", { ascending: false })
    .limit(MAX_DOCUMENTS_FETCH);
  const periodConsultationsQuery =
    periodFrom || periodTo
      ? (() => {
          let query = scoped(
            supabase.from("consultations").select(consultationSelect),
          )
            .order("consultation_date", { ascending: false })
            .limit(MAX_CATALOG_RECORDS);
          if (periodFrom) {
            query = query.gte("consultation_date", periodFrom);
          }
          if (periodTo) {
            query = query.lte("consultation_date", periodTo);
          }
          return query;
        })()
      : null;

  const recentLabsQuery = scoped(supabase.from("lab_tests").select(labSelect))
    .order("sample_date", { ascending: false })
    .limit(400);
  const periodLabsQuery =
    periodFrom || periodTo
      ? (() => {
          let query = scoped(supabase.from("lab_tests").select(labSelect))
            .order("sample_date", { ascending: false })
            .limit(MAX_CATALOG_RECORDS);
          if (periodFrom) {
            query = query.gte("sample_date", periodFrom);
          }
          if (periodTo) {
            query = query.lte("sample_date", periodTo);
          }
          return query;
        })()
      : null;

  const emptyResult = Promise.resolve({ data: null, error: null });

  const [
    profilesResult,
    documentsResult,
    periodDocumentsResult,
    consultationsResult,
    periodConsultationsResult,
    labsResult,
    periodLabsResult,
  ] = await Promise.all([
    loadAccessibleProfiles(supabase, familyId),
    recentDocumentsQuery,
    periodDocumentsQuery ?? emptyResult,
    recentConsultationsQuery,
    periodConsultationsQuery ?? emptyResult,
    recentLabsQuery,
    periodLabsQuery ?? emptyResult,
  ]);

  function mergeRows<T extends { id: string }>(
    ...groups: (T[] | null | undefined)[]
  ) {
    const byId = new Map<string, T>();
    for (const group of groups) {
      for (const row of group ?? []) {
        byId.set(row.id, row);
      }
    }
    return [...byId.values()];
  }

  // Older records that match the question, plus a pinned record.
  const index = await loadRecordsIndexWithClient(supabase, familyId).catch(() => ({
    records: [] as RecordIndexItem[],
    people: [] as CatalogPerson[],
    error: "index",
  }));
  const indexed = index.error
    ? []
    : index.records.filter((item) => !scopeId || item.profileId === scopeId);
  const personTerms = new Set(
    index.people.flatMap((person) => fold(person.display_name).split(/[^\p{L}\p{N}]+/u)),
  );
  const terms = contentTerms(options.question ?? "").filter(
    (term) => !personTerms.has(term),
  );
  const matchedIds = new Set<string>();
  if (terms.length > 0) {
    indexed
      .map((item) => ({
        id: item.id,
        hits: terms.filter(
          (term) =>
            item.search.includes(term) ||
            (term.length >= 6 && item.search.includes(term.slice(0, 5))),
        ).length,
      }))
      .filter((item) => item.hits > 0)
      .sort((left, right) => right.hits - left.hits)
      .slice(0, MAX_MATCHED_RECORDS)
      .forEach((item) => matchedIds.add(item.id));
  }
  const pinnedId = options.recordId ?? null;
  if (pinnedId) {
    matchedIds.add(pinnedId);
  }
  for (const extraId of options.recordIds ?? []) {
    if (/^[0-9a-f-]{36}$/i.test(extraId)) {
      matchedIds.add(extraId);
    }
  }
  const extraIds = [...matchedIds];
  const [extraDocuments, extraConsultations, extraLabs] =
    extraIds.length > 0
      ? await Promise.all([
          scoped(supabase.from("medical_documents").select(documentSelect)).or(
            `id.in.(${extraIds.join(",")}),record_id.in.(${extraIds.join(",")})`,
          ),
          scoped(supabase.from("consultations").select(consultationSelect)).or(
            `id.in.(${extraIds.join(",")}),source_document_id.in.(${extraIds.join(",")})`,
          ),
          scoped(supabase.from("lab_tests").select(labSelect)).or(
            `id.in.(${extraIds.join(",")}),source_document_id.in.(${extraIds.join(",")})`,
          ),
        ])
      : [null, null, null];

  const documentsError = documentsResult.error ?? periodDocumentsResult.error;
  const documentsData = mergeRows(
    documentsResult.data,
    periodDocumentsResult.data,
    extraDocuments?.data,
  );
  if (missingColumn(documentsError?.code)) {
    return {
      records: [],
      people: [],
      error:
        "Aplică migrațiile pentru titlu, text extras și imaginile din înregistrare.",
    };
  }

  const profilesError = profilesResult.error;
  const profilesData = profilesResult.people;

  let consultationsError =
    consultationsResult.error ?? periodConsultationsResult.error;
  let consultationsData = mergeRows(
    consultationsResult.data,
    periodConsultationsResult.data,
    extraConsultations?.data,
  );
  if (missingColumn(consultationsError?.code)) {
    const retry = await supabase
      .from("consultations")
      .select(
        "id, profile_id, source_document_id, consultation_date, doctor_name, summary",
      )
      .order("consultation_date", { ascending: false });
    consultationsError = retry.error;
    consultationsData = (retry.data ?? []).map((row) => ({
      ...row,
      clinic_name: null,
      specialty: null,
      recommendations: null,
    }));
  }

  let labsError = labsResult.error ?? periodLabsResult.error;
  let labsData = mergeRows(labsResult.data, periodLabsResult.data, extraLabs?.data);
  if (missingColumn(labsError?.code)) {
    const retry = await supabase
      .from("lab_tests")
      .select(
        "id, profile_id, source_document_id, test_name, sample_date, result_text",
      )
      .order("sample_date", { ascending: false });
    labsError = retry.error;
    labsData = (retry.data ?? []).map((row) => ({
      ...row,
      result_value: null,
      unit: null,
      reference_min: null,
      reference_max: null,
      reference_text: null,
      laboratory: null,
    }));
  }

  const listError =
    profilesError ??
    documentsError ??
    consultationsError ??
    labsError;
  if (listError) {
    console.error("loadMedicalCatalog", listError.code);
    return {
      records: [],
      people: [],
      error: "Documentele nu au putut fi încărcate.",
    };
  }

  const profiles = ((profilesData ?? []) as CatalogPerson[])
    .filter((profile) => !scopeId || profile.id === scopeId);
  const names = new Map(profiles.map((profile) => [profile.id, profile.display_name]));
  const profileIds = new Set(profiles.map((profile) => profile.id));

  const noteMeta = await loadNoteMeta(
    supabase,
    (consultationsData ?? [])
      .filter((row) => !row.source_document_id)
      .map((row) => row.id as string),
  );

  const consultations = ((consultationsData ?? []) as {
    id: string;
    profile_id: string;
    source_document_id: string | null;
    consultation_date: string;
    doctor_name: string | null;
    clinic_name: string | null;
    specialty: string | null;
    summary: string | null;
    recommendations: string | null;
  }[]).filter((item) => profileIds.has(item.profile_id));

  const labs = ((labsData ?? []) as {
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
  }[]).filter((item) => profileIds.has(item.profile_id));

  const documents = ((documentsData ?? []) as {
    id: string;
    profile_id: string;
    original_filename: string;
    document_date: string | null;
    category: string | null;
    title: string | null;
    record_id: string | null;
    extracted_text?: string | null;
    created_at?: string | null;
  }[]).filter((item) => profileIds.has(item.profile_id));

  const records: CatalogRecord[] = [];

  for (const person of profiles) {
    const fields = fieldLines([
      ["Persoană", person.display_name],
      ["Data nașterii", person.birth_date],
      ["Grup sanguin", person.blood_type],
      [
        "Alergii",
        person.allergies || (person.no_known_allergies ? "Fără alergii cunoscute" : null),
      ],
      ["Medicamente curente", person.current_medications],
      ["Medic de familie", person.family_doctor],
      ["Telefon medic", person.family_doctor_phone],
      ["Contact urgență", person.emergency_contact_name],
      ["Telefon urgență", person.emergency_contact_phone],
      ["Boli cronice", person.chronic_conditions],
      ["Note urgență", person.emergency_notes],
    ]);
    if (!fields) {
      continue;
    }
    records.push({
      id: `health:${person.id}`,
      profileId: person.id,
      profileName: person.display_name,
      date: null,
      category: "Urgență",
      title: `Card de urgență · ${person.display_name}`,
      fields,
      text: "",
      fullText: "",
      files: [],
      href: profileHref(person.id),
      labs: [],
    });
  }

  for (const item of documents.filter(
    (row) =>
      !row.record_id &&
      row.category !== "Asigurare" &&
      row.category !== "Act",
  )) {
    const files = [item, ...documents.filter((file) => file.record_id === item.id)];
    const consultation =
      consultations.find((row) => row.source_document_id === item.id) ?? null;
    const linkedLabs = labs.filter((row) => row.source_document_id === item.id);
    const title =
      item.title?.trim() ||
      [item.category, files.length > 1 ? `${files.length} fișiere` : item.original_filename]
        .filter(Boolean)
        .join(" · ");
    const ocrParts = files.map((file) => file.extracted_text);
    const fullText = digestForAssistant(ocrParts, MAX_READ_TEXT);
    const searchText = digestForAssistant(ocrParts, MAX_SEARCH_TEXT);
    const createdDay = item.created_at?.slice(0, 10) || null;
    const date =
      item.document_date ||
      inferDateFromText(
        `${item.title ?? ""}\n${files.map((file) => file.extracted_text ?? "").join("\n")}`,
      ) ||
      (/^\d{4}-\d{2}-\d{2}$/.test(createdDay ?? "") ? createdDay : null);
    const recordLabs: CatalogLab[] = linkedLabs.map((lab) => ({
      name: lab.test_name,
      value: lab.result_value,
      unit: lab.unit,
      text: lab.result_text,
      date: lab.sample_date || date,
      referenceMin: lab.reference_min,
      referenceMax: lab.reference_max,
      referenceText: lab.reference_text,
      laboratory: lab.laboratory,
    }));
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date,
      category: item.category,
      title,
      fields: fieldLines([
        ["Persoană", names.get(item.profile_id)],
        ["Data", date],
        ["Titlu", title],
        ["Categorie", item.category],
        ["Fișier", files.map((file) => file.original_filename).join(", ")],
        ["Medic", consultation?.doctor_name],
        ["Clinică", consultation?.clinic_name],
        ["Specialitate", consultation?.specialty],
        ["Rezumat", consultation?.summary],
        ["Recomandări", consultation?.recommendations],
        [
          "Analize",
          linkedLabs
            .map((lab) =>
              [lab.test_name, lab.result_value, lab.unit, lab.result_text]
                .filter((part) => part !== null && part !== "")
                .join(" "),
            )
            .join("; "),
        ],
      ]),
      text: searchText,
      fullText,
      files: files.map((file) => file.original_filename),
      href: documentHref(item.id),
      labs: recordLabs,
    });
  }

  for (const item of consultations.filter((row) => !row.source_document_id)) {
    const meta = noteMeta.get(item.id);
    const category = parseRecordCategory(meta?.category);
    const { title } = manualNote({ ...item, ...meta });
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date: item.consultation_date,
      category,
      title,
      fields: fieldLines([
        ["Persoană", names.get(item.profile_id)],
        ["Data", item.consultation_date],
        ["Titlu", title],
        ["Categorie", category],
        ["Medic", item.doctor_name],
        ["Clinică", item.clinic_name],
        ["Specialitate", item.specialty],
        ["Rezumat", item.summary],
        ["Recomandări", item.recommendations],
      ]),
      text: "",
      fullText: "",
      files: [],
      href: documentHref(item.id),
      labs: [],
    });
  }

  for (const item of labs.filter((row) => !row.source_document_id)) {
    const title = ["Analiză", item.test_name].filter(Boolean).join(" · ");
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date: item.sample_date,
      category: "Analize",
      title,
      fields: fieldLines([
        ["Persoană", names.get(item.profile_id)],
        ["Data", item.sample_date],
        ["Titlu", title],
        ["Analiză", item.test_name],
        ["Valoare", item.result_value],
        ["Unitate", item.unit],
        ["Rezultat", item.result_text],
        ["Referință", item.reference_text],
        ["Laborator", item.laboratory],
      ]),
      text: "",
      fullText: "",
      files: [],
      href: documentHref(item.id),
      labs: [
        {
          name: item.test_name,
          value: item.result_value,
          unit: item.unit,
          text: item.result_text,
          date: item.sample_date,
          referenceMin: item.reference_min,
          referenceMax: item.reference_max,
          referenceText: item.reference_text,
          laboratory: item.laboratory,
        },
      ],
    });
  }

  records.sort((left, right) => {
    if (left.date === right.date) {
      return left.title.localeCompare(right.title, "ro");
    }
    if (!left.date) {
      return 1;
    }
    if (!right.date) {
      return -1;
    }
    return right.date.localeCompare(left.date);
  });

  // Keep period matches even when the family has many newer records.
  const periodCap = Math.max(MAX_CATALOG_RECORDS, 150);
  const cards = records.filter((record) => record.id.startsWith("health:"));
  const dated = records.filter((record) => !record.id.startsWith("health:"));
  const selected =
    periodFrom || periodTo
      ? (() => {
          const inPeriod = dated.filter((record) =>
            matchesPeriod(record, periodFrom, periodTo),
          );
          const inPeriodIds = new Set(inPeriod.map((item) => item.id));
          const extras = dated.filter((record) => !inPeriodIds.has(record.id));
          return [...inPeriod, ...extras].slice(0, periodCap);
        })()
      : dated.slice(0, MAX_CATALOG_RECORDS);
  const chosen = new Set(selected.map((record) => record.id));
  const matched = dated.filter(
    (record) => matchedIds.has(record.id) && !chosen.has(record.id),
  );
  const included = [...selected, ...matched];
  const total = Math.max(indexed.length, dated.length);

  return {
    records: [...cards, ...included],
    people: profiles,
    error: null,
    omitted: Math.max(0, total - included.length),
  };
}

export type RecordIndexItem = {
  id: string;
  profileId: string;
  profileName: string;
  date: string | null;
  title: string;
  category: string | null;
  snippet: string;
  doctorName: string | null;
  specialty: string | null;
  clinicName?: string | null;
  search: string;
  fileCount: number;
};

function indexSearch(value: string) {
  return fold(redactIndex(value)).slice(0, 500);
}

const INDEX_PAGE = 500;

type PageResult = { data: unknown[] | null; error: { code?: string } | null };

/** Reads every row of a query in pages, so older records are never dropped. */
async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<PageResult>,
): Promise<{ data: T[]; error: { code?: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += INDEX_PAGE) {
    const result = await page(from, from + INDEX_PAGE - 1);
    if (result.error) {
      return { data: [], error: result.error };
    }
    const batch = (result.data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < INDEX_PAGE) {
      return { data: rows, error: null };
    }
  }
}

type NoteMeta = { title: string | null; category: string | null };

/** Title and category of manual notes; empty before that migration. */
async function loadNoteMeta(supabase: SupabaseClient, ids: string[]) {
  const meta = new Map<string, NoteMeta>();
  for (let start = 0; start < ids.length; start += 100) {
    const result = await supabase
      .from("consultations")
      .select("id, title, category")
      .in("id", ids.slice(start, start + 100));
    if (result.error) {
      break;
    }
    for (const row of (result.data ?? []) as (NoteMeta & { id: string })[]) {
      meta.set(row.id, { title: row.title, category: row.category });
    }
  }
  return meta;
}

type IndexDocument = {
  id: string;
  profile_id: string;
  original_filename: string;
  document_date: string | null;
  category: string | null;
  title: string | null;
  record_id: string | null;
};

type IndexConsultation = {
  id: string;
  profile_id: string;
  source_document_id: string | null;
  consultation_date: string;
  doctor_name: string | null;
  clinic_name?: string | null;
  specialty?: string | null;
  summary: string | null;
  title?: string | null;
  category?: string | null;
};

type IndexLab = {
  id: string;
  profile_id: string;
  source_document_id: string | null;
  test_name: string;
  category: string | null;
  sample_date: string | null;
  laboratory?: string | null;
};

async function loadIndexConsultations(supabase: SupabaseClient) {
  const base =
    "id, profile_id, source_document_id, consultation_date, doctor_name, summary";
  const attempts = [
    `${base}, clinic_name, specialty, title, category`,
    `${base}, clinic_name, specialty`,
    base,
  ];
  let result: { data: IndexConsultation[]; error: { code?: string } | null } = {
    data: [],
    error: null,
  };
  for (const columns of attempts) {
    result = await fetchAll<IndexConsultation>((from, to) =>
      supabase
        .from("consultations")
        .select(columns)
        .order("consultation_date", { ascending: false })
        .order("id")
        .range(from, to),
    );
    if (!missingColumn(result.error?.code)) {
      return result;
    }
  }
  return result;
}

export async function loadRecordsIndex(familyId: string): Promise<{
  records: RecordIndexItem[];
  people: CatalogPerson[];
  error: string | null;
}> {
  "use cache: private";
  applyRecordsIndexCache();
  const supabase = await createClient();
  return loadRecordsIndexWithClient(supabase, familyId);
}

export async function loadRecordsIndexWithClient(
  supabase: SupabaseClient,
  familyId: string,
): Promise<{
  records: RecordIndexItem[];
  people: CatalogPerson[];
  error: string | null;
}> {
  const [profilesResult, documentsResult, consultationsResult, labsResult] =
    await Promise.all([
      loadAccessibleProfiles(supabase, familyId),
      fetchAll<IndexDocument>((from, to) =>
        supabase
          .from("medical_documents")
          .select("id, profile_id, original_filename, document_date, category, title, record_id")
          .order("document_date", { ascending: false, nullsFirst: false })
          .order("id")
          .range(from, to),
      ),
      loadIndexConsultations(supabase),
      fetchAll<IndexLab>((from, to) =>
        supabase
          .from("lab_tests")
          .select(
            "id, profile_id, source_document_id, test_name, category, sample_date, laboratory",
          )
          .order("sample_date", { ascending: false, nullsFirst: false })
          .order("id")
          .range(from, to),
      ),
    ]);

  if (missingColumn(documentsResult.error?.code)) {
    return {
      records: [],
      people: [],
      error:
        "Aplică migrațiile pentru titlu și imaginile din înregistrare.",
    };
  }

  let labs = labsResult;
  if (missingColumn(labs.error?.code)) {
    labs = await fetchAll<IndexLab>((from, to) =>
      supabase
        .from("lab_tests")
        .select("id, profile_id, source_document_id, test_name, category, sample_date")
        .order("sample_date", { ascending: false, nullsFirst: false })
        .order("id")
        .range(from, to),
    );
  }

  const listError =
    profilesResult.error ??
    documentsResult.error ??
    consultationsResult.error ??
    labs.error;
  if (listError) {
    console.error("loadRecordsIndex", listError.code);
    return {
      records: [],
      people: [],
      error: "Documentele nu au putut fi încărcate.",
    };
  }

  const profiles = profilesResult.people;
  const names = new Map(profiles.map((profile) => [profile.id, profile.display_name]));

  const consultations = consultationsResult.data.filter((item) =>
    names.has(item.profile_id),
  );
  const labRows = labs.data.filter((item) => names.has(item.profile_id));
  const documents = documentsResult.data.filter((item) => names.has(item.profile_id));

  const attachments = new Map<string, IndexDocument[]>();
  for (const file of documents) {
    if (file.record_id) {
      const list = attachments.get(file.record_id) ?? [];
      list.push(file);
      attachments.set(file.record_id, list);
    }
  }
  const linkedConsultations = new Map<string, IndexConsultation>();
  for (const row of consultations) {
    if (row.source_document_id && !linkedConsultations.has(row.source_document_id)) {
      linkedConsultations.set(row.source_document_id, row);
    }
  }
  const linkedLabs = new Map<string, string[]>();
  for (const row of labRows) {
    if (row.source_document_id) {
      const list = linkedLabs.get(row.source_document_id) ?? [];
      list.push(row.test_name);
      linkedLabs.set(row.source_document_id, list);
    }
  }

  const records: RecordIndexItem[] = [];

  for (const item of documents) {
    if (item.record_id || item.category === "Asigurare" || item.category === "Act") {
      continue;
    }
    const files = [item, ...(attachments.get(item.id) ?? [])];
    const consultation = linkedConsultations.get(item.id) ?? null;
    const labNames = linkedLabs.get(item.id) ?? [];
    const title =
      item.title?.trim() ||
      [item.category, files.length > 1 ? `${files.length} fișiere` : item.original_filename]
        .filter(Boolean)
        .join(" · ");
    const snippet = redactIndex(
      [consultation?.summary, labNames.join(" ")].filter(Boolean).join(" "),
    ).slice(0, 220);
    const category = parseRecordCategory(
      item.category || (labNames.length > 0 ? "Analiză" : "Consultație"),
    );
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date: item.document_date,
      title,
      category,
      snippet,
      doctorName: consultation?.doctor_name?.trim() || null,
      specialty: consultation?.specialty?.trim() || null,
      clinicName: consultation?.clinic_name?.trim() || null,
      search: indexSearch(
        [
          title,
          category,
          names.get(item.profile_id) ?? "",
          consultation?.doctor_name,
          consultation?.clinic_name,
          consultation?.specialty,
          snippet,
          files.map((file) => file.original_filename).join(" "),
        ]
          .filter(Boolean)
          .join(" "),
      ),
      fileCount: files.length,
    });
  }

  for (const item of consultations) {
    if (item.source_document_id) {
      continue;
    }
    const category = parseRecordCategory(item.category);
    const note = manualNote(item);
    const snippet = redactIndex(note.body).slice(0, 220);
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date: item.consultation_date,
      title: note.title,
      category,
      snippet,
      doctorName: item.doctor_name?.trim() || null,
      specialty: item.specialty?.trim() || null,
      clinicName: item.clinic_name?.trim() || null,
      search: indexSearch(
        [
          note.title,
          category,
          names.get(item.profile_id) ?? "",
          item.doctor_name,
          item.clinic_name,
          item.specialty,
          snippet,
        ]
          .filter(Boolean)
          .join(" "),
      ),
      fileCount: 0,
    });
  }

  for (const item of labRows) {
    if (item.source_document_id) {
      continue;
    }
    const category = parseRecordCategory(item.category || "Analiză");
    const title = ["Analiză", item.test_name].filter(Boolean).join(" · ");
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date: item.sample_date,
      title,
      category,
      snippet: "",
      doctorName: null,
      specialty: null,
      clinicName: item.laboratory?.trim() || null,
      search: indexSearch(
        [title, category, names.get(item.profile_id) ?? "", item.laboratory]
          .filter(Boolean)
          .join(" "),
      ),
      fileCount: 0,
    });
  }

  records.sort((left, right) => {
    if (left.date === right.date) {
      return left.title.localeCompare(right.title, "ro");
    }
    if (!left.date) {
      return 1;
    }
    if (!right.date) {
      return -1;
    }
    return right.date.localeCompare(left.date);
  });

  return { records, people: profiles, error: null };
}

export type LatestRecord = { id: string; title: string; date: string | null };

/** The newest record of each person, independent of the family's recent list. */
export async function loadLatestByPerson(
  familyId: string,
  personIds: string[],
): Promise<{ latest: Record<string, LatestRecord>; error: string | null }> {
  "use cache: private";
  applyRecordsIndexCache();
  const supabase = await createClient();
  const allowed = await supabase.from("profiles").select("id").eq("family_id", familyId);
  if (allowed.error) {
    console.error("loadLatestByPerson", allowed.error.code);
    return { latest: {}, error: "Istoricul nu a putut fi încărcat." };
  }
  const visible = new Set(((allowed.data ?? []) as { id: string }[]).map((row) => row.id));
  const latest: Record<string, LatestRecord> = {};
  let failed = false;

  await Promise.all(
    personIds
      .filter((id) => visible.has(id))
      .map(async (personId) => {
        const [documents, notes, labs] = await Promise.all([
          supabase
            .from("medical_documents")
            .select("id, title, category, original_filename, document_date")
            .eq("profile_id", personId)
            .is("record_id", null)
            .or("category.is.null,category.not.in.(Asigurare,Act)")
            .order("document_date", { ascending: false, nullsFirst: false })
            .limit(1),
          supabase
            .from("consultations")
            .select("id, doctor_name, summary, consultation_date")
            .eq("profile_id", personId)
            .is("source_document_id", null)
            .order("consultation_date", { ascending: false })
            .limit(1),
          supabase
            .from("lab_tests")
            .select("id, test_name, sample_date")
            .eq("profile_id", personId)
            .is("source_document_id", null)
            .order("sample_date", { ascending: false, nullsFirst: false })
            .limit(1),
        ]);
        if (documents.error || notes.error || labs.error) {
          failed = true;
          return;
        }
        const candidates: LatestRecord[] = [];
        const document = documents.data?.[0] as
          | {
              id: string;
              title: string | null;
              category: string | null;
              original_filename: string;
              document_date: string | null;
            }
          | undefined;
        if (document) {
          candidates.push({
            id: document.id,
            title:
              document.title?.trim() ||
              [document.category, document.original_filename].filter(Boolean).join(" · "),
            date: document.document_date,
          });
        }
        const note = notes.data?.[0] as
          | {
              id: string;
              doctor_name: string | null;
              summary: string | null;
              consultation_date: string;
            }
          | undefined;
        if (note) {
          const meta = (await loadNoteMeta(supabase, [note.id])).get(note.id);
          candidates.push({
            id: note.id,
            title: manualNote({ ...note, ...meta }).title,
            date: note.consultation_date,
          });
        }
        const lab = labs.data?.[0] as
          | { id: string; test_name: string; sample_date: string | null }
          | undefined;
        if (lab) {
          candidates.push({
            id: lab.id,
            title: ["Analiză", lab.test_name].filter(Boolean).join(" · "),
            date: lab.sample_date,
          });
        }
        candidates.sort((left, right) => (right.date ?? "").localeCompare(left.date ?? ""));
        if (candidates[0]) {
          latest[personId] = candidates[0];
        }
      }),
  );

  return {
    latest,
    error: failed ? "Istoricul nu a putut fi încărcat." : null,
  };
}

/**
 * Slim index for Acasă: a few recent rows, no OCR text.
 */
export async function loadRecentRecords(
  familyId: string,
  limit = 3,
): Promise<{
  records: RecordIndexItem[];
  error: string | null;
}> {
  "use cache: private";
  applyRecordsIndexCache();
  const pool = Math.max(limit * 4, 12);
  const supabase = await createClient();
  const [profilesResult, documentsResult, consultationsResult, labsResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, display_name")
        .eq("family_id", familyId)
        .order("display_name", { ascending: true }),
      supabase
        .from("medical_documents")
        .select(
          "id, profile_id, original_filename, document_date, category, title, record_id",
        )
        .is("record_id", null)
        .order("document_date", { ascending: false })
        .limit(pool),
      supabase
        .from("consultations")
        .select(
          "id, profile_id, source_document_id, consultation_date, doctor_name, specialty, summary",
        )
        .is("source_document_id", null)
        .order("consultation_date", { ascending: false })
        .limit(pool),
      supabase
        .from("lab_tests")
        .select(
          "id, profile_id, source_document_id, test_name, category, sample_date",
        )
        .is("source_document_id", null)
        .order("sample_date", { ascending: false })
        .limit(pool),
    ]);

  if (missingColumn(documentsResult.error?.code)) {
    return {
      records: [],
      error: "Aplică migrațiile pentru titlu și imaginile din înregistrare.",
    };
  }

  let consultationsData = consultationsResult.data;
  let consultationsError = consultationsResult.error;
  if (missingColumn(consultationsError?.code)) {
    const retry = await supabase
      .from("consultations")
      .select(
        "id, profile_id, source_document_id, consultation_date, doctor_name, summary",
      )
      .is("source_document_id", null)
      .order("consultation_date", { ascending: false })
      .limit(pool);
    consultationsError = retry.error;
    consultationsData = (retry.data ?? []).map((row) => ({
      ...row,
      specialty: null,
    }));
  }

  const listError =
    profilesResult.error ??
    documentsResult.error ??
    consultationsError ??
    labsResult.error;
  if (listError) {
    console.error("loadRecentRecords", listError.code);
    return { records: [], error: "Documentele nu au putut fi încărcate." };
  }

  const profiles = (profilesResult.data ?? []) as CatalogPerson[];
  const names = new Map(
    profiles.map((profile) => [profile.id, profile.display_name]),
  );
  const profileIds = new Set(profiles.map((profile) => profile.id));

  const documents = (
    (documentsResult.data ?? []) as {
      id: string;
      profile_id: string;
      original_filename: string;
      document_date: string | null;
      category: string | null;
      title: string | null;
      record_id: string | null;
    }[]
  ).filter(
    (item) =>
      profileIds.has(item.profile_id) &&
      item.category !== "Asigurare" &&
      item.category !== "Act",
  );

  const consultations = (
    (consultationsData ?? []) as {
      id: string;
      profile_id: string;
      source_document_id: string | null;
      consultation_date: string;
      doctor_name: string | null;
      specialty: string | null;
      summary: string | null;
    }[]
  ).filter((item) => profileIds.has(item.profile_id));

  const labs = (
    (labsResult.data ?? []) as {
      id: string;
      profile_id: string;
      source_document_id: string | null;
      test_name: string;
      category: string | null;
      sample_date: string | null;
    }[]
  ).filter((item) => profileIds.has(item.profile_id));

  const primaryIds = documents.map((doc) => doc.id);
  const fileCountByPrimary = new Map<string, number>();
  for (const id of primaryIds) {
    fileCountByPrimary.set(id, 1);
  }
  const linkedConsultations = new Map<
    string,
    { doctor_name: string | null; specialty: string | null }
  >();
  if (primaryIds.length > 0) {
    const [extras, linked] = await Promise.all([
      supabase
        .from("medical_documents")
        .select("id, record_id")
        .in("record_id", primaryIds),
      supabase
        .from("consultations")
        .select("source_document_id, doctor_name, specialty")
        .in("source_document_id", primaryIds),
    ]);
    if (!extras.error) {
      for (const row of (extras.data ?? []) as {
        id: string;
        record_id: string | null;
      }[]) {
        if (!row.record_id) continue;
        fileCountByPrimary.set(
          row.record_id,
          (fileCountByPrimary.get(row.record_id) ?? 1) + 1,
        );
      }
    }
    let linkedRows = linked.data;
    if (missingColumn(linked.error?.code)) {
      const retry = await supabase
        .from("consultations")
        .select("source_document_id, doctor_name")
        .in("source_document_id", primaryIds);
      linkedRows = (retry.data ?? []).map((row) => ({
        ...row,
        specialty: null,
      }));
    }
    for (const row of (linkedRows ?? []) as {
      source_document_id: string | null;
      doctor_name: string | null;
      specialty: string | null;
    }[]) {
      if (!row.source_document_id || linkedConsultations.has(row.source_document_id)) {
        continue;
      }
      linkedConsultations.set(row.source_document_id, {
        doctor_name: row.doctor_name,
        specialty: row.specialty,
      });
    }
  }

  const records: RecordIndexItem[] = [];

  for (const item of documents) {
    const title =
      item.title?.trim() ||
      [
        item.category,
        (fileCountByPrimary.get(item.id) ?? 1) > 1
          ? `${fileCountByPrimary.get(item.id)} fișiere`
          : item.original_filename,
      ]
        .filter(Boolean)
        .join(" · ");
    const category = parseRecordCategory(item.category || "Consultație");
    const consultation = linkedConsultations.get(item.id);
    const doctorName = consultation?.doctor_name?.trim() || null;
    const specialty = consultation?.specialty?.trim() || null;
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date: item.document_date,
      title,
      category,
      snippet: "",
      doctorName,
      specialty,
      search: indexSearch(
        [
          title,
          category,
          names.get(item.profile_id) ?? "",
          doctorName,
          specialty,
        ]
          .filter(Boolean)
          .join(" "),
      ),
      fileCount: fileCountByPrimary.get(item.id) ?? 1,
    });
  }

  const noteMeta = await loadNoteMeta(
    supabase,
    consultations.map((item) => item.id),
  );
  for (const item of consultations) {
    const meta = noteMeta.get(item.id);
    const note = manualNote({ ...item, ...meta });
    const title = note.title;
    const category = parseRecordCategory(meta?.category);
    const snippet = redactIndex(note.body).slice(0, 220);
    const doctorName = item.doctor_name?.trim() || null;
    const specialty = item.specialty?.trim() || null;
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date: item.consultation_date,
      title,
      category,
      snippet,
      doctorName,
      specialty,
      search: indexSearch(
        [
          title,
          category,
          names.get(item.profile_id) ?? "",
          doctorName,
          specialty,
          snippet,
        ]
          .filter(Boolean)
          .join(" "),
      ),
      fileCount: 0,
    });
  }

  for (const item of labs) {
    const category = parseRecordCategory(item.category || "Analiză");
    const title = ["Analiză", item.test_name].filter(Boolean).join(" · ");
    records.push({
      id: item.id,
      profileId: item.profile_id,
      profileName: names.get(item.profile_id) ?? "Profil",
      date: item.sample_date,
      title,
      category,
      snippet: "",
      doctorName: null,
      specialty: null,
      search: indexSearch(
        `${title} ${category} ${names.get(item.profile_id) ?? ""}`,
      ),
      fileCount: 0,
    });
  }

  records.sort((left, right) => {
    if (left.date === right.date) {
      return left.title.localeCompare(right.title, "ro");
    }
    if (!left.date) {
      return 1;
    }
    if (!right.date) {
      return -1;
    }
    return right.date.localeCompare(left.date);
  });

  return { records, error: null };
}

function topicFromText(text: string) {
  const cleaned = text
    .replace(/\bIDNP\s*:?\s*\d{13}\b/gi, " ")
    .replace(/\d{13}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = cleaned.split(" ").filter((word) => word.length > 1);
  const slice = words.slice(0, 8).join(" ").replace(/[«»"]/g, "");
  if (slice.length < 12) {
    return "";
  }
  return slice.slice(0, 80);
}

export function suggestQuestions(records: CatalogRecord[]) {
  const questions: string[] = [];
  const seen = new Set<string>();
  const push = (question: string) => {
    const key = fold(question);
    if (seen.has(key) || questions.length >= 4) {
      return;
    }
    seen.add(key);
    questions.push(question);
  };

  const withLabs = records.filter((record) => record.labs.length > 0);
  if (withLabs.length >= 2) {
    const labName = withLabs[0]?.labs[0]?.name?.trim();
    const person = withLabs[0]?.profileName?.trim();
    if (labName && person) {
      push(`Cum a evoluat ${labName} la ${person}?`);
    }
  }

  for (const record of records) {
    if (questions.length >= 4) {
      break;
    }
    const topic = topicFromText(record.fields);
    if (!topic) {
      continue;
    }
    push(
      record.profileName.trim()
        ? `Ce scrie despre „${topic}” la ${record.profileName.trim()}?`
        : `Ce scrie despre „${topic}”?`,
    );
  }
  return questions;
}

export function suggestFromIndex(
  records: RecordIndexItem[],
  people: CatalogPerson[],
) {
  const questions: string[] = [];
  const seen = new Set<string>();
  const push = (question: string) => {
    const key = fold(question);
    if (!question.trim() || seen.has(key) || questions.length >= 4) {
      return;
    }
    seen.add(key);
    questions.push(question);
  };

  const dated = records.find((record) => record.date);
  if (dated?.date) {
    const [year, month] = dated.date.split("-");
    const monthName = Object.entries(MONTHS).find(
      ([name, value]) =>
        value === Number(month) && name.length > 3,
    )?.[0];
    if (monthName && year) {
      push(`Rezumă ${monthName} ${year}`);
      push(`Ce rapoarte am în ${monthName} ${year}?`);
    }
  }

  for (const person of people.slice(0, 2)) {
    push(`Ce documente recente are ${person.display_name}?`);
  }

  for (const record of records.slice(0, 8)) {
    if (!record.title.trim()) {
      continue;
    }
    const shortTitle = record.title.trim().slice(0, 60);
    push(
      record.profileName.trim()
        ? `Ce scrie în „${shortTitle}” la ${record.profileName.trim()}?`
        : `Ce scrie în „${shortTitle}”?`,
    );
  }

  if (records.some((record) => /analiz/i.test(record.category ?? ""))) {
    push("Compară analizele recente din dosar.");
  }

  return questions.slice(0, 4);
}

