import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseLabText } from "./lab-parser.ts";

describe("parseLabText", () => {
  it("reads rows with units and ranges", () => {
    const rows = parseLabText(
      [
        "Buletin de analize",
        "Hemoglobină 13,5 g/dL 12 - 16",
        "Glicemie: 92 mg/dL (70-100)",
        "Vitamina B12 410 pg/mL 200 - 900",
        "Leucocite 6.2 10^3/µL 4 - 10",
      ].join("\n"),
    );
    assert.deepEqual(rows, [
      { testName: "Hemoglobină", result: "13,5", unit: "g/dL", reference: "12 - 16" },
      { testName: "Glicemie", result: "92", unit: "mg/dL", reference: "70-100" },
      { testName: "Vitamina B12", result: "410", unit: "pg/mL", reference: "200 - 900" },
      { testName: "Leucocite", result: "6.2", unit: "10^3/µL", reference: "4 - 10" },
    ]);
  });

  it("skips ordinary numbers and metadata", () => {
    assert.deepEqual(
      parseLabText("Telefon 022123456\nVârsta 12\nPagina 1 / 2\nData 12.03.2026\nControl peste 10 zile"),
      [],
    );
  });

  it("reads PDF rows with the result first", () => {
    const rows = parseLabText(
      [
        "4.98Numar Eritrocite (Rbc) 10^6/μL3,9 - 5,3",
        "12.9",
        "Largimea Curbei De Distributie, Coeficient De",
        "Variatie (Rdw-Cv) %11.50 - 14.50",
        "0.05Bazofile # (Baso#) x10^3cells/u0 - 0.30",
        "13.7Hemoglobina g/dL11.5 - 13.5",
      ].join("\r\n"),
    );
    assert.deepEqual(rows, [
      { testName: "Numar Eritrocite (Rbc)", result: "4.98", unit: "10^6/μL", reference: "3,9 - 5,3" },
      {
        testName: "Largimea Curbei De Distributie, Coeficient De Variatie (Rdw-Cv)",
        result: "12.9",
        unit: "%",
        reference: "11.50 - 14.50",
      },
      { testName: "Bazofile # (Baso#)", result: "0.05", unit: "x10^3cells/u", reference: "0 - 0.30" },
      { testName: "Hemoglobina", result: "13.7", unit: "g/dL", reference: "11.5 - 13.5" },
    ]);
  });

  it("keeps one row per test", () => {
    assert.equal(parseLabText("TSH 2.1 µUI/mL\nTSH 2.1 µUI/mL").length, 1);
  });
});
