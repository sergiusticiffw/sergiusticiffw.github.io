/**
 * Server entry for the assistant tools, used by the external integrations in
 * `nextjs/`. It loads one user's data and hands it to the same declarations and
 * executors as the in-app chat; the context mirrors `ai/hooks/useAiChat.ts`.
 *
 * Built by `yarn build:integration`. Not part of the browser app.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GeminiFunctionDeclaration } from '../ai/types';
import { buildDataSummary } from '../ai/context/summary';
import { getAiItems, localToday } from '../ai/data';
import { buildLoanContext } from '../ai/loans';
import { getToolDeclarations } from '../ai/tools/definitions';
import { executeTool } from '../ai/tools/executors';
import {
  formatFamilySummary,
  loadFamilyAiContext,
} from '../ai/tools/familyTools';
import { formatGoalsSummary } from '../ai/tools/goalTools';
import { formatNetWorthSummary } from '../ai/tools/netWorthTools';
import { formatTripsSummary } from '../ai/tools/tripTools';
import {
  loanFromRow,
  paymentFromRow,
  transactionFromRow,
} from '../data/providers/supabase/mappers';
import { normalizeEmergencyFund } from '../features/goals/model';
import { computeLoanLiabilities } from '../features/netWorth/loanLiabilities';
import {
  buildNetWorth,
  sanitizeNetWorthAssets,
} from '../features/netWorth/model';
import { parseTrips, type Trip } from '../features/trips/model';
import { processLoans } from '../shared/utils/loanSort';
import type { ApiLoan, LoanPaymentsEntry } from '../shared/type/types';
import { sanitizeMap } from '../tags/catalog';
import { loadFamilyData } from './server/data';
import { fetchAllRows } from './server/fetchAllRows';
import { runInScope, type RequestScope } from './server/requestScope';

declare const process: { env: Record<string, string | undefined> };

/** The app runs in the user's browser timezone; "today" must match it here. */
export const RUNTIME_TIME_ZONE = 'Europe/Chisinau';
process.env['TZ'] = RUNTIME_TIME_ZONE;

export type RuntimeErrorCode =
  | 'encrypted_account'
  | 'data_unavailable'
  | 'unknown_tool';

export class RuntimeError extends Error {
  constructor(
    public code: RuntimeErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'RuntimeError';
  }
}

export const CONTEXT_TOOL = 'get_financial_context';

/** Only useful with the in-app form, which an external assistant cannot open. */
const EXCLUDED_TOOLS = new Set(['prepare_transaction']);

/** Work without a household, but use its data when there is one. */
const FAMILY_AWARE_TOOLS = new Set([
  CONTEXT_TOOL,
  'get_category_details',
  'get_cashflow_forecast',
  'get_category_budget_recommendations',
  'get_family_financial_timeline',
  'plan_savings_goal',
]);

const contextDeclaration: GeminiFunctionDeclaration = {
  name: CONTEXT_TOOL,
  description:
    'Call this first in a conversation. Returns the DATA SUMMARY the other tools refer to: TODAY, CURRENCY, CATEGORIES (ids and names), yearly and monthly totals and, when enabled, LOANS, EMERGENCY FUND, NET WORTH and FAMILY BUDGET. Summary amounts are rounded; use the other tools for exact figures.',
  parameters: { type: 'object', properties: {} },
};

interface IntegrationProfile {
  currency: string | null;
  encryption_status: string | null;
  tag_mode: string | null;
  custom_tags: unknown;
  loans_enabled: boolean | null;
  goals_enabled: boolean | null;
  net_worth_enabled: boolean | null;
  trips_enabled?: boolean | null;
  share_descriptions: boolean | null;
  share_location?: boolean | null;
  emergency_fund: unknown;
  net_worth_assets: unknown;
  trips?: string | null;
  home_country?: string | null;
}

const safeParseTrips = (raw: string | null | undefined): Trip[] => {
  if (!raw) return [];
  try {
    return parseTrips(raw);
  } catch {
    return [];
  }
};

