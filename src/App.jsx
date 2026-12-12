import { useState, useRef, useCallback, useEffect, lazy, Suspense, useMemo } from 'react';
import {
  Trees,
  Search,
  Route,
  Box,
  Globe2,
  Map as MapIcon,
  Columns2,
  ShieldCheck,
  X,
  Ruler,
  Undo2,
  Trash2,
  Move,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { DEMO_PROPERTY_LOCATION, GEO_SCALE_PRESETS } from './config/mapConfig';
import { SharedMapStateProvider, useSharedMapState } from './context/SharedMapState';
import { isMobileScreenWidth } from './utils/mobilePerf';
import { usePlotsStore } from './hooks/usePlotsStore';
import { useMeasurement } from './hooks/useMeasurement';
import { haversineDistanceMeters } from './utils/geoUtils';
import { formatAreaSqYardsFromSqMeters } from './utils/formatters';
import { MapToolbar } from './components/MapToolbar';
import { PlotSearch } from './components/PlotSearch';
import { PlotStatistics } from './components/PlotStatistics';
import { PlotFilters } from './components/PlotFilters';
import { PlotDetailsPanel } from './components/PlotDetailsPanel';
import { MapLegend } from './components/MapLegend';
import { CoordinateBar } from './components/CoordinateBar';
import { EnquiryModal } from './components/EnquiryModal';
import { AdminPreviewModal } from './components/AdminPreviewModal';

const DualMapLayout = lazy(() => import('./components/DualMapLayout'));

const ROUTE_ORIGIN = [78.4294, 17.2403];

function formatGeoDistance(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${meters.toFixed(1)} m (${(meters / 0.3048).toFixed(0)} ft)`;
}

function EmeraldMeadowsShell() {
  const {
    scaleKey,
    propertyAnchor,
    adminMoveMode,
    setAdminMoveMode,
    updatePropertyAnchor,
    nudgePropertyAnchor,
    resetPropertyAnchor,
    mapStyleMode,
    cycleMapStyle,
    appMode,
    setAppMode,
    mobilePanel,
    setMobilePanel,
    cesiumViewStyle,
    isNearPropertyScale,
    isEngineNearProperty,
    showRoute,
    setShowRoute,
    navigateToPreset,
    focusProperty,
    zoomBy,
    resetToWorld,
  } = useSharedMapState();

  const {
    validation,
    roads,
    parks,
    ventureBounds,
    anchoredLayoutGeoJSON,
    layoutObjects,
    plots,
    filteredPlots,
    matchingPlotSet,
    isFilterActive,
    statistics,
    selectedPlot,
    selectedPlotNumber,
    hoveredPlotNumber,
    setHoveredPlotNumber,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    sortBy,
    setSortBy,
    selectPlot,
    clearSelection,
    updatePlot,
    addPlot,
    deletePlot,
    resetDemoData,
    hasLocalChanges,
  } = usePlotsStore(propertyAnchor);

  const measurement = useMeasurement();

  const [queryDrawerOpen, setQueryDrawerOpen] = useState(false);
  const [showLegendPopover, setShowLegendPopover] = useState(false);
  const [enquiryPlot, setEnquiryPlot] = useState(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [threeDTab, setThreeDTab] = useState('globe');

  const rootRef = useRef(null);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await (rootRef.current || document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  const handleFocusPlot = useCallback(
    (plotOrNumber) => {
      const plot =
        typeof plotOrNumber === 'string'
          ? plots.find((p) => p.plotNumber === plotOrNumber)
          : plotOrNumber;
      if (!plot) return;

      selectPlot(plot.plotNumber);
      focusProperty('oblique', plot);
      if (appMode === '2d' && !isMobileScreenWidth()) {
        setAppMode('split');
      }
    },
    [plots, selectPlot, focusProperty, appMode, setAppMode]
  );

  const handleSelectPlotFromMap = useCallback(
    (plotNumber) => {
      selectPlot(plotNumber);
    },
    [selectPlot]
  );

  const handleToggle3DHeaderButton = useCallback(() => {
    const mobile = isMobileScreenWidth();
    if (appMode === '3d') {
      if (mobile) {
        setMobilePanel('2d');
        setAppMode('2d');
        return;
      }
      if (isNearPropertyScale) {
        setAppMode('split');
        return;
      }
    }
    setThreeDTab('venture');
    setMobilePanel('3d');
    focusProperty('oblique', null, null, { instant: true });
    setAppMode('3d');
  }, [isNearPropertyScale, appMode, setAppMode, setMobilePanel, focusProperty]);

  const handleGlobeNavigate = useCallback(() => {
    const order = ['world', 'continent', 'country', 'regional', 'property'];
    const baseKey = scaleKey === 'plot' ? 'property' : scaleKey;
    const curIdx = order.indexOf(baseKey);
    const nextKey = order[(curIdx + 1) % order.length];
    navigateToPreset(nextKey);
  }, [scaleKey, navigateToPreset]);

  const routeDistanceMeters = useMemo(() => {
    if (!showRoute) return 0;
    return haversineDistanceMeters(ROUTE_ORIGIN, [
      propertyAnchor?.lng ?? DEMO_PROPERTY_LOCATION.lng,
      propertyAnchor?.lat ?? DEMO_PROPERTY_LOCATION.lat,
    ]);
  }, [showRoute, propertyAnchor?.lng, propertyAnchor?.lat]);

  const handleRelocatePlot = useCallback(
    (plotNumber, deltaEastM, deltaNorthM) => {
      if (!plotNumber) return;
      updatePlot(plotNumber, { deltaEastM, deltaNorthM });
    },
    [updatePlot]
  );

  const handleStartDragMove = useCallback(
    (mode = 'venture') => {
      setAdminMoveMode(mode);
      if (!isNearPropertyScale) {
        focusProperty('oblique', null, null, { instant: true });
      }
    },
    [setAdminMoveMode, isNearPropertyScale, focusProperty]
  );

  const hoveredPlot = hoveredPlotNumber
    ? plots.find((p) => p.plotNumber === hoveredPlotNumber) || null
    : null;

  return (
    <div
      ref={rootRef}
      className="relative w-full h-dvh flex flex-col overflow-hidden bg-slate-950 select-none"
    >
      {/* 1. EMERALD MEADOWS GREEN TOP HEADER */}
      <header className="relative z-30 bg-gradient-to-r from-[#064e3b] via-[#065f46] to-[#047857] text-white border-b border-emerald-400/20 shadow-lg px-3 sm:px-4 py-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Trees className="w-4 h-4 text-emerald-200" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <h1 className="font-display text-sm sm:text-base font-extrabold tracking-tight text-white">
                  Emerald Meadows
                </h1>
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-300/30 text-[9px] font-bold uppercase tracking-wider text-emerald-200">
                  WGS84 Earth + 3D Venture
                </span>
              </div>
              <p
                className="hidden md:block text-[10px] text-emerald-100/80"
                title={DEMO_PROPERTY_LOCATION.disclaimer}
              >
                ENU Geo Anchor: {(propertyAnchor?.lat ?? DEMO_PROPERTY_LOCATION.lat).toFixed(4)}°N,{' '}
                {(propertyAnchor?.lng ?? DEMO_PROPERTY_LOCATION.lng).toFixed(4)}°E (Demo GeoJSON Layout)
              </p>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-1.5 bg-emerald-950/45 border border-emerald-300/20 rounded-xl px-2.5 py-1 text-[11px]">
            <HeaderStatChip
              label="Total"
              count={statistics.total}
              dot="#f8fafc"
              onClick={() => {
                setStatusFilter('all');
                setQueryDrawerOpen(true);
              }}
            />
            <HeaderStatChip
              label="Available"
              count={statistics.available}
              dot="#00C853"
              onClick={() => {
                setStatusFilter('available');
                setQueryDrawerOpen(true);
              }}
            />
            <HeaderStatChip
              label="Booked"
              count={statistics.booked}
              dot="#FFD600"
              onClick={() => {
                setStatusFilter('booked');
                setQueryDrawerOpen(true);
              }}
            />
            <HeaderStatChip
              label="Sold"
              count={statistics.sold}
              dot="#F44336"
              onClick={() => {
                setStatusFilter('sold');
                setQueryDrawerOpen(true);
              }}
            />
            <HeaderStatChip
              label="Registered"
              count={statistics.registered}
              dot="#2196F3"
              onClick={() => {
                setStatusFilter('registered');
                setQueryDrawerOpen(true);
              }}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setQueryDrawerOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                queryDrawerOpen
                  ? 'bg-white text-emerald-900 border-white shadow'
                  : 'bg-emerald-950/45 hover:bg-emerald-950/70 text-white border-emerald-300/25'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Query</span>
            </button>

            <button
              type="button"
              onClick={() => setShowRoute((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                showRoute
                  ? 'bg-sky-500 text-white border-sky-300 shadow'
                  : 'bg-emerald-950/45 hover:bg-emerald-950/70 text-white border-emerald-300/25'
              }`}
            >
              <Route className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Route</span>
            </button>

            <button
              type="button"
              onClick={handleToggle3DHeaderButton}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                isNearPropertyScale && appMode === '3d'
                  ? 'bg-amber-400 text-slate-950 border-amber-200 shadow'
                  : 'bg-emerald-950/45 hover:bg-emerald-950/70 text-white border-emerald-300/25'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D Venture</span>
            </button>

            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              aria-label="Open Admin Preview"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-950/70 hover:bg-slate-950 text-emerald-200 border border-white/15 text-xs font-semibold transition cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Admin</span>
            </button>
          </div>
        </div>

        <div className="xl:hidden mt-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold text-emerald-50/95 bg-emerald-950/35 rounded-lg px-2.5 py-1 overflow-x-auto">
          <span>
            Total: <strong>{statistics.total}</strong>
          </span>
          <span>
            Avail: <strong className="text-emerald-300">{statistics.available}</strong>
          </span>
          <span>
            Booked: <strong className="text-amber-300">{statistics.booked}</strong>
          </span>
          <span>
            Sold: <strong className="text-rose-300">{statistics.sold}</strong>
          </span>
          <span>
            Reg: <strong className="text-sky-300">{statistics.registered}</strong>
          </span>
        </div>
      </header>

      {/* 2. DEDICATED VIEW & CONTINUOUS 6-LEVEL GLOBE NAVIGATION BAR */}
      <div className="relative z-20 shrink-0 bg-slate-900 border-b border-emerald-500/20 px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-slate-800/90 border border-white/10 rounded-xl p-0.5">
          <div className="hidden md:flex items-center gap-0.5">
            <ModePillButton
              active={appMode === '2d'}
              icon={MapIcon}
              label="2D Map"
              onClick={() => {
                setAppMode('2d');
                if (!isEngineNearProperty('2d')) {
                  focusProperty('oblique', null, null, { instant: true });
                }
              }}
            />
            <ModePillButton
              active={appMode === 'split'}
              icon={Columns2}
              label="Split View"
              onClick={() => {
                setAppMode('split');
                if (!isEngineNearProperty('split')) {
                  focusProperty('oblique', null, null, { instant: true });
                }
              }}
            />
            <ModePillButton
              active={appMode === '3d' && threeDTab === 'globe'}
              icon={Globe2}
              label="3D Globe"
              onClick={() => {
                setThreeDTab('globe');
                setAppMode('3d');
                if (!isEngineNearProperty('3d')) {
                  focusProperty('oblique', null, null, { instant: true });
                }
              }}
            />
            <ModePillButton
              active={appMode === '3d' && threeDTab === 'venture'}
              icon={Box}
              label="3D Venture"
              onClick={() => {
                setThreeDTab('venture');
                setAppMode('3d');
                if (!isEngineNearProperty('3d')) {
                  focusProperty('oblique', null, null, { instant: true });
                }
              }}
            />
          </div>

          <div className="flex md:hidden items-center gap-0.5" aria-label="Mobile View Switcher">
            <ModePillButton
              active={appMode === '2d' || (appMode === 'split' && mobilePanel === '2d')}
              icon={MapIcon}
              label="2D"
              onClick={() => {
                setMobilePanel('2d');
                setAppMode('2d');
                if (!isEngineNearProperty('2d')) {
                  focusProperty('oblique', null, null, { instant: true });
                }
              }}
            />
            <ModePillButton
              active={appMode === '3d' || (appMode === 'split' && mobilePanel === '3d')}
              icon={Globe2}
              label="3D"
              onClick={() => {
                setMobilePanel('3d');
                setAppMode('3d');
                if (!isEngineNearProperty('3d')) {
                  focusProperty('oblique', null, null, { instant: true });
                }
              }}
            />
          </div>
        </div>

        {/* Progressive Globe-to-Plot Scale Navigation */}
        <div
          className="flex items-center gap-1 overflow-x-auto max-w-full"
          aria-label="Geographical Scale Navigation"
        >
          {GEO_SCALE_PRESETS.map((preset) => {
            const active =
              scaleKey === preset.key ||
              (preset.key === 'property' && scaleKey === 'plot');
            return (
              <button
                key={preset.key}
                type="button"
                onClick={() => navigateToPreset(preset.key)}
                title={preset.description}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
          {selectedPlot && (
            <button
              type="button"
              onClick={() => handleFocusPlot(selectedPlot)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                scaleKey === 'plot'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'bg-slate-800/80 text-sky-300 hover:bg-slate-700'
              }`}
              title={`Level 6: Focus Plot ${selectedPlot.plotNumber} on Earth Globe`}
            >
              Plot {selectedPlot.plotNumber}
            </button>
          )}
        </div>
      </div>

      {/* 3. MAIN SYNCHRONIZED DUAL-MAP VIEWPORT */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <main className="w-full h-full">
          <Suspense
            fallback={
              <div className="w-full h-full flex items-center justify-center bg-slate-950 text-white">
                <div className="bg-white/95 text-slate-800 px-5 py-3 rounded-2xl shadow-xl flex items-center gap-3">
                  <span className="w-4 h-4 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
                  <span className="text-sm font-semibold">Loading Mapping Engines...</span>
                </div>
              </div>
            }
          >
            <DualMapLayout
              plots={plots}
              roads={roads}
              parks={parks}
              ventureBounds={ventureBounds}
              layoutObjects={layoutObjects}
              anchoredLayoutGeoJSON={anchoredLayoutGeoJSON}
              selectedPlotNumber={selectedPlotNumber}
              hoveredPlotNumber={hoveredPlotNumber}
              matchingPlotSet={matchingPlotSet}
              isFilterActive={isFilterActive}
              measureMode={measurement.isMeasuring ? 'distance' : null}
              measurePointsGeo={measurement.geoPoints}
              onAddMeasureGeoPoint={measurement.addGeoPoint}
              onSelectPlot={handleSelectPlotFromMap}
              onHoverPlot={setHoveredPlotNumber}
              onRelocatePlot={handleRelocatePlot}
              hoveredPlot={hoveredPlot}
            />
          </Suspense>
        </main>

        {/* LEFT TOOLBAR + QUERY DRAWER */}
        <div className="absolute top-13 bottom-3 left-3 z-20 flex items-start gap-2.5 pointer-events-none">
          <MapToolbar
            appMode={appMode}
            isNearPropertyScale={isNearPropertyScale}
            cesiumViewStyle={cesiumViewStyle}
            onToggleCameraStyle={() =>
              focusProperty(cesiumViewStyle === 'topdown' ? 'oblique' : 'topdown')
            }
            onToggleSplitView={() => setAppMode(appMode === 'split' ? '2d' : 'split')}
            mapStyleMode={mapStyleMode}
            onCycleMapStyle={cycleMapStyle}
            isMeasuring={measurement.isMeasuring}
            onToggleMeasure={measurement.toggleMeasuring}
            onPrint={() => window.print()}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
            onZoomIn={() => zoomBy(1.1)}
            onZoomOut={() => zoomBy(-1.1)}
            onResetView={resetToWorld}
            onGlobeNavigate={handleGlobeNavigate}
          />

          {queryDrawerOpen && (
            <aside
              aria-label="Plot Query and Filters"
              onWheel={(e) => e.stopPropagation()}
              className="w-[290px] sm:w-[320px] max-h-full flex flex-col bg-white/98 md:bg-white/95 md:backdrop-blur-xl border border-emerald-900/15 rounded-3xl shadow-2xl overflow-hidden pointer-events-auto"
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-emerald-50/70 shrink-0">
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Plot Query &amp; Inventory
                  </h2>
                  <p className="text-[10px] text-slate-500">
                    Search, filter &amp; focus across 2D &amp; 3D Earth Globe
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQueryDrawerOpen(false)}
                  aria-label="Close query drawer"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3.5 flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar space-y-3.5">
                <PlotSearch
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  filteredPlots={filteredPlots}
                  onSelectAndFocusPlot={handleFocusPlot}
                />

                <PlotStatistics
                  statistics={statistics}
                  activeFilter={statusFilter}
                  onSelectFilter={setStatusFilter}
                />
                <div className="border-t border-slate-100 pt-3">
                  <PlotFilters
                    statusFilter={statusFilter}
                    onStatusChange={setStatusFilter}
                    sortBy={sortBy}
                    onSortChange={setSortBy}
                    filteredPlots={filteredPlots}
                    selectedPlotNumber={selectedPlotNumber}
                    onSelectAndFocusPlot={handleFocusPlot}
                    statistics={statistics}
                  />
                </div>
              </div>
            </aside>
          )}
        </div>

        {/* RIGHT PANEL: PLOT DETAILS / MOBILE BOTTOM SHEET */}
        <div className="lg:absolute lg:top-14 lg:bottom-11 lg:right-3 z-20 flex flex-col justify-start pointer-events-none">
          <PlotDetailsPanel
            plot={selectedPlot}
            onClose={clearSelection}
            onOpenEnquiry={(plot) => setEnquiryPlot(plot)}
            onFocusPlot={handleFocusPlot}
          />
        </div>

        {/* ADMIN DIRECT MOVE / DRAG PLOTS HUD */}
        {adminMoveMode && (
          <div
            data-testid="admin-direct-move-hud"
            onWheel={(e) => e.stopPropagation()}
            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-2xl bg-slate-950/96 md:bg-slate-950/94 text-white border border-sky-400/60 rounded-2xl px-3.5 py-2.5 shadow-2xl flex flex-wrap items-center justify-between gap-2.5 text-xs pointer-events-auto md:backdrop-blur-md"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-sky-300 font-bold">
                <Move className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Direct Move:</span>
              </div>

              <div className="inline-flex rounded-lg bg-slate-800 p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setAdminMoveMode('venture')}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition ${
                    adminMoveMode === 'venture'
                      ? 'bg-sky-600 text-white shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Drag Entire Venture
                </button>
                <button
                  type="button"
                  onClick={() => setAdminMoveMode('plot')}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition ${
                    adminMoveMode === 'plot'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Drag Single Plot
                </button>
              </div>

              <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-900 border border-white/15 px-1.5 py-0.5">
                <span className="text-[10px] text-slate-400 px-1">5m:</span>
                <button
                  type="button"
                  aria-label="HUD Nudge West 5 meters"
                  onClick={() =>
                    adminMoveMode === 'plot' && selectedPlotNumber
                      ? handleRelocatePlot(selectedPlotNumber, -5, 0)
                      : nudgePropertyAnchor(-5, 0)
                  }
                  className="p-1 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
                  title="Move 5m West"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="HUD Nudge North 5 meters"
                  onClick={() =>
                    adminMoveMode === 'plot' && selectedPlotNumber
                      ? handleRelocatePlot(selectedPlotNumber, 0, 5)
                      : nudgePropertyAnchor(0, 5)
                  }
                  className="p-1 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
                  title="Move 5m North"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="HUD Nudge South 5 meters"
                  onClick={() =>
                    adminMoveMode === 'plot' && selectedPlotNumber
                      ? handleRelocatePlot(selectedPlotNumber, 0, -5)
                      : nudgePropertyAnchor(0, -5)
                  }
                  className="p-1 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
                  title="Move 5m South"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="HUD Nudge East 5 meters"
                  onClick={() =>
                    adminMoveMode === 'plot' && selectedPlotNumber
                      ? handleRelocatePlot(selectedPlotNumber, 5, 0)
                      : nudgePropertyAnchor(5, 0)
                  }
                  className="p-1 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
                  title="Move 5m East"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <label className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-slate-300 bg-slate-900 border border-white/15 rounded-lg px-2 py-1">
                <span>Rot {Math.round(propertyAnchor.bearingDeg || 0)}°</span>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  aria-label="Rotate Venture Bearing"
                  value={propertyAnchor.bearingDeg || 0}
                  onChange={(e) =>
                    updatePropertyAnchor({
                      lng: propertyAnchor.lng,
                      lat: propertyAnchor.lat,
                      bearingDeg: Number(e.target.value),
                      flyTo: false,
                      keepMoveMode: true,
                    })
                  }
                  className="w-20 accent-sky-400 cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => resetPropertyAnchor({ flyTo: false, keepMoveMode: true })}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 text-[11px] font-semibold cursor-pointer"
                title="Reset to Top of Road"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-sky-200 text-[11px] font-semibold cursor-pointer"
              >
                Admin
              </button>
              <button
                type="button"
                onClick={() => setAdminMoveMode(null)}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer shadow"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* ROUTE INFO PILL */}
        {showRoute && (
          <div
            onWheel={(e) => e.stopPropagation()}
            className="absolute top-13 sm:top-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-6.5rem)] sm:w-auto max-w-md bg-slate-950/92 text-white border border-sky-400/40 rounded-2xl px-3.5 py-2 shadow-xl flex items-center gap-2.5 text-xs pointer-events-auto"
          >
            <Route className="w-4 h-4 text-sky-400 shrink-0" />
            <div>
              <div className="font-bold">
                Route Preview: RGIA / Shamshabad Junction -&gt; Emerald Meadows
              </div>
              <div className="text-[11px] text-slate-300">
                Geodesic Distance:{' '}
                <strong className="text-sky-300">
                  {formatGeoDistance(routeDistanceMeters)}
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowRoute(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              aria-label="Close route preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* GEODESIC MEASUREMENT HUD */}
        {measurement.isMeasuring && (
          <div
            onWheel={(e) => e.stopPropagation()}
            className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-1.5rem)] max-w-md bg-white/98 md:bg-white/95 md:backdrop-blur-md border border-blue-200 rounded-2xl shadow-xl px-4 py-3 pointer-events-auto"
          >
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2 text-blue-700 font-semibold text-xs uppercase tracking-wide">
                <Ruler className="w-4 h-4" />
                <span>2D Geodesic Measurement</span>
              </div>
              <button
                type="button"
                onClick={measurement.stopMeasuring}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                aria-label="Close measurement"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-1.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Distance
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">
                  {formatGeoDistance(measurement.geoDistanceMeters)}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-1.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Area
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5">
                  {measurement.geoPoints.length >= 3
                    ? formatAreaSqYardsFromSqMeters(measurement.geoAreaSqMeters)
                    : 'Click 3+ pts'}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>{measurement.geoPoints.length} pts placed on 2D map</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={measurement.undoPoint}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={measurement.clearPoints}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FLOATING LEGEND POPOVER */}
        {showLegendPopover && (
          <div className="absolute bottom-3 left-3 z-20">
            <MapLegend validation={validation} />
          </div>
        )}
      </div>

      {/* 4. BOTTOM COORDINATE BAR */}
      <CoordinateBar onToggleLegend={() => setShowLegendPopover((v) => !v)} />

      {/* 5. FRONTEND-ONLY ENQUIRY & ADMIN MODALS */}
      <EnquiryModal plot={enquiryPlot} onClose={() => setEnquiryPlot(null)} />

      <AdminPreviewModal
        isOpen={adminOpen}
        onClose={() => setAdminOpen(false)}
        plots={plots}
        hasLocalChanges={hasLocalChanges}
        propertyAnchor={propertyAnchor}
        onUpdatePropertyAnchor={updatePropertyAnchor}
        onNudgePropertyAnchor={nudgePropertyAnchor}
        onResetPropertyAnchor={resetPropertyAnchor}
        onStartDragMove={handleStartDragMove}
        onUpdatePlot={updatePlot}
        onAddPlot={addPlot}
        onDeletePlot={deletePlot}
        onResetDemoData={resetDemoData}
        onFocusPlot={handleFocusPlot}
      />
    </div>
  );
}

export default function App() {
  return (
    <SharedMapStateProvider>
      <EmeraldMeadowsShell />
    </SharedMapStateProvider>
  );
}

function HeaderStatChip({ label, count, dot, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
    >
      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dot }} />
      <span className="text-emerald-100/90">{label}:</span>
      <strong className="text-white">{count}</strong>
    </button>
  );
}

function ModePillButton({ active, icon: Icon, label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
        active
          ? 'bg-emerald-600 text-white shadow-sm'
          : 'text-slate-300 hover:bg-slate-700 hover:text-white'
      }`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
