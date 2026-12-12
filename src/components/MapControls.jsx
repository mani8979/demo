import {
  Plus,
  Minus,
  RotateCcw,
  Compass,
  Maximize2,
  Minimize2,
  Satellite,
  Map as MapIcon,
  Ruler,
  Box,
  Eye,
} from 'lucide-react';

/**
 * Floating glass-style control rail on the right side.
 * Supports both 3D Venture camera presets and 2D MapLibre GIS controls.
 */
export function MapControls({
  viewMode,
  isFullscreen,
  onToggleFullscreen,
  onZoomIn,
  onZoomOut,
  onResetView,
  // 2D MapLibre props
  bearing = 0,
  onResetNorth,
  mapStyleMode,
  onToggleMapStyle,
  isMeasuring,
  onToggleMeasure,
  // 3D Venture props
  cameraPreset,
  onSetCameraPreset,
}) {
  return (
    <div className="flex flex-col gap-2 pointer-events-auto">
      {/* Primary Zoom & Reset Group */}
      <div className="flex flex-col bg-white/90 backdrop-blur-md border border-emerald-900/10 rounded-2xl shadow-lg shadow-slate-900/10 overflow-hidden">
        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom In"
          aria-label="Zoom In"
          className="p-2.5 sm:p-3 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80 active:scale-95 transition border-b border-slate-200/70"
        >
          <Plus className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
        </button>
        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom Out"
          aria-label="Zoom Out"
          className="p-2.5 sm:p-3 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80 active:scale-95 transition border-b border-slate-200/70"
        >
          <Minus className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
        </button>
        <button
          type="button"
          onClick={onResetView}
          title="Reset View"
          aria-label="Reset View"
          className="p-2.5 sm:p-3 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80 active:scale-95 transition"
        >
          <RotateCcw className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
        </button>
      </div>

      {/* Mode-specific Controls */}
      {viewMode === '3d' ? (
        <div className="flex flex-col bg-white/90 backdrop-blur-md border border-emerald-900/10 rounded-2xl shadow-lg shadow-slate-900/10 overflow-hidden">
          <button
            type="button"
            onClick={() => onSetCameraPreset('perspective')}
            title="3D Perspective View"
            aria-label="3D Perspective View"
            className={`p-2.5 sm:p-3 transition border-b border-slate-200/70 flex items-center justify-center ${
              cameraPreset === 'perspective'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80'
            }`}
          >
            <Box className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onSetCameraPreset('topdown')}
            title="Top-Down Plan View"
            aria-label="Top-Down Plan View"
            className={`p-2.5 sm:p-3 transition flex items-center justify-center ${
              cameraPreset === 'topdown'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80'
            }`}
          >
            <Eye className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>
        </div>
      ) : (
        <div className="flex flex-col bg-white/90 backdrop-blur-md border border-emerald-900/10 rounded-2xl shadow-lg shadow-slate-900/10 overflow-hidden">
          <button
            type="button"
            onClick={onResetNorth}
            title="Reset North / Rotation"
            aria-label="Reset North Rotation"
            className="p-2.5 sm:p-3 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80 active:scale-95 transition border-b border-slate-200/70"
          >
            <Compass
              className="w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform duration-200"
              style={{ transform: `rotate(${-bearing}deg)` }}
            />
          </button>
          <button
            type="button"
            onClick={onToggleMapStyle}
            title={mapStyleMode === 'satellite' ? 'Switch to Streets Map' : 'Switch to Satellite Map'}
            aria-label="Switch Map Style"
            className="p-2.5 sm:p-3 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80 active:scale-95 transition border-b border-slate-200/70"
          >
            {mapStyleMode === 'satellite' ? (
              <MapIcon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            ) : (
              <Satellite className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            )}
          </button>
          <button
            type="button"
            onClick={onToggleMeasure}
            title={isMeasuring ? 'Exit Measurement Tool' : 'Measure Distance & Area'}
            aria-label="Toggle Measurement Tool"
            className={`p-2.5 sm:p-3 transition active:scale-95 ${
              isMeasuring
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80'
            }`}
          >
            <Ruler className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>
        </div>
      )}

      {/* Fullscreen Control */}
      <button
        type="button"
        onClick={onToggleFullscreen}
        title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Mode'}
        aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Mode'}
        className="p-2.5 sm:p-3 bg-white/90 backdrop-blur-md border border-emerald-900/10 rounded-2xl shadow-lg shadow-slate-900/10 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/80 active:scale-95 transition"
      >
        {isFullscreen ? (
          <Minimize2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
        ) : (
          <Maximize2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
        )}
      </button>
    </div>
  );
}
