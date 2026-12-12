import React, { useEffect, useRef, useState } from 'react';
import {
  BoundingSphere,
  Cartesian2,
  Cartesian3,
  Cartographic,
  Color,
  DistanceDisplayCondition,
  HeadingPitchRange,
  HorizontalOrigin,
  Ion,
  JulianDate,
  LabelStyle,
  Math as CesiumMath,
  Matrix4,
  NearFarScalar,
  PinBuilder,
  PolylineGlowMaterialProperty,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  ShadowMode,
  VerticalOrigin,
  Viewer,
} from 'cesium';
import {
  AlertTriangle,
  Compass,
  Eye,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  RotateCw,
} from 'lucide-react';
import {
  DEMO_PROPERTY_LOCATION,
  TILE_PROVIDERS,
} from '../config/mapConfig';
import { useSharedMapState } from '../context/SharedMapState';
import { isCoarseOrMobileViewport } from '../utils/mobilePerf';
import { applyCesiumSatelliteLayers } from './SatelliteLayer';
import { applyCesiumTerrain } from './TerrainLayer';
import CesiumVentureLayer from './CesiumVentureLayer';
import { buildEnuFrame, localXZToWGS84Cartesian } from '../utils/geojsonNormalizer';

const ROUTE_ORIGIN = [78.4294, 17.2403];

function computeDetailTier(altitudeMeters, mobilePerf) {
  if (altitudeMeters < (mobilePerf ? 4500 : 28000)) return 'near';
  if (altitudeMeters < (mobilePerf ? 120000 : 250000)) return 'preload';
  return 'far';
}

