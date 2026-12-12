import React, { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreInstance,
  Marker,
  ScaleControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Compass, Layers, Loader2, MapPin, AlertTriangle } from 'lucide-react';
import { DEMO_PROPERTY_LOCATION, TILE_PROVIDERS } from '../config/mapConfig';
import { useSharedMapState } from '../context/SharedMapState';
import { isCoarseOrMobileViewport } from '../utils/mobilePerf';
import { buildMapLibreSatelliteStyle } from './SatelliteLayer';
import GeoJSONLayer from './GeoJSONLayer';

setWorkerUrl(maplibreWorkerUrl);

function createPinElement(variant = 'property') {
  const wrap = document.createElement('div');
  wrap.className = 'relative flex items-center justify-center cursor-pointer select-none';

  if (variant === 'property') {
    wrap.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-6px);">
        <div style="background:#065f46;color:#fff;font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;border:1.5px solid #a7f3d0;box-shadow:0 3px 10px rgba(0,0,0,0.45);white-space:nowrap;margin-bottom:3px;">
          Emerald Meadows
        </div>
        <div style="width:16px;height:16px;border-radius:999px;background:#00C853;border:3px solid #ffffff;box-shadow:0 0 0 3px rgba(0,200,83,0.45),0 4px 10px rgba(0,0,0,0.5);"></div>
      </div>
    `;
  } else {
    wrap.innerHTML = `
      <div style="width:14px;height:14px;border-radius:999px;background:#38bdf8;border:2.5px solid #ffffff;box-shadow:0 0 0 4px rgba(56,189,248,0.4),0 3px 8px rgba(0,0,0,0.45);"></div>
    `;
  }
  return wrap;
}

export default function MapLibreMap({
  plots,
  anchoredLayoutGeoJSON,
  selectedPlotNumber,
  hoveredPlotNumber,
  matchingPlotSet,
  isFilterActive,
  measureMode,
  measurePoints,
  onAddMeasurePoint,
  onSelectPlot,
  onHoverPlot,
  onRelocatePlot,
  isVisible = true,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const propertyMarkerRef = useRef(null);
  const selectedMarkerRef = useRef(null);
  const isProgrammaticRef = useRef(false);
  const progTimeoutRef = useRef(null);
  const lastSyncEmitRef = useRef(0);
  const lastAppliedSeqRef = useRef(0);
  const initialStyleAppliedRef = useRef(false);
  const dragSessionRef = useRef(null);
  const suppressNextClickRef = useRef(false);

  const [styleVersion, setStyleVersion] = useState(0);
  const [isLoadingTiles, setIsLoadingTiles] = useState(true);
  const [tileNotice, setTileNotice] = useState(null);
  const [isDraggingPlots, setIsDraggingPlots] = useState(false);

  const {
    viewState,
    propertyAnchor,
    adminMoveMode,
    dragPreviewDelta,
    setDragPreviewDelta,
    updatePropertyAnchor,
    selectedLocation,
    selectGeoPoint,
    mapStyleMode,
    showRoute,
    reportCameraTelemetry,
    focusProperty,
    setPointerCoords,
  } = useSharedMapState();

  const activeAnchor = propertyAnchor || DEMO_PROPERTY_LOCATION;

  const activeAnchorRef = useRef(activeAnchor);
  activeAnchorRef.current = activeAnchor;
  const adminMoveModeRef = useRef(adminMoveMode);
  adminMoveModeRef.current = adminMoveMode;
  const setDragPreviewDeltaRef = useRef(setDragPreviewDelta);
  setDragPreviewDeltaRef.current = setDragPreviewDelta;
  const updatePropertyAnchorRef = useRef(updatePropertyAnchor);
  updatePropertyAnchorRef.current = updatePropertyAnchor;
  const onRelocatePlotRef = useRef(onRelocatePlot);
  onRelocatePlotRef.current = onRelocatePlot;
  const onSelectPlotRef = useRef(onSelectPlot);
  onSelectPlotRef.current = onSelectPlot;
  const measureModeRef = useRef(measureMode);
  measureModeRef.current = measureMode;
  const onAddMeasurePointRef = useRef(onAddMeasurePoint);
  onAddMeasurePointRef.current = onAddMeasurePoint;
  const selectGeoPointRef = useRef(selectGeoPoint);
  selectGeoPointRef.current = selectGeoPoint;
  const focusPropertyRef = useRef(focusProperty);
  focusPropertyRef.current = focusProperty;
  const reportTelemetryRef = useRef(reportCameraTelemetry);
  reportTelemetryRef.current = reportCameraTelemetry;
  const setPointerCoordsRef = useRef(setPointerCoords);
  setPointerCoordsRef.current = setPointerCoords;

  // Initialize MapLibre GL JS instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const mobilePerf = isCoarseOrMobileViewport();
    const mapOptions = {
      container: containerRef.current,
      style: buildMapLibreSatelliteStyle(mapStyleMode),
      center: [viewState.lng, viewState.lat],
      zoom: viewState.zoom,
      pitch: 0,
      bearing: 0,
      minZoom: 1,
      maxZoom: 20.5,
      attributionControl: false,
      antialias: !mobilePerf,
      fadeDuration: mobilePerf ? 120 : 250,
      maxTileCacheSize: mobilePerf ? 80 : 250,
    };
    if (mobilePerf && typeof window !== 'undefined') {
      mapOptions.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    }

    const map = new MapLibreInstance(mapOptions);

    map.addControl(new ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');

    map.on('style.load', () => {
      setStyleVersion((v) => v + 1);
    });

    map.on('dataloading', () => {
      setIsLoadingTiles(true);
    });

    map.on('idle', () => {
      setIsLoadingTiles(false);
    });

    map.on('error', (e) => {
      const msg = e?.error?.message || '';
      if (msg && /tile|source|http|401|403|404/i.test(msg)) {
        setTileNotice(
          'Satellite tile request warning — check connectivity or configure VITE_MAPTILER_API_KEY.'
        );
      }
    });

    const cancelActiveFlightOnly = () => {
      if (isProgrammaticRef.current) {
        map.stop();
        isProgrammaticRef.current = false;
        if (progTimeoutRef.current) {
          clearTimeout(progTimeoutRef.current);
          progTimeoutRef.current = null;
        }
      }
    };
    const domEl = containerRef.current;
    domEl.addEventListener('wheel', cancelActiveFlightOnly, { capture: true, passive: true });
    domEl.addEventListener('pointerdown', cancelActiveFlightOnly, { capture: true, passive: true });
    domEl.addEventListener('touchstart', cancelActiveFlightOnly, { capture: true, passive: true });

    const moveThrottleMs = mobilePerf ? 110 : 75;
    map.on('move', () => {
      if (isProgrammaticRef.current) return;
      const now = performance.now();
      if (now - lastSyncEmitRef.current < moveThrottleMs) return;
      lastSyncEmitRef.current = now;
      const center = map.getCenter();
      reportTelemetryRef.current?.('maplibre', {
        lng: center.lng,
        lat: center.lat,
        zoom: map.getZoom(),
      });
    });

    map.on('moveend', () => {
      if (isProgrammaticRef.current) {
        isProgrammaticRef.current = false;
        if (progTimeoutRef.current) {
          clearTimeout(progTimeoutRef.current);
          progTimeoutRef.current = null;
        }
        return;
      }
      const center = map.getCenter();
      reportTelemetryRef.current?.('maplibre', {
        lng: center.lng,
        lat: center.lat,
        zoom: map.getZoom(),
      });
    });

    map.on('mousedown', (e) => {
      const moveMode = adminMoveModeRef.current;
      if (!moveMode || e.originalEvent?.button !== 0) return;

      if (moveMode === 'venture') {
        map.dragPan.disable();
        dragSessionRef.current = {
          mode: 'venture',
          startLng: e.lngLat.lng,
          startLat: e.lngLat.lat,
          lastDLng: 0,
          lastDLat: 0,
          moved: false,
        };
        setIsDraggingPlots(true);
      } else if (moveMode === 'plot') {
        const hit = map.queryRenderedFeatures(e.point, {
          layers: ['venture-plots-fill'],
        });
        const plotNumber = hit?.[0]?.properties?.plotNumber;
        if (plotNumber) {
          map.dragPan.disable();
          onSelectPlotRef.current?.(plotNumber);
          dragSessionRef.current = {
            mode: 'plot',
            targetPlotNumber: plotNumber,
            startLng: e.lngLat.lng,
            startLat: e.lngLat.lat,
            lastDLng: 0,
            lastDLat: 0,
            moved: false,
          };
          setIsDraggingPlots(true);
        }
      }
    });

    map.on('mousemove', (e) => {
      if (dragSessionRef.current) {
        const dLng = e.lngLat.lng - dragSessionRef.current.startLng;
        const dLat = e.lngLat.lat - dragSessionRef.current.startLat;
        dragSessionRef.current.lastDLng = dLng;
        dragSessionRef.current.lastDLat = dLat;
        if (Math.abs(dLng) > 1e-8 || Math.abs(dLat) > 1e-8) {
          dragSessionRef.current.moved = true;
        }
        setDragPreviewDeltaRef.current?.({
          dLng,
          dLat,
          targetPlotNumber:
            dragSessionRef.current.mode === 'plot'
              ? dragSessionRef.current.targetPlotNumber
              : null,
        });
      }
      if (!mobilePerf) {
        setPointerCoordsRef.current?.({
          lng: e.lngLat.lng,
          lat: e.lngLat.lat,
        });
      }
    });

    const finishAdminDrag = () => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      dragSessionRef.current = null;
      setIsDraggingPlots(false);

      if (adminMoveModeRef.current !== 'venture') {
        map.dragPan.enable();
      }

      if (sess.moved && (Math.abs(sess.lastDLng) > 1e-8 || Math.abs(sess.lastDLat) > 1e-8)) {
        suppressNextClickRef.current = true;
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 120);

        const anchorNow = activeAnchorRef.current;
        if (sess.mode === 'venture') {
          updatePropertyAnchorRef.current?.({
            lng: anchorNow.lng + sess.lastDLng,
            lat: anchorNow.lat + sess.lastDLat,
            bearingDeg: anchorNow.bearingDeg,
            flyTo: false,
            keepMoveMode: true,
          });
        } else if (sess.mode === 'plot' && sess.targetPlotNumber) {
          const latRad = (anchorNow.lat * Math.PI) / 180;
          const deltaNorthM = sess.lastDLat * 110574.2727;
          const deltaEastM = sess.lastDLng * (111319.49079 * Math.cos(latRad));
          onRelocatePlotRef.current?.(sess.targetPlotNumber, deltaEastM, deltaNorthM);
        }
      }
      setDragPreviewDeltaRef.current?.(null);
    };

    window.addEventListener('mouseup', finishAdminDrag);
    map.on('mouseup', finishAdminDrag);

    map.on('click', (e) => {
      if (suppressNextClickRef.current || adminMoveModeRef.current) {
        return;
      }
      if (e.originalEvent?.__plotHandled) return;
      if (measureModeRef.current) {
        onAddMeasurePointRef.current?.([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      selectGeoPointRef.current?.({
        lng: e.lngLat.lng,
        lat: e.lngLat.lat,
      });
    });

    // Dynamic Property Anchor Location Marker (clickable to focus property scale)
    const propEl = createPinElement('property');
    propEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      focusPropertyRef.current?.('oblique');
    });
    const propMarker = new Marker({ element: propEl, anchor: 'bottom' })
      .setLngLat([activeAnchor.lng, activeAnchor.lat])
      .addTo(map);
    propertyMarkerRef.current = propMarker;

    // Synchronized Selected Location Pin
    const selEl = createPinElement('selected');
    const selMarker = new Marker({ element: selEl, anchor: 'center' })
      .setLngLat([activeAnchor.lng, activeAnchor.lat])
      .addTo(map);
    selectedMarkerRef.current = selMarker;

    mapRef.current = map;

    const ro = new ResizeObserver((entries) => {
      const rect = entries?.[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        map.resize();
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      window.removeEventListener('mouseup', finishAdminDrag);
      domEl.removeEventListener('wheel', cancelActiveFlightOnly, { capture: true });
      domEl.removeEventListener('pointerdown', cancelActiveFlightOnly, { capture: true });
      domEl.removeEventListener('touchstart', cancelActiveFlightOnly, { capture: true });
      if (progTimeoutRef.current) clearTimeout(progTimeoutRef.current);
      propMarker.remove();
      selMarker.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Resize MapLibre cleanly whenever mobile/desktop tab makes it visible again
  useEffect(() => {
    if (!isVisible) return;
    const raf = requestAnimationFrame(() => {
      mapRef.current?.resize();
    });
    return () => cancelAnimationFrame(raf);
  }, [isVisible]);

  // Switch satellite / streets style cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!initialStyleAppliedRef.current) {
      initialStyleAppliedRef.current = true;
      return;
    }
    setTileNotice(null);
    setIsLoadingTiles(true);
    map.setStyle(buildMapLibreSatelliteStyle(mapStyleMode));
  }, [mapStyleMode]);

  // Synchronize MapLibre camera whenever SharedMapState updates from external source
  useEffect(() => {
    const map = mapRef.current;
    if (!map || viewState.seq === lastAppliedSeqRef.current) return;
    lastAppliedSeqRef.current = viewState.seq;

    if (viewState.source === 'maplibre') return;

    if (progTimeoutRef.current) clearTimeout(progTimeoutRef.current);
    isProgrammaticRef.current = true;

    if (
      containerRef.current &&
      containerRef.current.clientWidth > 0 &&
      containerRef.current.clientHeight > 0
    ) {
      map.resize();
    }

    const curCenter = map.getCenter();
    const curZoom = map.getZoom();
    const dLng = Math.abs(curCenter.lng - viewState.lng);
    const dLat = Math.abs(curCenter.lat - viewState.lat);
    const dZoom = Math.abs(curZoom - viewState.zoom);

    if (!viewState.instant && dLng < 1e-6 && dLat < 1e-6 && dZoom < 0.01) {
      isProgrammaticRef.current = false;
      return;
    }

    const isInstantJump = viewState.source === 'cesium' || Boolean(viewState.instant);
    if (isInstantJump) {
      map.stop();
      map.jumpTo({
        center: [viewState.lng, viewState.lat],
        zoom: viewState.zoom,
        pitch: 0,
        bearing: 0,
      });
      progTimeoutRef.current = setTimeout(() => {
        isProgrammaticRef.current = false;
      }, 60);
    } else {
      map.flyTo({
        center: [viewState.lng, viewState.lat],
        zoom: viewState.zoom,
        duration: viewState.source === 'toolbar-zoom' ? 280 : 800,
        essential: true,
      });
      progTimeoutRef.current = setTimeout(() => {
        isProgrammaticRef.current = false;
      }, viewState.source === 'toolbar-zoom' ? 350 : 950);
    }
  }, [viewState]);

  // Lock dragPan while in Venture drag mode so left-drag slides all plots over satellite map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (adminMoveMode === 'venture') {
      map.dragPan.disable();
    } else {
      map.dragPan.enable();
    }
  }, [adminMoveMode]);

  // Keep Property Anchor Marker updated live while relocated or dragged
  useEffect(() => {
    if (!propertyMarkerRef.current) return;
    const dLng = dragPreviewDelta && !dragPreviewDelta.targetPlotNumber ? dragPreviewDelta.dLng : 0;
    const dLat = dragPreviewDelta && !dragPreviewDelta.targetPlotNumber ? dragPreviewDelta.dLat : 0;
    propertyMarkerRef.current.setLngLat([activeAnchor.lng + dLng, activeAnchor.lat + dLat]);
  }, [activeAnchor.lng, activeAnchor.lat, dragPreviewDelta]);

  // Keep synchronized Selected Marker updated
  useEffect(() => {
    if (!selectedMarkerRef.current) return;
    const isSameAsProperty =
      Math.abs(selectedLocation.lng - activeAnchor.lng) < 0.002 &&
      Math.abs(selectedLocation.lat - activeAnchor.lat) < 0.002;

    const el = selectedMarkerRef.current.getElement();
    el.style.display = isSameAsProperty ? 'none' : 'flex';
    selectedMarkerRef.current.setLngLat([selectedLocation.lng, selectedLocation.lat]);
  }, [selectedLocation, activeAnchor.lng, activeAnchor.lat]);

  const basemapName =
    mapStyleMode === 'streets'
      ? TILE_PROVIDERS.streets.name
      : TILE_PROVIDERS.satellite.name;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#08131d] touch-none overscroll-none">
      <div
        ref={containerRef}
        className={`h-full w-full ${
          isDraggingPlots
            ? 'cursor-grabbing'
            : adminMoveMode
              ? 'cursor-grab'
              : measureMode
                ? 'cursor-crosshair'
                : ''
        }`}
        data-testid="maplibre-2d-panel"
      />

      <GeoJSONLayer
        map={mapRef.current}
        styleVersion={styleVersion}
        plots={plots}
        anchoredLayoutGeoJSON={anchoredLayoutGeoJSON}
        propertyAnchor={activeAnchor}
        dragPreviewDelta={dragPreviewDelta}
        selectedPlotNumber={selectedPlotNumber}
        hoveredPlotNumber={hoveredPlotNumber}
        matchingPlotSet={matchingPlotSet}
        isFilterActive={isFilterActive}
        showRoute={showRoute}
        measurePoints={measurePoints}
        measureMode={measureMode}
        onSelectPlot={onSelectPlot}
        onHoverPlot={onHoverPlot}
      />

      {/* Panel badge + active imagery indicator */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-9.5rem)] sm:max-w-none">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-slate-900/90 md:bg-slate-900/80 px-2 sm:px-2.5 py-1 text-[11px] font-semibold text-white shadow md:backdrop-blur-md">
          <Compass className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span className="sm:hidden">2D Map</span>
          <span className="hidden sm:inline">2D World &amp; Property Map</span>
        </span>
        <span className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-white/15 bg-slate-900/88 md:bg-slate-900/75 px-2 py-1 text-[10px] font-medium text-slate-200 md:backdrop-blur-md">
          <Layers className="h-3 w-3 text-sky-400" />
          {basemapName}
        </span>
        {isLoadingTiles && (
          <span className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-slate-900/90 md:bg-slate-900/80 px-2 py-1 text-[10px] text-sky-200 md:backdrop-blur-md">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span className="hidden sm:inline">Loading tiles</span>
          </span>
        )}
      </div>

      {/* Quick Focus Property Action Pill */}
      <div
        onWheel={(e) => e.stopPropagation()}
        className="absolute right-3 top-3 z-10 flex items-center gap-1.5"
      >
        <button
          type="button"
          onClick={() => focusProperty(18.0)}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-700/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow transition hover:bg-emerald-600 cursor-pointer"
          title="Zoom 2D Map & 3D View directly to Emerald Meadows venture plots"
        >
          <MapPin className="h-3.5 w-3.5" />
          Focus Venture
        </button>
      </div>

      {/* Graceful missing/blocked tile warning banner */}
      {tileNotice && (
        <div className="absolute bottom-9 left-3 z-10 flex max-w-xs items-start gap-2 rounded-lg border border-amber-400/50 bg-amber-950/92 px-3 py-2 text-[11px] text-amber-100 shadow-lg md:backdrop-blur-md">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{tileNotice}</span>
        </div>
      )}

      {/* Provider Attribution */}
      <div className="pointer-events-none absolute bottom-2 right-2 z-10 rounded bg-slate-950/85 md:bg-slate-950/70 px-1.5 py-0.5 text-[9px] text-slate-300 md:backdrop-blur-sm">
        {mapStyleMode === 'streets'
          ? TILE_PROVIDERS.streets.attribution
          : TILE_PROVIDERS.satellite.attribution}
      </div>
    </div>
  );
}
