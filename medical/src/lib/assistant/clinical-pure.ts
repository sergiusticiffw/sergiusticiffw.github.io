/** Pure helpers for dossier tools (no server-only — safe for unit tests). */

import { labFlag, type CatalogPerson } from "./catalog-pure.ts";
import { fold, matchesCategory, resolveProfiles } from "./query.ts";

export type DossierPerson = CatalogPerson;

export type TimelineItem = {
  id: string;
  profileId: string;
  profile: string;
  date: string | null;
  kind: string;
  title: string;
  sourceId: string;
  category?: string | null;
};

export type MedicationRow = {
  id: string;
  profile_id: string;
  name: string;
  dose: string | null;
  schedule: string | null;
  prescribed_by: string | null;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
  source: string | null;
  source_document_id: string | null;
};

export type AppointmentRow = {
  id: string;
  profile_id: string;
  title: string;
  starts_at: string;
  doctor: string | null;
  location: string | null;
  notes: string | null;
  done_at: string | null;
  cancelled_at: string | null;
  source_document_id: string | null;
};

export type VaccinationRow = {
  id: string;
  profile_id: string;
  vaccine_name: string;
  given_on: string;
  dose_label: string | null;
  lot_number: string | null;
  administered_by: string | null;
  next_due_on: string | null;
  notes: string | null;
  source_document_id: string | null;
};

export type MeasurementRow = {
  id: string;
  profile_id: string;
  kind: string;
  label: string | null;
  value: number | string | null;
  value_text: string | null;
  unit: string | null;
  measured_on: string;
  notes: string | null;
  source_document_id: string | null;
};

export type LabRow = {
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
};

export type ConsultationRow = {
  id: string;
  profile_id: string;
  source_document_id: string | null;
  consultation_date: string;
  doctor_name: string | null;
  clinic_name: string | null;
  recommendations: string | null;
  summary: string | null;
};

export type DocumentLink = {
  id: string;
  profile_id: string;
  record_id: string | null;
  document_date: string | null;
  category: string | null;
  title: string | null;
};

