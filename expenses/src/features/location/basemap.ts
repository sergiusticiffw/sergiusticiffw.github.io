import type { StyleSpecification } from 'maplibre-gl';
import { countryPolygons } from './geo';

const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

let cachedRawStyle: StyleSpecification | null = null;
let loadingStyle: Promise<StyleSpecification | null> | null = null;

/** Resolve any CSS color token (including Tailwind v4 oklch) to an RGB tuple. */
export const resolveCssRgb = (
  tokenName: string,
  fallback: [number, number, number]
): [number, number, number] => {
  try {
    const raw =
      getComputedStyle(document.documentElement)
        .getPropertyValue(tokenName)
        .trim() ||
      getComputedStyle(document.body).getPropertyValue(tokenName).trim();
    if (!raw) return fallback;
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback;
    ctx.fillStyle = `rgb(${fallback[0]},${fallback[1]},${fallback[2]})`;
    ctx.fillStyle = raw;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
  } catch {
    return fallback;
  }
};

export const rgbString = (
  [r, g, b]: [number, number, number],
  alpha?: number
): string =>
  alpha === undefined ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;

const mixRgb = (
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

export const getMapThemePalette = () => {
  const bg = resolveCssRgb('--color-app-bg', [18, 19, 26]);
  const accent = resolveCssRgb('--color-app-accent', [91, 141, 239]);
  const water = mixRgb(bg, [0, 0, 0], 0.32);
  const land = mixRgb(bg, [255, 255, 255], 0.045);
  const park = mixRgb(bg, accent, 0.07);
  const building = mixRgb(bg, [255, 255, 255], 0.08);
  const roadMinor = mixRgb(bg, [255, 255, 255], 0.12);
  const roadMajor = mixRgb(bg, [255, 255, 255], 0.2);
  const border = mixRgb(bg, [255, 255, 255], 0.22);
  const label = mixRgb(bg, [255, 255, 255], 0.65);

  return {
    bg: rgbString(bg),
    accent: rgbString(accent),
    accentSoft: rgbString(accent, 0.32),
    accentGlow: rgbString(accent, 0.65),
    accentRgb: accent,
    water: rgbString(water),
    land: rgbString(land),
    park: rgbString(park),
    building: rgbString(building),
    roadMinor: rgbString(roadMinor),
    roadMajor: rgbString(roadMajor),
    border: rgbString(border),
    label: rgbString(label),
    halo: rgbString(bg, 0.85),
  };
};

const fetchBaseStyle = async (): Promise<StyleSpecification | null> => {
  if (cachedRawStyle) return cachedRawStyle;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  if (!loadingStyle) {
    loadingStyle = fetch(DARK_STYLE_URL)
      .then((res) => (res.ok ? (res.json() as Promise<StyleSpecification>) : null))
      .then((style) => {
        if (style) cachedRawStyle = style;
        return style;
      })
      .catch(() => null)
      .finally(() => {
        loadingStyle = null;
      });
  }
  return loadingStyle;
};

const tintStyle = (
  raw: StyleSpecification,
  palette: ReturnType<typeof getMapThemePalette>
): StyleSpecification => {
  const clone: StyleSpecification = JSON.parse(JSON.stringify(raw));
  clone.layers = clone.layers.map((layer) => {
    const id = layer.id.toLowerCase();
    const paint = { ...(layer.paint as Record<string, unknown> | undefined) };

    if (layer.type === 'background') {
      paint['background-color'] = palette.bg;
    } else if (layer.type === 'fill') {
      if (id.includes('water')) {
        paint['fill-color'] = palette.water;
      } else if (id.includes('park') || id.includes('green') || id.includes('wood') || id.includes('landuse')) {
        paint['fill-color'] = palette.park;
      } else if (id.includes('building')) {
        paint['fill-color'] = palette.building;
      } else if (id.includes('land') || id.includes('earth')) {
        paint['fill-color'] = palette.land;
      }
    } else if (layer.type === 'line') {
      if (id.includes('water')) {
        paint['line-color'] = palette.water;
      } else if (id.includes('boundary') || id.includes('border')) {
        paint['line-color'] = palette.border;
      } else if (
        id.includes('motorway') ||
        id.includes('trunk') ||
        id.includes('primary') ||
        id.includes('highway')
      ) {
        paint['line-color'] = palette.roadMajor;
      } else if (id.includes('road') || id.includes('street') || id.includes('path') || id.includes('rail')) {
        paint['line-color'] = palette.roadMinor;
      }
    } else if (layer.type === 'symbol') {
      if ('text-color' in paint) paint['text-color'] = palette.label;
      if ('text-halo-color' in paint) paint['text-halo-color'] = palette.halo;
    }

    return { ...layer, paint } as StyleSpecification['layers'][number];
  });
  return clone;
};

const buildOfflineFallbackStyle = async (
  palette: ReturnType<typeof getMapThemePalette>
): Promise<StyleSpecification> => {
  let features: Array<{
    type: 'Feature';
    properties: { cc: string };
    geometry: { type: 'MultiPolygon'; coordinates: [number, number][][][] };
  }> = [];
  try {
    const polys = await countryPolygons();
    features = polys.map(({ cc, polygons }) => ({
      type: 'Feature',
      properties: { cc },
      geometry: { type: 'MultiPolygon', coordinates: polygons },
    }));
  } catch {
    // Empty world background if geo assets unavailable
  }

  return {
    version: 8,
    sources: {
      world: {
        type: 'geojson',
        data: { type: 'FeatureCollection', features },
      },
    },
    layers: [
      {
        id: 'bg',
        type: 'background',
        paint: { 'background-color': palette.water },
      },
      {
        id: 'land',
        type: 'fill',
        source: 'world',
        paint: { 'fill-color': palette.land },
      },
      {
        id: 'borders',
        type: 'line',
        source: 'world',
        paint: { 'line-color': palette.border, 'line-width': 0.8 },
      },
    ],
  };
};

/**
 * Returns a theme-matched dark street map style (OpenFreeMap), or falls back
 * gracefully to our local offline country vector basemap when offline.
 */
export const buildStreetStyle = async (): Promise<StyleSpecification> => {
  const palette = getMapThemePalette();
  const base = await fetchBaseStyle();
  if (base) return tintStyle(base, palette);
  return buildOfflineFallbackStyle(palette);
};
