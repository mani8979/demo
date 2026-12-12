import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
  useSyncExternalStore,
} from 'react';
import {
  DEMO_PROPERTY_LOCATION,
  GEO_SCALE_PRESETS,
  altitudeFromMapLibreZoom,
  mapLibreZoomFromAltitude,
} from '../config/mapConfig';
import { haversineDistanceMeters } from '../utils/geoUtils';
import { isMobileScreenWidth } from '../utils/mobilePerf';

const ANCHOR_STORAGE_KEY = 'emerald_meadows_anchor_v1';
const SharedMapContext = createContext(null);

export function classifyScaleKey(zoom) {
  if (zoom < 2.6) return 'world';
  if (zoom < 4.1) return 'continent';
  if (zoom < 8.5) return 'country';
  if (zoom < 15.0) return 'regional';
  if (zoom < 18.5) return 'property';
  return 'plot';
}

function loadStoredAnchor() {
  try {
    const raw = window.localStorage.getItem(ANCHOR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const lng = Number(parsed?.lng);
      const lat = Number(parsed?.lat);
      const bearingDeg = Number(parsed?.bearingDeg ?? 0);
      if (
        Number.isFinite(lng) &&
        Number.isFinite(lat) &&
        lng >= -180 &&
        lng <= 180 &&
        lat >= -85 &&
        lat <= 85
      ) {
        return {
          ...DEMO_PROPERTY_LOCATION,
          lng,
          lat,
          bearingDeg: Number.isFinite(bearingDeg) ? bearingDeg : 0,
          isCustomAnchor: true,
        };
      }
    }
  } catch {
    // Ignore storage read error
  }
  return { ...DEMO_PROPERTY_LOCATION, isCustomAnchor: false };
}

const INITIAL_WORLD = {
  lng: 66.0,
  lat: 19.0,
  zoom: 1.8,
  altitudeMeters: 16500000,
  rangeMeters: 16500000,
  pitchDeg: -90,
  headingDeg: 0,
  scaleKey: 'world',
  useOrbitTarget: false,
  source: 'init',
  seq: 0,
};

function createInitialPropertyView(anchor) {
  const lng = anchor?.lng ?? DEMO_PROPERTY_LOCATION.lng;
  const lat = anchor?.lat ?? DEMO_PROPERTY_LOCATION.lat;
  const initialZoom = isMobileScreenWidth() ? 17.75 : 17.95;
  return {
    lng,
    lat,
    zoom: initialZoom,
    altitudeMeters: 225,
    rangeMeters: 225,
    pitchDeg: -40,
    headingDeg: -22,
    scaleKey: 'property',
    useOrbitTarget: true,
    instant: true,
    source: 'init',
    seq: 0,
  };
}

