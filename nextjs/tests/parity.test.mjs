import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

import { createAssistantRuntime } from '../src/server/expenses/generated/assistantRuntime.mjs'
import { accountFixture, daysAgo, fakeSupabase, USER_A } from './helpers/fakeSupabase.mjs'

const mocks = vi.hoisted(() => {
  // The original modules touch these browser globals when they load.
  const noop = () => {}
  globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop }
  globalThis.sessionStorage = globalThis.localStorage
  globalThis.window = { addEventListener: noop, removeEventListener: noop, location: { search: '', hash: '' } }
  globalThis.document = { addEventListener: noop, documentElement: { setAttribute: noop, getAttribute: () => null } }
  return { supabase: null, uid: '' }
})

// Only the browser session and network layer are replaced; the tools are the originals.
vi.mock('../../expenses/src/crypto/encryptionState', () => ({
  getSession: () => ({ uid: mocks.uid, token: 't' }),
  getEncryptionSnapshot: () => ({ status: 'off' }),
  isWriteBlocked: () => false,
}))
vi.mock('../../expenses/src/data', async () => {
  const household = await import('../../expenses/src/data/providers/supabase/household')
  const all = async (build) => build(0, 999)
  return {
    getDataProviderKind: () => 'supabase',
    getHouseholdCached: () => household.loadHousehold(mocks.supabase, all, mocks.uid),
    getDataProvider: () => ({
      configure: () => {},
      listHouseholdActivity: () => household.listHouseholdActivity(mocks.supabase),
      listFamilyCategoryTotals: () => household.listFamilyCategoryTotals(mocks.supabase),
      listFamilyCategoryMemberTotals: () => household.listFamilyCategoryMemberTotals(mocks.supabase),
      listFamilyIncomeTotals: () => household.listFamilyIncomeTotals(mocks.supabase),
      listFamilyIncomeMemberTotals: () => household.listFamilyIncomeMemberTotals(mocks.supabase),
      listFamilyCategoryDailyTotals: (month) => household.listFamilyCategoryDailyTotals(mocks.supabase, month),
    }),
  }
})
vi.mock('../../expenses/src/tags/store', () => ({
  getTagCatalog: () => ({ mode: 'default', custom: {} }),
}))

const month = daysAgo(0).slice(0, 7)
const from = daysAgo(200)
const to = daysAgo(0)

