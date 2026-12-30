import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  activeMedications,
  findRelatedRecords,
  labAnomalies,
  medicalTimeline,
  preventiveCareStatus,
  upcomingMedicalTasks,
  type AppointmentRow,
  type ConsultationRow,
  type DocumentLink,
  type LabRow,
  type MedicationRow,
  type TimelineItem,
  type VaccinationRow,
} from "./clinical-pure.ts";
import type { CatalogPerson } from "./catalog-pure.ts";
import { validateArgs } from "../integrations/validate.ts";
import { findTool } from "./tool-schema.ts";

const people: CatalogPerson[] = [
  {
    id: "p1",
    display_name: "Ana Pop",
    birth_date: "2018-04-02",
    current_medications: "Salbutamol la nevoie",
  },
  { id: "p2", display_name: "Ion Pop", birth_date: "1980-01-01" },
];

const timeline: TimelineItem[] = [
  {
    id: "d1",
    profileId: "p1",
    profile: "Ana Pop",
    date: "2024-10-12",
    kind: "Analiză",
    title: "Hemoleucogramă",
    sourceId: "d1",
    category: "Analiză",
  },
  {
    id: "d1",
    profileId: "p1",
    profile: "Ana Pop",
    date: "2024-10-12",
    kind: "Analiză",
    title: "Hemoleucogramă",
    sourceId: "d1",
    category: "Analiză",
  },
  {
    id: "d2",
    profileId: "p2",
    profile: "Ion Pop",
    date: "2025-01-03",
    kind: "Consultație",
    title: "Control",
    sourceId: "d2",
    category: "Consultație",
  },
];

const medications: MedicationRow[] = [
  {
    id: "m1",
    profile_id: "p1",
    name: "Salbutamol",
    dose: "100 mcg",
    schedule: "la nevoie",
    prescribed_by: "Dr. Rusu",
    start_date: "2024-01-01",
    end_date: null,
    notes: null,
    source: "family",
    source_document_id: null,
  },
  {
    id: "m2",
    profile_id: "p1",
    name: "Amoxicilină",
    dose: "250 mg",
    schedule: "3/zi",
    prescribed_by: "Dr. Rusu",
    start_date: "2023-02-01",
    end_date: "2023-02-10",
    notes: null,
    source: "document",
    source_document_id: "rx1",
  },
];

const labs: LabRow[] = [
  {
    id: "l1",
    profile_id: "p1",
    source_document_id: "d1",
    test_name: "Hemoglobină",
    sample_date: "2024-03-01",
    result_value: 12.4,
    result_text: null,
    unit: "g/dl",
    reference_min: 11.5,
    reference_max: 15.5,
    reference_text: "11.5-15.5",
    laboratory: "Synevo",
  },
  {
    id: "l2",
    profile_id: "p1",
    source_document_id: "d1",
    test_name: "Hemoglobină",
    sample_date: "2024-10-12",
    result_value: 11.2,
    result_text: null,
    unit: "g/dl",
    reference_min: 11.5,
    reference_max: 15.5,
    reference_text: "11.5-15.5",
    laboratory: "Synevo",
  },
  {
    id: "l3",
    profile_id: "p1",
    source_document_id: "d3",
    test_name: "Hemoglobină",
    sample_date: "2024-11-01",
    result_value: 112,
    result_text: null,
    unit: "g/L",
    reference_min: 115,
    reference_max: 155,
    reference_text: "115-155",
    laboratory: "Invitro",
  },
  {
    id: "l4",
    profile_id: "p2",
    source_document_id: null,
    test_name: "Glicemie",
    sample_date: "2025-01-03",
    result_text: "normal",
    result_value: null,
    unit: null,
    reference_min: null,
    reference_max: null,
    reference_text: "vezi text",
    laboratory: "Synevo",
  },
];