export function SharedMapStateProvider({ children }) {
  const [propertyAnchor, setPropertyAnchor] = useState(loadStoredAnchor);
  const [adminMoveMode, setAdminMoveMode] = useState(null); // null | 'venture' | 'plot'
  const [dragPreviewDelta, setDragPreviewDelta] = useState(null); // { dLng, dLat, targetPlotNumber }

  const initialViewRef = useRef(null);
  if (!initialViewRef.current) {
    initialViewRef.current = createInitialPropertyView(propertyAnchor);
  }
  const initialView = initialViewRef.current;

  const [viewState, setViewState] = useState(initialView);
  const [scaleKey, setScaleKey] = useState(initialView.scaleKey);
  const [isNearPropertyScale, setIsNearPropertyScale] = useState(true);
  const [selectedLocation, setSelectedLocation] = useState(() => ({
    lng: propertyAnchor.lng,
    lat: propertyAnchor.lat,
    label: DEMO_PROPERTY_LOCATION.label,
    isAnchor: true,
  }));
  const [mapStyleMode, setMapStyleMode] = useState('satellite');
  const [appMode, setAppMode] = useState(() => (isMobileScreenWidth() ? '2d' : 'split'));
  const [mobilePanel, setMobilePanel] = useState('2d');
  const [cesiumViewStyle, setCesiumViewStyle] = useState('oblique');
  const [showRoute, setShowRoute] = useState(false);

  const seqRef = useRef(1);
  const driverRef = useRef({ source: null, expiresAt: 0 });
  const viewStateRef = useRef(viewState);
  viewStateRef.current = viewState;
  const propertyAnchorRef = useRef(propertyAnchor);
  propertyAnchorRef.current = propertyAnchor;

  const hudTelemetryRef = useRef({
    lng: initialView.lng,
    lat: initialView.lat,
    zoom: initialView.zoom,
    altitudeMeters: initialView.altitudeMeters,
    scaleKey: initialView.scaleKey,
    isNearPropertyScale: true,
  });
  const pointerCoordsRef = useRef({
    lng: propertyAnchor.lng,
    lat: propertyAnchor.lat,
  });
  const telemetryListenersRef = useRef(new Set());
  const pointerListenersRef = useRef(new Set());
  const lastPointerEmitMsRef = useRef(0);

  const enginePositionsRef = useRef({
    maplibre: { lng: initialView.lng, lat: initialView.lat, zoom: initialView.zoom },
    cesium: {
      lng: initialView.lng,
      lat: initialView.lat,
      altitudeMeters: initialView.altitudeMeters,
    },
  });

  const subscribeTelemetry = useCallback((listener) => {
    telemetryListenersRef.current.add(listener);
    return () => telemetryListenersRef.current.delete(listener);
  }, []);

  const getTelemetrySnapshot = useCallback(() => hudTelemetryRef.current, []);

  const subscribePointer = useCallback((listener) => {
    pointerListenersRef.current.add(listener);
    return () => pointerListenersRef.current.delete(listener);
  }, []);

  const getPointerSnapshot = useCallback(() => pointerCoordsRef.current, []);

  const publishTelemetrySnapshot = useCallback((nextSnap) => {
    const anchor = propertyAnchorRef.current;
    const dist = haversineDistanceMeters(
      [nextSnap.lng, nextSnap.lat],
      [anchor.lng, anchor.lat]
    );
    const nearProp = nextSnap.zoom >= 15.0 && dist <= 2500;
    const enriched = {
      ...nextSnap,
      isNearPropertyScale: nearProp,
    };
    hudTelemetryRef.current = enriched;
    telemetryListenersRef.current.forEach((fn) => fn());
    setScaleKey((prev) => (prev === enriched.scaleKey ? prev : enriched.scaleKey));
    setIsNearPropertyScale((prev) => (prev === nearProp ? prev : nearProp));
  }, []);

  const setPointerCoords = useCallback((coords) => {
    if (!coords || !Number.isFinite(coords.lng) || !Number.isFinite(coords.lat)) return;
    const now = performance.now();
    if (now - lastPointerEmitMsRef.current < 55) return;
    const prev = pointerCoordsRef.current;
    if (Math.abs(coords.lng - prev.lng) < 0.00003 && Math.abs(coords.lat - prev.lat) < 0.00003) {
      return;
    }
    lastPointerEmitMsRef.current = now;
    pointerCoordsRef.current = { lng: coords.lng, lat: coords.lat };
    pointerListenersRef.current.forEach((fn) => fn());
  }, []);

  useEffect(() => {
    publishTelemetrySnapshot(hudTelemetryRef.current);
  }, [propertyAnchor.lng, propertyAnchor.lat, publishTelemetrySnapshot]);

  const claimDriver = useCallback((source, durationMs = 700) => {
    driverRef.current = {
      source,
      expiresAt: performance.now() + durationMs,
    };
  }, []);

  const canEmitFrom = useCallback((source) => {
    const { source: activeSource, expiresAt } = driverRef.current;
    if (!activeSource || performance.now() > expiresAt) return true;
    return activeSource === source;
  }, []);

  const applyViewUpdate = useCallback(
    (nextPartial) => {
      const prev = viewStateRef.current;
      const curHud = hudTelemetryRef.current;
      const baseZoom = typeof nextPartial.zoomDelta === 'number' ? curHud.zoom : prev.zoom;
      const nextZoom =
        typeof nextPartial.zoomDelta === 'number'
          ? Math.min(20, Math.max(1.0, baseZoom + nextPartial.zoomDelta))
          : typeof nextPartial.zoom === 'number'
            ? Math.min(20, Math.max(1.0, nextPartial.zoom))
            : typeof nextPartial.altitudeMeters === 'number'
              ? mapLibreZoomFromAltitude(nextPartial.altitudeMeters, nextPartial.lat ?? curHud.lat)
              : prev.zoom;

      const nextLat =
        typeof nextPartial.lat === 'number'
          ? Math.min(85, Math.max(-85, nextPartial.lat))
          : typeof nextPartial.zoomDelta === 'number'
            ? curHud.lat
            : prev.lat;
      const nextLng =
        typeof nextPartial.lng === 'number'
          ? nextPartial.lng
          : typeof nextPartial.zoomDelta === 'number'
            ? curHud.lng
            : prev.lng;

      const nextAlt =
        typeof nextPartial.altitudeMeters === 'number'
          ? nextPartial.altitudeMeters
          : altitudeFromMapLibreZoom(nextZoom, nextLat);

      const nextScaleKey = nextPartial.scaleKey || classifyScaleKey(nextZoom);

      seqRef.current += 1;
      const nextState = {
        lng: nextLng,
        lat: nextLat,
        zoom: nextZoom,
        altitudeMeters: nextAlt,
        rangeMeters: nextPartial.rangeMeters ?? nextAlt,
        pitchDeg: typeof nextPartial.pitchDeg === 'number' ? nextPartial.pitchDeg : prev.pitchDeg,
        headingDeg:
          typeof nextPartial.headingDeg === 'number' ? nextPartial.headingDeg : prev.headingDeg,
        useOrbitTarget:
          typeof nextPartial.useOrbitTarget === 'boolean'
            ? nextPartial.useOrbitTarget
            : false,
        scaleKey: nextScaleKey,
        instant: Boolean(nextPartial.instant),
        source: nextPartial.source || 'programmatic',
        seq: seqRef.current,
      };

      if (nextState.source !== 'cesium') {
        enginePositionsRef.current.maplibre = {
          lng: nextState.lng,
          lat: nextState.lat,
          zoom: nextState.zoom,
        };
      }
      if (nextState.source !== 'maplibre') {
        enginePositionsRef.current.cesium = {
          lng: nextState.lng,
          lat: nextState.lat,
          altitudeMeters: nextState.altitudeMeters,
        };
      }

      viewStateRef.current = nextState;
      setViewState(nextState);
      publishTelemetrySnapshot({
        lng: nextState.lng,
        lat: nextState.lat,
        zoom: nextState.zoom,
        altitudeMeters: nextState.altitudeMeters,
        scaleKey: nextState.scaleKey,
      });
    },
    [publishTelemetrySnapshot]
  );

  // Updates CoordinateBar & scale readout from interactive 2D/3D movement WITHOUT re-rendering map/globe/app trees
  const reportCameraTelemetry = useCallback(
    (source, coords = {}) => {
      const prev = hudTelemetryRef.current;
      const nextLat =
        typeof coords.lat === 'number' ? Math.min(85, Math.max(-85, coords.lat)) : prev.lat;
      const nextLng = typeof coords.lng === 'number' ? coords.lng : prev.lng;
      const nextZoom =
        typeof coords.zoom === 'number'
          ? Math.min(20, Math.max(1.0, coords.zoom))
          : typeof coords.altitudeMeters === 'number'
            ? mapLibreZoomFromAltitude(coords.altitudeMeters, nextLat)
            : prev.zoom;
      const nextAlt =
        typeof coords.altitudeMeters === 'number'
          ? coords.altitudeMeters
          : altitudeFromMapLibreZoom(nextZoom, nextLat);

      if (source === 'maplibre') {
        enginePositionsRef.current.maplibre = { lng: nextLng, lat: nextLat, zoom: nextZoom };
      } else if (source === 'cesium') {
        enginePositionsRef.current.cesium = { lng: nextLng, lat: nextLat, altitudeMeters: nextAlt };
      }

      publishTelemetrySnapshot({
        lng: nextLng,
        lat: nextLat,
        zoom: nextZoom,
        altitudeMeters: nextAlt,
        scaleKey: classifyScaleKey(nextZoom),
      });
    },
    [publishTelemetrySnapshot]
  );

  const isEngineNearProperty = useCallback(
    (targetMode = 'split') => {
      const m2d = enginePositionsRef.current.maplibre;
      const m3d = enginePositionsRef.current.cesium;
      const near2d =
        m2d.zoom >= 15.0 &&
        haversineDistanceMeters([m2d.lng, m2d.lat], [propertyAnchor.lng, propertyAnchor.lat]) <= 2500;
      const near3d =
        m3d.altitudeMeters <= 2500 &&
        haversineDistanceMeters([m3d.lng, m3d.lat], [propertyAnchor.lng, propertyAnchor.lat]) <= 2500;
      if (targetMode === '2d') return near2d;
      if (targetMode === '3d') return near3d;
      return near2d || near3d;
    },
    [propertyAnchor.lng, propertyAnchor.lat]
  );

  // Legacy alias kept non-syncing: updates HUD telemetry only so 2D and 3D cameras stay 100% independent
  const syncFromMap = reportCameraTelemetry;

  // Drops synchronized marker pin on click without forcing camera fly/zoom
  const selectGeoPoint = useCallback(
    ({ lng, lat, label }) => {
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
      const dist = haversineDistanceMeters(
        [lng, lat],
        [propertyAnchor.lng, propertyAnchor.lat]
      );
      setSelectedLocation({
        lng,
        lat,
        label:
          label ||
          (dist < 1500
            ? propertyAnchor.label
            : `Selected Point (${lat.toFixed(4)}, ${lng.toFixed(4)})`),
        isAnchor: dist < 1500,
      });
    },
    [propertyAnchor]
  );

  const navigateToPreset = useCallback(
    (presetKey) => {
      claimDriver('preset', 1500);
      const preset = GEO_SCALE_PRESETS.find((p) => p.key === presetKey);
      if (!preset) return;

      const isPropertyTarget = presetKey === 'property' || presetKey === 'regional';
      const targetLng = isPropertyTarget ? propertyAnchor.lng : preset.lng;
      const targetLat = isPropertyTarget ? propertyAnchor.lat : preset.lat;

      if (isPropertyTarget) {
        setSelectedLocation({
          lng: propertyAnchor.lng,
          lat: propertyAnchor.lat,
          label: propertyAnchor.label,
          isAnchor: true,
        });
      }
      if (presetKey === 'property') {
        setCesiumViewStyle('oblique');
      }

      applyViewUpdate({
        lng: targetLng,
        lat: targetLat,
        zoom: preset.zoom2D,
        altitudeMeters: preset.cesiumHeight,
        rangeMeters: preset.cesiumRangeM,
        pitchDeg: preset.cesiumPitchDeg,
        headingDeg: preset.cesiumHeadingDeg,
        useOrbitTarget: isPropertyTarget,
        scaleKey: preset.key,
        source: 'preset',
      });
    },
    [applyViewUpdate, claimDriver, propertyAnchor]
  );

  const focusCoordinates = useCallback(
    ({ lng, lat, zoom, label, updateMarker = true, source = 'focus' }) => {
      if (updateMarker) {
        const dist = haversineDistanceMeters(
          [lng, lat],
          [propertyAnchor.lng, propertyAnchor.lat]
        );
        setSelectedLocation({
          lng,
          lat,
          label:
            label ||
            (dist < 1500
              ? propertyAnchor.label
              : `Selected Point (${lat.toFixed(4)}, ${lng.toFixed(4)})`),
          isAnchor: dist < 1500,
        });
      }
      applyViewUpdate({
        lng,
        lat,
        zoom: zoom ?? viewState.zoom,
        useOrbitTarget: false,
        source,
      });
    },
    [applyViewUpdate, viewState.zoom, propertyAnchor]
  );

  const focusProperty = useCallback(
    (styleOrPlot = 'oblique', maybePlot = null, anchorOverride = null, options = {}) => {
      const { instant = false } = options || {};
      claimDriver('preset', instant ? 1100 : 1500);
      const activeAnchor = anchorOverride || propertyAnchor;
      const style = typeof styleOrPlot === 'string' ? styleOrPlot : 'oblique';
      const plotOverride = typeof styleOrPlot === 'object' ? styleOrPlot : maybePlot;

      const isPlot = Boolean(plotOverride);
      const target = plotOverride?.anchorCentroid || [activeAnchor.lng, activeAnchor.lat];

      setCesiumViewStyle(style);
      setSelectedLocation({
        lng: target[0],
        lat: target[1],
        label: isPlot ? `Plot ${plotOverride.plotNumber}` : activeAnchor.label,
        isAnchor: true,
      });

      const presetZoom = isPlot ? 19.0 : style === 'topdown' ? 18.0 : 18.0;
      const rangeMeters = isPlot
        ? 75
        : style === 'lowAngle'
          ? 155
          : style === 'topdown'
            ? 255
            : 225;
      const pitchDeg =
        style === 'topdown' ? -90 : style === 'lowAngle' ? -20 : isPlot ? -36 : -40;
      const headingDeg = style === 'lowAngle' ? 28 : style === 'topdown' ? 0 : -22;

      applyViewUpdate({
        lng: target[0],
        lat: target[1],
        zoom: presetZoom,
        altitudeMeters: rangeMeters,
        rangeMeters,
        pitchDeg,
        headingDeg,
        useOrbitTarget: true,
        instant,
        scaleKey: isPlot ? 'plot' : 'property',
        source: 'preset',
      });
    },
    [applyViewUpdate, claimDriver, propertyAnchor]
  );

  const updatePropertyAnchor = useCallback(
    ({
      lng,
      lat,
      bearingDeg = propertyAnchor.bearingDeg,
      flyTo = false,
      keepMoveMode = false,
    }) => {
      const nextLng = Number(Number(lng).toFixed(6));
      const nextLat = Number(Number(lat).toFixed(6));
      const nextBearing = Number.isFinite(Number(bearingDeg)) ? Number(bearingDeg) : 0;
      if (!Number.isFinite(nextLng) || !Number.isFinite(nextLat)) return;

      const nextAnchor = {
        ...DEMO_PROPERTY_LOCATION,
        lng: Math.min(180, Math.max(-180, nextLng)),
        lat: Math.min(85, Math.max(-85, nextLat)),
        bearingDeg: nextBearing,
        isCustomAnchor: true,
      };
      setPropertyAnchor(nextAnchor);
      if (!keepMoveMode) {
        setAdminMoveMode(null);
      }

      try {
        window.localStorage.setItem(
          ANCHOR_STORAGE_KEY,
          JSON.stringify({
            lng: nextAnchor.lng,
            lat: nextAnchor.lat,
            bearingDeg: nextAnchor.bearingDeg,
          })
        );
      } catch {
        // Ignore storage write error
      }

      if (flyTo) {
        focusProperty('oblique', null, nextAnchor, { instant: true });
      }
    },
    [propertyAnchor.bearingDeg, focusProperty]
  );

  const nudgePropertyAnchor = useCallback(
    (deltaEastMeters = 0, deltaNorthMeters = 0) => {
      const latRad = (propertyAnchor.lat * Math.PI) / 180;
      const nextLat = propertyAnchor.lat + Number(deltaNorthMeters) / 110574.2727;
      const nextLng =
        propertyAnchor.lng + Number(deltaEastMeters) / (111319.49079 * Math.cos(latRad));
      updatePropertyAnchor({
        lng: nextLng,
        lat: nextLat,
        bearingDeg: propertyAnchor.bearingDeg,
        flyTo: false,
        keepMoveMode: true,
      });
    },
    [propertyAnchor, updatePropertyAnchor]
  );

  const resetPropertyAnchor = useCallback(
    (options = {}) => {
      const { flyTo = true, keepMoveMode = false } = options || {};
      try {
        window.localStorage.removeItem(ANCHOR_STORAGE_KEY);
      } catch {
        // Ignore
      }
      const base = { ...DEMO_PROPERTY_LOCATION, isCustomAnchor: false };
      setPropertyAnchor(base);
      if (!keepMoveMode) {
        setAdminMoveMode(null);
      }
      if (flyTo) {
        focusProperty('oblique', null, base, { instant: true });
      }
    },
    [focusProperty]
  );

  const cycleMapStyle = useCallback(() => {
    setMapStyleMode((prev) => {
      if (prev === 'satellite') return 'satellite-clean';
      if (prev === 'satellite-clean') return 'streets';
      return 'satellite';
    });
  }, []);

  const zoomBy = useCallback(
    (delta) => {
      claimDriver('preset', 500);
      applyViewUpdate({
        zoomDelta: delta,
        useOrbitTarget: isNearPropertyScale,
        source: 'toolbar-zoom',
      });
    },
    [applyViewUpdate, claimDriver, isNearPropertyScale]
  );

  const resetToWorld = useCallback(() => {
    claimDriver('preset', 1500);
    setCesiumViewStyle('oblique');
    setSelectedLocation({
      lng: propertyAnchor.lng,
      lat: propertyAnchor.lat,
      label: propertyAnchor.label,
      isAnchor: true,
    });
    applyViewUpdate({
      ...INITIAL_WORLD,
      source: 'preset',
    });
  }, [applyViewUpdate, propertyAnchor]);

  const value = useMemo(
    () => ({
      propertyAnchor,
      adminMoveMode,
      setAdminMoveMode,
      dragPreviewDelta,
      setDragPreviewDelta,
      updatePropertyAnchor,
      nudgePropertyAnchor,
      resetPropertyAnchor,
      viewState,
      scaleKey,
      selectedLocation,
      setSelectedLocation,
      selectGeoPoint,
      setPointerCoords,
      subscribeTelemetry,
      getTelemetrySnapshot,
      subscribePointer,
      getPointerSnapshot,
      mapStyleMode,
      setMapStyleMode,
      cycleMapStyle,
      appMode,
      setAppMode,
      mobilePanel,
      setMobilePanel,
      cesiumViewStyle,
      setCesiumViewStyle,
      isNearPropertyScale,
      isEngineNearProperty,
      showRoute,
      setShowRoute,
      claimDriver,
      canEmitFrom,
      reportCameraTelemetry,
      syncFromMap,
      navigateToPreset,
      focusCoordinates,
      focusProperty,
      zoomBy,
      resetToWorld,
    }),
    [
      propertyAnchor,
      adminMoveMode,
      dragPreviewDelta,
      updatePropertyAnchor,
      nudgePropertyAnchor,
      resetPropertyAnchor,
      viewState,
      scaleKey,
      selectedLocation,
      selectGeoPoint,
      setPointerCoords,
      subscribeTelemetry,
      getTelemetrySnapshot,
      subscribePointer,
      getPointerSnapshot,
      mapStyleMode,
      cycleMapStyle,
      appMode,
      mobilePanel,
      cesiumViewStyle,
      isNearPropertyScale,
      isEngineNearProperty,
      showRoute,
      claimDriver,
      canEmitFrom,
      reportCameraTelemetry,
      syncFromMap,
      navigateToPreset,
      focusCoordinates,
      focusProperty,
      zoomBy,
      resetToWorld,
    ]
  );

  return <SharedMapContext.Provider value={value}>{children}</SharedMapContext.Provider>;
}

export function useSharedMapState() {
  const ctx = useContext(SharedMapContext);
  if (!ctx) {
    throw new Error('useSharedMapState must be used inside SharedMapStateProvider');
  }
  return ctx;
}

export function useHudTelemetry() {
  const { subscribeTelemetry, getTelemetrySnapshot } = useSharedMapState();
  return useSyncExternalStore(subscribeTelemetry, getTelemetrySnapshot, getTelemetrySnapshot);
}

export function usePointerCoords() {
  const { subscribePointer, getPointerSnapshot } = useSharedMapState();
  return useSyncExternalStore(subscribePointer, getPointerSnapshot, getPointerSnapshot);
}
