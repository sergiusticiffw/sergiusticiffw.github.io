import { describe, expect, it } from 'vitest'

import { createAssistantRuntime } from '../src/server/expenses/generated/assistantRuntime.mjs'
import { getTodayDate, getTomorrowDate, shiftBnmDate } from '../src/server/bot/date'
import { accountFixture, fakeSupabase, USER_A, USER_B } from './helpers/fakeSupabase.mjs'

const TOOLS_WITH_NAMES = [
  ['get_financial_context', {}],
  ['query_transactions', { limit: 50 }],
  ['get_family_overview', {}],
  ['list_category_tags', { category: '1' }],
  ['list_loans', {}],
]

const ALICE = accountFixture(USER_A, 'alice', {
  amount: 10,
  profile: { tag_mode: 'custom', custom_tags: { 1: ['alicetag'] } },
})
const BOB = accountFixture(USER_B, 'bob', {
  amount: 777,
  profile: { tag_mode: 'custom', custom_tags: { 1: ['bobtag'] } },
})

describe('user isolation', () => {
  it('never mixes data between concurrent users', async () => {
    const run = async (fixture, uid, own, other, dailyTotal, delay) => {
      for (const [name, args] of TOOLS_WITH_NAMES) {
        const runtime = await createAssistantRuntime({ supabase: fakeSupabase({ ...fixture, delay }), uid })
        const text = JSON.stringify(await runtime.callTool(name, args))
        expect(text, name).toContain(own)
        expect(text, name).not.toContain(other)
      }
      // Loads more data while the tool runs, and returns amounts only.
      const runtime = await createAssistantRuntime({ supabase: fakeSupabase({ ...fixture, delay }), uid })
      expect((await runtime.callTool('get_family_daily_spend', {})).total).toBe(dailyTotal)
    }
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        i % 2 ? run(ALICE, USER_A, 'alice', 'bob', 10, i % 5) : run(BOB, USER_B, 'bob', 'alice', 777, (i * 3) % 7)
      )
    )
  }, 60_000)
})

describe('incomplete or unreadable data', () => {
  const start = (fixture, failing = []) =>
    createAssistantRuntime({ supabase: fakeSupabase({ ...fixture, failing }), uid: USER_A })

  it('refuses encrypted accounts', async () => {
    const fixture = accountFixture(USER_A, 'alice', { profile: { encryption_status: 'on' } })
    await expect(start(fixture)).rejects.toMatchObject({ code: 'encrypted_account' })
  })

  it('refuses when any row is encrypted', async () => {
    const fixture = accountFixture(USER_A, 'alice', { count: 5 })
    fixture.tables.transactions[3].encrypted_payload = 'x'
    const runtime = await start(fixture)
    await expect(runtime.callTool('aggregate', { groupBy: 'month' })).rejects.toMatchObject({
      code: 'encrypted_account',
    })
  })

  it.each(['transactions', 'loans', 'payments'])('fails when %s cannot be read', async (table) => {
    const runtime = await start(ALICE, [table])
    await expect(runtime.callTool('get_financial_context', {})).rejects.toMatchObject({ code: 'data_unavailable' })
  })

  it.each(['household_members', 'household_shared_categories', 'family_shared_category_totals'])(
    'fails when %s cannot be read',
    async (name) => {
      const runtime = await start(ALICE, [name])
      await expect(runtime.callTool('get_family_overview', {})).rejects.toMatchObject({ code: 'data_unavailable' })
    }
  )

  it('follows the feature settings of the account', async () => {
    const fixture = accountFixture(USER_A, 'alice', {
      count: 5,
      profile: { loans_enabled: false, goals_enabled: false, net_worth_enabled: false },
    })
    fixture.tables.household_members = []
    const supabase = fakeSupabase(fixture)
    const runtime = await createAssistantRuntime({ supabase, uid: USER_A })
    const names = (await runtime.listTools()).map((tool) => tool.name)
    expect(names).not.toContain('list_loans')
    expect(names).not.toContain('get_net_worth')
    expect(names).not.toContain('get_family_overview')
    expect(runtime.findTool('list_loans')).toBeNull()
    expect(runtime.findTool('prepare_transaction')).toBeNull()
    await expect(runtime.callTool('list_loans', {})).rejects.toMatchObject({ code: 'unknown_tool' })
    expect(supabase.calls).not.toContain('loans')
  })
})

describe('Telegram bot dates', () => {
  it('do not depend on the process timezone', () => {
    const original = process.env.TZ
    const results = ['UTC', 'Europe/Chisinau'].map((zone) => {
      process.env.TZ = zone
      return [getTodayDate(), getTomorrowDate(), shiftBnmDate('29.03.2026', 1), shiftBnmDate('25.10.2026', -1)]
    })
    process.env.TZ = original
    expect(results[0]).toEqual(results[1])
    expect(results[0].slice(2)).toEqual(['30.03.2026', '24.10.2026'])
  })
})
