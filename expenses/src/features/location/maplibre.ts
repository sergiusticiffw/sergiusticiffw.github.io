import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

if (typeof window !== 'undefined' && workerUrl) {
  maplibregl.setWorkerUrl(new URL(workerUrl, window.location.href).href);
}

export * from 'maplibre-gl';
export default maplibregl;
