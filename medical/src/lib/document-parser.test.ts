import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { knownValuesFrom, parseDocumentText } from "./document-parser.ts";

const TODAY = "2026-12-28";

describe("parseDocumentText", () => {
  it("reads date, category, doctor, clinic and specialty", () => {
    const text = [
      "Clinica Sănătatea",
      "Data nașterii: 02.03.2015",
      "Consultație pediatrie",
      "Data consultației: 14.11.2026",
      "Medic: Dr. Ana Popescu",
    ].join("\n");
    assert.deepEqual(parseDocumentText(text, undefined, TODAY), {
      date: "2026-11-14",
      category: "Consultație",
      doctorName: "Ana Popescu",
      clinicName: "Clinica Sănătatea",
      specialty: "Pediatrie",
    });
  });

  it("prefers values already used in the family", () => {
    const known = { doctors: ["Dr. Ion Rusu"], clinics: ["Medpark"], specialties: ["ORL"] };
    const result = parseDocumentText("MEDPARK\nConsultație ORL\nION RUSU", known, TODAY);
    assert.equal(result.doctorName, "Dr. Ion Rusu");
    assert.equal(result.clinicName, "Medpark");
    assert.equal(result.specialty, "ORL");
  });

  it("detects the new categories", () => {
    assert.equal(parseDocumentText("REȚETĂ medicală", undefined, TODAY).category, "Rețetă");
    assert.equal(
      parseDocumentText("Bilet de ieșire din spital", undefined, TODAY).category,
      "Internare / Externare",
    );
    assert.equal(
      parseDocumentText("Bilet de trimitere către cardiolog", undefined, TODAY).category,
      "Trimitere",
    );
    assert.equal(parseDocumentText("Ecografie abdominală", undefined, TODAY).category, "Investigație");
  });

  it("ignores future and invalid dates", () => {
    assert.equal(parseDocumentText("31.02.2026 și 01.01.2030", undefined, TODAY).date, undefined);
    assert.equal(parseDocumentText("din 5 martie 2025", undefined, TODAY).date, "2025-03-05");
  });

  it("returns nothing for empty text", () => {
    assert.deepEqual(parseDocumentText("  "), {});
  });
});

describe("knownValuesFrom", () => {
  it("deduplicates and orders by use", () => {
    const known = knownValuesFrom([
      { doctor_name: "Ana" },
      { doctor_name: "Ion" },
      { doctor_name: "ion " },
      { doctor_name: null, clinic_name: "Clinica X" },
    ]);
    assert.deepEqual(known.doctors, ["Ion", "Ana"]);
    assert.deepEqual(known.clinics, ["Clinica X"]);
  });
});
