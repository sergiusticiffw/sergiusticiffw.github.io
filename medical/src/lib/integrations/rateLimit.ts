import { hashUser } from "./audit.ts";
import type { Caller } from "./auth.ts";

export const REQUESTS_PER_MINUTE = 60;
const WINDOW_SECONDS = 60;

export type RateLimitResult = "ok" | "limited" | "unavailable";

const memory = new Map<string, number>();

function kvConfigured() {
  return Boolean(
    (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
      (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN),
  );
}

async function kvIncrWithTtl(key: string, ttlSeconds: number): Promise<number> {
  const baseUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").replace(
    /\/+$/,
    "",
  );
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  const run = async (command: string, args: (string | number)[]) => {
    const path = [command, ...args.map((arg) => encodeURIComponent(String(arg)))].join("/");
    const response = await fetch(`${baseUrl}/${path}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const data = (await response.json().catch(() => null)) as
      | { result?: unknown; error?: string }
      | null;
    if (!response.ok || (data && typeof data.error === "string")) {
      throw new Error(data?.error ?? response.statusText);
    }
    return data && Object.hasOwn(data, "result") ? data.result : data;
  };
  const count = Number(await run("incr", [key]));
  if (!Number.isFinite(count)) throw new Error("Upstash Redis INCR: unexpected result");
  if (count === 1) await run("expire", [key, ttlSeconds]);
  return count;
}

function memoryCount(key: string) {
  const next = (memory.get(key) ?? 0) + 1;
  memory.set(key, next);
  if (memory.size > 2000) {
    const stale = [...memory.keys()].slice(0, 500);
    for (const item of stale) memory.delete(item);
  }
  return next;
}

/** Fixed one-minute window per user and client. */
export async function checkRateLimit(caller: Caller): Promise<RateLimitResult> {
  const window = Math.floor(Date.now() / 1000 / WINDOW_SECONDS);
  const key = `medical:integrations:rate:${hashUser(caller.uid)}:${caller.clientId}:${window}`;
  try {
    const count = kvConfigured() ? await kvIncrWithTtl(key, WINDOW_SECONDS * 2) : memoryCount(key);
    return count > REQUESTS_PER_MINUTE ? "limited" : "ok";
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      return memoryCount(key) > REQUESTS_PER_MINUTE ? "limited" : "ok";
    }
    console.error("Integration rate limiter unavailable:", (error as Error).message);
    return kvConfigured() ? "unavailable" : memoryCount(key) > REQUESTS_PER_MINUTE ? "limited" : "ok";
  }
}

export function resetRateLimitForTests() {
  memory.clear();
}
