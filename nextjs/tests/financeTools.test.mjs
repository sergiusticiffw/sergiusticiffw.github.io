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

  it('supports personal scope in the financial timeline', async () => {
    const result = await run('get_family_financial_timeline', { scope: 'personal', from: '2026-01' })
    expect(result.scope).toBe('personal')
    expect(result.yearColumns).toBe('year|income|spent|saved')
    expect(result.rows).toMatch(/2026-09-15\|large_purchase\|6000, Travel, vacanta grecia/)
  })
})

describe('phase 1 tool upgrades', () => {
  it('filters exact hashtags, refunds, and paginates query_transactions', async () => {
    const rows = [
      ...history(),
      row('2026-12-02', 50, 'pranz #lunch', '3'),
      row('2026-12-03', 80, 'cutie #lunchbox', '3'),
      row('2026-12-04', -40, 'retur #lunch', '3'),
    ]
    const exact = await run('query_transactions', { hashtags: ['lunch'] }, rows)
    expect(exact.matched).toBe(2)
    expect(exact.total).toBe(10)

    const refunds = await run('query_transactions', { onlyRefunds: true }, rows)
    expect(refunds.matched).toBe(1)
    expect(refunds.total).toBe(-40)

    const page2 = await run('query_transactions', { limit: 1, offset: 1, hashtags: ['#lunch'] }, rows)
    expect(page2.offset).toBe(1)
    expect(page2.shown).toBe(1)
    expect(page2.truncated).toBe(false)
  })

  it('compares periods with kind=all, filters, and hashtag grouping', async () => {
    const result = await run('compare_periods', {
      aFrom: '2026-01',
      aTo: '2026-03',
      bFrom: '2026-09',
      bTo: '2026-11',
      kind: 'all',
    })
    expect(result.kind).toBe('all')
    expect(result.incomeA).toBe(30000)
    expect(result.incomeB).toBe(30000)
    expect(result.spentB).toBeGreaterThan(result.spentA)
    expect(result.savedB).toBeLessThan(result.savedA)

    const foodOnly = await run('compare_periods', {
      aFrom: '2026-01',
      aTo: '2026-03',
      bFrom: '2026-09',
      bTo: '2026-11',
      categories: ['Food'],
    })
    expect(foodOnly.totalA).toBe(3000)
    expect(foodOnly.totalB).toBe(3000)
  })

  it('adds YoY comparison, income sources, and recurring-aware projection to get_month_summary', async () => {
    const result = await run('get_month_summary', { month: '2026-12' })
    expect(result.sameMonthLastYear).toMatchObject({ month: '2025-12', spent: 1300, income: 10000 })
    expect(result.incomeSources).toContain('#salary|10000|1')
    expect(result.fixedRecurringPaid).toBe(130)
    expect(result.projectedMonth).toBeLessThan(result.linearProjection)
  })

  it('supports plannedEvents and seasonality in get_cashflow_forecast', async () => {
    const result = await run('get_cashflow_forecast', {
      from: '2027-01',
      to: '2027-03',
      startingBalance: 5000,
      plannedEvents: [
        { month: '2027-01', amount: 2000, kind: 'income', label: 'bonus' },
        { month: '2027-02', amount: 4000, kind: 'expense', label: 'repair' },
      ],
    })
    expect(result.plannedEventsSummary).toMatchObject({
      count: 2,
      totalPlannedIncome: 2000,
      totalPlannedExpenses: 4000,
      coveredExpected: true,
    })
  })

  it('detects annual subscriptions by default and flags near duplicates and untagged income', async () => {
    const rows = [
      ...history(),
      row('2025-03-10', 1200, 'Asigurare RCA', '9'),
      row('2026-03-10', 1200, 'Asigurare RCA', '9'),
      row('2026-12-03', 77, 'taxi', '9'),
      row('2026-12-04', 77, 'taxi', '9'),
      row('2026-12-06', 500, 'bonus cash', null),
    ]
    const subs = await run('get_subscription_details', {}, rows)
    expect(subs.rows).toContain('Asigurare RCA|Transportation|fixed|1200|yearly|1200|2|2026-03-10|2027-03-10|active')

    const rec = await run('detect_recurring', {}, rows)
    expect(rec.rows).toContain('Asigurare RCA|Transportation|2|2|1200|1200|true|yearly|2026-03-10')

    const dq = await run('get_data_quality_report', {}, rows)
    expect(dq.nearDuplicatePairs).toBe(1)
    expect(dq.untaggedIncomeCount).toBe(1)
    expect(dq.untaggedIncome).toContain('bonus cash')

    const incomeTags = await run('list_category_tags', { category: 'income' }, rows)
    expect(incomeTags.groups[0].category).toBe('Income')
    expect(incomeTags.groups[0].tags.length).toBeGreaterThan(0)
  })
})

