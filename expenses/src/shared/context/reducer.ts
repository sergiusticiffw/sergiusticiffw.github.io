import { categories, monthNames } from '@shared/utils/constants';
import {
  getStoredCurrentUser,
  getStoredToken,
} from '@shared/utils/authStorage';
import { matchesTextFilter } from '@shared/utils/filterMatch';
import { sameLocation } from '../../features/location/model';
import {
  AuthState,
  ActionType,
  TransactionOrIncomeItem,
  Accumulator,
  DataItems,
  LoanState,
  LoanAction,
} from '@shared/type/types';

const user = getStoredCurrentUser();
const token = getStoredToken();
const theme = localStorage.getItem('theme')
  ? JSON.parse(localStorage.getItem('theme')!)
  : '';

export const initialState = {
  userDetails: user || '',
  token: token || '',
  loading: false,
  errorMessage: null,
  userIsLoggedIn: !!user,
  currency:
    (user?.current_user as { currency?: string } | undefined)?.currency ||
    'MDL',
  theme: theme || 'blue-pink-gradient',
};

export const initialData = {
  groupedData: null,
  totals: null,
  filtered: null,
  raw: [],
  incomeData: null,
  incomeTotals: null,
  categoryTotals: [],
  loading: true,
  totalSpent: 0,
  changedItems: {},
  category: '',
  textFilter: '',
  selectedTag: '',
  tripFilter: '',
  dateRange: null as { start: string; end: string } | null,
  dataRevision: 0,
};

export const initialLoanData = {
  loans: null,
  loading: true,
  payments: [],
};

export const AuthReducer = (initialState: AuthState, action: ActionType) => {
  switch (action.type) {
    case 'REQUEST_LOGIN':
      return {
        ...initialState,
        loading: true,
      };
    case 'LOGIN_SUCCESS':
      return {
        ...initialState,
        userDetails: action.payload,
        token:
          action.payload.access_token ||
          action.payload.jwt_token ||
          '',
        loading: false,
        userIsLoggedIn: true,
        currency: action.payload.current_user.currency || 'MDL',
      };
    case 'UPDATE_USER':
      return {
        ...initialState,
        ...action.payload,
      };
    case 'LOGOUT':
      return {
        ...initialState,
        userDetails: '',
        token: '',
        loading: false,
        errorMessage: null,
        userIsLoggedIn: false,
      };

    case 'LOGIN_ERROR':
      return {
        ...initialState,
        loading: false,
        errorMessage: action.error,
      };

    default:
      throw new Error(`Unhandled action type: ${action.type}`);
  }
};

