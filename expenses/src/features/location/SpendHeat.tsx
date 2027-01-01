import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiCrosshair, FiMapPin } from 'react-icons/fi';
import maplibregl, {
  type GeoJSONSource,
  type Map as MapLibreMap,
} from './maplibre';
import { buildStreetStyle, getMapThemePalette, rgbString } from './basemap';
import { hasCoordinates, type MapViewBox } from './model';
import type { TransactionOrIncomeItem } from '@shared/type/types';
import { useLocalization } from '@shared/context/localization';

interface SpendHeatProps {
  items: TransactionOrIncomeItem[];
  onViewChange?: (box: MapViewBox | null) => void;
}

const buildFeatureCollection = (items: TransactionOrIncomeItem[]) => {
  const amounts = items.map((item) => Math.abs(parseFloat(String(item.sum)) || 0));
  const maxAmount = Math.max(1, ...amounts);
  return {
    type: 'FeatureCollection' as const,
    features: items.map((item, idx) => {
      const amount = amounts[idx];
      const weight = Math.max(0.15, Math.min(1, amount / maxAmount));
      return {
        type: 'Feature' as const,
        properties: {
          id: item.id,
          amount,
          weight,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [item.loc!.lng as number, item.loc!.lat as number],
        },
      };
    }),
  };
};