describe('phase 2 new analytics tools', () => {
  it('lists upcoming subscriptions and loan installments in get_upcoming_obligations', async () => {
    const result = await run('get_upcoming_obligations', { days: 60 })
    expect(result.subscriptionsTotal).toBe(260)
    expect(result.rows).toContain('2027-01-05|subscription|Netflix|Personal|130|monthly|expected')
    expect(result.rows).toContain('2027-02-05|subscription|Netflix|Personal|130|monthly|expected')
    expect(result.totalDue).toBeGreaterThanOrEqual(260)
  })

  it('builds a full annual review with YoY comparison in get_year_summary', async () => {
    const result = await run('get_year_summary', { year: '2026' })
    expect(result.year).toBe('2026')
    expect(result.monthsWithData).toBe(12)
    expect(result.income).toBe(120000)
    expect(result.previousYear).toMatchObject({ year: '2025', spent: 1300, income: 10000 })
    expect(result.topMerchants).toContain('kaufland|')
    expect(result.categories).toContain('3=Food|11500|1000|10500|')
  })

  it('computes deterministic financial health ratios in get_financial_health', async () => {
    const result = await run('get_financial_health', { lookbackMonths: 12 })
    expect(result.completedMonthsAnalyzed).toBe(12)
    expect(result.cashFlow.avgMonthlyIncome).toBe(10000)
    expect(result.cashFlow.savingsRatePercent).toBeGreaterThan(70)
    expect(result.spendingSplit.essentialSharePercent).toBeGreaterThan(0)
    expect(result.subscriptions.estimatedMonthlyCost).toBe(130)
    expect(result.emergencyFund).toBeDefined()
    expect(result.netWorth).toBeDefined()
  })

  it('ranks hashtags and drills into one tag in get_tag_statistics', async () => {
    const rows = [
      ...history(),
      row('2026-06-10', 400, 'service #masina', '9'),
      row('2026-10-12', 600, 'cauciucuri #masina', '9'),
    ]
    const all = await run('get_tag_statistics', {}, rows)
    expect(all.rows).toContain('#masina|1000|2|500|2|2026-10-12')

    const one = await run('get_tag_statistics', { tag: '#masina' }, rows)
    expect(one).toMatchObject({ tag: '#masina', matched: 2, total: 1000, average: 500 })
    expect(one.years).toBe('2026|1000|2')
    expect(one.categories).toContain('9=Transportation|1000|2')
  })

  it('computes seasonality, weekday/weekend, month periods and ticket trend in get_spending_patterns', async () => {
    const result = await run('get_spending_patterns', {})
    expect(result.highestSeasonMonth).toMatch(/^September\|/)
    expect(result.weekdayVsWeekend.weekdayTotal + result.weekdayVsWeekend.weekendTotal).toBe(result.total)
    expect(result.monthPeriods).toContain('01-10|')
    expect(result.ticketTrend).toContain('2026|')
  })
})

