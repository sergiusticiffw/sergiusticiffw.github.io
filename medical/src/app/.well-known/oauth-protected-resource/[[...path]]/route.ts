import { connection } from "next/server";

import { getIntegrationConfig, MCP_PATH } from "@/lib/integrations/config";
import { errorResponse, json, notConfigured, resourceMetadata } from "@/lib/integrations/http";

/** OAuth protected resource metadata (RFC 9728): tells clients where to sign in. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  await connection();
  const config = getIntegrationConfig();
  if (!config) return notConfigured();

  const { path } = await params;
  if (path?.length && `/${path.join("/")}` !== MCP_PATH) {
    return errorResponse(404, "not_found", "Unknown resource.");
  }
  return json(resourceMetadata(config));
}
