import { useEffect, useRef, useState } from 'react';
import maplibregl, {
  type GeoJSONSource,
  type Map as MapLibreMap,
  type SkySpecification,
  type StyleSpecification,
} from '@features/location/maplibre';
import { countryPolygons } from '@features/location/geo';
import type { TravelPoint } from '@features/trips/world';
import { useLocalization } from '@shared/context/localization';
import { cn } from '@shared/ui';

export type MapMode = 'globe' | 'map';

interface TripMapProps {
  countries: string[];
  points: TravelPoint[];
  /** Connect the points in chronological order. */
  route?: boolean;
  modes?: MapMode[];
  compact?: boolean;
}

const GLOBE_SKY: SkySpecification = {
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
};

/** Resolve any CSS color (including oklch) into an rgb(...) string MapLibre understands. */
const resolveCssColor = (tokenName: string, fallback: string): string => {
  try {
    const raw =
      getComputedStyle(document.documentElement)
        .getPropertyValue(tokenName)
        .trim() ||
      getComputedStyle(document.body).getPropertyValue(tokenName).trim() ||
      fallback;
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback;
    ctx.fillStyle = fallback;
    ctx.fillStyle = raw;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `rgb(${r},${g},${b})`;
  } catch {
    return fallback;
  }
};

const themeColors = () => ({
  accent: resolveCssColor('--color-app-accent', '#5b8def'),
  bg: resolveCssColor('--color-app-bg', '#12131a'),
});

const asGeo = (
  polygons: { cc: string; polygons: [number, number][][][] }[]
) => ({
  type: 'FeatureCollection' as const,
  features: polygons.map(({ cc, polygons: rings }) => ({
    type: 'Feature' as const,
    id: cc,
    properties: { cc },
    geometry: { type: 'MultiPolygon' as const, coordinates: rings },
  })),
});

const asPoints = (points: TravelPoint[]) => ({
  type: 'FeatureCollection' as const,
  features: points.map((point, index) => ({
    type: 'Feature' as const,
    properties: { i: index },
    geometry: { type: 'Point' as const, coordinates: [point.lng, point.lat] },
  })),
});

const localStyle = (
  accent: string,
  bg: string,
  data: ReturnType<typeof asGeo>
): StyleSpecification => ({
  version: 8,
  sources: {
    countries: {
      type: 'geojson',
      data,
      promoteId: 'cc',
      tolerance: 1.6,
      buffer: 16,
    },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': bg } },
    {
      id: 'land',
      type: 'fill',
      source: 'countries',
      paint: {
        'fill-color': [
          'case',
          ['boolean', ['feature-state', 'visited'], false],
          accent,
          'rgba(255,255,255,0.09)',
        ],
        'fill-opacity': [
          'case',
          ['boolean', ['feature-state', 'visited'], false],
          0.85,
          1,
        ],
      },
    },
    {
      id: 'border',
      type: 'line',
      source: 'countries',
      paint: { 'line-color': 'rgba(255,255,255,0.16)', 'line-width': 0.5 },
    },
  ],
});

const countryBounds = new Map<string, maplibregl.LngLatBoundsLike>();

let geoWait: Promise<ReturnType<typeof asGeo>> | null = null;
const loadGeo = () => {
  geoWait ??= countryPolygons()
    .then((polygons) => {
      const geo = asGeo(polygons);
      for (const { cc, polygons: rings } of polygons) {
        const bounds = new maplibregl.LngLatBounds();
        for (const polygon of rings) {
          for (const ring of polygon) {
            for (const [lng, lat] of ring) bounds.extend([lng, lat]);
          }
        }
        if (!bounds.isEmpty()) countryBounds.set(cc, bounds);
      }
      return geo;
    })
    .catch((error) => {
      geoWait = null;
      throw error;
    });
  return geoWait;
};

const waitVisible = (node: Element) =>
  new Promise<void>((resolve) => {
    const view = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          view.disconnect();
          resolve();
        }
      },
      { rootMargin: '120px' }
    );
    view.observe(node);
  });