describe("get_medical_timeline", () => {
  it("returns empty items when nothing matches the period", () => {
    const result = medicalTimeline(timeline, people, { from: "2020-01-01", to: "2020-12-31" });
    assert.equal("items" in result, true);
    if (!("items" in result)) return;
    assert.equal(result.total, 0);
    assert.deepEqual(result.items, []);
  });

  it("keeps people separate and drops duplicate rows", () => {
    const result = medicalTimeline(timeline, people, { profile: "Ana" });
    assert.equal("items" in result, true);
    if (!("items" in result)) return;
    assert.equal(result.total, 1);
    assert.equal(result.items[0]?.profile, "Ana Pop");
  });

  it("filters by date and paginates", () => {
    const result = medicalTimeline(timeline, people, {
      from: "2024-01-01",
      to: "2025-12-31",
      limit: 1,
      offset: 1,
    });
    assert.equal("items" in result, true);
    if (!("items" in result)) return;
    assert.equal(result.total, 2);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]?.id, "d1");
  });

  it("rejects an unknown person", () => {
    const result = medicalTimeline(timeline, people, { profile: "Maria" });
    assert.equal("error" in result, true);
  });
});

describe("get_active_medications", () => {
  it("keeps open rows active and ended rows historical", () => {
    const result = activeMedications(medications, people, [], "2026-12-30", "Ana");
    assert.equal("active" in result, true);
    if (!("active" in result)) return;
    assert.equal(result.active.length, 1);
    assert.equal(result.active[0]?.name, "Salbutamol");
    assert.equal(result.historical[0]?.name, "Amoxicilină");
    assert.equal(result.cardMedications[0]?.origin, "health_card");
  });

  it("does not treat an old prescription as active medication", () => {
    const result = activeMedications(
      [],
      people,
      [
        {
          id: "rx1",
          profileId: "p1",
          profile: "Ana Pop",
          date: "2023-02-01",
          kind: "Rețetă",
          title: "Rețetă antibiotic",
          sourceId: "rx1",
          category: "Rețetă",
        },
      ],
      "2026-12-30",
      "Ana",
    );
    assert.equal("active" in result, true);
    if (!("active" in result)) return;
    assert.equal(result.active.length, 0);
    assert.equal(result.prescriptions.length, 1);
  });
});

describe("get_lab_anomalies", () => {
  it("flags out-of-range values and keeps laboratory-specific units", () => {
    const result = labAnomalies(labs, people, { profile: "Ana" });
    assert.equal("results" in result, true);
    if (!("results" in result)) return;
    assert.equal(result.total, 2);
    const latest = result.results[0]!;
    assert.equal(latest.unit, "g/L");
    assert.equal(latest.laboratory, "Invitro");
    assert.equal(latest.previousValue, null);
    const previous = result.results.find((row) => row.unit === "g/dl");
    assert.equal(previous?.previousValue, 12.4);
    assert.equal(previous?.trend, "down");
  });

  it("skips text-only results without a numeric range", () => {
    const result = labAnomalies(labs, people, { profile: "Ion" });
    assert.equal("results" in result, true);
    if (!("results" in result)) return;
    assert.equal(result.total, 0);
  });
});