describe('phase 3 planning and multi-loan tools', () => {
  it('plans a savings goal with target date, surplus gap, ETA, and flexible cut candidates', async () => {
    const tight = await run('plan_savings_goal', {
      targetAmount: 120000,
      currentSaved: 20000,
      targetDate: '2027-12',
    })
    expect(tight.remaining).toBe(100000)
    expect(tight.monthsAvailable).toBe(12)
    expect(tight.requiredMonthlySaving).toBe(8333.33)
    expect(tight.feasibleAtCurrentSurplus).toBe(false)
    expect(tight.gapVsCurrentSurplus).toBeGreaterThan(0)
    expect(tight.potentialFlexibleMonthlyCuts).toBeGreaterThan(0)
    expect(tight.cutCandidates).toContain('Travel|')

    const eta = await run('plan_savings_goal', {
      targetAmount: 24000,
      currentSaved: 4000,
      monthlySaving: 2000,
    })
    expect(eta.remaining).toBe(20000)
    expect(eta.estimatedMonthsAtPace).toBe(10)
    expect(eta.estimatedCompletionMonth).toBe('2027-10')
    expect(eta.paceBasis).toBe('given monthlySaving')
  })

  it('compares Avalanche vs Snowball multi-loan payoff plans with rolling freed installments', async () => {
    const fixture = accountFixture(USER_A, 'alice', { count: 0 })
    fixture.tables.transactions = history()
    fixture.tables.loans = [
      {
        id: 'loan-high-rate',
        user_id: USER_A,
        title: 'Consumer Loan',
        fp: '40000',
        sdt: '2026-01-05',
        edt: '2029-01-05',
        fr: '15',
        fpm: 'equal_installment',
        fif: '0',
        pdt: '2026-02-05',
        frpd: '5',
        fls: 'in_progress',
        encrypted_payload: null,
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'loan-small',
        user_id: USER_A,
        title: 'Small Equipment Loan',
        fp: '8000',
        sdt: '2026-06-05',
        edt: '2028-06-05',
        fr: '5',
        fpm: 'equal_installment',
        fif: '0',
        pdt: '2026-07-05',
        frpd: '5',
        fls: 'in_progress',
        encrypted_payload: null,
        created_at: '2026-06-01T00:00:00Z',
      },
    ]
    fixture.tables.payments = []

    const runtime = await createAssistantRuntime({ supabase: fakeSupabase(fixture), uid: USER_A })
    const result = await runtime.callTool('simulate_debt_payoff_plan', {
      monthlyExtraBudget: 1000,
      strategy: 'compare',
    })

    expect(result.error).toBeUndefined()
    expect(result.activeLoans).toBe(2)
    expect(result.avalanche.interestSaved).toBeGreaterThan(0)
    expect(result.snowball.interestSaved).toBeGreaterThan(0)
    expect(result.avalanche.interestSaved).toBeGreaterThan(result.snowball.interestSaved)
    expect(result.avalanche.payoffOrder.split('\n')[0]).toContain('Consumer Loan')
    expect(result.snowball.payoffOrder.split('\n')[0]).toContain('Small Equipment Loan')
    expect(result.betterForInterest).toBe('avalanche')
    expect(result.interestDifference).toBeGreaterThan(0)
    expect(result.fasterFirstPayoff).toBe('snowball')
  })

  it('uses remaining principal and remaining interest after paid payments in net worth', async () => {
    const fixture = accountFixture(USER_A, 'alice', { count: 0 })
    fixture.tables.transactions = history()
    fixture.tables.loans = [
      {
        id: 'loan-mortgage',
        user_id: USER_A,
        title: 'Imobiliar',
        fp: '100000',
        sdt: '2025-01-11',
        edt: '2035-01-20',
        fr: '8',
        fpm: 'equal_installment',
        fif: '0',
        pdt: '2025-02-20',
        frpd: '20',
        fls: 'in_progress',
        encrypted_payload: null,
        created_at: '2025-01-11T00:00:00Z',
      },
      {
        id: 'loan-refi',
        user_id: USER_A,
        title: 'Refi',
        fp: '100000',
        sdt: '2025-01-11',
        edt: '2035-01-20',
        fr: '8',
        fpm: 'equal_installment',
        fif: '0',
        pdt: '2025-02-20',
        frpd: '20',
        fls: 'in_progress',
        encrypted_payload: null,
        created_at: '2025-01-11T00:00:00Z',
      },
    ]
    fixture.tables.payments = [
      ...['2025-02-20', '2025-03-20', '2025-04-20'].map((fdt, i) => ({
        id: `m-${i}`, user_id: USER_A, loan_id: 'loan-mortgage', title: 'Rata', fdt,
        fr: '', fpi: '1500', fpsf: '', fnra: '', fnp: '', fpm: '', fisp: '0',
        encrypted_payload: null, created_at: `${fdt}T10:00:00Z`,
      })),
      {
        id: 'r-1', user_id: USER_A, loan_id: 'loan-refi', title: 'Rata', fdt: '2025-02-20',
        fr: '', fpi: '1500', fpsf: '', fnra: '', fnp: '', fpm: '', fisp: '0',
        encrypted_payload: null, created_at: '2025-02-20T10:00:00Z',
      },
      {
        id: 'r-2', user_id: USER_A, loan_id: 'loan-refi', title: 'Refinance', fdt: '2025-02-20',
        fr: '7', fpi: '', fpsf: '', fnra: '', fnp: '95000', fpm: '', fisp: '0',
        encrypted_payload: null, created_at: '2025-02-20T11:00:00Z',
      },
      {
        id: 'r-3', user_id: USER_A, loan_id: 'loan-refi', title: 'Rata', fdt: '2025-03-20',
        fr: '', fpi: '1500', fpsf: '', fnra: '', fnp: '', fpm: '', fisp: '0',
        encrypted_payload: null, created_at: '2025-03-20T10:00:00Z',
      },
    ]

    const runtime = await createAssistantRuntime({ supabase: fakeSupabase(fixture), uid: USER_A })
    const mortgageDetail = await runtime.callTool('get_loan_detail', { loan: 'Imobiliar' })
    const refiDetail = await runtime.callTool('get_loan_detail', { loan: 'Refi' })
    const netWorth = await runtime.callTool('get_net_worth', {})

    const rowsByName = Object.fromEntries(
      netWorth.loanRows.split('\n').map((line) => {
        const [name, status, principal, interest, totalLeft] = line.split('|')
        return [name, { status, principal: Number(principal), interest: Number(interest), totalLeft: Number(totalLeft) }]
      })
    )

    // Remaining principal & interest must reflect paid reductions, not initial/effective principal.
    expect(rowsByName.Imobiliar.principal).toBeLessThan(100000)
    expect(rowsByName.Imobiliar.principal).toBe(Math.round(mortgageDetail.remainingPrincipal))
    expect(rowsByName.Imobiliar.interest).toBe(Math.round(mortgageDetail.unpaidInterest))

    expect(rowsByName.Refi.principal).toBeLessThan(95000)
    expect(rowsByName.Refi.principal).toBe(Math.round(refiDetail.remainingPrincipal))
    expect(netWorth.liabilities).toBe(rowsByName.Imobiliar.principal + rowsByName.Refi.principal)
  })
})
