import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  compareLabs,
  labFlag,
  readHealthCard,
  readRecordPayload,
  redactSensitive,
  searchCatalog,
  type CatalogPerson,
  type CatalogRecord,
} from "./catalog-pure.ts";
import { geminiDeclarations, TOOL_DECLARATIONS } from "./tool-schema.ts";

const people: CatalogPerson[] = [
  {
    id: "p1",
    display_name: "Ana Pop",
    birth_date: "2018-04-02",
    allergies: "Penicilină IDNP 1234567890123",
    blood_type: "A+",
    chronic_conditions: "Astm",
    current_medications: "Salbutamol",
    family_doctor: "Dr. Ionescu",
    family_doctor_phone: "022000000",
    emergency_contact_name: "Maria Pop",
    emergency_contact_phone: "069000000",
  },
];

const records: CatalogRecord[] = [
  {
    id: "health:p1",
    profileId: "p1",
    profileName: "Ana Pop",
    date: null,
    category: "Urgență",
    title: "Card de urgență · Ana Pop",
    fields: "Persoană: Ana Pop\nAlergii: Penicilină",
    text: "",
    fullText: "",
    files: [],
    href: "/profiles/p1",
    labs: [],
  },
  {
    id: "11111111-1111-1111-1111-111111111111",
    profileId: "p1",
    profileName: "Ana Pop",
    date: "2024-10-12",
    category: "Analiză",
    title: "Hemoleucogramă",
    fields: "Persoană: Ana Pop\nMedic: Dr. Rusu\nClinică: Medpark\nSpecialitate: Pediatrie",
    text: "Hemoglobină 11.2 g/dl",
    fullText: "Hemoglobină 11.2 g/dl. IDNP 1234567890123",
    files: ["analize.pdf"],
    href: "/records/11111111-1111-1111-1111-111111111111",
    labs: [
      {
        name: "Hemoglobină",
        value: 11.2,
        unit: "g/dl",
        text: null,
        date: "2024-10-12",
        referenceMin: 11.5,
        referenceMax: 15.5,
        referenceText: "11.5-15.5",
        laboratory: "Synevo",
      },
    ],
  },
];

describe("labFlag", () => {
  it("marks values outside numeric bounds", () => {
    assert.equal(labFlag(11.2, 11.5, 15.5), "low");
    assert.equal(labFlag(16, 11.5, 15.5), "high");
    assert.equal(labFlag(12, 11.5, 15.5), "normal");
    assert.equal(labFlag("n/a", 11.5, 15.5), null);
  });
});

describe("readHealthCard", () => {
  it("returns structured emergency fields and redacts IDNP", () => {
    const result = readHealthCard(records, people, "Ana");
    assert.equal("records" in result, true);
    if (!("records" in result)) return;
    const card = result.records[0]!;
    assert.equal(card.bloodType, "A+");
    assert.equal(card.currentMedications, "Salbutamol");
    assert.equal(card.familyDoctor, "Dr. Ionescu");
    assert.equal(card.emergencyContactName, "Maria Pop");
    assert.match(card.allergies ?? "", /Penicilin/);
    assert.equal((card.allergies ?? "").includes("1234567890123"), false);
    assert.equal(card.allergyStatus, "documented");
  });

  it("marks missing allergy data as unknown", () => {
    const result = readHealthCard(records, [{ id: "p2", display_name: "Ion Pop" }], "Ion");
    assert.equal("records" in result, true);
    if (!("records" in result)) return;
    assert.equal(result.records[0]?.allergyStatus, "unknown");
  });
});

describe("readRecordPayload", () => {
  it("returns labs with flags and redacts IDNP in scanned text", () => {
    const payload = readRecordPayload(records[1]!);
    assert.equal(payload.labs[0]?.flag, "low");
    assert.equal(payload.labs[0]?.laboratory, "Synevo");
    assert.equal(payload.structured.kind, "lab");
    assert.equal((payload.text ?? "").includes("1234567890123"), false);
  });
});

describe("searchCatalog", () => {
  it("returns category, doctor and full-text flag", () => {
    const result = searchCatalog(records, { query: "hemoglobină" }, people);
    assert.equal(result.records[0]?.category, "Analiză");
    assert.equal(result.records[0]?.doctor, "Dr. Rusu");
    assert.equal(result.records[0]?.hasFullText, true);
  });

  it("filters by doctor and paginates", () => {
    const result = searchCatalog(records, { doctor: "Rusu", limit: 1, offset: 0 }, people);
    assert.equal(result.records[0]?.doctor, "Dr. Rusu");
    assert.equal(result.offset, 0);
  });
});

describe("compareLabs", () => {
  it("includes reference ranges and a deterministic flag", () => {
    const result = compareLabs(records, { query: "hemoglobină" }, people);
    assert.equal("results" in result, true);
    if (!("results" in result)) return;
    assert.equal(result.results[0]?.flag, "low");
    assert.equal(result.results[0]?.laboratory, "Synevo");
    assert.equal(result.results[0]?.trend, "insufficient");
  });

  it("adds previous value and percent change when units match", () => {
    const history: CatalogRecord[] = [
      records[1]!,
      {
        ...records[1]!,
        id: "22222222-2222-2222-2222-222222222222",
        date: "2025-01-08",
        labs: [
          {
            ...records[1]!.labs[0]!,
            value: 12.6,
            date: "2025-01-08",
          },
        ],
      },
    ];
    const result = compareLabs(history, { query: "hemoglobină" }, people);
    assert.equal("results" in result, true);
    if (!("results" in result)) return;
    assert.equal(result.results[1]?.previousValue, 11.2);
    assert.equal(result.results[1]?.trend, "up");
    assert.equal(typeof result.results[1]?.changePercent, "number");
  });
});

describe("shared tool declarations", () => {
  it("includes get_medical_context and Gemini uppercase types", () => {
    assert.equal(TOOL_DECLARATIONS[0]?.name, "get_medical_context");
    assert.equal(TOOL_DECLARATIONS.some((tool) => tool.name === "get_medical_timeline"), true);
    const gemini = geminiDeclarations();
    assert.equal(gemini[0]?.parameters.type, "OBJECT");
  });
});

describe("redactSensitive", () => {
  it("strips 13-digit identifiers", () => {
    assert.equal(redactSensitive("IDNP 1234567890123 text").includes("1234567890123"), false);
  });
});
