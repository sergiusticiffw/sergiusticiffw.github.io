import { GeminiFunctionDeclaration } from '../client';
import { analyticsToolDeclarations } from './analyticsTools';
import { budgetToolDeclarations } from './budgetTools';
import { expenseToolDeclarations } from './expenseTools';
import { familyToolDeclarations } from './familyTools';
import { goalToolDeclarations } from './goalTools';
import { insightToolDeclarations } from './insightTools';
import { loanToolDeclarations } from './loanTools';
import {
  familyPlanningToolDeclarations,
  planningToolDeclarations,
} from './planningTools';
import { netWorthToolDeclarations } from './netWorthTools';
import { tripToolDeclarations } from './tripTools';

const placeFilterProperties = {
  trip: {
    type: 'string',
    description: 'Trip id or name from TRIPS.',
  },
  country: {
    type: 'string',
    description: 'ISO-2 country code or country name, e.g. "RO" or "Italy".',
  },
  city: {
    type: 'string',
    description: 'City name, case/diacritics-insensitive.',
  },
};

const filterProperties = {
  kind: {
    type: 'string',
    enum: ['expense', 'income', 'all'],
    description: 'Default expense.',
  },
  from: { type: 'string', description: 'Start date YYYY-MM-DD or YYYY-MM, inclusive.' },
  to: { type: 'string', description: 'End date YYYY-MM-DD or YYYY-MM, inclusive.' },
  categories: {
    type: 'array',
    items: { type: 'string' },
    description: 'Category ids or names from CATEGORIES.',
  },
  text: {
    type: 'string',
    description: 'Case/diacritics-insensitive substring of the description, e.g. "kaufland" or "#lunch".',
  },
  hashtags: {
    type: 'array',
    items: { type: 'string' },
    description: 'Exact hashtag names (with or without #). Matches rows that carry any of these tags.',
  },
  onlyRefunds: {
    type: 'boolean',
    description: 'Keep only negative-amount rows (refunds/reimbursements).',
  },
  minAmount: { type: 'number' },
  maxAmount: { type: 'number' },
};

const coreToolDeclarations: GeminiFunctionDeclaration[] = [
  {
    name: 'aggregate',
    description:
      'Exact totals grouped by a dimension, with optional filters. Prefer this over query_transactions.',
    parameters: {
      type: 'object',
      properties: {
        groupBy: {
          type: 'string',
          enum: ['month', 'year', 'category', 'description', 'hashtag', 'weekday', 'day'],
        },
        ...filterProperties,
        sort: { type: 'string', enum: ['total_desc', 'count_desc', 'key_asc', 'key_desc'] },
        limit: { type: 'integer', description: 'Max groups, default 60.' },
      },
      required: ['groupBy'],
    },
  },
  {
    name: 'query_transactions',
    description: 'Individual records matching filters. Use only when single items are needed.',
    parameters: {
      type: 'object',
      properties: {
        ...filterProperties,
        sort: { type: 'string', enum: ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'] },
        limit: { type: 'integer', description: 'Max rows, default 50.' },
        offset: { type: 'integer', description: 'Skip the first N matching rows for pagination, default 0.' },
        includeIds: {
          type: 'boolean',
          description: 'Add the row id, needed only to open a row with get_transaction_details.',
        },
      },
    },
  },
  {
    name: 'get_month_summary',
    description:
      'Totals, income by source, savings, per-category spend vs previous 3/12 month averages, same month last year comparison, biggest expenses and, for the current month, both recurring-aware and linear projections. Prefer this for month overviews that are not about budget caps. For "am I on budget" use get_budget_status instead.',
    parameters: {
      type: 'object',
      properties: { month: { type: 'string', description: 'YYYY-MM' } },
      required: ['month'],
    },
  },
  {
    name: 'compare_periods',
    description:
      'Compare two date ranges with absolute and % change, grouped by category, hashtag or merchant. Use kind=all for income, expenses and savings side by side. Supports optional category, text and hashtag filters.',
    parameters: {
      type: 'object',
      properties: {
        aFrom: { type: 'string' },
        aTo: { type: 'string' },
        bFrom: { type: 'string' },
        bTo: { type: 'string' },
        kind: { type: 'string', enum: ['expense', 'income', 'all'] },
        groupBy: {
          type: 'string',
          enum: ['category', 'hashtag', 'merchant'],
          description: 'Grouping dimension, default category.',
        },
        categories: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional category ids or names to restrict the comparison.',
        },
        text: {
          type: 'string',
          description: 'Optional case/diacritics-insensitive substring filter.',
        },
        hashtags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional exact hashtags to restrict the comparison.',
        },
      },
      required: ['aFrom', 'aTo', 'bFrom', 'bTo'],
    },
  },
  ...expenseToolDeclarations,
  ...budgetToolDeclarations,
  ...insightToolDeclarations,
  ...analyticsToolDeclarations,
  ...planningToolDeclarations,
];

