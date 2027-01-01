import React, { useEffect, useRef } from 'react';
import maplibregl, { type Map as MapLibreMap } from './maplibre';
import { buildStreetStyle, getMapThemePalette } from './basemap';

interface PlaceMapProps {
  lat: number;
  lng: number;
  acc?: number;
}

const PlaceMap: React.FC<PlaceMapProps> = ({ lat, lng, acc }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let map: MapLibreMap | null = null;
    let marker: maplibregl.Marker | null = null;

    void buildStreetStyle().then((style) => {
      if (disposed || !containerRef.current) return;
      const palette = getMapThemePalette();

      map = new maplibregl.Map({
        container: containerRef.current,
        style,
        center: [lng, lat],
        zoom: acc && acc > 300 ? 13 : 15,
        attributionControl: false,
      });

      map.addControl(
        new maplibregl.AttributionControl({ compact: true }),
        'bottom-right'
      );

      // Custom pulsing accent dot marker
      const el = document.createElement('div');
      el.style.width = '16px';
      el.style.height = '16px';
      el.style.borderRadius = '9999px';
      el.style.backgroundColor = palette.accent;
      el.style.border = '2.5px solid #ffffff';
      el.style.boxShadow = `0 0 0 8px ${palette.accentSoft}, 0 2px 8px rgba(0,0,0,0.45)`;

      marker = new maplibregl.Marker({ element: el })
        .setLngLat([lng, lat])
        .addTo(map);
    });

    return () => {
      disposed = true;
      marker?.remove();
      map?.remove();
    };
  }, [lat, lng, acc]);

  return (
    <div
      ref={containerRef}
      className="h-[260px] w-full overflow-hidden rounded-xl border border-white/10 bg-[var(--color-app-bg)]"
    />
  );
};

export default PlaceMap;
