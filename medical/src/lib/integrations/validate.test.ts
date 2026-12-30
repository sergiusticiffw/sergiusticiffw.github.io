import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { validateArgs, type JsonSchema } from "./validate.ts";

const schema: JsonSchema = {
  type: "object",
  properties: {
    query: { type: "string" },
    limit: { type: "integer" },
  },
  required: ["query"],
};

describe("validateArgs", () => {
  it("accepts known arguments", () => {
    assert.equal(validateArgs(schema, { query: "tsh", limit: 5 }), null);
  });

  it("rejects unknown parameters and missing required fields", () => {
    assert.match(validateArgs(schema, { query: "tsh", userId: "x" }) ?? "", /not a known parameter/);
    assert.match(validateArgs(schema, {}) ?? "", /query is required/);
  });
});