describe("get_upcoming_medical_tasks", () => {
  const appointments: AppointmentRow[] = [
    {
      id: "a1",
      profile_id: "p1",
      title: "Control pediatru",
      starts_at: "2026-12-31T09:00:00+02:00",
      doctor: "Dr. Rusu",
      location: "Medpark",
      notes: null,
      done_at: null,
      cancelled_at: null,
      source_document_id: null,
    },
    {
      id: "a2",
      profile_id: "p1",
      title: "Anulat",
      starts_at: "2027-01-02T09:00:00+02:00",
      doctor: null,
      location: null,
      notes: null,
      done_at: null,
      cancelled_at: "2026-12-01T00:00:00Z",
      source_document_id: null,
    },
  ];
  const vaccinations: VaccinationRow[] = [
    {
      id: "v1",
      profile_id: "p1",
      vaccine_name: "ROR",
      given_on: "2019-04-02",
      dose_label: "1",
      lot_number: null,
      administered_by: null,
      next_due_on: "2027-04-02",
      notes: null,
      source_document_id: null,
    },
  ];
  const consultations: ConsultationRow[] = [
    {
      id: "c1",
      profile_id: "p1",
      source_document_id: "d1",
      consultation_date: "2024-10-12",
      doctor_name: "Dr. Rusu",
      clinic_name: "Medpark",
      recommendations: "Repetă hemoleucograma peste 3 luni",
      summary: null,
    },
  ];

  it("returns documented appointments, vaccine due dates and recommendations", () => {
    const result = upcomingMedicalTasks(
      { appointments, vaccinations, consultations },
      people,
      "2026-12-30",
      { profile: "Ana" },
    );
    assert.equal("tasks" in result, true);
    if (!("tasks" in result)) return;
    assert.equal(result.tasks.some((task) => task.kind === "appointment"), true);
    assert.equal(result.tasks.some((task) => task.kind === "vaccination_due"), true);
    assert.equal(result.tasks.some((task) => task.kind === "recommendation"), true);
    assert.equal(result.tasks.every((task) => task.origin === "documented"), true);
    assert.equal(result.tasks.some((task) => task.title === "Anulat"), false);
  });
});

describe("find_related_records", () => {
  const documents: DocumentLink[] = [
    {
      id: "d1",
      profile_id: "p1",
      record_id: null,
      document_date: "2024-10-12",
      category: "Analiză",
      title: "Hemoleucogramă",
    },
    {
      id: "d1b",
      profile_id: "p1",
      record_id: "d1",
      document_date: "2024-10-12",
      category: "Analiză",
      title: "Pagina 2",
    },
  ];

  it("links labs and attachments to the source document", () => {
    const result = findRelatedRecords(
      "d1",
      {
        documents,
        consultations: [],
        labs,
        appointments: [],
        vaccinations: [],
        measurements: [],
        medications: [],
      },
      people,
    );
    assert.equal("related" in result, true);
    if (!("related" in result)) return;
    assert.equal(result.related.some((row) => row.id === "d1b" && row.reason === "same_document"), true);
    assert.equal(result.related.some((row) => row.id === "l2" && row.reason === "linked_lab"), true);
  });

  it("returns an error for a missing id", () => {
    const result = findRelatedRecords(
      "missing",
      {
        documents,
        consultations: [],
        labs: [],
        appointments: [],
        vaccinations: [],
        measurements: [],
        medications: [],
      },
      people,
    );
    assert.equal("error" in result, true);
  });
});

describe("get_preventive_care_status", () => {
  it("returns undocumented when no vaccine is stored", () => {
    const result = preventiveCareStatus([], people, "2026-12-30", "Ion");
    assert.equal("people" in result, true);
    if (!("people" in result)) return;
    assert.equal(result.people[0]?.status, "undocumented");
    assert.deepEqual(result.people[0]?.vaccinations, []);
  });

  it("returns documented vaccines without inferring missing ones", () => {
    const result = preventiveCareStatus(
      [
        {
          id: "v1",
          profile_id: "p1",
          vaccine_name: "ROR",
          given_on: "2019-04-02",
          dose_label: "1",
          lot_number: "L1",
          administered_by: "CMF",
          next_due_on: null,
          notes: null,
          source_document_id: null,
        },
      ],
      people,
      "2026-12-30",
      "Ana",
    );
    assert.equal("people" in result, true);
    if (!("people" in result)) return;
    assert.equal(result.people[0]?.status, "documented");
    assert.equal(result.people[0]?.vaccinations[0]?.name, "ROR");
  });
});

describe("tool argument validation", () => {
  it("rejects unknown parameters on the new tools", () => {
    const tool = findTool("find_related_records");
    assert.ok(tool);
    assert.match(validateArgs(tool!.parameters, { id: "d1", extra: true }) ?? "", /not a known parameter/);
    assert.match(validateArgs(tool!.parameters, {}) ?? "", /id is required/);
  });
});
