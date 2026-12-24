import { kvIncrWithTtl } from '@/server/bot/kvSet'

import { hashUser } from './audit'
import type { Caller } from './auth'

export const REQUESTS_PER_MINUTE = 60
const WINDOW_SECONDS = 60

export type RateLimitResult = 'ok' | 'limited' | 'unavailable'

/** Fixed one-minute window per user and client. */
export async function checkRateLimit(caller: Caller): Promise<RateLimitResult> {
  const window = Math.floor(Date.now() / 1000 / WINDOW_SECONDS)
  const key = `integrations:rate:${hashUser(caller.uid)}:${caller.clientId}:${window}`
  try {
    const count = await kvIncrWithTtl(key, WINDOW_SECONDS * 2)
    return count > REQUESTS_PER_MINUTE ? 'limited' : 'ok'
  } catch (error) {
    // Local development has no KV store; production must not run unlimited.
    if (process.env.NODE_ENV !== 'production') return 'ok'
    console.error('Integration rate limiter unavailable:', (error as Error).message)
    return 'unavailable'
  }
}
