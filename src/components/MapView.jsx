import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { Map as MapLibreMap, ScaleControl, setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

setWorkerUrl(maplibreWorkerUrl);
import { Ruler, Trash2, Undo2, X, Info } from 'lucide-react';
import {
  VENTURE_INFO,
  TILE_PROVIDERS,
  buildMapStyle,
} from '../config/mapConfig';
import { getPlotBounds } from '../utils/geoUtils';
import {
  formatDistanceFeetAndMeters,
  formatAreaSqYardsFromSqMeters,
} from '../utils/formatters';
import { PlotLayer } from './PlotLayer';

/**
 * Full-screen interactive MapLibre GL JS view with Satellite/Streets basemap switching,
 * graceful tile fallback, smooth camera flyTo, and distance/area measurement tool.
 */
export const MapView = forwardRef(function MapView(
  {
    plots,
    selectedPlot,
    selectedPlotNumber,
    matchingPlotSet,
    mapStyleMode,
    measurement,
    onSelectPlot,
    onHoverPlot,
    onBearingChange,
  },
  ref
) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const [mapInstance, setMapInstance] = useState(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [mapError, setMapError] = useState(null);
  const initialStyleModeRef = useRef(mapStyleMode);

  // Initialize MapLibre instance once
  useEffect(() => {
    if (!containerRef.current) return;

    let map;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: buildMapStyle(initialStyleModeRef.current),
        center: VENTURE_INFO.center,
        zoom: VENTURE_INFO.defaultZoom,
        minZoom: VENTURE_INFO.minZoom,
        maxZoom: VENTURE_INFO.maxZoom,
        pitch: VENTURE_INFO.defaultPitch,
        bearing: VENTURE_INFO.defaultBearing,
        attributionControl: true,
        dragRotate: true,
        touchZoomRotate: true,
      });

      map.addControl(
        new ScaleControl({ maxWidth: 110, unit: 'imperial' }),
        'bottom-right'
      );

      map.on('style.load', () => {
        setStyleVersion((v) => v + 1);
      });

      map.on('idle', () => {
        setIsLoaded(true);
      });

      map.on('rotate', () => {
        onBearingChange?.(map.getBearing());
      });

      map.on('error', (evt) => {
        // Ignore non-fatal tile fetch warnings when offline or no provider configured
        if (evt?.error?.status === 401 || evt?.error?.status === 403) {
          setMapError('Configured tile provider returned an authentication error. Using survey basemap.');
        }
      });

      mapRef.current = map;
      setMapInstance(map);
    } catch (err) {
      setMapError(err?.message || 'Unable to initialize 2D map.');
    }

    return () => {
      if (map) {
        map.remove();
      }
      mapRef.current = null;
      setMapInstance(null);
    };
  }, [onBearingChange]);

  // Switch between Satellite and Streets cleanly
  const previousModeRef = useRef(mapStyleMode);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || previousModeRef.current === mapStyleMode) return;
    previousModeRef.current = mapStyleMode;
    map.setStyle(buildMapStyle(mapStyleMode));
  }, [mapStyleMode]);

  // Expose camera actions to parent / MapControls
  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => mapRef.current?.zoomIn({ duration: 280 }),
      zoomOut: () => mapRef.current?.zoomOut({ duration: 280 }),
      resetView: () =>
        mapRef.current?.flyTo({
          center: VENTURE_INFO.center,
          zoom: VENTURE_INFO.defaultZoom,
          bearing: 0,
          pitch: 0,
          duration: 650,
        }),
      resetNorth: () =>
        mapRef.current?.easeTo({
          bearing: 0,
          pitch: 0,
          duration: 450,
        }),
      flyToPlot: (plot) => {
        if (!mapRef.current || !plot?.coordinates?.length) return;
        const bounds = getPlotBounds(plot.coordinates, plot.geometryType);
        mapRef.current.fitBounds(bounds, {
          padding: { top: 110, bottom: 130, left: 90, right: 90 },
          maxZoom: 19.6,
          duration: 650,
        });
      },
    }),
    []
  );

  // Focus camera gently when a plot is selected externally (e.g. search bar)
  const lastCenteredPlotRef = useRef(null);
  useEffect(() => {
    if (!selectedPlot || !mapRef.current) return;
    if (lastCenteredPlotRef.current === selectedPlot.plotNumber) return;
    lastCenteredPlotRef.current = selectedPlot.plotNumber;
  }, [selectedPlot]);

  const showFallbackBadge =
    (mapStyleMode === 'satellite' && !TILE_PROVIDERS.hasConfiguredSatellite) ||
    (mapStyleMode === 'streets' && !TILE_PROVIDERS.hasConfiguredStreets);

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      <PlotLayer
        map={mapInstance}
        styleVersion={styleVersion}
        plots={plots}
        selectedPlotNumber={selectedPlotNumber}
        matchingPlotSet={matchingPlotSet}
        mapStyleMode={mapStyleMode}
        isMeasuring={measurement.isMeasuring}
        measurementGeojson={measurement.geojson}
        onSelectPlot={onSelectPlot}
        onHoverPlot={onHoverPlot}
        onAddMeasurePoint={measurement.addPoint}
      />

      {/* Loading Indicator */}
      {!isLoaded && !mapError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs pointer-events-none">
          <div className="bg-white/95 px-5 py-3 rounded-2xl shadow-xl border border-emerald-100 flex items-center gap-3">
            <span className="w-4 h-4 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
            <span className="text-sm font-semibold text-slate-700">Loading Interactive GIS Map…</span>
          </div>
        </div>
      )}

      {/* Basemap Fallback / Provider Status Notice */}
      {(showFallbackBadge || mapError) && (
        <div className="hidden sm:flex items-center gap-2 absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-3.5 py-1.5 rounded-full bg-white/88 backdrop-blur-md border border-emerald-900/10 shadow-md text-[11px] font-medium text-slate-700 pointer-events-auto">
          <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>
            {mapError ||
              (mapStyleMode === 'satellite'
                ? 'Survey Grid Fallback Active — Configure satellite API key in src/config/mapConfig.js'
                : 'Architectural Streets Canvas — Sample Demo Layout')}
          </span>
        </div>
      )}

      {/* Measurement Tool Active Bar */}
      {measurement.isMeasuring && (
        <div className="absolute bottom-20 sm:bottom-12 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-1.5rem)] max-w-md bg-white/95 backdrop-blur-md border border-blue-200 rounded-2xl shadow-xl px-4 py-3 pointer-events-auto">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-blue-700 font-semibold text-xs uppercase tracking-wide">
              <Ruler className="w-4 h-4" />
              <span>Plot & Road Measurement Tool</span>
            </div>
            <button
              type="button"
              onClick={measurement.stopMeasuring}
              className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
              aria-label="Close measurement"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-500 mb-2.5">
            Click points on the map to measure distance (2+ pts) or area (3+ pts).
          </p>
          <div className="grid grid-cols-2 gap-2 mb-2.5">
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Distance</div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5">
                {formatDistanceFeetAndMeters(measurement.distanceMeters)}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Measured Area</div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5">
                {measurement.points.length >= 3
                  ? formatAreaSqYardsFromSqMeters(measurement.areaSqMeters)
                  : 'Add 3+ points'}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500">
              {measurement.points.length} point{measurement.points.length === 1 ? '' : 's'} placed
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={measurement.undoPoint}
                disabled={measurement.points.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40 transition"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={measurement.clearPoints}
                disabled={measurement.points.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-40 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
