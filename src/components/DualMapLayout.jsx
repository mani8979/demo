import React from 'react';
import { Columns2 } from 'lucide-react';
import { useSharedMapState } from '../context/SharedMapState';
import MapLibreMap from './MapLibreMap';
import CesiumGlobe from './CesiumGlobe';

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

  const isSplit = appMode === 'split';
  const leftSectionClass =
    appMode === '2d'
      ? 'flex w-full'
      : isSplit
        ? `${mobilePanel === '2d' ? 'flex w-full' : 'hidden'} md:flex md:w-1/2 border-b md:border-b-0 md:border-r border-emerald-500/35`
        : 'hidden';
  const rightSectionClass =
    appMode === '3d'
      ? 'flex w-full'
      : isSplit
        ? `${mobilePanel === '3d' ? 'flex w-full' : 'hidden'} md:flex md:w-1/2`
        : 'hidden';

  return (
    <div className="relative flex h-full w-full flex-col md:flex-row overflow-hidden bg-slate-950">
      {/* LEFT PANEL: REAL 2D SATELLITE MAP (Kept mounted for instant zero-reload switching) */}
      <section
        aria-label="2D Satellite Map Panel"
        className={`relative h-full min-h-0 overflow-hidden ${leftSectionClass}`}
      >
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
        />
      </section>

      {/* RIGHT PANEL: CONTINUOUS CESIUMJS WGS84 GLOBE + 3D VENTURE (Kept mounted for instant switching) */}
      <section
        aria-label="3D Earth Globe and Venture Panel"
        className={`relative h-full min-h-0 overflow-hidden ${rightSectionClass}`}
      >
        {appMode === '3d' && (
          <button
            type="button"
            onClick={() => setAppMode('split')}
            className="hidden md:inline-flex items-center gap-1.5 absolute right-3 top-12 z-20 rounded-xl border border-white/20 bg-slate-900/85 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 shadow-lg backdrop-blur-md hover:bg-slate-800 hover:text-white cursor-pointer"
            title="Back to Synchronized 2D + 3D Split View"
          >
            <Columns2 className="h-3.5 w-3.5" />
            Split View
          </button>
        )}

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
        />

        {/* Hover Telemetry Strip on Cesium Globe when hovering a GeoJSON plot */}
        {isNearPropertyScale && hoveredPlot && !measureMode && (
          <div className="pointer-events-none hidden sm:flex items-center gap-2 absolute bottom-4 left-1/2 -translate-x-1/2 z-20 rounded-full border border-emerald-500/35 bg-white/95 px-3.5 py-1 text-xs shadow-lg backdrop-blur-md">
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
