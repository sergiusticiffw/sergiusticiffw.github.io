/**
 * AI tools for Trips & Places (read-only, privacy-preserving).
 * Only country codes/names, city names and trip metadata are ever exposed —
 * raw GPS coordinates (lat/lng/acc) are never sent to the model.
 */
import type { GeminiFunctionDeclaration } from '../client';
import {
  AiItem,
  categoryLabel,
  normalizeText,
  round,
  sumAmounts,
  visibleDescription,
} from '../data';
import { countryName } from '@features/location/geo';
import { Trip, tripDays, visibleTrips } from '@features/trips/model';
import { WORLD_SIZE, continentOf } from '@features/trips/world';

export interface TripToolContext {
  items: AiItem[];
  shareDescriptions: boolean;
  tripsEnabled?: boolean;
  trips?: Trip[];
  homeCountry?: string;
}

type Args = Record<string, any>;
type ToolResult = Record<string, unknown>;

const tripExpenses = (items: AiItem[], tripId: string): AiItem[] =>
  items.filter((i) => i.kind === 'expense' && i.tripId === tripId);

const countryDisplay = (cc: string): string => {
  const code = cc.trim().toUpperCase();
  if (!code) return '';
  const name = countryName(code, 'en');
  return name && name !== code ? `${code}=${name}` : code;
};

/** Resolve a country filter (ISO-2 or country name) against an item's `country` code. */
export const matchesCountryFilter = (
  itemCc: string | undefined,
  query: string
): boolean => {
  if (!itemCc) return false;
  const q = normalizeText(query);
  if (!q) return true;
  const code = itemCc.toUpperCase();
  if (normalizeText(code) === q) return true;
  const en = normalizeText(countryName(code, 'en'));
  const ro = normalizeText(countryName(code, 'ro'));
  return en === q || ro === q || en.includes(q) || ro.includes(q);
};

/** Resolve a trip filter (id or name substring) to matching trip ids. */
export const resolveTripIds = (trips: Trip[], query: string): Set<string> => {
  const q = normalizeText(query);
  const out = new Set<string>();
  if (!q) return out;
  for (const trip of visibleTrips(trips)) {
    if (normalizeText(trip.id) === q || normalizeText(trip.name) === q) {
      out.add(trip.id);
    }
  }
  if (out.size > 0) return out;
  for (const trip of visibleTrips(trips)) {
    if (normalizeText(trip.name).includes(q)) {
      out.add(trip.id);
    }
  }
  return out;
};

/** Compact TRIPS section for DATA SUMMARY when trips + shareLocation are enabled. */
export const formatTripsSummary = (
  trips: Trip[],
  items: AiItem[],
  homeCountry?: string
): string => {
  const list = visibleTrips(trips);
  const countries = new Set<string>();
  const cities = new Set<string>();
  const home = (homeCountry || '').trim().toUpperCase();

  for (const trip of list) {
    for (const cc of trip.countries) {
      if (cc && cc !== home) countries.add(cc);
    }
  }
  for (const item of items) {
    if (item.country && item.country !== home) countries.add(item.country);
    if (item.city && item.country && item.country !== home) {
      cities.add(`${item.country}:${item.city}`);
    }
  }

  const lines: string[] = ['TRIPS & PLACES (countries/cities only, no GPS):'];
  if (home) lines.push(`home_country: ${countryDisplay(home)}`);
  lines.push(
    `trips: ${list.length}, countries_visited: ${countries.size}, cities_visited: ${cities.size}`
  );
  if (list.length > 0) {
    lines.push('id|name|dates|countries|expenses|total|budget');
    for (const trip of list.slice(0, 20)) {
      const rows = tripExpenses(items, trip.id);
      const total = sumAmounts(rows);
      const dates = `${trip.start}..${trip.end ?? 'ongoing'}`;
      const ccList = trip.countries.map(countryDisplay).join(',');
      lines.push(
        `${trip.id}|${trip.name}|${dates}|${ccList}|${rows.length}|${total}|${trip.budget ?? ''}`
      );
    }
  }
  return lines.join('\n');
};