const loanReadDeclarations: GeminiFunctionDeclaration[] = [
  {
    name: 'list_loans',
    description:
      'Every loan plus its rate changes, payments, fees, principal changes and method changes. Same figures as the Loans page.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'get_loan_detail',
    description:
      'One loan: totals, current rate, interest saved by extra payments, the next unpaid schedule rows, and every rate change, payment or other event.',
    parameters: {
      type: 'object',
      properties: {
        loan: {
          type: 'string',
          description: 'Loan name from LOANS. Optional when the user has a single loan.',
        },
      },
    },
  },
  {
    name: 'query_loan_payments',
    description:
      'Loan events: payments, fees, rate changes, new principal, new recurring installment and method changes. Optional loan name and date range. Planned rows are marked. Newest first.',
    parameters: {
      type: 'object',
      properties: {
        loan: { type: 'string', description: 'Loan name. Omit for all loans.' },
        from: { type: 'string', description: 'Start date YYYY-MM-DD or YYYY-MM, inclusive.' },
        to: { type: 'string', description: 'End date YYYY-MM-DD or YYYY-MM, inclusive.' },
        limit: { type: 'integer', description: 'Max rows, default 50.' },
      },
    },
  },
];

/** All declarations (including loans + goals + family). Prefer getToolDeclarations when presence is known. */
export const toolDeclarations: GeminiFunctionDeclaration[] = [
  ...coreToolDeclarations,
  ...loanReadDeclarations,
  ...loanToolDeclarations,
  ...goalToolDeclarations,
  ...netWorthToolDeclarations,
  ...tripToolDeclarations,
  ...familyToolDeclarations,
  ...familyPlanningToolDeclarations,
];

export interface ToolDeclarationOptions {
  /** Feature flag from Profile — not merely “user has loan rows”. */
  loansEnabled?: boolean;
  hasLoans: boolean;
  goalsEnabled: boolean;
  hasFamily?: boolean;
  netWorthEnabled?: boolean;
  tripsEnabled?: boolean;
  shareLocation?: boolean;
}

const withPlaceFilters = (
  list: GeminiFunctionDeclaration[]
): GeminiFunctionDeclaration[] =>
  list.map((decl) => {
    if (decl.name === 'aggregate') {
      const props = (decl.parameters.properties || {}) as Record<string, any>;
      return {
        ...decl,
        parameters: {
          ...decl.parameters,
          properties: {
            ...props,
            groupBy: {
              ...props.groupBy,
              enum: [...props.groupBy.enum, 'country', 'city', 'trip'],
            },
            ...placeFilterProperties,
          },
        },
      };
    }
    if (decl.name === 'query_transactions') {
      const props = (decl.parameters.properties || {}) as Record<string, any>;
      return {
        ...decl,
        parameters: {
          ...decl.parameters,
          properties: {
            ...props,
            ...placeFilterProperties,
          },
        },
      };
    }
    return decl;
  });

/** Skip loan/goals/net-worth/trips/family tools when disabled — fewer tokens, less model confusion. */
export const getToolDeclarations = ({
  loansEnabled = false,
  hasLoans,
  goalsEnabled,
  hasFamily = false,
  netWorthEnabled = false,
  tripsEnabled = false,
  shareLocation = false,
}: ToolDeclarationOptions): GeminiFunctionDeclaration[] => {
  const allowTrips = tripsEnabled && shareLocation;
  let list = allowTrips
    ? withPlaceFilters(coreToolDeclarations)
    : [...coreToolDeclarations];
  if (loansEnabled && hasLoans) {
    list = [...list, ...loanReadDeclarations, ...loanToolDeclarations];
  }
  if (goalsEnabled) {
    list = [...list, ...goalToolDeclarations];
  }
  if (netWorthEnabled) {
    list = [...list, ...netWorthToolDeclarations];
  }
  if (allowTrips) {
    list = [...list, ...tripToolDeclarations];
  }
  if (hasFamily) {
    list = [...list, ...familyToolDeclarations, ...familyPlanningToolDeclarations];
  }
  return list;
};
