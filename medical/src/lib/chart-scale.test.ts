import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { niceScale, parseBloodPressure } from "./chart-scale.ts";

describe("niceScale", () => {
  it("covers the range with round ticks", () => {
    const scale = niceScale(11.3, 14.8);
    assert.ok(scale.min <= 11.3 && scale.max >= 14.8);
    assert.deepEqual(scale.ticks, [11, 12, 13, 14, 15]);
  });

  it("handles a flat range", () => {
    const scale = niceScale(5, 5);
    assert.ok(scale.min < 5 && scale.max > 5);
  });
});

describe("parseBloodPressure", () => {
  it("splits systolic and diastolic", () => {
    assert.deepEqual(parseBloodPressure("120/80"), { systolic: 120, diastolic: 80 });
    assert.equal(parseBloodPressure("normal"), null);
  });
});
