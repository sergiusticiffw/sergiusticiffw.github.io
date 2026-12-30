import { connection } from "next/server";

import { errorResponse, guard, methodNotAllowed, readJson } from "@/lib/integrations/http";
import { handleMcp } from "@/lib/integrations/mcp";

export const maxDuration = 60;

export async function POST(request: Request) {
  await connection();
  const access = await guard(request);
  if ("response" in access) return access.response;

  const input = await readJson(request);
  if ("response" in input) return input.response;
  if (typeof input.body !== "object" || input.body === null || Array.isArray(input.body)) {
    return errorResponse(400, "invalid_request", "Send a single JSON-RPC message.");
  }
  return handleMcp(request, input.body, access.config, access.caller);
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
