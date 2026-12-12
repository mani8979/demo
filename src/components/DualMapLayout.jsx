import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Columns2 } from 'lucide-react';
import { useSharedMapState } from '../context/SharedMapState';
import { isMobileScreenWidth } from '../utils/mobilePerf';
import MapLibreMap from './MapLibreMap';

const CesiumGlobe = lazy(() => import('./CesiumGlobe'));

export default function DualMapLayout({
  plots,
  roads,
  parks,
  ventureBounds,
  layoutObjects,
  anchoredLayoutGeoJSON,
  selectedPlotNumber,
  hoveredPlotNumber,
  matchingPlotSet,
  isFilterActive,
  measureMode,
  measurePointsGeo,
  onAddMeasureGeoPoint,
  onSelectPlot,
  onHoverPlot,
  onRelocatePlot,
  hoveredPlot,
}) {
  const {
    appMode,
    setAppMode,
    mobilePanel,
    isNearPropertyScale,
  } = useSharedMapState();

  const [isMobileScreen, setIsMobileScreen] = useState(isMobileScreenWidth);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileScreen(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const activeMobileMode =
    appMode === '3d' || (appMode === 'split' && mobilePanel === '3d') ? '3d' : '2d';
  const isSplitDesktop = !isMobileScreen && appMode === 'split';
  const isLeftVisible = isMobileScreen
    ? activeMobileMode === '2d'
    : appMode === '2d' || appMode === 'split';
  const isRightVisible = isMobileScreen
    ? activeMobileMode === '3d'
    : appMode === '3d' || appMode === 'split';

  const [hasMounted2D, setHasMounted2D] = useState(isLeftVisible);
  const [hasMounted3D, setHasMounted3D] = useState(isRightVisible);

  useEffect(() => {
    if (isLeftVisible) setHasMounted2D(true);
  }, [isLeftVisible]);

  useEffect(() => {
    if (isRightVisible) setHasMounted3D(true);
  }, [isRightVisible]);

  const leftSectionClass = isLeftVisible
    ? isSplitDesktop
      ? 'flex w-full md:w-1/2 border-b md:border-b-0 md:border-r border-emerald-500/35'
      : 'flex w-full'
    : 'hidden';
  const rightSectionClass = isRightVisible
    ? isSplitDesktop
      ? 'flex w-full md:w-1/2'
      : 'flex w-full'
    : 'hidden';

  return (
    <div className="relative flex h-full w-full flex-col md:flex-row overflow-hidden bg-slate-950">
      {/* LEFT PANEL: REAL 2D SATELLITE MAP */}
      <section
        aria-label="2D Satellite Map Panel"
        className={`relative h-full min-h-0 overflow-hidden ${leftSectionClass}`}
      >
        {hasMounted2D && (
          <MapLibreMap
            plots={plots}
            anchoredLayoutGeoJSON={anchoredLayoutGeoJSON}
            selectedPlotNumber={selectedPlotNumber}
            hoveredPlotNumber={hoveredPlotNumber}
            matchingPlotSet={matchingPlotSet}
            isFilterActive={isFilterActive}
            measureMode={measureMode}
            measurePoints={measurePointsGeo}
            onAddMeasurePoint={onAddMeasureGeoPoint}
            onSelectPlot={onSelectPlot}
            onHoverPlot={onHoverPlot}
            onRelocatePlot={onRelocatePlot}
            isVisible={isLeftVisible}
          />
        )}
      </section>

      {/* RIGHT PANEL: CONTINUOUS CESIUMJS WGS84 GLOBE + 3D VENTURE */}
      <section
        aria-label="3D Earth Globe and Venture Panel"
        className={`relative h-full min-h-0 overflow-hidden ${rightSectionClass}`}
      >
        {appMode === '3d' && (
          <button
            type="button"
            onClick={() => setAppMode('split')}
            className="hidden md:inline-flex items-center gap-1.5 absolute right-3 top-12 z-20 rounded-xl border border-white/20 bg-slate-900/90 md:bg-slate-900/85 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 shadow-lg md:backdrop-blur-md hover:bg-slate-800 hover:text-white cursor-pointer"
            title="Back to Synchronized 2D + 3D Split View"
          >
            <Columns2 className="h-3.5 w-3.5" />
            Split View
          </button>
        )}

        {hasMounted3D && (
          <Suspense
            fallback={
              <div className="w-full h-full flex items-center justify-center bg-slate-950 text-white">
                <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900/95 px-4 py-2.5 text-xs font-medium shadow-xl">
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
                  Loading 3D Earth &amp; Venture...
                </div>
              </div>
            }
          >
            <CesiumGlobe
              plots={plots}
              roads={roads}
              parks={parks}
              ventureBounds={ventureBounds}
              layoutObjects={layoutObjects}
              selectedPlotNumber={selectedPlotNumber}
              hoveredPlotNumber={hoveredPlotNumber}
              matchingPlotSet={matchingPlotSet}
              isFilterActive={isFilterActive}
              onSelectPlot={onSelectPlot}
              onHoverPlot={onHoverPlot}
              onRelocatePlot={onRelocatePlot}
              isVisible={isRightVisible}
            />
          </Suspense>
        )}

        {/* Hover Telemetry Strip on Cesium Globe when hovering a GeoJSON plot */}
        {isNearPropertyScale && hoveredPlot && !measureMode && (
          <div className="pointer-events-none hidden sm:flex items-center gap-2 absolute bottom-4 left-1/2 -translate-x-1/2 z-20 rounded-full border border-emerald-500/35 bg-white/95 px-3.5 py-1 text-xs shadow-lg md:backdrop-blur-md">
            <span className="font-bold text-slate-900">Plot {hoveredPlot.plotNumber}</span>
            <span className="text-slate-500">
              {hoveredPlot.areaSqYards} Sq.Yds · {hoveredPlot.dimensions}
            </span>
            <span className="font-bold text-emerald-700">
              ₹{Number(hoveredPlot.priceINR || 0).toLocaleString('en-IN')}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