/** Arguments for every tool, so a newly added tool fails the test until it is covered. */
const CASES = {
  aggregate: [
    { groupBy: 'month' },
    { groupBy: 'category', from, to, kind: 'all' },
    { groupBy: 'hashtag', hashtags: ['groceries'] },
    { groupBy: 'country' },
    { groupBy: 'city' },
    { groupBy: 'trip' },
  ],
  query_transactions: [
    { limit: 20 },
    { text: 'kaufland', minAmount: 12, sort: 'amount_desc', offset: 1 },
    { onlyRefunds: true },
    { country: 'RO', limit: 10 },
  ],
  get_month_summary: [{ month }],
  compare_periods: [
    { aFrom: from, aTo: daysAgo(100), bFrom: daysAgo(99), bTo: to },
    { aFrom: from, aTo: daysAgo(100), bFrom: daysAgo(99), bTo: to, kind: 'all', groupBy: 'hashtag' },
  ],
  suggest_category: [{ query: 'kaufland' }],
  list_category_tags: [{}, { category: '1' }, { category: 'income' }],
  find_similar_expenses: [{ query: 'kaufland' }],
  detect_recurring: [{}],
  find_spending_gaps: [{ from, to }],
  rank_empty_days_by_month: [{ from, to }],
  get_budget_status: [{}, { month, window: '3' }],
  compare_budget_vs_spend: [{}],
  detect_spend_spikes: [{ month }],
  get_savings_rate_trend: [{}],
  list_loans: [{}],
  get_loan_detail: [{}],
  query_loan_payments: [{}],
  simulate_extra_payment: [{ amount: 1000 }],
  get_extra_payments_impact: [{}],
  simulate_recurring_extra: [{ extraAmount: 100 }],
  solve_loan_goal: [{ goal: 'payoff_by', targetDate: daysAgo(-300) }],
  simulate_rate_change: [{ rate: 6 }],
  simulate_loan_scenario: [
    {
      events: [
        { type: 'extra_payment', date: daysAgo(-30), amount: 500 },
        { type: 'rate_change', date: daysAgo(-90), rate: 6 },
      ],
    },
  ],
  get_amortization_schedule: [{ groupBy: 'year' }],
  get_loan_progress: [{}],
  allocate_extra_payment: [{ amount: 800 }],
  simulate_debt_payoff_plan: [{ monthlyExtraBudget: 500 }, { monthlyExtraBudget: 500, strategy: 'avalanche' }],
  compare_prepay_vs_invest: [{ amount: 1000, annualReturn: 5 }],
  get_emergency_fund: [{}],
  query_fund_movements: [{}],
  get_net_worth: [{}],
  get_family_overview: [{}],
  get_family_shared_totals: [{ month }, { groupBy: 'member' }],
  get_family_member_contribution: [{ category: '1', month }],
  get_family_goals: [{ month }],
  get_family_income: [{}],
  get_family_daily_spend: [{ month }],
  get_family_activity: [{}],
  find_family_spending_gaps: [{ month }],
  get_transaction_details: [{ id: 'alice-3' }, { text: 'kaufland' }],
  get_daily_summary: [{}, { from, to, limit: 5 }],
  get_category_details: [{ category: '1' }, { category: 'Food' }],
  get_category_budget_history: [{}, { category: '1', months: 6 }],
  get_merchant_statistics: [{}, { merchant: 'kaufland', from, to }],
  get_income_sources: [{}],
  get_subscription_details: [{ includeStopped: true }],
  get_data_quality_report: [{ from, to }],
  get_upcoming_obligations: [{}, { days: 90 }],
  get_year_summary: [{ year: month.slice(0, 4) }],
  get_financial_health: [{}],
  get_tag_statistics: [{}, { tag: 'salary', kind: 'income' }],
  get_spending_patterns: [{}],
  get_cashflow_forecast: [
    {},
    {
      to: daysAgo(-150).slice(0, 7),
      startingBalance: 1000,
      extraExpense: 500,
      plannedEvents: [{ month: daysAgo(-60).slice(0, 7), amount: 250, kind: 'income', label: 'bonus' }],
      useSeasonality: true,
      includeLoanInstallments: true,
    },
  ],
  get_category_budget_recommendations: [{}, { category: '1', lookbackMonths: 6 }],
  plan_savings_goal: [
    { targetAmount: 20000, targetDate: daysAgo(-365).slice(0, 7), currentSaved: 2000 },
    { targetAmount: 10000, monthlySaving: 1000 },
  ],
  get_financial_goals_history: [{}],
  get_family_member_details: [{ member: 'me' }],
  query_member_transactions: [{ member: 'me', limit: 10 }, { from: month }],
  get_family_financial_timeline: [{}, { scope: 'personal' }],
  list_trips: [{}],
  get_trip_summary: [{ trip: 'Romania' }],
  get_travel_places: [{}, { includeHome: false }],
}

/** The context `useAiChat` builds, from the original modules. */
async function originalApp(fixture, shareDescriptions) {
  const [{ getAiItems }, { buildLoanContext }, { executeTool }, { getToolDeclarations }] = await Promise.all([
    import('../../expenses/src/ai/data.ts'),
    import('../../expenses/src/ai/loans.ts'),
    import('../../expenses/src/ai/tools/executors.ts'),
    import('../../expenses/src/ai/tools/definitions.ts'),
  ])
  const mappers = await import('../../expenses/src/data/providers/supabase/mappers.ts')
  const { processLoans } = await import('../../expenses/src/shared/utils/loanSort.ts')
  const { normalizeEmergencyFund } = await import('../../expenses/src/features/goals/model.ts')
  const { buildNetWorth, sanitizeNetWorthAssets } = await import('../../expenses/src/features/netWorth/model.ts')
  const { computeLoanLiabilities } = await import('../../expenses/src/features/netWorth/loanLiabilities.ts')
  const family = await import('../../expenses/src/ai/tools/familyTools.ts')
  const { buildDataSummary } = await import('../../expenses/src/ai/context/summary.ts')
  const { formatGoalsSummary } = await import('../../expenses/src/ai/tools/goalTools.ts')
  const { formatNetWorthSummary } = await import('../../expenses/src/ai/tools/netWorthTools.ts')
  const { formatTripsSummary } = await import('../../expenses/src/ai/tools/tripTools.ts')
  const { parseTrips } = await import('../../expenses/src/features/trips/model.ts')

  const items = getAiItems(fixture.tables.transactions.map(mappers.transactionFromRow))
  const loans = processLoans(fixture.tables.loans.map(mappers.loanFromRow))
  const payments = loans.map((loan) => ({
    loanId: loan.id,
    data: fixture.tables.payments.map(mappers.paymentFromRow),
  }))
  const loanContext = buildLoanContext(loans, payments, shareDescriptions)
  const profile = fixture.rpcs.integration_profile[0]
  const fund = normalizeEmergencyFund(profile.emergency_fund)
  const netWorth = buildNetWorth({
    emergencyFund: fund.balance,
    cash: 0,
    customAssets: sanitizeNetWorthAssets(profile.net_worth_assets).items,
    loans: computeLoanLiabilities(loans, payments),
  })
  const trips = parseTrips(profile.trips || '')
  const homeCountry = profile.home_country || ''
  expect(fund.balance).toBe(5000)
  expect(netWorth.assets).toBe(95000)
  const familyContext = await family.loadFamilyAiContext(items)
  const ctx = {
    items, shareDescriptions, loans: loanContext.snapshots, loanPayments: loanContext.payments,
    loanSources: loanContext.sources, goalsEnabled: true, emergencyFund: fund, family: familyContext,
    netWorthEnabled: true, netWorth, loansLoaded: true,
    tripsEnabled: true, trips, homeCountry,
  }
  return {
    declarations: getToolDeclarations({
      loansEnabled: true, hasLoans: true, goalsEnabled: true, netWorthEnabled: true, hasFamily: true,
      tripsEnabled: true,
    }),
    call: (name, args) => executeTool(name, args, ctx),
    summary: [
      buildDataSummary(items, 'MDL', shareDescriptions),
      loanContext.summary,
      formatGoalsSummary(fund, items),
      formatNetWorthSummary(netWorth, { goalsEnabled: true, loansLoaded: true }),
      formatTripsSummary(trips, items, homeCountry || undefined),
      family.formatFamilySummary(familyContext),
    ].filter(Boolean).join('\n\n'),
  }
}