export const tripToolDeclarations: GeminiFunctionDeclaration[] = [
  {
    name: 'list_trips',
    description:
      'Lists trips with dates, duration in days, countries, expense count, total spent, daily average and budget. Optional year or country filter. Never includes raw GPS coordinates.',
    parameters: {
      type: 'object',
      properties: {
        year: {
          type: 'string',
          description: 'Optional 4-digit year, e.g. "2026".',
        },
        country: {
          type: 'string',
          description: 'Optional ISO-2 code or country name, e.g. "RO" or "Italy".',
        },
      },
    },
  },
  {
    name: 'get_trip_summary',
    description:
      'Detailed breakdown of one trip by name or id: dates, spend window, total, per-day average, budget status, category split, cities visited and biggest expenses.',
    parameters: {
      type: 'object',
      properties: {
        trip: {
          type: 'string',
          description: 'Trip name or id from TRIPS. Optional if there is only one trip.',
        },
      },
    },
  },
  {
    name: 'get_travel_places',
    description:
      'Overview of all visited countries and cities (no GPS coordinates): home country, countries visited, % of the world, continents, home vs abroad spending, and spend totals per country and per city. Optional year filter.',
    parameters: {
      type: 'object',
      properties: {
        year: {
          type: 'string',
          description: 'Optional 4-digit year, e.g. "2026".',
        },
        includeHome: {
          type: 'boolean',
          description: 'Include home country in country/city tables. Defaults to true.',
        },
      },
    },
  },
];

const listTrips = (ctx: TripToolContext, args: Args): ToolResult => {
  if (!ctx.tripsEnabled) {
    return {
      error: 'Trips & Maps is disabled. The user can enable it in Profile -> Features.',
    };
  }
  let list = visibleTrips(ctx.trips || []);
  const year = args.year ? String(args.year).slice(0, 4) : '';
  const country = args.country ? String(args.country).trim() : '';

  if (year) {
    list = list.filter(
      (trip) =>
        trip.start.startsWith(year) || (trip.end ? trip.end.startsWith(year) : false)
    );
  }
  if (country) {
    list = list.filter((trip) =>
      trip.countries.some((cc) => matchesCountryFilter(cc, country))
    );
  }

  const rows = list.map((trip) => {
    const items = tripExpenses(ctx.items, trip.id);
    const total = sumAmounts(items);
    const days = tripDays(trip);
    const perDay = days > 0 ? round(total / days) : total;
    return [
      trip.id,
      trip.name,
      trip.start,
      trip.end ?? 'ongoing',
      days,
      trip.countries.map(countryDisplay).join(','),
      items.length,
      total,
      perDay,
      trip.budget ?? '',
    ].join('|');
  });

  const totalSpent = round(
    list.reduce((sum, trip) => sum + sumAmounts(tripExpenses(ctx.items, trip.id)), 0)
  );

  return {
    count: list.length,
    totalSpent,
    ...(ctx.homeCountry ? { homeCountry: countryDisplay(ctx.homeCountry) } : {}),
    columns: 'id|name|start|end|days|countries|expenses|total|perDay|budget',
    rows: rows.join('\n'),
  };
};