const fitToItems = (
  map: MapLibreMap,
  items: TransactionOrIncomeItem[],
  duration: number
) => {
  if (items.length === 0) return;
  if (items.length === 1) {
    map.easeTo({
      center: [items[0].loc!.lng as number, items[0].loc!.lat as number],
      zoom: 14,
      duration,
    });
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  for (const item of items) {
    bounds.extend([item.loc!.lng as number, item.loc!.lat as number]);
  }
  if (!bounds.isEmpty()) {
    map.fitBounds(bounds, {
      padding: 44,
      maxZoom: 15,
      duration,
    });
  }
};

const SpendHeat: React.FC<SpendHeatProps> = ({ items, onViewChange }) => {
  const { t } = useLocalization();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const onViewChangeRef = useRef(onViewChange);
  const programmaticMoveRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [isCustomView, setIsCustomView] = useState(false);

  onViewChangeRef.current = onViewChange;

  const pinnedItems = useMemo(
    () => items.filter((item) => hasCoordinates(item.loc)),
    [items]
  );
  const pinnedRef = useRef(pinnedItems);
  pinnedRef.current = pinnedItems;

  const pinnedKey = useMemo(
    () =>
      pinnedItems
        .map((i) => `${i.id}:${i.loc?.lat},${i.loc?.lng}:${i.sum}`)
        .join('|'),
    [pinnedItems]
  );

  const syncDataAndFit = useCallback(
    (map: MapLibreMap, duration: number) => {
      const current = pinnedRef.current;
      const source = map.getSource('spend') as GeoJSONSource | undefined;
      if (source) {
        source.setData(buildFeatureCollection(current));
      }
      if (current.length > 0) {
        programmaticMoveRef.current = true;
        fitToItems(map, current, duration);
        setIsCustomView(false);
        onViewChangeRef.current?.(null);
      }
    },
    []
  );

  useEffect(() => {
    if (pinnedItems.length === 0) {
      onViewChangeRef.current?.(null);
      setIsCustomView(false);
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let map: MapLibreMap | null = null;

    void buildStreetStyle().then((style) => {
      if (disposed || !containerRef.current) return;
      const palette = getMapThemePalette();

      map = new maplibregl.Map({
        container: containerRef.current,
        style,
        center: [
          pinnedRef.current[0]?.loc?.lng ?? 28.86,
          pinnedRef.current[0]?.loc?.lat ?? 47.01,
        ],
        zoom: 12,
        attributionControl: false,
      });
      mapRef.current = map;

      map.addControl(
        new maplibregl.AttributionControl({ compact: true }),
        'bottom-right'
      );

      map.on('style.load', () => {
        if (!map || disposed) return;
        const data = buildFeatureCollection(pinnedRef.current);
        map.addSource('spend', { type: 'geojson', data });

        map.addLayer({
          id: 'spend-heat',
          type: 'heatmap',
          source: 'spend',
          maxzoom: 16,
          paint: {
            'heatmap-weight': [
              'interpolate',
              ['linear'],
              ['get', 'weight'],
              0,
              0.2,
              1,
              1,
            ],
            'heatmap-intensity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              0,
              1,
              15,
              2.6,
            ],
            'heatmap-color': [
              'interpolate',
              ['linear'],
              ['heatmap-density'],
              0,
              'rgba(0,0,0,0)',
              0.15,
              rgbString(palette.accentRgb, 0.25),
              0.45,
              rgbString(palette.accentRgb, 0.55),
              0.75,
              rgbString(palette.accentRgb, 0.85),
              1,
              'rgba(255,255,255,0.95)',
            ],
            'heatmap-radius': [
              'interpolate',
              ['linear'],
              ['zoom'],
              0,
              14,
              10,
              24,
              15,
              34,
            ],
            'heatmap-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              12,
              0.88,
              16,
              0.25,
            ],
          },
        });

        map.addLayer({
          id: 'spend-points',
          type: 'circle',
          source: 'spend',
          minzoom: 11,
          paint: {
            'circle-radius': [
              'interpolate',
              ['linear'],
              ['get', 'weight'],
              0,
              5,
              1,
              11,
            ],
            'circle-color': palette.accent,
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.5,
            'circle-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              11,
              0.35,
              13,
              0.92,
            ],
            'circle-stroke-opacity': [
              'interpolate',
              ['linear'],
              ['zoom'],
              11,
              0.3,
              13,
              0.9,
            ],
          },
        });

        syncDataAndFit(map, 0);
        setReady(true);
      });

      map.on('moveend', (event) => {
        if (!map || disposed) return;
        if (programmaticMoveRef.current) {
          programmaticMoveRef.current = false;
          return;
        }
        // Only treat interactive moves (user drag/wheel/pinch) as view filters
        if (!event.originalEvent) return;
        const b = map.getBounds();
        setIsCustomView(true);
        onViewChangeRef.current?.({
          west: b.getWest(),
          south: b.getSouth(),
          east: b.getEast(),
          north: b.getNorth(),
        });
      });
    });

    return () => {
      disposed = true;
      setReady(false);
      mapRef.current = null;
      map?.remove();
    };
    // Mount when transitioning between empty and non-empty
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedItems.length > 0]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    syncDataAndFit(map, 450);
  }, [pinnedKey, ready, syncDataAndFit]);

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    syncDataAndFit(map, 450);
  };

  if (pinnedItems.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-6 py-10 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--color-app-accent)_14%,transparent)] text-[var(--color-app-accent)]">
          <FiMapPin size={20} />
        </div>
        <p className="m-0 text-sm font-medium text-app-primary">
          {t('location.mapEmptyTitle')}
        </p>
        <p className="m-0 max-w-[300px] text-xs text-app-muted">
          {t('location.mapEmptyDesc')}
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-[300px] sm:h-[340px] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[var(--color-app-bg)]">
      <div
        ref={containerRef}
        className={`h-full w-full transition-opacity duration-300 ${
          ready ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {!ready && (
        <div className="pointer-events-none absolute inset-0 animate-pulse bg-white/[0.03]" />
      )}
      {isCustomView && (
        <button
          type="button"
          onClick={handleResetView}
          className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[var(--color-app-bg)]/85 px-2.5 py-1.5 text-xs font-medium text-app-primary shadow-md backdrop-blur-md cursor-pointer hover:bg-[var(--color-app-bg)]"
        >
          <FiCrosshair size={13} />
          <span>{t('location.mapResetView')}</span>
        </button>
      )}
    </div>
  );
};

export default SpendHeat;
