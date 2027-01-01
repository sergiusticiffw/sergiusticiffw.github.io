import type { TransactionOrIncomeItem } from '@shared/type/types';
import { extractHashtags } from '@shared/utils/utils';
import { hasCoordinates } from './model';

const EARTH_RADIUS_M = 6_371_000;
const DEFAULT_RADIUS_M = 150;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Haversine distance in meters between two WGS84 points. */
export const distanceMeters = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number => {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export interface NearbySuggestion {
  category: string;
  tag?: string;
  count: number;
  distanceM: number;
}

/**
 * Looks for past expenses within `radiusMeters` (default 150m) of the current
 * GPS fix and suggests the dominant category (and recurring #tag when consistent).
 */
export const suggestFromPlace = (
  raw: TransactionOrIncomeItem[] | undefined | null,
  lat: number,
  lng: number,
  radiusMeters = DEFAULT_RADIUS_M
): NearbySuggestion | null => {
  if (!Array.isArray(raw) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  // Fast bounding-box prefilter (~0.002 deg is ~220m in latitude).
  const latPad = radiusMeters / 111_000 + 0.0005;
  const lngPad = latPad / Math.max(Math.cos(toRad(lat)), 0.2);

  const nearby: Array<{ item: TransactionOrIncomeItem; dist: number }> = [];
  for (const item of raw) {
    if (item.type !== 'transaction' || !item.cat || !hasCoordinates(item.loc)) {
      continue;
    }
    const iLat = item.loc!.lat as number;
    const iLng = item.loc!.lng as number;
    if (Math.abs(iLat - lat) > latPad || Math.abs(iLng - lng) > lngPad) {
      continue;
    }
    const dist = distanceMeters(lat, lng, iLat, iLng);
    if (dist <= radiusMeters) {
      nearby.push({ item, dist });
    }
  }

  if (nearby.length === 0) return null;

  const byCat = new Map<
    string,
    { count: number; minDist: number; items: TransactionOrIncomeItem[] }
  >();
  for (const { item, dist } of nearby) {
    const cat = String(item.cat);
    const entry = byCat.get(cat) || { count: 0, minDist: dist, items: [] };
    entry.count += 1;
    entry.minDist = Math.min(entry.minDist, dist);
    entry.items.push(item);
    byCat.set(cat, entry);
  }

  const ranked = [...byCat.entries()].sort(
    (a, b) => b[1].count - a[1].count || a[1].minDist - b[1].minDist
  );
  const [topCat, top] = ranked[0];
  const share = top.count / nearby.length;

  // Require clear dominance: either 1+ match with 100% agreement, or 2+ matches with >=60% share.
  if (top.count < 2 && ranked.length > 1) return null;
  if (share < 0.6) return null;

  // Suggest the most common hashtag if it appears on at least half of those entries.
  const tagCounts = new Map<string, number>();
  for (const item of top.items) {
    const seen = new Set(extractHashtags(item.dsc || ''));
    for (const tag of seen) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }
  const topTag = [...tagCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  const suggestedTag =
    topTag && topTag[1] >= Math.max(1, Math.ceil(top.count * 0.5))
      ? topTag[0]
      : undefined;

  return {
    category: topCat,
    ...(suggestedTag ? { tag: suggestedTag } : {}),
    count: top.count,
    distanceM: Math.round(top.minDist),
  };
};
