import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { methodNotAllowed, readJson, resourceMetadata } from "./http-public.ts";
import type { IntegrationConfig } from "./config.ts";

const config: IntegrationConfig = {
  publicUrl: "https://medical.example",
  supabaseUrl: "https://proj.supabase.co",
  supabaseAnonKey: "anon",
  issuer: "https://proj.supabase.co/auth/v1",
  allowedClientIds: new Set(["chatgpt-client"]),
};

describe("resourceMetadata", () => {
  it("returns RFC 9728 fields for the MCP resource", () => {
    assert.deepEqual(resourceMetadata(config), {
      resource: "https://medical.example/api/integrations/v1/mcp",
      authorization_servers: ["https://proj.supabase.co/auth/v1"],
      scopes_supported: ["email"],
      bearer_methods_supported: ["header"],
      resource_name: "Dosar Medical",
    });
  });
});

describe("methodNotAllowed", () => {
  it("asks for POST", async () => {
    const response = methodNotAllowed();
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("Allow"), "POST");
  });
});

describe("readJson", () => {
  it("rejects bodies over 64 KB", async () => {
    const body = "x".repeat(70 * 1024);
    const request = new Request("https://medical.example/api/integrations/v1/mcp", {
      method: "POST",
      body,
    });
    const result = await readJson(request);
    assert.equal("response" in result, true);
    if ("response" in result) {
      assert.equal(result.response.status, 413);
    }
  });
});
