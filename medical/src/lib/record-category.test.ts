import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { manualNote } from "./manual-note.ts";
import { parseRecordCategory, RECORD_CATEGORIES } from "./record-category.ts";

describe("parseRecordCategory", () => {
  it("keeps every known category", () => {
    for (const category of RECORD_CATEGORIES) {
      assert.equal(parseRecordCategory(category), category);
    }
  });

  it("maps legacy and variant names", () => {
    assert.equal(parseRecordCategory("Rețete"), "Rețetă");
    assert.equal(parseRecordCategory("Trimiteri"), "Trimitere");
    assert.equal(parseRecordCategory("Externare"), "Internare / Externare");
    assert.equal(parseRecordCategory("Analize"), "Analiză");
    assert.equal(parseRecordCategory("altceva"), "Consultație");
  });
});

describe("manualNote", () => {
  it("uses the stored title and falls back to the legacy prefix", () => {
    assert.deepEqual(manualNote({ title: "Control", summary: "Totul bine" }), {
      title: "Control",
      body: "Totul bine",
    });
    assert.deepEqual(manualNote({ summary: "Control\n\nTotul bine" }), {
      title: "Control",
      body: "Totul bine",
    });
  });
});