export type PageFilter = {
  profile?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isoDate(value: string | undefined) {
  return value && ISO_DATE.test(value) ? value : "";
}

export function inPeriod(date: string | null | undefined, from: string, to: string) {
  if (!date) {
    return !from && !to;
  }
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

export function pageSlice<T>(items: T[], limit: number, offset: number) {
  return {
    total: items.length,
    offset,
    limit,
    items: items.slice(offset, offset + limit),
  };
}

export function resolvePerson(
  people: DossierPerson[],
  profile?: string,
):
  | { people: DossierPerson[] }
  | { error: string }
  | { ambiguous: true; message: string; candidates: string[] } {
  if (!profile?.trim()) {
    return { people };
  }
  const resolved = resolveProfiles(people, profile);
  if (resolved.ambiguous) {
    return {
      ambiguous: true,
      message: "Mai multe persoane se potrivesc. Clarifică despre cine întrebi.",
      candidates: resolved.ambiguous.map((person) => person.display_name),
    };
  }
  if (resolved.none || !resolved.match) {
    return { error: `Nu am găsit persoana „${profile.trim()}” în familie.` };
  }
  return { people: people.filter((person) => person.id === resolved.match!.id) };
}

function namesOf(people: DossierPerson[]) {
  return new Map(people.map((person) => [person.id, person.display_name]));
}

function clampLimit(value: number | undefined, fallback: number, max: number) {
  return Math.min(Math.max(Number(value) || fallback, 1), max);
}

function clampOffset(value: number | undefined) {
  return Math.max(Number(value) || 0, 0);
}

export function medicalTimeline(
  records: TimelineItem[],
  people: DossierPerson[],
  filters: PageFilter & { category?: string },
) {
  const selected = resolvePerson(people, filters.profile);
  if (!("people" in selected)) {
    return selected;
  }
  const ids = new Set(selected.people.map((person) => person.id));
  const from = isoDate(filters.from);
  const to = isoDate(filters.to);
  const limit = clampLimit(filters.limit, 20, 50);
  const offset = clampOffset(filters.offset);
  const category = (filters.category ?? "").trim();

  const items = records
    .filter((item) => ids.has(item.profileId))
    .filter((item) => inPeriod(item.date, from, to))
    .filter((item) => !category || matchesCategory(item.category ?? item.kind, item.title, category))
    .sort((left, right) => {
      const leftDate = left.date ?? "";
      const rightDate = right.date ?? "";
      if (leftDate !== rightDate) {
        return rightDate.localeCompare(leftDate);
      }
      return left.title.localeCompare(right.title, "ro");
    });

  const seen = new Set<string>();
  const unique = items.filter((item) => {
    const key = `${item.profileId}|${item.id}|${item.kind}|${item.date ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const page = pageSlice(unique, limit, offset);
  return {
    total: page.total,
    offset: page.offset,
    limit: page.limit,
    items: page.items,
  };
}

export function activeMedications(
  rows: MedicationRow[],
  people: DossierPerson[],
  prescriptions: TimelineItem[],
  today: string,
  profile?: string,
) {
  const selected = resolvePerson(people, profile);
  if (!("people" in selected)) {
    return selected;
  }
  const names = namesOf(selected.people);
  const ids = new Set(selected.people.map((person) => person.id));

  const structured = rows
    .filter((row) => ids.has(row.profile_id))
    .map((row) => {
      const active = !row.end_date || row.end_date >= today;
      return {
        id: row.id,
        profile: names.get(row.profile_id) ?? "Profil",
        name: row.name,
        dose: row.dose,
        frequency: row.schedule,
        prescribedBy: row.prescribed_by,
        startDate: row.start_date,
        endDate: row.end_date,
        active,
        source: row.source,
        sourceId: row.source_document_id,
        notes: row.notes,
      };
    });

  return {
    today,
    active: structured.filter((row) => row.active),
    historical: structured.filter((row) => !row.active),
    cardMedications: selected.people
      .map((person) => ({
        profile: person.display_name,
        text: person.current_medications?.trim() || null,
        origin: "health_card" as const,
      }))
      .filter((row) => row.text),
    prescriptions: prescriptions.filter((item) => ids.has(item.profileId)),
    note:
      structured.length === 0
        ? "Nu există medicamente structurate în dosar. Lista din card, dacă există, este text liber."
        : "Un medicament este activ doar dacă nu are dată de oprire sau data de oprire este azi/viitoare. Rețetele vechi nu sunt tratate ca tratament curent.",
  };
}

function numeric(value: number | string | null | undefined) {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

export function labAnomalies(
  labs: LabRow[],
  people: DossierPerson[],
  filters: PageFilter & { query?: string },
) {
  const selected = resolvePerson(people, filters.profile);
  if (!("people" in selected)) {
    return selected;
  }
  const names = namesOf(selected.people);
  const ids = new Set(selected.people.map((person) => person.id));
  const from = isoDate(filters.from);
  const to = isoDate(filters.to);
  const query = fold(filters.query ?? "").trim();
  const limit = clampLimit(filters.limit, 20, 40);
  const offset = clampOffset(filters.offset);

  const scoped = labs
    .filter((row) => ids.has(row.profile_id))
    .filter((row) => inPeriod(row.sample_date, from, to))
    .filter((row) => !query || fold(row.test_name).includes(query));

  const series = new Map<string, LabRow[]>();
  for (const row of scoped) {
    const key = `${row.profile_id}|${fold(row.test_name)}|${fold(row.unit ?? "")}`;
    const list = series.get(key) ?? [];
    list.push(row);
    series.set(key, list);
  }
  for (const list of series.values()) {
    list.sort((left, right) => (left.sample_date ?? "").localeCompare(right.sample_date ?? ""));
  }

  const anomalies = scoped
    .map((row) => {
      const flag = labFlag(row.result_value, row.reference_min, row.reference_max);
      if (flag !== "low" && flag !== "high") {
        return null;
      }
      const key = `${row.profile_id}|${fold(row.test_name)}|${fold(row.unit ?? "")}`;
      const history = series.get(key) ?? [];
      const index = history.findIndex((item) => item.id === row.id);
      const previous = index > 0 ? history[index - 1] : null;
      const currentValue = numeric(row.result_value);
      const previousValue = previous ? numeric(previous.result_value) : null;
      let trend: "up" | "down" | "stable" | "insufficient" = "insufficient";
      if (currentValue !== null && previousValue !== null) {
        trend = currentValue > previousValue ? "up" : currentValue < previousValue ? "down" : "stable";
      }
      return {
        id: row.id,
        sourceId: row.source_document_id || row.id,
        profile: names.get(row.profile_id) ?? "Profil",
        name: row.test_name,
        value: row.result_value,
        text: row.result_text,
        unit: row.unit,
        referenceMin: row.reference_min,
        referenceMax: row.reference_max,
        referenceText: row.reference_text,
        laboratory: row.laboratory,
        date: row.sample_date,
        flag,
        previousValue: previous?.result_value ?? null,
        previousDate: previous?.sample_date ?? null,
        previousLaboratory: previous?.laboratory ?? null,
        previousReferenceText: previous?.reference_text ?? null,
        trend,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((left, right) => (right.date ?? "").localeCompare(left.date ?? ""));

  const page = pageSlice(anomalies, limit, offset);
  return {
    total: page.total,
    offset: page.offset,
    limit: page.limit,
    results: page.items,
    note: "Valorile sunt comparate doar cu intervalul numeric salvat pe acea analiză. Unitățile și intervalele nu sunt convertite. Tendința nu este un diagnostic.",
  };
}

export function upcomingMedicalTasks(
  input: {
    appointments: AppointmentRow[];
    vaccinations: VaccinationRow[];
    consultations: ConsultationRow[];
  },
  people: DossierPerson[],
  today: string,
  filters: PageFilter,
) {
  const selected = resolvePerson(people, filters.profile);
  if (!("people" in selected)) {
    return selected;
  }
  const names = namesOf(selected.people);
  const ids = new Set(selected.people.map((person) => person.id));
  const from = isoDate(filters.from);
  const to = isoDate(filters.to);
  const limit = clampLimit(filters.limit, 20, 40);
  const offset = clampOffset(filters.offset);

  const tasks = [
    ...input.appointments
      .filter((row) => ids.has(row.profile_id) && !row.done_at && !row.cancelled_at)
      .map((row) => ({
        id: row.id,
        sourceId: row.source_document_id || row.id,
        profile: names.get(row.profile_id) ?? "Profil",
        kind: "appointment" as const,
        title: row.title,
        date: row.starts_at.slice(0, 10),
        doctor: row.doctor,
        location: row.location,
        origin: "documented" as const,
      })),
    ...input.vaccinations
      .filter((row) => ids.has(row.profile_id) && row.next_due_on)
      .map((row) => ({
        id: row.id,
        sourceId: row.source_document_id || row.id,
        profile: names.get(row.profile_id) ?? "Profil",
        kind: "vaccination_due" as const,
        title: row.vaccine_name,
        date: row.next_due_on,
        doctor: row.administered_by,
        location: null,
        origin: "documented" as const,
      })),
    ...input.consultations
      .filter((row) => ids.has(row.profile_id) && row.recommendations?.trim())
      .map((row) => ({
        id: row.id,
        sourceId: row.source_document_id || row.id,
        profile: names.get(row.profile_id) ?? "Profil",
        kind: "recommendation" as const,
        title: row.recommendations!.trim().slice(0, 280),
        date: row.consultation_date,
        doctor: row.doctor_name,
        location: row.clinic_name,
        origin: "documented" as const,
      })),
  ]
    .filter((item) => {
      if (from || to) {
        return inPeriod(item.date, from, to);
      }
      if (item.kind === "appointment") {
        return Boolean(item.date && item.date >= today);
      }
      return true;
    })
    .sort((left, right) => (left.date ?? "").localeCompare(right.date ?? ""));

  const page = pageSlice(tasks, limit, offset);
  return {
    today,
    total: page.total,
    offset: page.offset,
    limit: page.limit,
    tasks: page.items,
    note: "Sunt incluse doar programări, scadențe de vaccin și recomandări scrise în dosar. Nu sunt generate sugestii noi.",
  };
}

export function findRelatedRecords(
  recordId: string,
  graph: {
    documents: DocumentLink[];
    consultations: ConsultationRow[];
    labs: LabRow[];
    appointments: AppointmentRow[];
    vaccinations: VaccinationRow[];
    measurements: MeasurementRow[];
    medications: MedicationRow[];
  },
  people: DossierPerson[],
) {
  if (!recordId.trim()) {
    return { error: "Trimite id-ul înregistrării." };
  }
  const names = namesOf(people);
  const allowed = new Set(people.map((person) => person.id));
  const documents = graph.documents.filter((row) => allowed.has(row.profile_id));
  const document = documents.find((row) => row.id === recordId) ?? null;
  const consultation =
    graph.consultations.find((row) => allowed.has(row.profile_id) && row.id === recordId) ?? null;
  const lab = graph.labs.find((row) => allowed.has(row.profile_id) && row.id === recordId) ?? null;
  const appointment =
    graph.appointments.find((row) => allowed.has(row.profile_id) && row.id === recordId) ?? null;
  const vaccination =
    graph.vaccinations.find((row) => allowed.has(row.profile_id) && row.id === recordId) ?? null;
  const measurement =
    graph.measurements.find((row) => allowed.has(row.profile_id) && row.id === recordId) ?? null;
  const medication =
    graph.medications.find((row) => allowed.has(row.profile_id) && row.id === recordId) ?? null;

  const sourceDocumentId =
    document?.record_id ||
    document?.id ||
    consultation?.source_document_id ||
    lab?.source_document_id ||
    appointment?.source_document_id ||
    vaccination?.source_document_id ||
    measurement?.source_document_id ||
    medication?.source_document_id ||
    null;

  const profileId =
    document?.profile_id ||
    consultation?.profile_id ||
    lab?.profile_id ||
    appointment?.profile_id ||
    vaccination?.profile_id ||
    measurement?.profile_id ||
    medication?.profile_id ||
    null;

  if (!profileId) {
    return { error: "Înregistrarea nu este în dosar." };
  }

  const related: {
    id: string;
    kind: string;
    title: string;
    date: string | null;
    reason: string;
  }[] = [];

  const push = (
    id: string,
    kind: string,
    title: string,
    date: string | null,
    reason: string,
  ) => {
    if (id === recordId) return;
    if (related.some((item) => item.id === id && item.reason === reason)) return;
    related.push({ id, kind, title, date, reason });
  };

  if (sourceDocumentId) {
    const primary = documents.find((row) => row.id === sourceDocumentId);
    if (primary) {
      push(primary.id, "document", primary.title || primary.category || "Document", primary.document_date, "same_document");
    }
    for (const file of documents.filter((row) => row.record_id === sourceDocumentId)) {
      push(file.id, "attachment", file.title || file.category || "Pagină", file.document_date, "same_document");
    }
    for (const row of graph.consultations.filter((item) => item.source_document_id === sourceDocumentId)) {
      push(row.id, "consultation", row.doctor_name || "Consultație", row.consultation_date, "linked_consultation");
    }
    for (const row of graph.labs.filter((item) => item.source_document_id === sourceDocumentId)) {
      push(row.id, "lab", row.test_name, row.sample_date, "linked_lab");
    }
    for (const row of graph.appointments.filter((item) => item.source_document_id === sourceDocumentId)) {
      push(row.id, "appointment", row.title, row.starts_at.slice(0, 10), "linked_health_row");
    }
    for (const row of graph.vaccinations.filter((item) => item.source_document_id === sourceDocumentId)) {
      push(row.id, "vaccination", row.vaccine_name, row.given_on, "linked_health_row");
    }
    for (const row of graph.measurements.filter((item) => item.source_document_id === sourceDocumentId)) {
      push(row.id, "measurement", row.label || row.kind, row.measured_on, "linked_health_row");
    }
    for (const row of graph.medications.filter((item) => item.source_document_id === sourceDocumentId)) {
      push(row.id, "medication", row.name, row.start_date, "linked_health_row");
    }
  }

  const anchorDate =
    document?.document_date ||
    consultation?.consultation_date ||
    lab?.sample_date ||
    appointment?.starts_at.slice(0, 10) ||
    vaccination?.given_on ||
    measurement?.measured_on ||
    medication?.start_date ||
    null;

  if (anchorDate) {
    for (const row of documents.filter(
      (item) => item.profile_id === profileId && item.document_date === anchorDate && !item.record_id,
    )) {
      push(row.id, "document", row.title || row.category || "Document", row.document_date, "same_date");
    }
    for (const row of graph.consultations.filter(
      (item) => item.profile_id === profileId && item.consultation_date === anchorDate,
    )) {
      push(row.id, "consultation", row.doctor_name || "Consultație", row.consultation_date, "same_date");
    }
    for (const row of graph.labs.filter(
      (item) => item.profile_id === profileId && item.sample_date === anchorDate,
    )) {
      push(row.id, "lab", row.test_name, row.sample_date, "same_date");
    }
  }

  return {
    id: recordId,
    profile: names.get(profileId) ?? "Profil",
    date: anchorDate,
    related,
    note: "same_document / linked_* urmează legăturile din baza de date. same_date înseamnă doar aceeași persoană și aceeași dată, nu un episod clinic confirmat.",
  };
}

export function preventiveCareStatus(
  vaccinations: VaccinationRow[],
  people: DossierPerson[],
  today: string,
  profile?: string,
) {
  const selected = resolvePerson(people, profile);
  if (!("people" in selected)) {
    return selected;
  }
  const names = namesOf(selected.people);
  return {
    today,
    people: selected.people.map((person) => {
      const rows = vaccinations.filter((row) => row.profile_id === person.id);
      return {
        profile: person.display_name,
        birthDate: person.birth_date ?? null,
        status: rows.length === 0 ? "undocumented" : "documented",
        vaccinations: rows.map((row) => ({
          id: row.id,
          sourceId: row.source_document_id || row.id,
          name: row.vaccine_name,
          givenOn: row.given_on,
          dose: row.dose_label,
          lot: row.lot_number,
          administeredBy: row.administered_by,
          nextDueOn: row.next_due_on,
          notes: row.notes,
        })),
      };
    }),
    note: "Apar doar vaccinurile notate în dosar. Lipsa unei înregistrări nu înseamnă că vaccinul nu a fost făcut.",
  };
}
