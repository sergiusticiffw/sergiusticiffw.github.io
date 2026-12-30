import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkClaims, readClaims } from "./auth.ts";
import type { IntegrationConfig } from "./config.ts";

const config: IntegrationConfig = {
  publicUrl: "https://medical.example",
  supabaseUrl: "https://proj.supabase.co",
  supabaseAnonKey: "anon",
  issuer: "https://proj.supabase.co/auth/v1",
  allowedClientIds: new Set(["chatgpt-client"]),
};

const valid = {
  iss: config.issuer,
  aud: "authenticated",
  role: "authenticated",
  sub: "11111111-1111-1111-1111-111111111111",
  exp: Math.floor(Date.now() / 1000) + 3600,
  client_id: "chatgpt-client",
};

function token(claims: Record<string, unknown>) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `aaa.${payload}.sig`;
}

describe("readClaims", () => {
  it("reads a JWT payload", () => {
    assert.equal(readClaims(token(valid))?.sub, valid.sub);
  });

  it("rejects malformed tokens", () => {
    assert.equal(readClaims("not-a-jwt"), null);
  });
});

describe("checkClaims", () => {
  it("accepts an allowed OAuth client", () => {
    assert.equal(checkClaims(valid, config), null);
  });

  it("rejects web sessions without client_id", () => {
    const { client_id: _clientId, ...session } = valid;
    void _clientId;
    assert.equal(checkClaims(session, config), "client_not_allowed");
  });

  it("rejects unknown clients and expired tokens", () => {
    assert.equal(checkClaims({ ...valid, client_id: "other" }, config), "client_not_allowed");
    assert.equal(checkClaims({ ...valid, exp: 1 }, config), "invalid_token");
  });
});
