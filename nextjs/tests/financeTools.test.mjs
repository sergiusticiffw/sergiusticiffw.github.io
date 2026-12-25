import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createAssistantRuntime } from '../src/server/expenses/generated/assistantRuntime.mjs'
import { accountFixture, fakeSupabase, USER_A, USER_B } from './helpers/fakeSupabase.mjs'

// Only the clock is fixed: the fake database still needs real timers.
beforeAll(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T10:00:00Z') }))
afterAll(() => vi.useRealTimers())

const MONTHS = [
  '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
  '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
]

let nextId = 0
const row = (date, amount, description, category, extra = {}) => ({
  id: `t${nextId++}`, user_id: USER_A, type: category ? 'transaction' : 'incomes', amount: String(amount), date,
  description, category: category || null, encrypted_payload: null, created_at: `${date}T10:00:00Z`, ...extra,
})

/** Salary 10,000; groceries 2 x 500; Netflix 100, then 130 from July; a gym stopped in May; one 6,000 trip. */
const history = () => [
  ...MONTHS.flatMap((month) => [
    row(`${month}-01`, 10000, '#salary', null),
    row(`${month}-05`, month >= '2026-07' ? 130 : 100, 'Netflix', '8'),
    row(`${month}-10`, 500, 'Kaufland 12', '3'),
    ...(month < '2026-12' ? [row(`${month}-20`, 500, 'lapte kaufland', '3')] : []),
    ...(month <= '2026-05' ? [row(`${month}-07`, 200, 'sala sport', '7')] : []),
  ]),
  row('2026-09-15', 6000, 'vacanta grecia', '11'),
]

const FAMILY = {
  household_members_with_email: [
    { user_id: USER_A, role: 'owner', display_name: 'Sergiu' },
    { user_id: USER_B, role: 'member', display_name: 'Nelea' },
  ],
  family_shared_category_totals: MONTHS.map((month) => ({ category_id: '3', month, total: month === '2026-08' ? 5000 : 2000 })),
  family_shared_category_member_totals: MONTHS.flatMap((month) => [
    { category_id: '3', month, user_id: USER_A, total: 500 },
    { category_id: '3', month, user_id: USER_B, total: 1500 },
  ]),
  family_shared_category_daily_totals: ({ p_month }) => [
    { category_id: '3', day: `${p_month}-02`, user_id: USER_B, total: 900 },
    { category_id: '3', day: `${p_month}-04`, user_id: USER_B, total: 600 },
    { category_id: '3', day: `${p_month}-10`, user_id: USER_A, total: 500 },
  ],
  family_shared_income_totals: MONTHS.map((month) => ({ category_id: '', month, total: month < '2026-06' ? 10000 : 15000 })),
  family_shared_income_member_totals: MONTHS.flatMap((month) => [
    { category_id: '', month, user_id: USER_A, total: 6000 },
    { category_id: '', month, user_id: USER_B, total: 4000 },
  ]),
}

const run = async (name, args = {}, transactions = history(), profile = {}) => {
  const fixture = accountFixture(USER_A, 'alice', { count: 0, profile })
  fixture.tables.transactions = [...transactions].sort((a, b) => b.date.localeCompare(a.date))
  fixture.tables.household_members = ['owner', 'member'].map((role, i) => ({
    household_id: 'house-alice', user_id: i ? USER_B : USER_A, role,
  }))
  fixture.tables.household_shared_categories = [{ household_id: 'house-alice', category_id: '3' }]
  Object.assign(fixture.rpcs, FAMILY)
  const runtime = await createAssistantRuntime({ supabase: fakeSupabase(fixture), uid: USER_A })
  return runtime.callTool(name, args)
}

describe('merchants, income and subscriptions', () => {
  it('groups a merchant across descriptions and nets refunds', async () => {
    const result = await run('get_merchant_statistics', {}, [...history(), row('2026-12-11', -50, 'kaufland retur', '3')])
    expect(result.rows.split('\n')[0]).toMatch(/^kaufland\|known\|11450\|/)
    expect(result.years).toContain('kaufland|2025|1000')
    expect(result.previousPeriodComplete).toBe(false)
  })

  it('needs shared descriptions', async () => {
    expect((await run('get_merchant_statistics', {}, history(), { share_descriptions: false })).error).toMatch(/descriptions/)
  })

  it('counts an income with two hashtags once in the total', async () => {
    const result = await run('get_income_sources', { from: '2026-12' }, [...history(), row('2026-12-02', 300, '#bonus #salary', null)])
    expect(result.total).toBe(10300)
    expect(result.rows).toContain('#salary|10300|2')
    expect(result.rows).toContain('#bonus|300|1')
  })

  it('finds the price change, the next payment and the stopped subscription', async () => {
    const result = await run('get_subscription_details', { includeStopped: true })
    expect(result.rows).toContain('Netflix|Personal|fixed|130|monthly|1560|13|2026-12-05|2027-01-05|active')
    expect(result.rows).toMatch(/sala sport\|.*\|\|stopped/)
    expect(result.rows).not.toMatch(/kaufland/i)
    expect(result.priceChanges).toBe('Netflix|2026-07-05|100|130|30%')
    expect(result.estimatedYearlyCost).toBe(1560)
  })
})

describe('cash flow forecast', () => {
  it('adds the usual rest of the month and the recurring payments', async () => {
    const result = await run('get_cashflow_forecast', { to: '2027-01' })
    // December: 630 recorded + 500 usually spent after the 15th.
    // January: 12,000 groceries + 6,000 trip over 12 months, plus Netflix at the new price.
    const [december, january] = result.rows.split('\n').map((line) => line.split('|'))
    expect(december.slice(0, 4)).toEqual(['2026-12', '10000', '1130', '0'])
    expect(january.slice(0, 4)).toEqual(['2027-01', '10000', '1630', '130'])
    expect(result.cumulativeNetAtEnd).toBe(17240)
    expect(result.startingBalance).toBeNull()
  })

  it('does not count recorded amounts twice when a balance is given', async () => {
    const result = await run('get_cashflow_forecast', { startingBalance: 2000, extraExpense: 1000 })
    expect(result.balanceAtEnd).toBe(500)
    expect(result.extraExpense).toMatchObject({ lowestPointAfter: 500, coveredExpected: true })
    const large = await run('get_cashflow_forecast', { startingBalance: 2000, extraExpense: 10000 })
    expect(large.extraExpense).toMatchObject({ lowestPointAfter: -8500, coveredExpected: false })
  })

  it('uses the household totals for the family', async () => {
    const result = await run('get_cashflow_forecast', { scope: 'family', from: '2027-01', to: '2027-06' })
    expect(result.dataSource).toBe('household')
    expect(result.expectedIncome).toBe(75000)
    expect(result.expectedSpent).toBe(13500)
  })

  it('reports short history and refuses past or empty periods', async () => {
    const recent = history().filter((t) => t.date >= '2026-11')
    expect((await run('get_cashflow_forecast', {}, recent)).historyQuality).toBe('short')
    expect((await run('get_cashflow_forecast', {}, [])).error).toMatch(/completed month/)
    expect((await run('get_cashflow_forecast', { from: '2026-01' })).error).toMatch(/current month/)
  })
})

describe('budgets and categories', () => {
  it('recommends the median for regular and the average for irregular categories', async () => {
    const result = await run('get_category_budget_recommendations')
    const rows = Object.fromEntries(result.rows.split('\n').map((line) => [line.split('|')[0], line.split('|')]))
    expect(rows.Food.slice(1, 7)).toEqual(['regular', '1000', '1000', '1000', '1000', '12000'])
    expect(rows.Travel.slice(1, 8)).toEqual(['irregular', '500', '2000', '6000', '500', '6000', '450'])
  })

  it('rebuilds past budgets from the months before them', async () => {
    const result = await run('get_category_budget_history', { category: 'Food', months: 3 })
    expect(result.rows.split('\n')[0]).toMatch(/^2026-10\|1000\|1000\|0\|ok/)
    expect((await run('get_category_budget_history', { category: 'nope' })).error).toMatch(/Unknown category/)
  })

  it('shows the family status of a category', async () => {
    expect((await run('get_category_details', { category: 'Food' })).family).toEqual({ shared: true, monthlyLimit: null })
    expect((await run('get_category_details', { category: 'Travel' })).family.shared).toBe(false)
  })
})

describe('records', () => {
  it('reports suspicious records and leaves normal ones out', async () => {
    const result = await run('get_data_quality_report', {}, [
      ...history(),
      row('2026-12-03', 77, 'taxi', '9'), row('2026-12-03', 77, 'Taxi', '9'),
      row('2026-12-04', 77, 'taxi', '9'),
      row('2026-12-06', 40, 'ceva nou', '0'),
      row('2026-12-07', 41, 'diverse', '8'),
      row('2026-12-08', 60, 'kaufland', '2'),
      row('2026-12-30', 12, 'bilet', '9'),
    ])
    expect(result).toMatchObject({
      duplicateGroups: 1, duplicateExtraAmount: 77, uncategorizedCount: 1, unclearDescriptionCount: 1,
      possiblyMiscategorizedCount: 1, suspiciousAmountCount: 1,
    })
    expect(result.suspicious).toContain('future date')
    expect(result.miscategorized).toContain('Food (')
  })

  it('opens one transaction and lists candidates when several match', async () => {
    const one = await run('get_transaction_details', { text: 'grecia' })
    expect(one).toMatchObject({ matched: 1, amount: 6000, category: 'Travel', enteredBy: 'You', recordedAt: '2026-09-15 13:00' })
    expect(await run('get_transaction_details', { amount: 500 })).toMatchObject({ matched: 25, truncated: true })
    expect((await run('get_transaction_details')).error).toBeDefined()
  })

  it('sums each day and keeps a running net', async () => {
    const result = await run('get_daily_summary')
    expect(result.rows.split('\n')).toEqual([
      '2026-12-01|10000|0|10000|10000|1',
      '2026-12-05|0|130|-130|9870|1',
      '2026-12-10|0|500|-500|9370|1',
    ])
  })

  it('rebuilds the fund balance from its movements', async () => {
    const fund = {
      targetMonths: 6,
      contributions: [
        { id: 'a', amount: 1000, month: '2026-10', createdAt: '2026-10-01T00:00:00Z' },
        { id: 'b', amount: -200, month: '2026-12', createdAt: '2026-12-01T00:00:00Z' },
      ],
    }
    const result = await run('get_financial_goals_history', {}, history(), { emergency_fund: fund })
    expect(result.rows.split('\n').map((line) => line.split('|').slice(0, 5).join('|'))).toEqual([
      '2026-10|1000|0|1000|1000', '2026-11|0|0|0|1000', '2026-12|0|200|-200|800',
    ])
  })
})

describe('family', () => {
  it("returns the user's own rows but only daily totals for another member", async () => {
    const mine = await run('query_member_transactions', { member: 'me', limit: 10 })
    expect(mine.detail).toBe('transactions')
    expect(mine.rows.split('\n')).toHaveLength(10)

    const other = await run('query_member_transactions', { member: 'Nelea', from: '2026-12', minAmount: 700 })
    expect(other).toMatchObject({ detail: 'daily_totals', total: 900 })
    expect(other.rows).toBe('2026-12-02|Nelea|Food|900')
    expect((await run('query_member_transactions', { member: 'Nelea', category: 'Travel' })).error).toMatch(/shared category/)
  })

  it('compares members and shows who entered what', async () => {
    const all = await run('query_member_transactions', { category: 'Food', from: '2026-12' })
    expect(all.members).toBe('Nelea|1500\nYou|500')
    const daily = await run('get_family_daily_spend', { groupBy: 'entry' })
    expect(daily.rows.split('\n')[0]).toBe('2026-12-10|You|Food|500')
  })

  it('profiles one member', async () => {
    expect(await run('get_family_member_details', { member: 'Nelea', month: '2026-11' })).toMatchObject({
      sharedSpend: 1500, shareOfHouseholdSpendPercent: 75, sharedIncome: 4000, shareOfHouseholdIncomePercent: 40,
    })
  })

  it('builds the timeline in order', async () => {
    const result = await run('get_family_financial_timeline', { from: '2026-01' })
    const events = result.rows.split('\n')
    expect(events).toEqual([...events].sort((a, b) => a.split('|')[0].localeCompare(b.split('|')[0])))
    expect(result.rows).toContain('2026-06|income_up|monthly average 10000 -> 15000 (50%)')
    expect(result.rows).toMatch(/2026-08\|high_spending\|5000 vs usual 2000, mostly Food \(\+3000\)/)
    expect(result.rows).toMatch(/2026-09-15\|large_purchase\|6000, Travel, vacanta grecia/)
  })
})
