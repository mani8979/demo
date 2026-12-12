import { ArrowUpDown, Filter, MapPin } from 'lucide-react';
import { formatINRCompact, getStatusMeta } from '../utils/formatters';

const STATUS_OPTIONS = [
  { key: 'all', label: 'All Plots' },
  { key: 'available', label: 'Available' },
  { key: 'booked', label: 'Booked' },
  { key: 'sold', label: 'Sold' },
  { key: 'registered', label: 'Registered' },
  { key: 'reserved', label: 'Reserved' },
];

const SORT_OPTIONS = [
  { key: 'plotNumber', label: 'Plot Number (A–Z)' },
  { key: 'priceAsc', label: 'Price: Lowest First' },
  { key: 'priceDesc', label: 'Price: Highest First' },
  { key: 'areaDesc', label: 'Area: Largest First' },
  { key: 'areaAsc', label: 'Area: Smallest First' },
];

/**
 * Status filter pills, price/area sorting, and matching plot selector list.
 */
export function PlotFilters({
  statusFilter,
  onStatusChange,
  sortBy,
  onSortChange,
  filteredPlots,
  selectedPlotNumber,
  onSelectAndFocusPlot,
  statistics,
}) {
  const getCount = (key) => {
    if (key === 'all') return statistics.total;
    return statistics[key] ?? 0;
  };

  return (
    <div className="space-y-3">
      {/* Status Pills */}
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
          <Filter className="w-3 h-3 text-emerald-700" />
          <span>Filter Status</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_OPTIONS.map((opt) => {
            const active = statusFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => onStatusChange(opt.key)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition border ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300 hover:text-emerald-800'
                }`}
              >
                {opt.label} ({getCount(opt.key)})
              </button>
            );
          })}
        </div>
      </div>

      {/* Sort Selector */}
      <div>
        <label
          htmlFor="plot-sort-select"
          className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
        >
          <ArrowUpDown className="w-3 h-3 text-emerald-700" />
          <span>Sort Plots</span>
        </label>
        <select
          id="plot-sort-select"
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
        >
          {SORT_OPTIONS.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Matching Plot List */}
      <div>
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
          <span>Matching Plots</span>
          <span className="text-emerald-700">{filteredPlots.length} shown</span>
        </div>
        <div className="max-h-52 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
          {filteredPlots.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              No plots match your filters.
            </div>
          ) : (
            filteredPlots.map((plot) => {
              const meta = getStatusMeta(plot.status);
              const isSelected = plot.plotNumber === selectedPlotNumber;
              return (
                <button
                  key={plot.plotNumber}
                  type="button"
                  onClick={() => onSelectAndFocusPlot(plot)}
                  className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                    isSelected
                      ? 'bg-blue-50/90 border-blue-400 ring-1 ring-blue-400/30'
                      : 'bg-white border-slate-200/75 hover:border-emerald-300 hover:bg-emerald-50/40'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: isSelected ? '#2196F3' : meta.color,
                      }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {plot.plotNumber}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {plot.areaSqYards} Sq. Yds • {plot.facing}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-bold text-emerald-700">
                      {formatINRCompact(plot.priceINR)}
                    </span>
                    <MapPin className="w-3 h-3 text-slate-400" />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
