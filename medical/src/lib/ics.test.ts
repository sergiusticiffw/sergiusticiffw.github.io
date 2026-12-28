import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildIcs } from "./ics.ts";

describe("buildIcs", () => {
  it("writes a valid event", () => {
    const ics = buildIcs(
      [
        {
          id: "abc",
          title: "Control, cardiologie",
          startsAt: "2027-01-10T08:00:00Z",
          location: "Clinica; etaj 2",
          description: "Medic: Ana\nAdu analizele",
        },
      ],
      new Date("2026-12-28T10:00:00Z"),
    );
    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
    assert.ok(ics.includes("DTSTART:20270110T080000Z"));
    assert.ok(ics.includes("DTEND:20270110T083000Z"));
    assert.ok(ics.includes("SUMMARY:Control\\, cardiologie"));
    assert.ok(ics.includes("LOCATION:Clinica\\; etaj 2"));
    assert.ok(ics.includes("DESCRIPTION:Medic: Ana\\nAdu analizele"));
  });

  it("folds long lines", () => {
    const ics = buildIcs([{ id: "x", title: "ă".repeat(80), startsAt: "2027-01-01T00:00:00Z" }]);
    for (const line of ics.split("\r\n")) {
      assert.ok(new TextEncoder().encode(line).length <= 75);
    }
  });
});