const getTripSummary = (ctx: TripToolContext, args: Args): ToolResult => {
  if (!ctx.tripsEnabled) {
    return {
      error: 'Trips & Maps is disabled. The user can enable it in Profile -> Features.',
    };
  }
  const list = visibleTrips(ctx.trips || []);
  if (list.length === 0) return { trips: 0 };

  const query = String(args.trip || '').trim();
  let matched: Trip[];
  if (!query) {
    if (list.length === 1) {
      matched = [list[0]];
    } else {
      return {
        error: 'Specify which trip you mean.',
        matches: list.map((t) => t.name),
      };
    }
  } else {
    const ids = resolveTripIds(list, query);
    matched = list.filter((t) => ids.has(t.id));
    if (matched.length === 0) {
      return {
        error: `No trip matched "${query}".`,
        available: list.map((t) => t.name),
      };
    }
    if (matched.length > 1) {
      return {
        error: `Multiple trips matched "${query}".`,
        matches: matched.map((t) => t.name),
      };
    }
  }

  const trip = matched[0];
  const rows = tripExpenses(ctx.items, trip.id);
  const total = sumAmounts(rows);
  const days = tripDays(trip);
  const perDay = days > 0 ? round(total / days) : total;

  const byCat = new Map<string, { total: number; count: number }>();
  const byCity = new Map<string, { total: number; count: number }>();
  for (const row of rows) {
    const catKey = `${row.cat}=${categoryLabel(row.cat)}`;
    const c = byCat.get(catKey) || { total: 0, count: 0 };
    c.total += row.amount;
    c.count += 1;
    byCat.set(catKey, c);

    if (row.city) {
      const cityKey = row.country ? `${row.city} (${row.country})` : row.city;
      const g = byCity.get(cityKey) || { total: 0, count: 0 };
      g.total += row.amount;
      g.count += 1;
      byCity.set(cityKey, g);
    }
  }

  const biggest = [...rows]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8)
    .map((r) =>
      [
        r.date,
        round(r.amount),
        categoryLabel(r.cat),
        r.city || (r.country ? countryName(r.country, 'en') : ''),
        visibleDescription(r.desc, ctx.shareDescriptions),
      ].join('|')
    )
    .join('\n');

  return {
    id: trip.id,
    name: trip.name,
    start: trip.start,
    end: trip.end ?? 'ongoing',
    ...(trip.from ? { spendFrom: trip.from } : {}),
    ...(trip.to ? { spendTo: trip.to } : {}),
    days,
    countries: trip.countries.map(countryDisplay),
    expenseCount: rows.length,
    total,
    perDay,
    ...(trip.budget != null
      ? {
          budget: trip.budget,
          budgetRemaining: round(trip.budget - total),
          budgetUsedPercent:
            trip.budget > 0 ? round((total / trip.budget) * 100, 1) : 0,
        }
      : {}),
    categoriesColumns: 'category|total|count',
    categories: [...byCat.entries()]
      .sort((a, b) => b[1].total - a[1].total)
      .map(([k, v]) => `${k}|${round(v.total)}|${v.count}`)
      .join('\n'),
    ...(byCity.size > 0
      ? {
          citiesColumns: 'city|total|count',
          cities: [...byCity.entries()]
            .sort((a, b) => b[1].total - a[1].total)
            .map(([k, v]) => `${k}|${round(v.total)}|${v.count}`)
            .join('\n'),
        }
      : {}),
    biggestExpensesColumns: 'date|amount|category|place|description',
    biggestExpenses: biggest,
  };
};

