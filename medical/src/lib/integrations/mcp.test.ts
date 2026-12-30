import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TOOL_DECLARATIONS } from "../assistant/tool-schema.ts";
import { toMcpTool } from "./mcp-map.ts";
import { handleMcpRequest } from "./mcp-protocol.ts";

const mcpRequest = (body: unknown) =>
  new Request("https://medical.example/api/integrations/v1/mcp", {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

const handlers = {
  listTools: async () => TOOL_DECLARATIONS,
  callTool: async (name: string, args: unknown) => {
    if (name !== "get_medical_context") {
      return { ok: false as const, message: "This tool does not exist." };
    }
    return { ok: true as const, result: { today: "2026-12-30", args } };
  },
};

describe("MCP tool mapping", () => {
  it("exposes the shared assistant tools as read-only", () => {
    assert.deepEqual(
      TOOL_DECLARATIONS.map((tool) => tool.name),
      [
        "get_medical_context",
        "search_records",
        "read_record",
        "compare_labs",
        "read_health_card",
        "get_medical_timeline",
        "get_active_medications",
        "get_lab_anomalies",
        "get_upcoming_medical_tasks",
        "find_related_records",
        "get_preventive_care_status",
      ],
    );
    const tool = toMcpTool(TOOL_DECLARATIONS[0]!);
    assert.equal(tool.annotations?.readOnlyHint, true);
    assert.equal(tool.inputSchema.type, "object");
  });
});

describe("MCP JSON-RPC", () => {
  it("initializes a stateless server", async () => {
    const response = await handleMcpRequest(
      mcpRequest({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        },
      }),
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        },
      },
      handlers,
    );
    assert.equal(response.status, 200);
    const payload = (await response.json()) as {
      result?: { serverInfo?: { name?: string }; instructions?: string };
    };
    assert.equal(payload.result?.serverInfo?.name, "medical");
    assert.match(payload.result?.instructions ?? "", /get_medical_context/);
  });

  it("lists the shared tools", async () => {
    const body = { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} };
    const response = await handleMcpRequest(mcpRequest(body), body, handlers);
    assert.equal(response.status, 200);
    const payload = (await response.json()) as {
      result?: { tools?: { name: string; annotations?: { readOnlyHint?: boolean } }[] };
    };
    assert.deepEqual(
      payload.result?.tools?.map((tool) => tool.name),
      TOOL_DECLARATIONS.map((tool) => tool.name),
    );
    assert.equal(payload.result?.tools?.[0]?.annotations?.readOnlyHint, true);
  });

  it("calls a tool and returns structured content", async () => {
    const body = {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "get_medical_context", arguments: {} },
    };
    const response = await handleMcpRequest(mcpRequest(body), body, handlers);
    assert.equal(response.status, 200);
    const payload = (await response.json()) as {
      result?: { isError?: boolean; structuredContent?: { today?: string } };
    };
    assert.equal(payload.result?.isError, false);
    assert.equal(payload.result?.structuredContent?.today, "2026-12-30");
  });
});
