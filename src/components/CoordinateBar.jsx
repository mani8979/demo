import React from 'react';
import { Info, Navigation, Globe2, MapPin } from 'lucide-react';
import { useSharedMapState, useHudTelemetry, usePointerCoords } from '../context/SharedMapState';
import { computeScaleDisplay } from '../config/mapConfig';

function formatLatLng(value, posHem, negHem) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.0000°';
  const dir = num >= 0 ? posHem : negHem;
  return `${Math.abs(num).toFixed(4)}° ${dir}`;
}

function formatAltitude(meters) {
  if (!Number.isFinite(meters)) return '—';
  if (meters >= 1000000) return `${(meters / 1000).toFixed(0).toLocaleString()} km`;
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters)} m`;
}

export function CoordinateBar({ onToggleLegend }) {
  const { selectedLocation, isNearPropertyScale } = useSharedMapState();
  const hudTelemetry = useHudTelemetry();
  const pointerCoords = usePointerCoords();

  const activeCoords = pointerCoords || hudTelemetry;
  const zoomDisplay = `${hudTelemetry.zoom.toFixed(2)} (${formatAltitude(hudTelemetry.altitudeMeters)})`;
  const scaleDisplay = computeScaleDisplay(hudTelemetry.zoom, hudTelemetry.lat);

  return (
    <footer
      data-testid="coordinate-bar"
      onWheel={(e) => e.stopPropagation()}
      className="relative z-30 shrink-0 border-t border-white/10 bg-slate-950 px-3 sm:px-4 py-1.5 text-[11px] text-slate-200 flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleLegend}
          className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 font-semibold text-emerald-300 transition hover:bg-white/15 cursor-pointer"
        >
          <Info className="h-3 w-3" />
          <span>Legend</span>
        </button>

        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
          {isNearPropertyScale ? (
            <>
              <MapPin className="h-3 w-3" />
              <span>Scale: {hudTelemetry.scaleKey} • Geo Venture 3D</span>
            </>
          ) : (
            <>
              <Globe2 className="h-3 w-3 text-sky-300" />
              <span>Scale: {hudTelemetry.scaleKey} • 3D Earth Globe</span>
            </>
          )}
        </span>

        <span className="hidden lg:inline-flex items-center gap-1.5 truncate text-slate-400">
          <Navigation className="h-3 w-3 shrink-0 text-emerald-400" />
          <span className="truncate">
            Marker: <strong className="text-white">{selectedLocation.label}</strong> (
            {formatLatLng(selectedLocation.lat, 'N', 'S')},{' '}
            {formatLatLng(selectedLocation.lng, 'E', 'W')})
            {selectedLocation.isAnchor ? ' · WGS84 ENU Anchor' : ''}
          </span>
        </span>
      </div>

      <div className="flex items-center gap-3 sm:gap-4 font-mono text-[11px]">
        <span>
          Zoom: <strong className="text-emerald-300">{zoomDisplay}</strong>
        </span>
        <span>
          Lng: <strong className="text-sky-300">{formatLatLng(activeCoords.lng, 'E', 'W')}</strong>
        </span>
        <span>
          Lat: <strong className="text-sky-300">{formatLatLng(activeCoords.lat, 'N', 'S')}</strong>
        </span>
        <span className="hidden sm:inline-flex items-center gap-1.5">
          Scale: <strong className="text-amber-300">{scaleDisplay}</strong>
          <span className="inline-block h-1 w-10 border-x border-b border-amber-300" />
        </span>
      </div>
    </footer>
  );
}