const afterPaint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );

type GeoData = Parameters<GeoJSONSource['setData']>[0];

const putSource = (map: MapLibreMap, id: string, data: GeoData) => {
  const source = map.getSource(id) as GeoJSONSource | undefined;
  if (source) source.setData(data);
  else map.addSource(id, { type: 'geojson', data });
};

const putLayer = (
  map: MapLibreMap,
  layer: Parameters<MapLibreMap['addLayer']>[0]
) => {
  if ('id' in layer && map.getLayer(layer.id)) return;
  map.addLayer(layer);
};

const drop = (map: MapLibreMap, id: string) => {
  if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(id)) map.removeSource(id);
};

const visitedByMap = new WeakMap<MapLibreMap, string[]>();

const markVisited = (map: MapLibreMap, codes: string[]) => {
  if (!map.getSource('countries')) return;
  const next = new Set(codes);
  for (const cc of visitedByMap.get(map) || []) {
    if (!next.has(cc)) {
      map.setFeatureState({ source: 'countries', id: cc }, { visited: false });
    }
  }
  for (const cc of codes) {
    map.setFeatureState({ source: 'countries', id: cc }, { visited: true });
  }
  visitedByMap.set(map, codes);
};

const fitPlaces = (
  map: MapLibreMap,
  points: TravelPoint[],
  countries: string[],
  duration: number
) => {
  const bounds = new maplibregl.LngLatBounds();
  for (const cc of countries) {
    const box = countryBounds.get(cc);
    if (box) bounds.extend(box);
  }
  points.forEach((point) => bounds.extend([point.lng, point.lat]));
  if (bounds.isEmpty() && points.length === 1) {
    const { lat, lng } = points[0];
    bounds.extend([lng - 6, lat - 4]);
    bounds.extend([lng + 6, lat + 4]);
  }
  if (bounds.isEmpty()) return;
  map.fitBounds(bounds, {
    padding: 28,
    maxZoom: countries.length > 1 || points.length <= 1 ? 4 : 5.2,
    bearing: 0,
    pitch: 0,
    duration,
  });
};

const paintPlaces = (
  map: MapLibreMap,
  points: TravelPoint[],
  route: boolean,
  accent: string,
  bg: string,
  countries: string[]
) => {
  markVisited(map, countries);
  putSource(map, 'points', asPoints(points));
  putLayer(map, {
    id: 'dots',
    type: 'circle',
    source: 'points',
    paint: {
      'circle-radius': 4.5,
      'circle-color': accent,
      'circle-stroke-width': 1.5,
      'circle-stroke-color': bg,
    },
  });
  if (route && points.length > 1) {
    putSource(map, 'route', {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: points.map((point) => [point.lng, point.lat]),
      },
    });
    putLayer(map, {
      id: 'route',
      type: 'line',
      source: 'route',
      paint: { 'line-color': accent, 'line-width': 2.5, 'line-opacity': 0.85 },
    });
  } else {
    drop(map, 'route');
  }
};

const lookAt = (
  map: MapLibreMap,
  mode: MapMode,
  points: TravelPoint[],
  countries: string[],
  first: boolean
) => {
  map.stop();
  if (mode === 'globe') {
    map.setProjection({ type: 'globe' });
    map.setSky(GLOBE_SKY);
    if (first) {
      map.jumpTo({ center: [20, 16], zoom: 0.28, bearing: -22, pitch: 0 });
      map.easeTo({
        center: [20, 20],
        zoom: 0.85,
        bearing: 0,
        duration: 1100,
        easing: (t) => 1 - (1 - t) ** 3,
      });
    } else {
      map.easeTo({
        center: [20, 20],
        zoom: 0.85,
        bearing: 0,
        pitch: 0,
        duration: 700,
      });
    }
    return;
  }
  map.setProjection({ type: 'mercator' });
  map.setSky({ 'atmosphere-blend': 0 });
  fitPlaces(map, points, countries, first ? 850 : 450);
};

