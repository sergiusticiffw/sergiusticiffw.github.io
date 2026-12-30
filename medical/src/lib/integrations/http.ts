import "server-only";

import { authenticate, type AuthFailure, type Caller } from "./auth";
import { getIntegrationConfig, resourceMetadataUrl, type IntegrationConfig } from "./config";
import {
  errorResponse,
  json,
  methodNotAllowed,
  readJson,
  resourceMetadata,
} from "./http-public";
import { checkRateLimit } from "./rateLimit";

export { errorResponse, json, methodNotAllowed, readJson, resourceMetadata };

export const notConfigured = () =>
  errorResponse(503, "not_configured", "External integrations are not configured on this server.");

const AUTH_MESSAGES: Record<AuthFailure, string> = {
  missing_token: "Sign in to use this service.",
  invalid_token: "The access token is invalid or expired.",
  client_not_allowed: "This application is not approved to access the account.",
  auth_unavailable: "Sign-in could not be checked. Try again.",
};

function authFailure(reason: AuthFailure, config: IntegrationConfig): Response {
  if (reason === "auth_unavailable") return errorResponse(503, reason, AUTH_MESSAGES[reason]);
  const challenge = [`Bearer resource_metadata="${resourceMetadataUrl(config)}"`];
  if (reason !== "missing_token") {
    challenge.push('error="invalid_token"', `error_description="${AUTH_MESSAGES[reason]}"`);
  }
  return errorResponse(401, reason, AUTH_MESSAGES[reason], {
    "WWW-Authenticate": challenge.join(", "),
  });
}

export async function guard(
  request: Request,
): Promise<{ config: IntegrationConfig; caller: Caller } | { response: Response }> {
  const config = getIntegrationConfig();
  if (!config) return { response: notConfigured() };

  const auth = await authenticate(request, config);
  if (!auth.ok) return { response: authFailure(auth.reason, config) };

  const limit = await checkRateLimit(auth.caller);
  if (limit === "limited") {
    return {
      response: errorResponse(429, "rate_limited", "Too many requests. Try again in a minute.", {
        "Retry-After": "60",
      }),
    };
  }
  if (limit === "unavailable") {
    return { response: errorResponse(503, "unavailable", "The service is temporarily unavailable.") };
  }
  return { config, caller: auth.caller };
}