// Normalize item date to YYYY-MM-DD for comparison
const toDateOnly = (dt: string): string => {
  const d = new Date(dt);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// Helper function to apply filters to raw data
const applyFilters = (
  raw: TransactionOrIncomeItem[],
  category: string,
  textFilter: string,
  selectedTag: string,
  dateRange: { start: string; end: string } | null,
  tripFilter = ''
) => {
  const hasDateRange = dateRange?.start && dateRange?.end;
  if (
    !(
      category !== '' ||
      textFilter !== '' ||
      selectedTag !== '' ||
      tripFilter !== '' ||
      hasDateRange
    ) ||
    !raw
  ) {
    return null;
  }

  let filtered =
    raw?.filter(
      (item: TransactionOrIncomeItem) => item.type === 'transaction'
    ) || [];

  if (category) {
    filtered = filtered.filter((item) => item.cat === category);
  }

  if (tripFilter) {
    filtered = filtered.filter((item) => item.loc?.trip === tripFilter);
  }

  if (textFilter) {
    filtered = filtered.filter((item: TransactionOrIncomeItem) =>
      matchesTextFilter(item, textFilter)
    );
  }

  if (selectedTag) {
    // Use exact tag match with word boundaries to avoid partial matches
    const hasTag = (item: TransactionOrIncomeItem, tag: string): boolean => {
      if (!item.dsc || !tag) return false;
      const tagPattern = new RegExp(
        `#${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
        'i'
      );
      return tagPattern.test(item.dsc);
    };
    filtered = filtered.filter((item: TransactionOrIncomeItem) => {
      return hasTag(item, selectedTag);
    });
  }

  if (hasDateRange) {
    const start = dateRange!.start;
    const end = dateRange!.end;
    filtered = filtered.filter((item: TransactionOrIncomeItem) => {
      if (!item.dt) return false;
      const itemDate = toDateOnly(item.dt);
      return itemDate >= start && itemDate <= end;
    });
  }

  const newState = filtered.reduce(
    (accumulator: Accumulator, item: TransactionOrIncomeItem) => {
      const date = new Date((item as TransactionOrIncomeItem).dt);
      const year = date.getFullYear();
      const month = `${monthNames[date.getMonth()]} ${year}`;
      accumulator.groupedData[month] = accumulator.groupedData[month] || [];
      accumulator.groupedData[month].push(item as TransactionOrIncomeItem);

      accumulator.totals[month] =
        (accumulator.totals[month] || 0) +
        parseFloat((item as TransactionOrIncomeItem).sum);
      accumulator.totalSpent =
        accumulator.totalSpent +
        parseFloat((item as TransactionOrIncomeItem).sum);

      accumulator.totalsPerYearAndMonth[year] =
        accumulator.totalsPerYearAndMonth[year] || {};
      accumulator.totalsPerYearAndMonth[year][month] =
        (accumulator.totalsPerYearAndMonth[year][month] || 0) +
        parseFloat(item.sum);

      accumulator.totalPerYear[year] =
        ((accumulator.totalPerYear[year] as number) || 0) +
        parseFloat((item as TransactionOrIncomeItem).sum);

      const cat = (item as TransactionOrIncomeItem).cat;
      if (cat !== undefined) {
        if (!accumulator.categoryTotals[cat]) {
          accumulator.categoryTotals[cat] = {
            name: '',
            y: 0,
          };
        }
        accumulator.categoryTotals[cat].name = categories[cat]?.label || '';
        accumulator.categoryTotals[cat].y +=
          parseFloat((item as TransactionOrIncomeItem).sum) || 0;
      }

      return accumulator;
    },
    {
      groupedData: {},
      totals: {},
      totalsPerYearAndMonth: {},
      totalPerYear: {},
      totalSpent: 0,
      categoryTotals: {},
    }
  );

  return {
    filtered: newState,
    filtered_raw: filtered,
  };
};

export const DataReducer = (
  initialState: DataItems,
  action: ActionType
): DataItems => {
  switch (action.type) {
    case 'SET_DATA':
      const changedItems = compareData(initialState.raw, action.raw);
      const newState = {
        ...initialState,
        ...action,
        dataRevision: Array.isArray(action.raw)
          ? (initialState.dataRevision || 0) + 1
          : initialState.dataRevision || 0,
        changedItems: {
          ...initialState.changedItems,
          ...changedItems,
        },
      };

      // Reapply filters if they were active
      if (
        initialState.category ||
        initialState.textFilter ||
        initialState.selectedTag ||
        initialState.tripFilter ||
        (initialState.dateRange?.start && initialState.dateRange?.end)
      ) {
        const filterResult = applyFilters(
          action.raw || newState.raw || [],
          initialState.category || '',
          initialState.textFilter || '',
          initialState.selectedTag || '',
          initialState.dateRange ?? null,
          initialState.tripFilter || ''
        );

        if (filterResult) {
          return {
            ...newState,
            ...filterResult,
            category: initialState.category,
            textFilter: initialState.textFilter,
            selectedTag: initialState.selectedTag,
            tripFilter: initialState.tripFilter || '',
            dateRange: initialState.dateRange ?? null,
          };
        }
      }

      return newState;

    case 'CLEAR_CHANGED_ITEM':
      const newChangedItems = { ...initialState.changedItems };
      delete newChangedItems[action.id];
      return {
        ...initialState,
        changedItems: newChangedItems,
      };

    case 'FILTER_DATA':
      const filterResult = applyFilters(
        initialState.raw || [],
        action.category || '',
        action.textFilter || '',
        action.selectedTag || '',
        action.dateRange ?? null,
        (action as { tripFilter?: string }).tripFilter || ''
      );

      if (filterResult) {
        return {
          ...initialState,
          ...filterResult,
          category: action.category,
          textFilter: action.textFilter,
          selectedTag: action.selectedTag,
          tripFilter: (action as { tripFilter?: string }).tripFilter || '',
          dateRange: action.dateRange ?? null,
        };
      }

      return {
        ...initialState,
        filtered: null,
        category: '',
        textFilter: '',
        selectedTag: '',
        tripFilter: '',
        dateRange: null,
        filtered_raw: null,
      };

    case 'REMOVE_DATA':
      return initialData;

    default:
      throw new Error(`Unhandled action type: ${action.type}`);
  }
};

// Optimized data comparison - avoids JSON.stringify for better performance
const compareData = (oldData, newData) => {
  const changedItems = {};
  // Handle null/undefined cases
  if (!oldData || !Array.isArray(oldData) || oldData.length === 0) {
    return changedItems;
  }
  if (!newData || !Array.isArray(newData)) {
    return changedItems;
  }
  const oldMap = new Map(oldData.map((item) => [item.id, item]));
  const newMap = new Map(newData.map((item) => [item.id, item]));

  newData.forEach((item) => {
    const oldItem = oldMap.get(item.id);
    if (!oldItem) {
      changedItems[item.id] = { type: 'new', data: item };
    } else {
      // Compare fields directly instead of JSON.stringify for better performance
      const hasChanged =
        item.dt !== oldItem.dt ||
        item.sum !== oldItem.sum ||
        item.type !== oldItem.type ||
        item.cat !== oldItem.cat ||
        item.dsc !== oldItem.dsc ||
        item.cr !== oldItem.cr ||
        !sameLocation(item.loc, oldItem.loc);

      if (hasChanged) {
        changedItems[item.id] = { type: 'updated', data: item };
      }
    }
  });

  oldData.forEach((item) => {
    if (!newMap.has(item.id)) {
      changedItems[item.id] = { type: 'removed', data: item };
    }
  });

  return changedItems;
};

export const LoanReducer = (
  initialState: LoanState,
  action: LoanAction
): LoanState => {
  switch (action.type) {
    case 'SET_DATA':
      return {
        ...initialState,
        loans: action.loans ?? initialState.loans,
        payments: action.payments ?? initialState.payments,
        loading: action.loading ?? initialState.loading,
      };
    default:
      return initialState;
  }
};
