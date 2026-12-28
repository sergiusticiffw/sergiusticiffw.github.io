import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hasIdnpInText, isMinor, maskIdnpInText } from "./format.ts";

describe("IDNP masking", () => {
  it("masks 13-digit codes inside text", () => {
    const text = "Pacient IDNP 2001234567890, telefon 069123456";
    assert.equal(hasIdnpInText(text), true);
    const masked = maskIdnpInText(text);
    assert.equal(masked.includes("2001234567890"), false);
    assert.equal(masked.includes("069123456"), true);
  });

  it("leaves longer numbers alone", () => {
    assert.equal(hasIdnpInText("12345678901234"), false);
  });
});

describe("isMinor", () => {
  it("checks the 18th birthday", () => {
    const now = new Date("2026-12-28T12:00:00Z");
    assert.equal(isMinor("2008-12-29", now), true);
    assert.equal(isMinor("2008-12-28", now), false);
    assert.equal(isMinor(null, now), false);
  });
});