const unavailable = (what: string) =>
  new RuntimeError('data_unavailable', `Could not load ${what}. Try again.`);

const encrypted = () =>
  new RuntimeError(
    'encrypted_account',
    'This account uses end-to-end encryption, so its data cannot be read by external assistants. Use the assistant inside the Expenses app.'
  );

const loadProfile = async (
  supabase: SupabaseClient
): Promise<IntegrationProfile> => {
  const { data, error } = await supabase.rpc('integration_profile');
  const row = (Array.isArray(data) ? data[0] : data) as
    | IntegrationProfile
    | null
    | undefined;
  if (error || !row) throw unavailable('the profile');
  if (row.encryption_status && row.encryption_status !== 'off') {
    throw encrypted();
  }
  return row;
};

/** Every row of one table. Fails instead of returning partial data. */
const loadRows = async (
  { supabase, uid }: RequestScope,
  table: 'transactions' | 'loans' | 'payments',
  orderBy: string[]
): Promise<any[]> => {
  const { data, error } = await fetchAllRows<any>((from, to) => {
    let query = supabase.from(table).select('*').eq('user_id', uid);
    for (const column of orderBy) {
      query = query.order(column, { ascending: false });
    }
    // Unique last key, so pages never overlap.
    return query.order('id').range(from, to);
  });
  if (error) throw unavailable(table);
  if (data.some((row) => row.encrypted_payload)) throw encrypted();
  return data;
};

const loadLoans = async (scope: RequestScope) => {
  const [loanRows, paymentRows] = await Promise.all([
    loadRows(scope, 'loans', ['created_at']),
    loadRows(scope, 'payments', ['fdt']),
  ]);
  const loans = loanRows.length
    ? (processLoans(loanRows.map(loanFromRow)) as ApiLoan[])
    : null;
  const payments = (loans || []).map((loan) => ({
    loanId: loan.id,
    data: paymentRows
      .filter((row) => String(row.loan_id) === loan.id)
      .map(paymentFromRow),
  })) as unknown as LoanPaymentsEntry[];
  return { loans, payments };
};

/** Family context, or null without a household. Must run inside the scope. */
const loadFamily = async (
  scope: RequestScope,
  items: Parameters<typeof loadFamilyAiContext>[0]
) => {
  try {
    scope.family = await loadFamilyData(scope.supabase, scope.uid);
  } catch {
    throw unavailable('the family budget');
  }
  return scope.family ? loadFamilyAiContext(items) : null;
};

