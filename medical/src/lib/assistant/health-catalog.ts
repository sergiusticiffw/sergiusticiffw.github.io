import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  AppointmentRow,
  ConsultationRow,
  DocumentLink,
  LabRow,
  MeasurementRow,
  MedicationRow,
  VaccinationRow,
} from "@/lib/assistant/clinical-pure";

const PAGE = 500;

function missingRelation(code: string | undefined) {
  return code === "42P01" || code === "PGRST205" || code === "42501";
}

async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { code?: string } | null }>,
): Promise<{ data: T[]; error: { code?: string } | null; unavailable: boolean }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const result = await page(from, from + PAGE - 1);
    if (result.error) {
      return {
        data: [],
        error: result.error,
        unavailable: missingRelation(result.error.code),
      };
    }
    const batch = (result.data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) {
      return { data: rows, error: null, unavailable: false };
    }
  }
}

export type HealthLists = {
  available: boolean;
  medications: MedicationRow[];
  appointments: AppointmentRow[];
  vaccinations: VaccinationRow[];
  measurements: MeasurementRow[];
};

export async function loadHealthLists(
  supabase: SupabaseClient,
  profileIds: string[],
): Promise<HealthLists> {
  if (profileIds.length === 0) {
    return {
      available: true,
      medications: [],
      appointments: [],
      vaccinations: [],
      measurements: [],
    };
  }

  const [medications, appointments, vaccinations, measurements] = await Promise.all([
    fetchAll<MedicationRow>((from, to) =>
      supabase
        .from("medications")
        .select(
          "id, profile_id, name, dose, schedule, prescribed_by, start_date, end_date, notes, source, source_document_id",
        )
        .in("profile_id", profileIds)
        .order("start_date", { ascending: false, nullsFirst: false })
        .order("id")
        .range(from, to),
    ),
    fetchAll<AppointmentRow>((from, to) =>
      supabase
        .from("appointments")
        .select(
          "id, profile_id, title, starts_at, doctor, location, notes, done_at, cancelled_at, source_document_id",
        )
        .in("profile_id", profileIds)
        .order("starts_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    fetchAll<VaccinationRow>((from, to) =>
      supabase
        .from("vaccinations")
        .select(
          "id, profile_id, vaccine_name, given_on, dose_label, lot_number, administered_by, next_due_on, notes, source_document_id",
        )
        .in("profile_id", profileIds)
        .order("given_on", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    fetchAll<MeasurementRow>((from, to) =>
      supabase
        .from("measurements")
        .select(
          "id, profile_id, kind, label, value, value_text, unit, measured_on, notes, source_document_id",
        )
        .in("profile_id", profileIds)
        .order("measured_on", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);

  const unavailable = [medications, appointments, vaccinations, measurements].some(
    (result) => result.unavailable,
  );
  if (unavailable) {
    return {
      available: false,
      medications: [],
      appointments: [],
      vaccinations: [],
      measurements: [],
    };
  }

  const failed = [medications, appointments, vaccinations, measurements].find((result) => result.error);
  if (failed?.error) {
    console.error("loadHealthLists", failed.error.code);
    return {
      available: false,
      medications: [],
      appointments: [],
      vaccinations: [],
      measurements: [],
    };
  }

  return {
    available: true,
    medications: medications.data,
    appointments: appointments.data,
    vaccinations: vaccinations.data,
    measurements: measurements.data,
  };
}

export async function loadLabRows(supabase: SupabaseClient, profileIds: string[]) {
  if (profileIds.length === 0) {
    return { data: [] as LabRow[], error: null, unavailable: false };
  }
  const result = await fetchAll<LabRow>((from, to) =>
    supabase
      .from("lab_tests")
      .select(
        "id, profile_id, source_document_id, test_name, sample_date, result_value, result_text, unit, reference_min, reference_max, reference_text, laboratory",
      )
      .in("profile_id", profileIds)
      .order("sample_date", { ascending: false, nullsFirst: false })
      .order("id")
      .range(from, to),
  );
  return result;
}

export async function loadConsultationRows(supabase: SupabaseClient, profileIds: string[]) {
  if (profileIds.length === 0) {
    return { data: [] as ConsultationRow[], error: null, unavailable: false };
  }
  return fetchAll<ConsultationRow>((from, to) =>
    supabase
      .from("consultations")
      .select(
        "id, profile_id, source_document_id, consultation_date, doctor_name, clinic_name, recommendations, summary",
      )
      .in("profile_id", profileIds)
      .order("consultation_date", { ascending: false })
      .order("id")
      .range(from, to),
  );
}

export async function loadDocumentLinks(supabase: SupabaseClient, profileIds: string[]) {
  if (profileIds.length === 0) {
    return { data: [] as DocumentLink[], error: null, unavailable: false };
  }
  return fetchAll<DocumentLink>((from, to) =>
    supabase
      .from("medical_documents")
      .select("id, profile_id, record_id, document_date, category, title")
      .in("profile_id", profileIds)
      .order("document_date", { ascending: false, nullsFirst: false })
      .order("id")
      .range(from, to),
  );
}
