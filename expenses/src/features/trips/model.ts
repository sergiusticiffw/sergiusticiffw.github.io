import type { TransactionOrIncomeItem } from '@shared/type/types';
import { countryName } from '@features/location/geo';

export interface Trip {
  id: string;
  name: string;
  countries: string[];
  /** YYYY-MM-DD — days you were actually travelling. Per-day cost uses these. */
  start: string;
  /** null while the trip is active. */
  end: string | null;
  /** Expense window start. Defaults to `start`. Wider than the trip to catch lodging booked early. */
  from?: string;
  /** Expense window end. Defaults to `end`. */
  to?: string;
  budget?: number;
  updated: number;
  /** Kept as a marker, so another device doesn't bring the trip back. */
  deleted?: boolean;
}

export const TRAVEL_CATEGORY = '11';
const DAY_MS = 86400000;

export const newTripId = () =>
  `t_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const localToday = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};

export const dayOf = (item: TransactionOrIncomeItem) =>
  (item.dt || '').slice(0, 10);

/** Throws on text that isn't a trip list, so it is never mistaken for "no trips" and overwritten. */
export const parseTrips = (text: string): Trip[] => {
  if (!text) return [];
  const parsed = JSON.parse(text);
  if (parsed?.v !== 1 || !Array.isArray(parsed.trips)) {
    throw new Error('Unknown trips format');
  }
  return parsed.trips;
};

export const tripsText = (trips: Trip[]) => JSON.stringify({ v: 1, trips });

/** Newest version of each trip wins. */
export const mergeTrips = (a: Trip[], b: Trip[]): Trip[] => {
  const byId = new Map<string, Trip>();
  for (const trip of [...a, ...b]) {
    const known = byId.get(trip.id);
    if (!known || trip.updated > known.updated) byId.set(trip.id, trip);
  }
  return [...byId.values()].sort((x, y) => x.id.localeCompare(y.id));
};

export const visibleTrips = (trips: Trip[]) =>
  trips
    .filter((trip) => !trip.deleted)
    .sort((a, b) => b.start.localeCompare(a.start));

export const coversDay = (trip: Trip, day: string) =>
  !trip.deleted && trip.start <= day && (!trip.end || day <= trip.end);

export const spendStart = (trip: Trip) => trip.from || trip.start;
export const spendEnd = (trip: Trip) => trip.to || trip.end || null;

/** Day falls in the expense window (lodging paid before you leave, etc.). */
export const coversSpendDay = (trip: Trip, day: string) => {
  const until = spendEnd(trip);
  return !trip.deleted && spendStart(trip) <= day && (!until || day <= until);
};

export const hasSpendRange = (trip: Trip) =>
  spendStart(trip) !== trip.start || spendEnd(trip) !== trip.end;

/** The trip going on today. A planned one with a known end counts too. */
export const activeTrip = (trips: Trip[], today = localToday()) =>
  visibleTrips(trips).find((trip) => coversDay(trip, today));

export const suggestTripName = (cc: string, start: string, lang = 'en') =>
  [cc && countryName(cc, lang), start.slice(0, 4)].filter(Boolean).join(' ');

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export const tripDays = (trip: Trip, today = localToday()): number => {
  const until = trip.end || (trip.start <= today ? today : trip.start);
  return Math.max(1, daysBetween(trip.start, until) + 1);
};

const shortDate = (day: string, withYear: boolean, locale = 'en-GB') =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });

export const periodLabel = (
  start: string,
  end: string | null,
  locale = 'en-GB',
  sincePrefix = 'Since'
) => {
  if (!end) return `${sincePrefix} ${shortDate(start, true, locale)}`;
  if (start === end) return shortDate(start, true, locale);
  return `${shortDate(start, start.slice(0, 4) !== end.slice(0, 4), locale)} – ${shortDate(end, true, locale)}`;
};

export interface TripStats {
  items: TransactionOrIncomeItem[];
  total: number;
  days: number;
  perDay: number;
  categories: { id: string; total: number }[];
  countries: string[];
  cities: string[];
}

const round = (value: number) => Math.round(value * 100) / 100;

export const tripStats = (
  raw: TransactionOrIncomeItem[],
  trip: Trip
): TripStats => {
  const items = raw.filter(
    (item) => item.type === 'transaction' && item.loc?.trip === trip.id
  );
  const byCategory = new Map<string, number>();
  const countries = new Set(trip.countries);
  const cities = new Set<string>();
  let total = 0;
  for (const item of items) {
    const sum = parseFloat(item.sum) || 0;
    total += sum;
    byCategory.set(item.cat || '', (byCategory.get(item.cat || '') || 0) + sum);
    if (item.loc?.cc) countries.add(item.loc.cc);
    if (item.loc?.city) cities.add(item.loc.city);
  }
  const days = tripDays(trip);
  return {
    items,
    total: round(total),
    days,
    perDay: round(total / days),
    categories: [...byCategory]
      .map(([id, sum]) => ({ id, total: round(sum) }))
      .sort((a, b) => b.total - a.total),
    countries: [...countries],
    cities: [...cities],
  };
};

export interface TripCandidate {
  item: TransactionOrIncomeItem;
  /** In the trip already, or likely to belong to it. */
  checked: boolean;
}

const recurringKey = (item: TransactionOrIncomeItem) => {
  const text = (item.dsc || '').trim().toLowerCase();
  return text ? `${text}|${parseFloat(item.sum) || 0}` : '';
};

/** Same description and amount in at least three different months: rent, subscriptions. */
const recurringKeys = (raw: TransactionOrIncomeItem[]) => {
  const months = new Map<string, Set<string>>();
  for (const item of raw) {
    const key = recurringKey(item);
    if (!key) continue;
    if (!months.has(key)) months.set(key, new Set());
    months.get(key)!.add(dayOf(item).slice(0, 7));
  }
  return new Set(
    [...months].filter(([, set]) => set.size >= 3).map(([key]) => key)
  );
};

/**
 * Travel expenses in the spend window (or all categories when `includeAllCategories` is true),
 * plus whatever is already on the trip so it can still be removed.
 * Expenses belonging to another existing trip are excluded.
 */
export const tripCandidates = (
  raw: TransactionOrIncomeItem[],
  trip: Trip,
  trips: Trip[],
  includeAllCategories = false
): TripCandidate[] => {
  const recurring = recurringKeys(raw);
  const known = new Set(visibleTrips(trips).map((entry) => entry.id));
  const alreadyFilled = raw.some((item) => item.loc?.trip === trip.id);
  return raw
    .filter((item) => {
      if (item.type !== 'transaction') return false;
      const current = item.loc?.trip;
      if (current === trip.id) return true;
      if (!includeAllCategories && item.cat !== TRAVEL_CATEGORY) return false;
      return (
        !(current && known.has(current)) && coversSpendDay(trip, dayOf(item))
      );
    })
    .map((item) => ({
      item,
      checked:
        item.loc?.trip === trip.id ||
        (!alreadyFilled &&
          item.cat === TRAVEL_CATEGORY &&
          !recurring.has(recurringKey(item))),
    }))
    .sort((a, b) => dayOf(a.item).localeCompare(dayOf(b.item)));
};

export interface TripPeriod {
  start: string;
  end: string;
  count: number;
}

/** Runs of close-by Travel expenses that no trip covers yet, newest first. */
export const suggestPeriods = (
  raw: TransactionOrIncomeItem[],
  trips: Trip[]
): TripPeriod[] => {
  const days = raw
    .filter(
      (item) =>
        item.type === 'transaction' &&
        item.cat === TRAVEL_CATEGORY &&
        dayOf(item)
    )
    .map(dayOf)
    .sort();
  const periods: TripPeriod[] = [];
  for (const day of days) {
    const last = periods[periods.length - 1];
    if (last && daysBetween(last.end, day) <= 3) {
      last.end = day;
      last.count += 1;
    } else {
      periods.push({ start: day, end: day, count: 1 });
    }
  }
  const existing = visibleTrips(trips);
  return periods
    .filter(
      (period) =>
        period.count >= 3 &&
        period.start !== period.end &&
        !existing.some(
          (trip) =>
            trip.start <= period.end &&
            (!trip.end || trip.end >= period.start)
        )
    )
    .reverse();
};

let logoutHandler = () => {};

export const registerTripsLogout = (handler: () => void) => {
  logoutHandler = handler;
};

export const resetTripsOnLogout = () => logoutHandler();