describe.each([true, false])('parity with the in-app tools (share descriptions: %s)', (share) => {
  const fixture = accountFixture(USER_A, 'alice', { profile: { share_descriptions: share } })

  it('gives identical declarations, summary and results', async () => {
    mocks.supabase = fakeSupabase(fixture)
    mocks.uid = USER_A
    const app = await originalApp(fixture, share)
    const runtime = await createAssistantRuntime({ supabase: fakeSupabase(fixture), uid: USER_A })

    const tools = await runtime.listTools()
    expect(tools[0].name).toBe('get_financial_context')
    expect(tools.slice(1)).toEqual(app.declarations.filter((tool) => tool.name !== 'prepare_transaction'))
    expect(tools.slice(1).map((tool) => tool.name).sort()).toEqual(Object.keys(CASES).sort())

    const contextResult = await runtime.callTool('get_financial_context', {})
    expect(contextResult.summary).toBe(app.summary)
    expect(contextResult.summary).not.toContain('44.4268')
    expect(contextResult.summary).not.toContain('26.1025')
    for (const [name, cases] of Object.entries(CASES)) {
      for (const args of cases) {
        const actual = await runtime.callTool(name, args)
        expect(actual, `${name} ${JSON.stringify(args)}`).toEqual(await app.call(name, args))
        expect(JSON.stringify(actual), `${name} never leaks GPS`).not.toContain('44.4268')
        expect(JSON.stringify(actual), `${name} never leaks GPS`).not.toContain('26.1025')
        // Text tools refuse to run when descriptions are not shared.
        if (share) expect(actual.error, name).toBeUndefined()
        else expect(JSON.stringify(actual), name).not.toContain('alice kaufland')
      }
    }
  }, 60_000)
})

const expensesDir = fileURLToPath(new URL('../../expenses', import.meta.url))

describe.skipIf(!existsSync(join(expensesDir, 'node_modules')))('generated bundle', () => {
  it('is up to date (run `yarn build:integration` in expenses)', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'integration-'))
    try {
      execFileSync('yarn', ['-s', 'build:integration'], {
        cwd: expensesDir,
        env: { ...process.env, INTEGRATION_OUT_DIR: outDir, NODE_ENV: 'production' },
        stdio: 'ignore',
      })
      const checkedIn = new URL('../src/server/expenses/generated/assistantRuntime.mjs', import.meta.url)
      expect(readFileSync(join(outDir, 'assistantRuntime.mjs'), 'utf8') === readFileSync(checkedIn, 'utf8')).toBe(true)
    } finally {
      rmSync(outDir, { recursive: true, force: true })
    }
  }, 60_000)

  it('contains no browser or write code', () => {
    const code = readFileSync(new URL('../src/server/expenses/generated/assistantRuntime.mjs', import.meta.url), 'utf8')
    expect(code.match(/^import .*$/gm)).toEqual(['import { AsyncLocalStorage } from "node:async_hooks";'])
    expect(code).not.toMatch(/localStorage|indexedDB|document\.|\.(insert|update|upsert|delete)\(\{/)
  })
})
