const MAX_BODY_BYTES = 64 * 1024;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export const errorResponse = (
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
) => json({ error: { code, message } }, status, headers);

export const methodNotAllowed = () =>
  errorResponse(405, "method_not_allowed", "Use POST.", { Allow: "POST" });

export async function readJson(
  request: Request,
): Promise<{ body: unknown } | { response: Response }> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { response: errorResponse(413, "body_too_large", "The request body is too large.") };
      }
      chunks.push(value);
    }
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text.trim()) return { body: undefined };
  try {
    return { body: JSON.parse(text) };
  } catch {
    return { response: errorResponse(400, "invalid_json", "The request body is not valid JSON.") };
  }
}

export function resourceMetadata(config: {
  publicUrl: string;
  issuer: string;
}) {
  return {
    resource: `${config.publicUrl}/api/integrations/v1/mcp`,
    authorization_servers: [config.issuer],
    scopes_supported: ["email"],
    bearer_methods_supported: ["header"],
    resource_name: "Dosar Medical",
  };
}
