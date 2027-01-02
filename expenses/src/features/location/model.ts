export const LOCATION_FIELD = 'field_location';

/** Where an item happened. Everything except `v` is optional: an old item added to a trip has no coordinates. */
export interface ItemLocation {
  v: 1;
  lat?: number;
  lng?: number;
  /** GPS accuracy in meters. */
  acc?: number;
  /** ISO country code, e.g. "RO". */
  cc?: string;
  city?: string;
  src?: 'gps' | 'manual' | 'trip';
  /** Trip id. */
  trip?: string;
}

/** Reads the JSON stored in DB, or an already parsed location. Anything else is "no location". */
export const parseLocation = (value: unknown): ItemLocation | undefined => {
  let parsed = value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return undefined;
  }
  return (parsed as ItemLocation).v === 1 ? (parsed as ItemLocation) : undefined;
};

export const hasCoordinates = (location?: ItemLocation): boolean =>
  Number.isFinite(location?.lat) && Number.isFinite(location?.lng);

export type MapViewBox = {
  west: number;
  south: number;
  east: number;
  north: number;
};

/** True when the point sits inside the visible map, including a wrap across 180°. No box = everything with GPS. */
export const inMapView = (
  location: ItemLocation | undefined,
  box?: MapViewBox | null
): boolean => {
  if (!location || !hasCoordinates(location)) return false;
  if (!box) return true;
  const lat = location.lat as number;
  const lng = location.lng as number;
  if (lat < box.south || lat > box.north) return false;
  if (box.west <= box.east) return lng >= box.west && lng <= box.east;
  return lng >= box.west || lng <= box.east;
};

/** Canonical JSON text stored in DB, or '' when there is no location. */
export const locationText = (value: unknown): string => {
  const location = parseLocation(value);
  if (!location) return '';
  if (typeof location.city === 'string') {
    const trimmed = location.city.trim();
    const cleaned: ItemLocation = { ...location };
    if (trimmed) cleaned.city = trimmed;
    else delete cleaned.city;
    return JSON.stringify(cleaned);
  }
  return JSON.stringify(location);
};

export const sameLocation = (a?: ItemLocation, b?: ItemLocation): boolean => {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.lat === b.lat &&
    a.lng === b.lng &&
    a.acc === b.acc &&
    (a.cc || '') === (b.cc || '') &&
    (a.city || '') === (b.city || '') &&
    (a.src || '') === (b.src || '') &&
    (a.trip || '') === (b.trip || '')
  );
};
