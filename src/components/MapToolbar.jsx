import {
  Plus,
  Minus,
  Layers,
  Ruler,
  Columns2,
  Printer,
  RotateCcw,
  Maximize2,
  Minimize2,
  Compass,
  Eye,
} from 'lucide-react';

/**
 * Left vertical MapToolbar supporting zoom, reset world, Split/2D toggle,
 * Satellite/Streets switcher, Oblique/Top-Down 3D angle, scale cycle, measure, print & fullscreen.
 */
export function MapToolbar({
  appMode, // '2d' | 'split' | '3d'
  isNearPropertyScale = false,
  cesiumViewStyle = 'oblique',
  onToggleCameraStyle,
  onToggleSplitView,
  mapStyleMode,
  onCycleMapStyle,
  isMeasuring,
  onToggleMeasure,
  onPrint,
  isFullscreen,
  onToggleFullscreen,
  onZoomIn,
  onZoomOut,
  onResetView,
  onGlobeNavigate,
}) {
  return (
    <nav
      aria-label="Map Toolbar"
      onWheel={(e) => e.stopPropagation()}
      className="flex flex-col gap-1.5 pointer-events-auto"
    >
      <div className="flex flex-col bg-white/96 md:bg-white/92 md:backdrop-blur-xl border border-emerald-900/15 rounded-2xl shadow-lg shadow-slate-900/15 overflow-hidden">
        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom In"
          aria-label="Zoom In"
          className="p-2 sm:p-2.5 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 active:scale-95 transition border-b border-slate-200/70 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom Out"
          aria-label="Zoom Out"
          className="p-2 sm:p-2.5 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 active:scale-95 transition border-b border-slate-200/70 cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onResetView}
          title="Reset to Complete World Globe"
          aria-label="Reset View"
          className="p-2 sm:p-2.5 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 active:scale-95 transition cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-col bg-white/96 md:bg-white/92 md:backdrop-blur-xl border border-emerald-900/15 rounded-2xl shadow-lg shadow-slate-900/15 overflow-hidden">
        <button
          type="button"
          onClick={onToggleSplitView}
          title={appMode === 'split' ? 'Full 2D Map' : 'Split View (2D Satellite + 3D Globe)'}
          aria-label="Toggle Split View"
          className={`p-2 sm:p-2.5 transition border-b border-slate-200/70 hidden md:flex items-center justify-center cursor-pointer ${
            appMode === 'split'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-700 hover:text-emerald-700 hover:bg-emerald-50'
          }`}
        >
          <Columns2 className="w-4 h-4" />
        </button>

        {isNearPropertyScale && appMode !== '2d' && (
          <button
            type="button"
            onClick={onToggleCameraStyle}
            title={cesiumViewStyle === 'topdown' ? 'Switch to Oblique 3D Globe View' : 'Top-Down Plan View'}
            aria-label="Toggle 3D Camera Angle"
            className={`p-2 sm:p-2.5 transition border-b border-slate-200/70 cursor-pointer ${
              cesiumViewStyle === 'topdown'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-700 hover:text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            <Eye className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onCycleMapStyle}
          title={`Map Style: ${mapStyleMode} (Click to cycle)`}
          aria-label="Switch Map Style"
          className="p-2 sm:p-2.5 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 transition border-b border-slate-200/70 cursor-pointer"
        >
          <Layers className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onGlobeNavigate}
          title="Step Geographical Scale (World -> India -> Property)"
          aria-label="Globe Scale Step"
          className="p-2 sm:p-2.5 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 transition border-b border-slate-200/70 cursor-pointer"
        >
          <Compass className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleMeasure}
          title={isMeasuring ? 'Exit Measurement Tool' : 'Measure Geodesic Distance & Area'}
          aria-label="Toggle Measurement Tool"
          className={`p-2 sm:p-2.5 transition border-b border-slate-200/70 cursor-pointer ${
            isMeasuring
              ? 'bg-blue-600 text-white'
              : 'text-slate-700 hover:text-emerald-700 hover:bg-emerald-50'
          }`}
        >
          <Ruler className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onPrint}
          title="Print Map View"
          aria-label="Print Map"
          className="p-2 sm:p-2.5 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
        >
          <Printer className="w-4 h-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={onToggleFullscreen}
        title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Mode'}
        aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Mode'}
        className="p-2 sm:p-2.5 bg-white/96 md:bg-white/92 md:backdrop-blur-xl border border-emerald-900/15 rounded-2xl shadow-lg shadow-slate-900/15 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 active:scale-95 transition cursor-pointer"
      >
        {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
      </button>
    </nav>
  );
}