const getTravelPlaces = (ctx: TripToolContext, args: Args): ToolResult => {
  if (!ctx.tripsEnabled) {
    return {
      error: 'Trips & Maps is disabled. The user can enable it in Profile -> Features.',
    };
  }
  const year = args.year ? String(args.year).slice(0, 4) : '';
  const includeHome = args.includeHome !== false;
  const home = (ctx.homeCountry || '').trim().toUpperCase();

  let trips = visibleTrips(ctx.trips || []);
  if (year) {
    trips = trips.filter(
      (trip) =>
        trip.start.startsWith(year) || (trip.end ? trip.end.startsWith(year) : false)
    );
  }
  const expenses = ctx.items.filter(
    (item) => item.kind === 'expense' && (!year || item.date.startsWith(year))
  );

  const byCountry = new Map<
    string,
    { trips: Set<string>; count: number; total: number; cities: Set<string> }
  >();
  const ensureCountry = (cc: string) => {
    const code = cc.trim().toUpperCase();
    let entry = byCountry.get(code);
    if (!entry) {
      entry = { trips: new Set(), count: 0, total: 0, cities: new Set() };
      byCountry.set(code, entry);
    }
    return entry;
  };

  for (const trip of trips) {
    for (const cc of trip.countries) {
      if (cc) ensureCountry(cc).trips.add(trip.id);
    }
  }

  const byCity = new Map<
    string,
    { city: string; cc: string; count: number; total: number }
  >();
  let homeTotal = 0;
  let homeCount = 0;
  let abroadTotal = 0;
  let abroadCount = 0;
  let untaggedTotal = 0;
  let untaggedCount = 0;

  for (const item of expenses) {
    const cc = (item.country || '').trim().toUpperCase();
    if (!cc) {
      untaggedTotal += item.amount;
      untaggedCount += 1;
      continue;
    }
    if (home && cc === home) {
      homeTotal += item.amount;
      homeCount += 1;
    } else {
      abroadTotal += item.amount;
      abroadCount += 1;
    }
    const c = ensureCountry(cc);
    c.count += 1;
    c.total += item.amount;
    if (item.tripId) c.trips.add(item.tripId);
    if (item.city) {
      c.cities.add(item.city);
      const key = `${cc}:${normalizeText(item.city)}`;
      const existing = byCity.get(key) || {
        city: item.city,
        cc,
        count: 0,
        total: 0,
      };
      existing.count += 1;
      existing.total += item.amount;
      byCity.set(key, existing);
    }
  }

  const abroadCountries = [...byCountry.keys()].filter((cc) => cc && cc !== home);
  const continents = [
    ...new Set(abroadCountries.map((cc) => continentOf(cc)).filter(Boolean)),
  ].sort();

  const countryRows = [...byCountry.entries()]
    .filter(([cc]) => includeHome || cc !== home)
    .sort((a, b) => b[1].total - a[1].total || b[1].trips.size - a[1].trips.size)
    .map(([cc, entry]) =>
      [
        cc,
        countryName(cc, 'en'),
        cc === home ? 'yes' : 'no',
        entry.trips.size,
        entry.count,
        round(entry.total),
        [...entry.cities].sort().slice(0, 8).join(', '),
      ].join('|')
    );

  const cityRows = [...byCity.values()]
    .filter((entry) => includeHome || entry.cc !== home)
    .sort((a, b) => b.total - a.total || b.count - a.count)
    .slice(0, 40)
    .map((entry) =>
      [entry.city, countryDisplay(entry.cc), entry.count, round(entry.total)].join(
        '|'
      )
    );

  const abroadCitiesCount = [...byCity.values()].filter(
    (entry) => entry.cc !== home
  ).length;

  return {
    ...(year ? { year } : {}),
    ...(home ? { homeCountry: countryDisplay(home) } : {}),
    tripsCount: trips.length,
    countriesVisitedAbroad: abroadCountries.length,
    percentOfWorld: round((abroadCountries.length / WORLD_SIZE) * 100, 1),
    continentsVisited: continents,
    citiesVisitedAbroad: abroadCitiesCount,
    homeVsAbroad: {
      homeTotal: round(homeTotal),
      homeCount,
      abroadTotal: round(abroadTotal),
      abroadCount,
      untaggedTotal: round(untaggedTotal),
      untaggedCount,
    },
    countriesColumns: 'code|name|isHome|trips|expenses|total|cities',
    countries: countryRows.join('\n'),
    ...(cityRows.length > 0
      ? {
          citiesColumns: 'city|country|expenses|total',
          cities: cityRows.join('\n'),
        }
      : {}),
  };
};

export const tripToolExecutors = {
  list_trips: listTrips,
  get_trip_summary: getTripSummary,
  get_travel_places: getTravelPlaces,
};

export const TRIP_TOOL_LABELS: Record<string, string> = {
  list_trips: 'Reviewing trips',
  get_trip_summary: 'Summarizing the trip',
  get_travel_places: 'Checking visited places',
};
