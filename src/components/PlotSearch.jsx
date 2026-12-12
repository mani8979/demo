import { useState, useRef, useEffect } from 'react';
import { Search, X, MapPin } from 'lucide-react';
import { formatINRCompact, getStatusMeta } from '../utils/formatters';

/**
 * Floating search bar for jumping directly to any plot by plot number, facing, or status.
 */
export function PlotSearch({
  searchQuery,
  onSearchChange,
  filteredPlots,
  onSelectAndFocusPlot,
}) {
  const [isFocused, setIsFocused] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const showSuggestions = isFocused && searchQuery.trim().length > 0;
  const suggestions = filteredPlots.slice(0, 7);

  return (
    <div ref={wrapperRef} className="relative w-full max-w-sm pointer-events-auto">
      <div className="relative flex items-center bg-white/92 backdrop-blur-xl border border-emerald-900/12 rounded-2xl shadow-lg shadow-slate-900/10 focus-within:ring-2 focus-within:ring-emerald-500/35 focus-within:border-emerald-500 transition">
        <Search className="w-4 h-4 text-emerald-700 ml-3.5 shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onFocus={() => setIsFocused(true)}
          onChange={(e) => {
            onSearchChange(e.target.value);
            setIsFocused(true);
          }}
          placeholder="Search plot (e.g., A-101, A-115, East)…"
          aria-label="Search plot number"
          className="w-full bg-transparent px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="p-1.5 mr-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {showSuggestions && (
        <div className="absolute left-0 right-0 mt-2 bg-white/97 backdrop-blur-xl border border-slate-200/90 rounded-2xl shadow-2xl overflow-hidden z-40">
          {suggestions.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-500 text-center">
              No plots found matching "{searchQuery}"
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto custom-scrollbar">
              {suggestions.map((plot) => {
                const meta = getStatusMeta(plot.status);
                return (
                  <li key={plot.plotNumber}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAndFocusPlot(plot);
                        setIsFocused(false);
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-emerald-50/75 text-left transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotClass}`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            Plot {plot.plotNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {plot.areaSqYards} Sq. Yds • {plot.dimensions} • {plot.facing}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-bold text-emerald-700">
                          {formatINRCompact(plot.priceINR)}
                        </span>
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