export interface AssistantRuntime {
  listTools(): Promise<GeminiFunctionDeclaration[]>;
  /** Declaration by name, or null when the tool is off for this account. */
  findTool(name: string): GeminiFunctionDeclaration | null;
  callTool(
    name: string,
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
}

/**
 * `supabase` must carry the user's own access token: RLS is what limits the
 * rows. `uid` must come from the verified token, never from the caller's input.
 */
export const createAssistantRuntime = async (input: {
  supabase: SupabaseClient;
  uid: string;
}): Promise<AssistantRuntime> => {
  const profile = await loadProfile(input.supabase);
  const scope: RequestScope = {
    uid: input.uid,
    supabase: input.supabase,
    tagCatalog: {
      mode: profile.tag_mode === 'custom' ? 'custom' : 'default',
      custom: sanitizeMap(profile.custom_tags),
    },
  };
  const loansEnabled = profile.loans_enabled === true;
  const goalsEnabled = profile.goals_enabled === true;
  const netWorthEnabled = profile.net_worth_enabled === true;
  const tripsEnabled = profile.trips_enabled === true;
  // Same default as the app: shared unless switched off.
  const shareDescriptions = profile.share_descriptions !== false;
  // Opt-in privacy setting: places & trips are only shared when explicitly enabled.
  const shareLocation = tripsEnabled && profile.share_location === true;
  const trips = shareLocation ? safeParseTrips(profile.trips) : [];
  const homeCountry =
    shareLocation && typeof profile.home_country === 'string'
      ? profile.home_country.trim().toUpperCase()
      : '';

  const declarationsFor = (hasLoans: boolean, hasFamily: boolean) => [
    contextDeclaration,
    ...getToolDeclarations({
      loansEnabled,
      hasLoans,
      goalsEnabled,
      netWorthEnabled,
      hasFamily,
      tripsEnabled,
      shareLocation,
    }).filter((tool) => !EXCLUDED_TOOLS.has(tool.name)),
  ];
  const withoutFamily = new Set(
    declarationsFor(true, false).map((tool) => tool.name)
  );

  const buildContext = async (needsFamily: boolean) => {
    const [transactionRows, loanData] = await Promise.all([
      loadRows(scope, 'transactions', ['date', 'created_at']),
      loansEnabled
        ? loadLoans(scope)
        : Promise.resolve({ loans: null, payments: [] }),
    ]);
    const items = getAiItems(transactionRows.map(transactionFromRow) as any);
    const loanContext = buildLoanContext(
      loanData.loans,
      loanData.payments,
      shareDescriptions
    );
    const emergencyFund = normalizeEmergencyFund(
      (profile.emergency_fund ?? {}) as any
    );
    const loansLoaded = loansEnabled && loanData.loans !== null;
    const netWorth = netWorthEnabled
      ? buildNetWorth({
          emergencyFund: goalsEnabled ? emergencyFund.balance : 0,
          cash: 0,
          customAssets: sanitizeNetWorthAssets(profile.net_worth_assets).items,
          loans: loansEnabled
            ? computeLoanLiabilities(loanData.loans, loanData.payments)
            : [],
        })
      : null;
    const family = needsFamily ? await loadFamily(scope, items) : null;

    const summary = () =>
      [
        buildDataSummary(items, profile.currency || 'MDL', shareDescriptions),
        loansEnabled ? loanContext.summary : '',
        goalsEnabled ? formatGoalsSummary(emergencyFund, items) : '',
        netWorth
          ? formatNetWorthSummary(netWorth, { goalsEnabled, loansLoaded })
          : '',
        shareLocation
          ? formatTripsSummary(trips, items, homeCountry || undefined)
          : '',
        family ? formatFamilySummary(family) : '',
      ]
        .filter(Boolean)
        .join('\n\n');

    return {
      summary,
      toolContext: {
        items,
        shareDescriptions,
        loans: loanContext.snapshots,
        loanPayments: loanContext.payments,
        loanSources: loanContext.sources,
        goalsEnabled,
        emergencyFund: goalsEnabled ? emergencyFund : null,
        family,
        netWorthEnabled,
        netWorth,
        loansLoaded,
        tripsEnabled,
        shareLocation,
        trips,
        homeCountry,
      },
    };
  };

  const findTool = (name: string) =>
    declarationsFor(true, true).find((tool) => tool.name === name) ?? null;

  return {
    listTools: () =>
      runInScope(scope, async () => {
        const [loanData, family] = await Promise.all([
          loansEnabled ? loadLoans(scope) : null,
          loadFamily(scope, []),
        ]);
        return declarationsFor(!!loanData?.loans?.length, !!family);
      }),

    findTool,

    callTool: (name, args) =>
      runInScope(scope, async () => {
        if (!findTool(name)) {
          throw new RuntimeError(
            'unknown_tool',
            `Tool ${name} does not exist or is turned off for this account.`
          );
        }
        const isContext = name === CONTEXT_TOOL;
        const { summary, toolContext } = await buildContext(
          FAMILY_AWARE_TOOLS.has(name) || !withoutFamily.has(name)
        );
        if (isContext) {
          return {
            today: localToday(),
            currency: profile.currency || 'MDL',
            summary: summary(),
          };
        }
        return executeTool(name, args, toolContext);
      }),
  };
};