/** 3D Globe or flat country map built purely from local borders (works offline). */
const TripMap = ({
  countries,
  points,
  route = false,
  modes = ['globe', 'map'],
  compact = false,
}: TripMapProps) => {
  const { t } = useLocalization();
  const host = useRef<HTMLDivElement>(null);
  const showRef = useRef<((move: boolean) => void) | null>(null);
  const modeRef = useRef<MapMode>(modes[0]);
  const propsRef = useRef({ countries, points, route, compact });
  const [mode, setMode] = useState<MapMode>(modes[0]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  modeRef.current = mode;
  propsRef.current = { countries, points, route, compact };

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;

    const start = async () => {
      await waitVisible(node);
      if (cancelled) return;
      await afterPaint();
      if (cancelled) return;
      let geo: ReturnType<typeof asGeo>;
      try {
        geo = await loadGeo();
      } catch {
        if (!cancelled) setError(t('trips.mapLoadError'));
        return;
      }
      if (cancelled || !host.current) return;

      const { accent, bg } = themeColors();
      const firstMode = modeRef.current;
      let intro = true;
      const created = new maplibregl.Map({
        container: host.current,
        style: localStyle(accent, bg, geo),
        center: [20, 20],
        zoom: firstMode === 'globe' ? 0.28 : 1.4,
        fadeDuration: 0,
        renderWorldCopies: false,
        validateStyle: false,
        attributionControl: false,
        canvasContextAttributes: { antialias: false },
        pixelRatio: Math.min(window.devicePixelRatio || 1, 1.75),
      });
      map = created;

      const show = (move: boolean) => {
        const {
          points: pins,
          route: line,
          countries: codes,
        } = propsRef.current;
        const colors = themeColors();
        paintPlaces(created, pins, line, colors.accent, colors.bg, codes);
        if (move) {
          lookAt(created, modeRef.current, pins, codes, intro);
          intro = false;
        }
      };
      showRef.current = show;

      created.on('style.load', () => {
        show(true);
        setReady(true);
      });
    };

    void start();
    return () => {
      cancelled = true;
      showRef.current = null;
      map?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- map mounts once
  }, []);

  const countryKey = countries.join(',');
  const pinKey = points
    .map((point) => `${point.id ?? ''}:${point.lat},${point.lng}`)
    .join('|');

  useEffect(() => {
    if (!showRef.current) return;
    setError('');
    showRef.current(true);
  }, [mode]);

  useEffect(() => {
    showRef.current?.(compact);
  }, [countryKey, pinKey, route, compact]);

  return (
    <div className="flex flex-col gap-2.5">
      {modes.length > 1 && (
        <div
          className="inline-flex self-center rounded-xl border border-white/[0.08] bg-white/[0.04] p-1"
          role="group"
          aria-label={t('trips.mapType')}
        >
          {modes.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={cn(
                'rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer border-0',
                mode === id
                  ? 'bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)] shadow-sm'
                  : 'bg-transparent text-app-muted hover:text-app-primary'
              )}
              aria-pressed={mode === id}
            >
              {id === 'globe' ? t('trips.modeGlobe') : t('trips.modeMap')}
            </button>
          ))}
        </div>
      )}
      <div
        className={cn(
          'relative w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[var(--color-app-bg)]',
          compact ? 'h-[210px] sm:h-[240px]' : 'h-[280px] sm:h-[340px]'
        )}
      >
        <div
          ref={host}
          className={cn(
            'h-full w-full transition-opacity duration-300',
            ready ? 'opacity-100' : 'opacity-0'
          )}
        />
        {!ready && !error && (
          <div className="pointer-events-none absolute inset-0 animate-pulse bg-white/[0.03]" />
        )}
      </div>
      {error && (
        <p className="m-0 text-center text-xs text-[var(--color-expense)]">
          {error}
        </p>
      )}
    </div>
  );
};

export default TripMap;
