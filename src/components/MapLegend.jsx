import { useState } from 'react';
import { ChevronDown, ChevronUp, Info, CheckCircle2, AlertTriangle } from 'lucide-react';
import { STATUS_COLORS } from '../utils/geojsonNormalizer';

const LEGEND_ITEMS = [
  { label: 'Available', color: STATUS_COLORS.available },
  { label: 'Booked', color: STATUS_COLORS.booked },
  { label: 'Sold', color: STATUS_COLORS.sold },
  { label: 'Registered', color: STATUS_COLORS.registered },
  { label: 'Reserved', color: STATUS_COLORS.reserved },
  { label: 'Selected', color: STATUS_COLORS.selected },
];

/**
 * Compact plot status color legend, Turf.js GIS diagnostic validation badge, and CRS notice.
 */
export function MapLegend({ validation = null }) {
  const [collapsed, setCollapsed] = useState(false);

  const counts = validation?.counts;
  const isValid = validation ? validation.isValid : true;

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      className="bg-white/97 md:bg-white/94 md:backdrop-blur-xl border border-emerald-900/12 rounded-2xl shadow-lg shadow-slate-900/10 pointer-events-auto max-w-[290px] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setCollapsed((prev) => !prev)}
        className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50/70 transition"
      >
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
          Plot Color Legend
        </span>
        {collapsed ? (
          <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
        )}
      </button>

      {!collapsed && (
        <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-slate-100">
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            {LEGEND_ITEMS.map((item) => (
              <div key={item.label} className="flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-[4px] border border-slate-900/15 shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-[11px] font-medium text-slate-700">
                  {item.label}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-1.5 border-t border-slate-100 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
              Community Park
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-700 inline-block" />
              Merged Roads
            </span>
          </div>

          {validation && counts && (
            <div
              data-testid="gis-validation-summary"
              className={`rounded-xl border px-2.5 py-1.5 text-[10px] leading-snug flex items-start gap-1.5 ${
                isValid
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              {isValid ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold">
                  GIS Validation: {counts.validPlots}/{counts.totalPlots} Valid Plots
                </div>
                <div>
                  Plot-Road overlaps: {validation.plotRoadIntersections.length} • Plot-Plot:{' '}
                  {validation.plotPlotIntersections.length} • Outside:{' '}
                  {validation.outsideBoundaryPlots.length}
                </div>
                {!isValid && validation.invalidPlotIds?.length > 0 && (
                  <div className="font-semibold mt-0.5">
                    Affected: {validation.invalidPlotIds.join(', ')}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 text-[10px] leading-snug text-slate-500 flex items-start gap-1.5">
            <Info className="w-3 h-3 text-emerald-700 shrink-0 mt-0.5" />
            <span>Demo WGS84 ENU layout (synthetic coordinates anchored for GIS preview).</span>
          </div>
        </div>
      )}
    </div>
  );
}
