import { useState } from 'react';
import {
  X,
  Compass,
  Maximize,
  Ruler,
  Route,
  PhoneCall,
  ChevronUp,
  ChevronDown,
  Home,
  Info,
} from 'lucide-react';
import {
  formatINR,
  formatAreaSqYards,
  formatPricePerSqYard,
  getStatusMeta,
} from '../utils/formatters';

/**
 * Responsive Plot Details Panel displaying strictly the values from GeoJSON:
 * Plot number, Area, Dimensions, Price, Facing, Road width, and Availability status.
 */
export function PlotDetailsPanel({ plot, onClose, onOpenEnquiry, onFocusPlot }) {
  const [mobileExpanded, setMobileExpanded] = useState(true);

  if (!plot) return null;

  const statusMeta = getStatusMeta(plot.status);
  const isAvailable = String(plot.status).toLowerCase() === 'available';

  return (
    <>
      {/* Desktop Right Side Panel */}
      <aside
        aria-label={`Details for Plot ${plot.plotNumber}`}
        onWheel={(e) => e.stopPropagation()}
        className="hidden lg:flex flex-col w-[335px] max-h-full bg-white/95 backdrop-blur-xl border border-emerald-900/12 rounded-3xl shadow-2xl shadow-slate-900/15 overflow-hidden pointer-events-auto"
      >
        <div className="px-4 pt-3.5 pb-3 border-b border-slate-100 bg-gradient-to-br from-emerald-50/80 via-white to-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-emerald-100/80 text-emerald-800">
                  <Home className="w-3 h-3" />
                  Plot Parcel
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                  {statusMeta.label}
                </span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                Plot {plot.plotNumber}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close plot details"
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          data-testid="plot-details-scroll"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar p-4 space-y-3"
        >
          {/* Price Banner */}
          <div className="rounded-2xl bg-emerald-950 text-white p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-200/90">
                Plot Price
              </div>
              <div className="font-display text-2xl font-bold tracking-tight mt-0.5">
                {formatINR(plot.priceINR)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-emerald-200/80">Rate</div>
              <div className="text-xs font-semibold text-emerald-100 mt-0.5">
                {formatPricePerSqYard(plot.priceINR, plot.areaSqYards)}
              </div>
            </div>
          </div>

          {/* Exact GeoJSON Spec Tiles */}
          <div className="grid grid-cols-2 gap-2.5">
            <SpecTile
              icon={Maximize}
              label="Plot Area"
              value={formatAreaSqYards(plot.areaSqYards)}
            />
            <SpecTile icon={Ruler} label="Dimensions" value={plot.dimensions} />
            <SpecTile
              icon={Compass}
              label="Facing"
              value={`${plot.facing} Facing`}
            />
            <SpecTile
              icon={Route}
              label="Road Width"
              value={`${plot.roadWidthFt} ft Road`}
            />
          </div>

          {plot.demoOnly && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-[11px] text-slate-600 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Values loaded directly from <code className="font-semibold">emerald_meadows_3d_ready.geojson</code> (synthetic demo data).
              </span>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
            <span>Status: {statusMeta.label}</span>
            <button
              type="button"
              onClick={() => onFocusPlot?.(plot)}
              className="font-semibold text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
            >
              Focus on Plot
            </button>
          </div>
        </div>

        <div className="p-3.5 border-t border-slate-100 bg-white shrink-0">
          <button
            type="button"
            onClick={() => onOpenEnquiry(plot)}
            className={`w-full py-3 px-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 shadow-lg transition active:scale-[0.98] ${
              isAvailable
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/25'
                : 'bg-slate-900 hover:bg-slate-800 text-white shadow-slate-900/15'
            }`}
          >
            <PhoneCall className="w-4 h-4" />
            {isAvailable ? 'Enquire About This Plot' : `Enquire (${statusMeta.label})`}
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Sheet */}
      <div
        aria-label={`Mobile details for Plot ${plot.plotNumber}`}
        onWheel={(e) => e.stopPropagation()}
        className="lg:hidden fixed inset-x-0 bottom-[52px] sm:bottom-[32px] z-30 pointer-events-auto"
      >
        <div className="mx-auto max-w-xl bg-white/97 backdrop-blur-xl border-t border-x border-emerald-900/10 rounded-t-3xl shadow-2xl shadow-slate-950/25 overflow-hidden">
          <div className="px-4 pt-2.5 pb-3 border-b border-slate-100">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-2.5" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="font-display text-lg font-bold text-slate-900 truncate">
                  Plot {plot.plotNumber}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                  {statusMeta.label}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMobileExpanded((prev) => !prev)}
                  aria-label={mobileExpanded ? 'Collapse plot sheet' : 'Expand plot sheet'}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
                >
                  {mobileExpanded ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close plot details"
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between mt-1.5 text-xs">
              <span className="font-bold text-emerald-700 text-sm">
                {formatINR(plot.priceINR)}
              </span>
              <span className="text-slate-600 font-medium">
                {formatAreaSqYards(plot.areaSqYards)} • {plot.dimensions}
              </span>
            </div>
          </div>

          {mobileExpanded && (
            <div className="px-4 py-3 max-h-[45vh] overflow-y-auto custom-scrollbar space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <SpecTile icon={Compass} label="Facing" value={`${plot.facing} Facing`} compact />
                <SpecTile
                  icon={Route}
                  label="Road Width"
                  value={`${plot.roadWidthFt} ft Road`}
                  compact
                />
              </div>

              <button
                type="button"
                onClick={() => onOpenEnquiry(plot)}
                className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md"
              >
                <PhoneCall className="w-4 h-4" />
                Enquire (Frontend Demo)
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function SpecTile({ icon: Icon, label, value, compact = false }) {
  return (
    <div
      className={`rounded-2xl border border-slate-200/80 bg-white ${
        compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
      }`}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
        <Icon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>{label}</span>
      </div>
      <div className="text-xs sm:text-sm font-bold text-slate-900 mt-1 truncate">
        {value}
      </div>
    </div>
  );
}
