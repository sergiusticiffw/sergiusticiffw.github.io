/** In-memory stand-in for the parts of supabase-js the assistant runtime uses. */
export const USER_A = 'aaaaaaaa-0000-4000-8000-000000000001'
export const USER_B = 'bbbbbbbb-0000-4000-8000-000000000002'

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function fakeSupabase({ tables = {}, rpcs = {}, failing = [], delay = 0 }) {
  const calls = []
  const from = (table) => {
    let rows = [...(tables[table] || [])]
    let range = null
    let single = false
    const query = {
      select: () => query,
      eq: (column, value) => {
        rows = rows.filter((row) => row[column] === value)
        return query
      },
      order: () => query,
      limit: (count) => {
        rows = rows.slice(0, count)
        return query
      },
      range: (start, end) => {
        range = [start, end + 1]
        return query
      },
      single: () => {
        single = true
        return query
      },
      maybeSingle: () => query.single(),
      then: (resolve, reject) => {
        calls.push(table)
        return wait(delay)
          .then(() => {
            if (failing.includes(table)) return { data: null, error: { message: 'boom' } }
            const data = range ? rows.slice(...range) : rows
            return { data: structuredClone(single ? (data[0] ?? null) : data), error: null }
          })
          .then(resolve, reject)
      },
    }
    return query
  }
  const rpc = async (name, args) => {
    calls.push(name)
    await wait(delay)
    if (failing.includes(name)) return { data: null, error: { message: 'boom' } }
    const value = rpcs[name]
    return { data: structuredClone(typeof value === 'function' ? value(args) : (value ?? null)), error: null }
  }
  return { from, rpc, calls }
}

const pad = (n) => String(n).padStart(2, '0')

/** `count` days before today, as YYYY-MM-DD. */
export const daysAgo = (count) => {
  const now = new Date()
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - count)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** One account with every optional feature on. `label` marks its descriptions. */
export function accountFixture(uid, label, { count = 1500, amount = 10, profile = {} } = {}) {
  const categories = ['1', '2', '3']
  const tripId = `trip-${label}`
  const transactions = Array.from({ length: count }, (_, i) => ({
    id: `${label}-${i}`,
    user_id: uid,
    type: i % 40 === 0 ? 'incomes' : 'transaction',
    amount: String(i % 40 === 0 ? amount * 50 : amount + (i % 7)),
    date: daysAgo(Math.floor(i / 4)),
    description: `${label} ${i % 5 === 0 ? '#lunch' : 'kaufland'} ${i % 11}`,
    category: i % 40 === 0 ? null : categories[i % 3],
    location:
      i % 40 !== 0 && i < 12
        ? { cc: 'RO', city: 'Bucharest', trip: tripId, lat: 44.4268, lng: 26.1025 }
        : null,
    encrypted_payload: null,
    created_at: `${daysAgo(Math.floor(i / 4))}T10:00:00Z`,
  }))
  const month = daysAgo(0).slice(0, 7)
  const totals = [{ category_id: '1', month, total: amount * 9 }]
  const household = `house-${label}`

  return {
    tables: {
      transactions,
      loans: [
        {
          id: `loan-${label}`, user_id: uid, title: `${label} car`, fp: '10000', sdt: daysAgo(400), edt: daysAgo(-700),
          fr: '8', fpm: 'equal_installment', fif: '0', pdt: daysAgo(370), frpd: '5', fls: 'in_progress', encrypted_payload: null, created_at: '2025-01-01T00:00:00Z',
        },
      ],
      payments: [300, 270, 240].map((days, i) => ({
        id: `pay-${label}-${i}`, user_id: uid, loan_id: `loan-${label}`, title: 'Rata', fdt: daysAgo(days), fr: '', fpi: '450',
        fpsf: '', fnra: '', fnp: '', fpm: '', fisp: '0', encrypted_payload: null, created_at: '2025-06-01T00:00:00Z',
      })),
      households: [{ id: household, name: `${label} family`, created_by: uid }],
      household_members: [{ household_id: household, user_id: uid, role: 'owner' }],
      household_shared_categories: [{ household_id: household, category_id: '1' }],
      household_category_goals: [{ household_id: household, category_id: '1', monthly_limit: 500 }],
      household_activity: [
        { id: 'act', household_id: household, event_type: 'member_joined', actor_id: uid, payload: {}, created_at: '2026-01-01T00:00:00Z' },
      ],
    },
    rpcs: {
      integration_profile: [
        {
          currency: 'MDL', encryption_status: 'off', tag_mode: 'default', custom_tags: {},
          loans_enabled: true, goals_enabled: true, net_worth_enabled: true, trips_enabled: true,
          share_descriptions: true, share_location: true,
          home_country: 'MD',
          trips: JSON.stringify({
            v: 1,
            trips: [
              {
                id: tripId,
                name: 'Romania 2026',
                countries: ['RO'],
                start: daysAgo(5),
                end: daysAgo(0),
                budget: 500,
                updated: 1,
              },
            ],
          }),
          emergency_fund: {
            targetMonths: 6,
            contributions: [{ id: 'c1', amount: 5000, month: daysAgo(40).slice(0, 7), createdAt: '2026-01-01T00:00:00Z' }],
            updatedAt: '2026-01-01T00:00:00Z',
          },
          net_worth_assets: { v: 1, cash: 0, items: [{ id: 'n1', name: 'Flat', value: 90000, kind: 'other' }] },
          ...profile,
        },
      ],
      my_household_id: household,
      household_members_with_email: [{ user_id: uid, role: 'owner', email: `${label}@example.com`, display_name: label }],
      family_shared_category_totals: totals,
      family_shared_category_member_totals: totals.map((row) => ({ ...row, user_id: uid })),
      family_shared_category_daily_totals: ({ p_month }) => [
        { category_id: '1', day: `${p_month}-01`, user_id: uid, total: amount },
      ],
      family_shared_income_totals: totals,
      family_shared_income_member_totals: totals.map((row) => ({ ...row, user_id: uid })),
    },
  }
}