export default function CesiumGlobe({
  plots,
  roads,
  parks,
  ventureBounds,
  layoutObjects,
  selectedPlotNumber,
  hoveredPlotNumber,
  matchingPlotSet,
  isFilterActive,
  onSelectPlot,
  onHoverPlot,
  onRelocatePlot,
  isVisible = true,
}) {
  const containerRef = useRef(null);
  const viewerRef = useRef(null);
  const propertyEntityRef = useRef(null);
  const selectedEntityRef = useRef(null);
  const routeEntityRef = useRef(null);
  const dragPreviewEntityRef = useRef(null);
  const cesiumDragRef = useRef(null);
  const compassIconRef = useRef(null);
  const isProgrammaticRef = useRef(false);
  const programTimerRef = useRef(null);
  const lastCameraEmitRef = useRef(0);
  const lastHoverPickMsRef = useRef(0);
  const lastAppliedSeqRef = useRef(0);
  const lastHoveredPlotRef = useRef(null);
  const initialStyleAppliedRef = useRef(false);
  const terrainHeightRef = useRef(0);
  const isVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;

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
    cesiumViewStyle,
    showRoute,
    reportCameraTelemetry,
    focusProperty,
    resetToWorld,
    setPointerCoords,
  } = useSharedMapState();

  const initialMobilePerf = isCoarseOrMobileViewport();
  const isTiltedRef = useRef((viewState.pitchDeg ?? -90) > -75);
  const isCesiumNearPropRef = useRef(viewState.altitudeMeters < 2500);
  const detailTierRef = useRef(computeDetailTier(viewState.altitudeMeters, initialMobilePerf));

  const [viewerReady, setViewerReady] = useState(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [globeNotice, setGlobeNotice] = useState(null);
  const [terrainLabel, setTerrainLabel] = useState('WGS84 Ellipsoid');
  const [isTilted, setIsTilted] = useState(isTiltedRef.current);
  const [isCesiumNearProperty, setIsCesiumNearProperty] = useState(isCesiumNearPropRef.current);
  const [detailTier, setDetailTier] = useState(detailTierRef.current);
  const [isDraggingPlots, setIsDraggingPlots] = useState(false);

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
  const onHoverPlotRef = useRef(onHoverPlot);
  onHoverPlotRef.current = onHoverPlot;
  const reportTelemetryRef = useRef(reportCameraTelemetry);
  reportTelemetryRef.current = reportCameraTelemetry;
  const selectGeoPointRef = useRef(selectGeoPoint);
  selectGeoPointRef.current = selectGeoPoint;
  const focusPropertyRef = useRef(focusProperty);
  focusPropertyRef.current = focusProperty;
  const setPointerCoordsRef = useRef(setPointerCoords);
  setPointerCoordsRef.current = setPointerCoords;

  const markProgrammatic = (ms = 1150) => {
    isProgrammaticRef.current = true;
    if (programTimerRef.current) clearTimeout(programTimerRef.current);
    programTimerRef.current = setTimeout(() => {
      isProgrammaticRef.current = false;
    }, ms);
  };

  // Extract ground-center target + slant range so tilted wheel zoom/orbit stays perfectly aligned with 2D map
  const readCameraCenterMetrics = (viewer) => {
    const canvas = viewer.scene.canvas;
    const eyeCarto = viewer.camera.positionCartographic;
    if (!eyeCarto) return null;

    let lng = CesiumMath.toDegrees(eyeCarto.longitude);
    let lat = CesiumMath.toDegrees(eyeCarto.latitude);
    let rangeMeters = Math.max(18, eyeCarto.height);

    if (canvas && eyeCarto.height < 350000) {
      const centerPx = new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
      const ray = viewer.camera.getPickRay(centerPx);
      const groundCart = ray
        ? viewer.scene.globe.pick(ray, viewer.scene) || viewer.camera.pickEllipsoid(centerPx)
        : null;
      if (groundCart) {
        const gCarto = Cartographic.fromCartesian(groundCart);
        lng = CesiumMath.toDegrees(gCarto.longitude);
        lat = CesiumMath.toDegrees(gCarto.latitude);
        rangeMeters = Math.max(18, Cartesian3.distance(viewer.camera.positionWC, groundCart));
      }
    }

    return {
      lng,
      lat,
      altitudeMeters: rangeMeters,
      rangeMeters,
    };
  };

  // 1. Initialize Single Continuous CesiumJS Globe + Geographical Venture Engine
  useEffect(() => {
    if (!containerRef.current || viewerRef.current) return;

    if (TILE_PROVIDERS.cesiumIonToken) {
      Ion.defaultAccessToken = TILE_PROVIDERS.cesiumIonToken;
    }

    let viewer;
    try {
      const mobilePerf = isCoarseOrMobileViewport();
      const hiddenCreditContainer = document.createElement('div');
      hiddenCreditContainer.style.display = 'none';

      viewer = new Viewer(containerRef.current, {
        baseLayer: false,
        animation: false,
        baseLayerPicker: false,
        creditContainer: hiddenCreditContainer,
        fullscreenButton: false,
        geocoder: false,
        homeButton: false,
        infoBox: false,
        sceneModePicker: false,
        selectionIndicator: false,
        timeline: false,
        navigationHelpButton: false,
        navigationInstructionsInitiallyVisible: false,
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
        shadows: !mobilePerf,
        terrainShadows: mobilePerf ? ShadowMode.DISABLED : ShadowMode.ENABLED,
      });

      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      if (mobilePerf) {
        viewer.useBrowserRecommendedResolution = false;
        viewer.resolutionScale = dpr > 1.4 ? 1.4 / dpr : 1.0;
      } else {
        viewer.useBrowserRecommendedResolution = true;
        viewer.resolutionScale = 1.0;
      }
      viewer.scene.msaaSamples = 1;
      if (viewer.scene.postProcessStages?.fxaa) {
        viewer.scene.postProcessStages.fxaa.enabled = !mobilePerf;
      }

      // Space, sky atmosphere & daylight sun (~12:15 PM IST over India)
      viewer.scene.backgroundColor = Color.BLACK;
      if (viewer.scene.skyBox) viewer.scene.skyBox.show = true;
      if (viewer.scene.sun) viewer.scene.sun.show = !mobilePerf;
      if (viewer.scene.moon) viewer.scene.moon.show = !mobilePerf;
      if (viewer.scene.skyAtmosphere) viewer.scene.skyAtmosphere.show = true;
      if (viewer.scene.fog) viewer.scene.fog.enabled = !mobilePerf;

      viewer.clock.currentTime = JulianDate.fromIso8601('2026-04-15T06:45:00Z');
      viewer.scene.globe.baseColor = Color.fromCssColorString('#081726');
      viewer.scene.globe.enableLighting = false;
      viewer.scene.globe.depthTestAgainstTerrain = true;
      viewer.scene.globe.maximumScreenSpaceError = mobilePerf ? 2.4 : 1.4;
      viewer.scene.globe.tileCacheSize = mobilePerf ? 50 : 120;

      // Prevent camera clipping through terrain + responsive smooth wheel/touch zoom
      const ctrl = viewer.scene.screenSpaceCameraController;
      ctrl.enableInputs = true;
      ctrl.enableZoom = true;
      ctrl.enableTilt = true;
      ctrl.enableRotate = true;
      ctrl.enableTranslate = true;
      ctrl.enableCollisionDetection = true;
      ctrl.minimumZoomDistance = 12;
      ctrl.maximumZoomDistance = 28000000;
      ctrl.zoomFactor = 3.2;
      ctrl.inertiaZoom = 0.4;
      ctrl.inertiaSpin = 0.7;
      ctrl.inertiaTranslate = 0.7;
      viewer.scene.pickTranslucentDepth = false;

      applyCesiumSatelliteLayers(viewer, mapStyleMode, (msg) => {
        if (!viewer.isDestroyed()) setGlobeNotice(msg);
      });
      applyCesiumTerrain(viewer, (label) => {
        if (!viewer.isDestroyed()) setTerrainLabel(label);
      });

      const syncCameraUiState = (altMeters, pitchDegVal, headingRadVal = 0) => {
        if (compassIconRef.current) {
          const deg = Math.round(((CesiumMath.toDegrees(headingRadVal) % 360) + 360) % 360);
          compassIconRef.current.style.transform = `rotate(${-deg}deg)`;
        }
        const tiltedNow = pitchDegVal > -75;
        if (tiltedNow !== isTiltedRef.current) {
          isTiltedRef.current = tiltedNow;
          setIsTilted(tiltedNow);
        }
        const nearPropNow = altMeters < 2500;
        if (nearPropNow !== isCesiumNearPropRef.current) {
          isCesiumNearPropRef.current = nearPropNow;
          setIsCesiumNearProperty(nearPropNow);
        }
        const tierNow = computeDetailTier(altMeters, mobilePerf);
        if (tierNow !== detailTierRef.current) {
          detailTierRef.current = tierNow;
          setDetailTier(tierNow);
        }
      };

      markProgrammatic(650);
      lastAppliedSeqRef.current = viewState.seq;
      if (viewState.useOrbitTarget) {
        const targetCart = Cartesian3.fromDegrees(
          viewState.lng,
          viewState.lat,
          terrainHeightRef.current
        );
        const hpr = new HeadingPitchRange(
          CesiumMath.toRadians(viewState.headingDeg || 0),
          CesiumMath.toRadians(viewState.pitchDeg ?? -40),
          viewState.rangeMeters || viewState.altitudeMeters
        );
        viewer.camera.lookAt(targetCart, hpr);
        viewer.camera.lookAtTransform(Matrix4.IDENTITY);
      } else {
        viewer.camera.setView({
          destination: Cartesian3.fromDegrees(
            viewState.lng,
            viewState.lat,
            viewState.altitudeMeters
          ),
          orientation: {
            heading: CesiumMath.toRadians(viewState.headingDeg || 0),
            pitch: CesiumMath.toRadians(viewState.pitchDeg ?? -90),
            roll: 0,
          },
        });
      }
      syncCameraUiState(
        viewState.altitudeMeters,
        viewState.pitchDeg ?? -90,
        CesiumMath.toRadians(viewState.headingDeg || 0)
      );
      viewer.useDefaultRenderLoop = Boolean(isVisibleRef.current);

      const pinBuilder = new PinBuilder();
      const propCanvas = pinBuilder.fromText(
        'EM',
        Color.fromCssColorString('#00C853'),
        44
      );
      const selCanvas = pinBuilder.fromColor(
        Color.fromCssColorString('#38bdf8'),
        36
      );

      // Dynamic Venture Anchor Pin (visible cleanly from World -> Regional before transitioning into full 3D parcels)
      propertyEntityRef.current = viewer.entities.add({
        id: 'emerald-meadows-pin',
        position: Cartesian3.fromDegrees(
          activeAnchor.lng,
          activeAnchor.lat,
          20
        ),
        billboard: {
          image: propCanvas.toDataURL(),
          verticalOrigin: VerticalOrigin.BOTTOM,
          scaleByDistance: new NearFarScalar(800, 1.0, 22000000, 0.72),
          distanceDisplayCondition: new DistanceDisplayCondition(900, 25000000),
        },
        label: {
          text: 'Emerald Meadows (Demo Venture)',
          font: 'bold 12px Inter, sans-serif',
          fillColor: Color.WHITE,
          outlineColor: Color.fromCssColorString('#064e3b'),
          outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: VerticalOrigin.TOP,
          pixelOffset: new Cartesian2(0, 6),
          distanceDisplayCondition: new DistanceDisplayCondition(900, 22000000),
        },
      });

      // Synchronized Geo Marker when clicking non-anchor points on Earth
      selectedEntityRef.current = viewer.entities.add({
        id: 'synced-selection-pin',
        show: false,
        position: Cartesian3.fromDegrees(
          activeAnchor.lng,
          activeAnchor.lat,
          22
        ),
        billboard: {
          image: selCanvas.toDataURL(),
          verticalOrigin: VerticalOrigin.BOTTOM,
          scaleByDistance: new NearFarScalar(500, 0.95, 22000000, 0.65),
        },
        label: {
          text: 'Selected Location',
          font: '600 11px Inter, sans-serif',
          fillColor: Color.fromCssColorString('#e0f2fe'),
          outlineColor: Color.fromCssColorString('#0c4a6e'),
          outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE,
          horizontalOrigin: HorizontalOrigin.LEFT,
          pixelOffset: new Cartesian2(14, -22),
          distanceDisplayCondition: new DistanceDisplayCondition(0, 20000000),
        },
      });

      // Access Route Polyline clamped directly to globe terrain
      routeEntityRef.current = viewer.entities.add({
        id: 'venture-access-route',
        show: false,
        polyline: {
          positions: Cartesian3.fromDegreesArray([
            ROUTE_ORIGIN[0],
            ROUTE_ORIGIN[1],
            activeAnchor.lng + 0.015,
            activeAnchor.lat + 0.004,
            activeAnchor.lng,
            activeAnchor.lat,
          ]),
          width: 4,
          clampToGround: true,
          material: new PolylineGlowMaterialProperty({
            glowPower: 0.25,
            color: Color.fromCssColorString('#00e676'),
          }),
        },
      });

      // Interactive Screen-Space Picking + Direct Admin Plot Dragging
      const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);

      const pickGroundLngLat = (screenPos) => {
        const ray = viewer.camera.getPickRay(screenPos);
        const cart = ray
          ? viewer.scene.globe.pick(ray, viewer.scene) ||
            viewer.camera.pickEllipsoid(screenPos)
          : null;
        if (!cart) return null;
        const c = Cartographic.fromCartesian(cart);
        return {
          lng: CesiumMath.toDegrees(c.longitude),
          lat: CesiumMath.toDegrees(c.latitude),
        };
      };

      const finishCesiumDrag = () => {
        const sess = cesiumDragRef.current;
        if (!sess) return;
        cesiumDragRef.current = null;
        setIsDraggingPlots(false);

        if (!viewer.isDestroyed()) {
          const ctrlNow = viewer.scene.screenSpaceCameraController;
          if (adminMoveModeRef.current === 'venture') {
            ctrlNow.enableRotate = false;
            ctrlNow.enableTranslate = false;
            ctrlNow.enableTilt = false;
          } else {
            ctrlNow.enableRotate = true;
            ctrlNow.enableTranslate = true;
            ctrlNow.enableTilt = true;
          }
        }

        if (sess.moved && (Math.abs(sess.lastDLng) > 1e-8 || Math.abs(sess.lastDLat) > 1e-8)) {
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

      window.addEventListener('mouseup', finishCesiumDrag);

      handler.setInputAction((movement) => {
        if (viewer.isDestroyed()) return;
        const moveMode = adminMoveModeRef.current;
        if (!moveMode) return;

        const start = pickGroundLngLat(movement.position);
        if (!start) return;

        if (moveMode === 'venture') {
          const ctrlNow = viewer.scene.screenSpaceCameraController;
          ctrlNow.enableRotate = false;
          ctrlNow.enableTranslate = false;
          ctrlNow.enableTilt = false;
          cesiumDragRef.current = {
            mode: 'venture',
            startLng: start.lng,
            startLat: start.lat,
            lastDLng: 0,
            lastDLat: 0,
            moved: false,
          };
          setIsDraggingPlots(true);
        } else if (moveMode === 'plot') {
          const picked = viewer.scene.pick(movement.position);
          const plotNum = picked?.id?.properties?.plotNumber?.getValue?.();
          if (plotNum) {
            const ctrlNow = viewer.scene.screenSpaceCameraController;
            ctrlNow.enableRotate = false;
            ctrlNow.enableTranslate = false;
            ctrlNow.enableTilt = false;
            onSelectPlotRef.current?.(plotNum);
            cesiumDragRef.current = {
              mode: 'plot',
              targetPlotNumber: plotNum,
              startLng: start.lng,
              startLat: start.lat,
              lastDLng: 0,
              lastDLat: 0,
              moved: false,
            };
            setIsDraggingPlots(true);
          }
        }
      }, ScreenSpaceEventType.LEFT_DOWN);

      handler.setInputAction(() => {
        finishCesiumDrag();
      }, ScreenSpaceEventType.LEFT_UP);

      handler.setInputAction((movement) => {
        if (viewer.isDestroyed()) return;
        if (adminMoveModeRef.current || cesiumDragRef.current) return;

        const picked = viewer.scene.pick(movement.position);
        const pickedId = picked?.id?.id;

        if (pickedId === 'emerald-meadows-pin') {
          focusPropertyRef.current?.('oblique');
          return;
        }

        const plotNum = picked?.id?.properties?.plotNumber?.getValue?.();
        if (plotNum) {
          onSelectPlotRef.current?.(plotNum);
          return;
        }

        const ray = viewer.camera.getPickRay(movement.position);
        const cartesian = ray ? viewer.scene.globe.pick(ray, viewer.scene) : null;
        if (cartesian) {
          const carto = Cartographic.fromCartesian(cartesian);
          const lng = CesiumMath.toDegrees(carto.longitude);
          const lat = CesiumMath.toDegrees(carto.latitude);
          selectGeoPointRef.current?.({ lng, lat });
        }
      }, ScreenSpaceEventType.LEFT_CLICK);

      handler.setInputAction((movement) => {
        if (viewer.isDestroyed()) return;

        if (cesiumDragRef.current) {
          const cur = pickGroundLngLat(movement.endPosition);
          if (cur) {
            const dLng = cur.lng - cesiumDragRef.current.startLng;
            const dLat = cur.lat - cesiumDragRef.current.startLat;
            cesiumDragRef.current.lastDLng = dLng;
            cesiumDragRef.current.lastDLat = dLat;
            if (Math.abs(dLng) > 1e-8 || Math.abs(dLat) > 1e-8) {
              cesiumDragRef.current.moved = true;
            }
            setDragPreviewDeltaRef.current?.({
              dLng,
              dLat,
              targetPlotNumber:
                cesiumDragRef.current.mode === 'plot'
                  ? cesiumDragRef.current.targetPlotNumber
                  : null,
            });
            viewer.scene.requestRender();
          }
          return;
        }

        // Skip expensive synchronous WebGL pick framebuffer reads on mobile/touch or rapid sweeps
        if (mobilePerf) return;
        const nowHover = performance.now();
        if (nowHover - lastHoverPickMsRef.current < 70) return;
        lastHoverPickMsRef.current = nowHover;

        const picked = viewer.scene.pick(movement.endPosition);
        const plotNum = picked?.id?.properties?.plotNumber?.getValue?.() || null;
        if (lastHoveredPlotRef.current !== plotNum) {
          lastHoveredPlotRef.current = plotNum;
          viewer.scene.canvas.style.cursor = plotNum ? 'pointer' : '';
          onHoverPlotRef.current?.(plotNum);
        }

        const ray = viewer.camera.getPickRay(movement.endPosition);
        const cartesian = ray ? viewer.scene.globe.pick(ray, viewer.scene) : null;
        if (cartesian) {
          const carto = Cartographic.fromCartesian(cartesian);
          setPointerCoordsRef.current?.({
            lng: CesiumMath.toDegrees(carto.longitude),
            lat: CesiumMath.toDegrees(carto.latitude),
          });
        }
      }, ScreenSpaceEventType.MOUSE_MOVE);

      const onUserCesiumInput = () => {
        if (isProgrammaticRef.current) {
          viewer.camera.cancelFlight?.();
          isProgrammaticRef.current = false;
          if (programTimerRef.current) {
            clearTimeout(programTimerRef.current);
            programTimerRef.current = null;
          }
        }
      };
      const domEl = containerRef.current;
      domEl.addEventListener('wheel', onUserCesiumInput, { capture: true, passive: true });
      domEl.addEventListener('pointerdown', onUserCesiumInput, { capture: true, passive: true });
      domEl.addEventListener('touchstart', onUserCesiumInput, { capture: true, passive: true });

      const moveThrottleMs = mobilePerf ? 115 : 85;
      const handleCameraMove = () => {
        if (viewer.isDestroyed()) return;
        const pitchDeg = CesiumMath.toDegrees(viewer.camera.pitch);
        const metrics = readCameraCenterMetrics(viewer);
        const alt = metrics?.altitudeMeters ?? Math.max(18, viewer.camera.positionCartographic?.height || 0);
        syncCameraUiState(alt, pitchDeg, viewer.camera.heading);

        if (isProgrammaticRef.current) return;
        const now = performance.now();
        if (now - lastCameraEmitRef.current < moveThrottleMs) return;
        lastCameraEmitRef.current = now;

        if (metrics) reportTelemetryRef.current?.('cesium', metrics);
      };

      const handleMoveEnd = () => {
        if (viewer.isDestroyed()) return;
        const pitchDeg = CesiumMath.toDegrees(viewer.camera.pitch);
        if (isProgrammaticRef.current) {
          isProgrammaticRef.current = false;
          if (programTimerRef.current) {
            clearTimeout(programTimerRef.current);
            programTimerRef.current = null;
          }
          const eyeAlt = Math.max(18, viewer.camera.positionCartographic?.height || 0);
          syncCameraUiState(eyeAlt, pitchDeg, viewer.camera.heading);
          return;
        }
        const metrics = readCameraCenterMetrics(viewer);
        if (metrics) {
          syncCameraUiState(metrics.altitudeMeters, pitchDeg, viewer.camera.heading);
          reportTelemetryRef.current?.('cesium', metrics);
        }
      };

      viewer.camera.percentageChanged = mobilePerf ? 0.06 : 0.04;
      viewer.camera.changed.addEventListener(handleCameraMove);
      viewer.camera.moveEnd.addEventListener(handleMoveEnd);

      let lastTileRenderMs = 0;
      const removeTileProgressListener = viewer.scene.globe.tileLoadProgressEvent.addEventListener(
        (queuedTileCount) => {
          if (viewer.isDestroyed() || !isVisibleRef.current) return;
          const now = performance.now();
          if (queuedTileCount === 0 || now - lastTileRenderMs >= 140) {
            lastTileRenderMs = now;
            viewer.scene.requestRender();
          }
        }
      );

      viewerRef.current = viewer;
      setViewerReady(viewer);
      setIsLoaded(true);
      viewer.scene.requestRender();

      const ro = new ResizeObserver((entries) => {
        if (viewer.isDestroyed()) return;
        const rect = entries?.[0]?.contentRect;
        const hasSize = !rect || (rect.width > 0 && rect.height > 0);
        if (!hasSize || !isVisibleRef.current) {
          viewer.useDefaultRenderLoop = false;
          return;
        }
        viewer.useDefaultRenderLoop = true;
        markProgrammatic(600);
        viewer.resize();
        viewer.scene.requestRender();
      });
      ro.observe(containerRef.current);

      return () => {
        ro.disconnect();
        if (typeof removeTileProgressListener === 'function') removeTileProgressListener();
        window.removeEventListener('mouseup', finishCesiumDrag);
        domEl.removeEventListener('wheel', onUserCesiumInput, { capture: true });
        domEl.removeEventListener('pointerdown', onUserCesiumInput, { capture: true });
        domEl.removeEventListener('touchstart', onUserCesiumInput, { capture: true });
        if (programTimerRef.current) clearTimeout(programTimerRef.current);
        handler.destroy();
        if (!viewer.isDestroyed()) viewer.destroy();
        viewerRef.current = null;
        setViewerReady(null);
      };
    } catch (err) {
      setGlobeNotice(
        `Cesium WebGL globe initialization warning: ${err?.message || 'WebGL context error'}`
      );
      setIsLoaded(true);
    }
  }, []);

  // 1B. Suspend WebGL render loop immediately when hidden (e.g. mobile 2D tab)
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    if (!isVisible) {
      viewer.useDefaultRenderLoop = false;
      return;
    }
    viewer.useDefaultRenderLoop = true;
    const raf = requestAnimationFrame(() => {
      if (!viewer.isDestroyed()) {
        markProgrammatic(350);
        viewer.resize();
        viewer.scene.requestRender();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isVisible]);

  // 2. Style Switch (Satellite / Satellite Clean / Streets)
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    if (!initialStyleAppliedRef.current) {
      initialStyleAppliedRef.current = true;
      return;
    }
    setGlobeNotice(null);
    applyCesiumSatelliteLayers(viewer, mapStyleMode, (msg) => {
      if (!viewer.isDestroyed()) setGlobeNotice(msg);
    });
    viewer.scene.requestRender();
  }, [mapStyleMode]);

  // 3. Synchronize Globe Camera ONLY on explicit SharedMapState preset/focus actions (independent of 2D scrolling)
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    if (viewState.seq === lastAppliedSeqRef.current) return;
    lastAppliedSeqRef.current = viewState.seq;

    if (viewState.source === 'cesium') return;

    const mobilePerf = isCoarseOrMobileViewport();
    const nearNow = viewState.altitudeMeters < 2500;
    if (nearNow !== isCesiumNearPropRef.current) {
      isCesiumNearPropRef.current = nearNow;
      setIsCesiumNearProperty(nearNow);
    }
    const tierNow = computeDetailTier(viewState.altitudeMeters, mobilePerf);
    if (tierNow !== detailTierRef.current) {
      detailTierRef.current = tierNow;
      setDetailTier(tierNow);
    }

    if (
      isVisibleRef.current &&
      containerRef.current &&
      containerRef.current.clientWidth > 0 &&
      containerRef.current.clientHeight > 0
    ) {
      markProgrammatic(450);
      viewer.useDefaultRenderLoop = true;
      viewer.resize();
    }

    const currentMetrics = readCameraCenterMetrics(viewer);
    if (currentMetrics && !viewState.useOrbitTarget && !viewState.instant) {
      const dLng = Math.abs(currentMetrics.lng - viewState.lng);
      const dLat = Math.abs(currentMetrics.lat - viewState.lat);
      const dAltRatio =
        Math.abs(currentMetrics.altitudeMeters - viewState.altitudeMeters) /
        Math.max(50, viewState.altitudeMeters);

      if (dLng < 0.00001 && dLat < 0.00001 && dAltRatio < 0.02) return;
    }

    const isInteractiveFollow = viewState.source === 'maplibre';

    if (viewState.useOrbitTarget && !isInteractiveFollow) {
      const targetCartesian = Cartesian3.fromDegrees(
        viewState.lng,
        viewState.lat,
        terrainHeightRef.current
      );
      const hpr = new HeadingPitchRange(
        CesiumMath.toRadians(viewState.headingDeg || 0),
        CesiumMath.toRadians(viewState.pitchDeg ?? -40),
        viewState.rangeMeters || viewState.altitudeMeters
      );

      if (viewState.instant) {
        // Instant zero-animation jump straight onto the venture plots
        markProgrammatic(260);
        viewer.camera.cancelFlight?.();
        viewer.camera.lookAt(targetCartesian, hpr);
        viewer.camera.lookAtTransform(Matrix4.IDENTITY);
        viewer.scene.requestRender();
      } else {
        const sphere = new BoundingSphere(targetCartesian, 12);
        markProgrammatic(1300);
        viewer.camera.flyToBoundingSphere(sphere, {
          offset: hpr,
          duration: 1.05,
          complete: () => {
            isProgrammaticRef.current = false;
          },
          cancel: () => {
            isProgrammaticRef.current = false;
          },
        });
      }
    } else if (isInteractiveFollow) {
      // Cancel any running plot-focus flight & track MapLibre 2D smoothly with zero conflict
      markProgrammatic(220);
      viewer.camera.cancelFlight?.();
      const targetCartesian = Cartesian3.fromDegrees(
        viewState.lng,
        viewState.lat,
        viewState.altitudeMeters < 50000 ? terrainHeightRef.current : 0
      );
      const pitchToKeep =
        viewState.altitudeMeters > 150000
          ? CesiumMath.toRadians(-90)
          : viewer.camera.pitch;
      viewer.camera.lookAt(
        targetCartesian,
        new HeadingPitchRange(
          viewer.camera.heading,
          pitchToKeep,
          Math.max(18, viewState.altitudeMeters)
        )
      );
      viewer.camera.lookAtTransform(Matrix4.IDENTITY);
      viewer.scene.requestRender();
    } else if (viewState.instant) {
      markProgrammatic(260);
      viewer.camera.cancelFlight?.();
      viewer.camera.setView({
        destination: Cartesian3.fromDegrees(
          viewState.lng,
          viewState.lat,
          viewState.altitudeMeters
        ),
        orientation: {
          heading: 0,
          pitch: CesiumMath.toRadians(viewState.pitchDeg ?? -90),
          roll: 0,
        },
      });
      viewer.scene.requestRender();
    } else {
      markProgrammatic(1250);
      viewer.camera.flyTo({
        destination: Cartesian3.fromDegrees(
          viewState.lng,
          viewState.lat,
          viewState.altitudeMeters
        ),
        orientation: {
          heading: 0,
          pitch: CesiumMath.toRadians(viewState.pitchDeg ?? -90),
          roll: 0,
        },
        duration: 1.05,
        complete: () => {
          isProgrammaticRef.current = false;
        },
        cancel: () => {
          isProgrammaticRef.current = false;
        },
      });
    }
  }, [viewState]);

  // 3B. Move Venture Anchor Pin & Access Route polyline dynamically on relocate or live drag
  useEffect(() => {
    const h = terrainHeightRef.current || 0;
    const dLng = dragPreviewDelta && !dragPreviewDelta.targetPlotNumber ? dragPreviewDelta.dLng : 0;
    const dLat = dragPreviewDelta && !dragPreviewDelta.targetPlotNumber ? dragPreviewDelta.dLat : 0;
    const curLng = activeAnchor.lng + dLng;
    const curLat = activeAnchor.lat + dLat;

    if (propertyEntityRef.current) {
      propertyEntityRef.current.position = Cartesian3.fromDegrees(curLng, curLat, h + 20);
    }
    if (routeEntityRef.current?.polyline) {
      routeEntityRef.current.polyline.positions = Cartesian3.fromDegreesArray([
        ROUTE_ORIGIN[0],
        ROUTE_ORIGIN[1],
        curLng + 0.015,
        curLat + 0.004,
        curLng,
        curLat,
      ]);
    }
    viewerRef.current?.scene?.requestRender?.();
  }, [activeAnchor.lng, activeAnchor.lat, dragPreviewDelta]);

  // 3C. Sync Cesium orbit controller & bright 3D drag footprint during direct move mode
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const ctrlNow = viewer.scene.screenSpaceCameraController;
    if (adminMoveMode === 'venture') {
      ctrlNow.enableRotate = false;
      ctrlNow.enableTranslate = false;
      ctrlNow.enableTilt = false;
    } else {
      ctrlNow.enableRotate = true;
      ctrlNow.enableTranslate = true;
      ctrlNow.enableTilt = true;
    }
  }, [adminMoveMode]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    if (!dragPreviewDelta || dragPreviewDelta.targetPlotNumber || !ventureBounds) {
      if (dragPreviewEntityRef.current) {
        dragPreviewEntityRef.current.show = false;
        viewer.scene.requestRender();
      }
      return;
    }

    const previewAnchor = {
      ...activeAnchor,
      lng: activeAnchor.lng + dragPreviewDelta.dLng,
      lat: activeAnchor.lat + dragPreviewDelta.dLat,
    };
    const enu = buildEnuFrame(terrainHeightRef.current || 0, previewAnchor);
    const bearingDeg = previewAnchor.bearingDeg || 0;
    const minX = ventureBounds.minX - 9;
    const maxX = ventureBounds.maxX + 9;
    const minZ = ventureBounds.minZ - 8;
    const maxZ = ventureBounds.maxZ + 8;
    const corners = [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
      [minX, minZ],
    ];
    const positions = corners.map(([x, z]) =>
      localXZToWGS84Cartesian(x, z, (terrainHeightRef.current || 0) + 1.5, enu, bearingDeg)
    );

    if (!dragPreviewEntityRef.current) {
      dragPreviewEntityRef.current = viewer.entities.add({
        id: 'cesium-drag-preview-footprint',
        show: true,
        polyline: {
          positions,
          width: 4,
          material: Color.fromCssColorString('#38bdf8'),
          clampToGround: true,
        },
      });
    } else {
      dragPreviewEntityRef.current.show = true;
      dragPreviewEntityRef.current.polyline.positions = positions;
    }
    viewer.scene.requestRender();
  }, [dragPreviewDelta, activeAnchor, ventureBounds]);

  // 4. Synchronized Selected Location Pin
  useEffect(() => {
    const entity = selectedEntityRef.current;
    if (!entity) return;

    const isSameAsProperty =
      Math.abs(selectedLocation.lng - activeAnchor.lng) < 0.002 &&
      Math.abs(selectedLocation.lat - activeAnchor.lat) < 0.002;

    entity.show = !isSameAsProperty;
    entity.position = Cartesian3.fromDegrees(selectedLocation.lng, selectedLocation.lat, 20);
    if (entity.label) {
      entity.label.text = `${selectedLocation.label || 'Point'} (${selectedLocation.lat.toFixed(3)}°, ${selectedLocation.lng.toFixed(3)}°)`;
    }
    viewerRef.current?.scene?.requestRender?.();
  }, [selectedLocation, activeAnchor.lng, activeAnchor.lat]);

  // 5. Access Route Polyline toggle
  useEffect(() => {
    if (routeEntityRef.current) {
      routeEntityRef.current.show = Boolean(showRoute);
      viewerRef.current?.scene?.requestRender?.();
    }
  }, [showRoute]);

  const handleResetNorth = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    markProgrammatic(650);
    viewer.camera.flyTo({
      destination: viewer.camera.position.clone(),
      orientation: {
        heading: 0,
        pitch: viewer.camera.pitch,
        roll: 0,
      },
      duration: 0.5,
      complete: () => {
        isProgrammaticRef.current = false;
      },
    });
  };

  const handleToggleTilt = () => {
    if (isCesiumNearProperty) {
      focusProperty(isTilted ? 'topdown' : 'oblique');
      return;
    }
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const nextTilted = !isTilted;
    isTiltedRef.current = nextTilted;
    setIsTilted(nextTilted);
    markProgrammatic(650);
    viewer.camera.flyTo({
      destination: viewer.camera.position.clone(),
      orientation: {
        heading: viewer.camera.heading,
        pitch: CesiumMath.toRadians(nextTilted ? -40 : -90),
        roll: 0,
      },
      duration: 0.5,
      complete: () => {
        isProgrammaticRef.current = false;
      },
    });
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-black touch-none overscroll-none">
      <div
        ref={containerRef}
        className={`h-full w-full ${
          isDraggingPlots
            ? 'cursor-grabbing'
            : adminMoveMode
              ? 'cursor-grab'
              : ''
        }`}
        data-testid="cesium-globe-panel"
      />

      {/* Embedded Geographical 3D Real Estate Venture Directly on WGS84 Globe */}
      <CesiumVentureLayer
        viewer={viewerReady}
        propertyAnchor={activeAnchor}
        plots={plots}
        roads={roads}
        parks={parks}
        ventureBounds={ventureBounds}
        layoutObjects={layoutObjects}
        selectedPlotNumber={selectedPlotNumber}
        hoveredPlotNumber={hoveredPlotNumber}
        matchingPlotSet={matchingPlotSet}
        isFilterActive={isFilterActive}
        detailTier={detailTier}
        onTerrainInfoChange={(info) => {
          setTerrainLabel(info);
          const m = String(info).match(/\(([-+]?\d+(?:\.\d+)?)m/);
          if (m) terrainHeightRef.current = Number(m[1]) || 0;
        }}
      />

      {!isLoaded && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-slate-950/92 text-white">
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900/95 px-4 py-2.5 text-xs font-medium shadow-xl">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            Initializing CesiumJS WGS84 Earth Globe...
          </div>
        </div>
      )}

      {/* Top-Left Scale & Terrain Status */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-slate-900/92 md:bg-slate-900/82 px-2.5 py-1 text-[11px] font-semibold text-white shadow md:backdrop-blur-md">
          <Globe className="h-3.5 w-3.5 text-sky-400" />
          <span>
            3D <span className="hidden sm:inline">Earth &amp; Venture </span>Globe
          </span>
        </span>
        <span className="hidden lg:inline-flex items-center rounded-lg border border-white/15 bg-slate-900/85 md:bg-slate-900/75 px-2 py-1 text-[10px] text-slate-300 md:backdrop-blur-md">
          {terrainLabel}
        </span>
      </div>

      {/* Top-Right Compass / Tilt / Focus Venture / Return to Earth Controls */}
      <div
        onWheel={(e) => e.stopPropagation()}
        className="absolute right-3 top-3 z-10 flex items-center gap-1"
      >
        <button
          type="button"
          onClick={handleResetNorth}
          title="Align Globe North Up"
          className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-slate-900/92 md:bg-slate-900/82 px-2 py-1 text-[11px] font-medium text-white shadow md:backdrop-blur-md hover:bg-slate-800 cursor-pointer"
        >
          <Compass
            ref={compassIconRef}
            className="h-3.5 w-3.5 text-emerald-400 transition-transform"
          />
          N
        </button>
        <button
          type="button"
          onClick={handleToggleTilt}
          title="Toggle Camera Tilt"
          className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-slate-900/92 md:bg-slate-900/82 px-2 py-1 text-[11px] font-medium text-white shadow md:backdrop-blur-md hover:bg-slate-800 cursor-pointer"
        >
          <RotateCw className="h-3.5 w-3.5 text-sky-400" />
          <span className="hidden sm:inline">{isTilted ? 'Top' : 'Tilt'}</span>
        </button>
        {isCesiumNearProperty ? (
          <button
            type="button"
            onClick={resetToWorld}
            title="Zoom Back Out to Complete 3D Earth Globe"
            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-700/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow hover:bg-sky-600 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5" />
            World Globe
          </button>
        ) : (
          <button
            type="button"
            onClick={() => focusProperty('oblique')}
            title="Fly Smoothly to 3D Venture on Globe Terrain"
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-700/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow hover:bg-emerald-600 cursor-pointer"
          >
            <MapPin className="h-3.5 w-3.5" />
            Venture 3D
          </button>
        )}
      </div>

      {/* Bottom-Right Architectural 3D Angle Switcher (Visible automatically at Property/Plot Scale) */}
      {isCesiumNearProperty && (
        <div
          onWheel={(e) => e.stopPropagation()}
          className="hidden sm:flex items-center gap-1 absolute bottom-8 right-3 z-20 rounded-xl border border-white/20 bg-slate-900/88 p-1 shadow-xl backdrop-blur-md"
          aria-label="3D Globe Property Camera Angles"
        >
          <button
            type="button"
            onClick={() => focusProperty('oblique')}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
              cesiumViewStyle === 'oblique'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Compass className="h-3 w-3" />
            Oblique 3D
          </button>
          <button
            type="button"
            onClick={() => focusProperty('topdown')}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
              cesiumViewStyle === 'topdown'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Layers className="h-3 w-3" />
            Top-Down
          </button>
          <button
            type="button"
            onClick={() => focusProperty('lowAngle')}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
              cesiumViewStyle === 'lowAngle'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Eye className="h-3 w-3" />
            Low Angle
          </button>
          <button
            type="button"
            onClick={() => focusProperty('oblique')}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-slate-800 hover:text-white border-l border-white/15 pl-2 cursor-pointer"
            title="Fit Entire Property Layout on Earth"
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
        </div>
      )}

      {globeNotice && (
        <div className="absolute bottom-8 left-3 z-10 flex max-w-sm items-start gap-2 rounded-lg border border-amber-400/50 bg-amber-950/92 px-3 py-2 text-[11px] text-amber-100 shadow-lg md:backdrop-blur-md">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{globeNotice}</span>
        </div>
      )}
    </div>
  );
}
