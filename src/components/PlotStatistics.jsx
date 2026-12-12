import { STATUS_COLORS } from '../utils/geojsonNormalizer';

/**
 * Compact header statistics bar showing Total, Available, Booked, Sold, and Registered counts.
 */
export function TopHeaderStats({ statistics, activeFilter, onSelectFilter }) {
  const pills = [
    { key: 'all', label: 'Total', count: statistics.total, dot: '#0f172a' },
    {
      key: 'available',
      label: 'Available',
      count: statistics.available,
      dot: STATUS_COLORS.available,
    },
    {
      key: 'booked',
      label: 'Booked',
      count: statistics.booked,
      dot: STATUS_COLORS.booked,
    },
    {
      key: 'sold',
      label: 'Sold',
      count: statistics.sold,
      dot: STATUS_COLORS.sold,
    },
    {
      key: 'sold-reg',
      filterKey: 'sold',
      label: 'Registered',
      count: statistics.registered,
      dot: '#6366f1',
    },
  ];

  return (
    <div className="hidden xl:flex items-center gap-1 bg-white/92 backdrop-blur-xl border border-emerald-900/12 rounded-2xl px-2 py-1 shadow-lg shadow-slate-900/10">
      {pills.map((pill) => {
        const targetFilter = pill.filterKey || pill.key;
        const active = activeFilter === targetFilter && pill.key !== 'sold-reg';
        return (
          <button
            key={pill.key}
            type="button"
            onClick={() => onSelectFilter?.(targetFilter)}
            className={`px-2 py-1 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 transition ${
              active
                ? 'bg-emerald-600 text-white'
                : 'text-slate-700 hover:bg-emerald-50'
            }`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: active ? '#ffffff' : pill.dot }}
            />
            <span>{pill.label}:</span>
            <span className="font-extrabold">{pill.count}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Detailed live frontend plot availability statistics card.
 */
export function PlotStatistics({ statistics, activeFilter, onSelectFilter }) {
  const cards = [
    {
      key: 'all',
      label: 'Total Plots',
      count: statistics.total,
      dotColor: '#0f172a',
      ringClass: 'border-slate-200 hover:border-slate-300',
    },
    {
      key: 'available',
      label: 'Available',
      count: statistics.available,
      dotColor: STATUS_COLORS.available,
      ringClass: 'border-emerald-200/80 hover:border-emerald-400',
    },
    {
      key: 'booked',
      label: 'Booked',
      count: statistics.booked,
      dotColor: STATUS_COLORS.booked,
      ringClass: 'border-amber-200/90 hover:border-amber-400',
    },
    {
      key: 'sold',
      label: 'Sold / Reg.',
      count: statistics.sold,
      dotColor: STATUS_COLORS.sold,
      ringClass: 'border-red-200/80 hover:border-red-400',
    },
  ];

  const availablePct =
    statistics.total > 0
      ? Math.round((statistics.available / statistics.total) * 100)
      : 0;

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        {cards.map((item) => {
          const isActive = activeFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectFilter(item.key)}
              className={`rounded-2xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                isActive
                  ? 'bg-emerald-50/90 border-emerald-500 ring-1 ring-emerald-500/30'
                  : `bg-white/80 ${item.ringClass}`
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">
                  {item.label}
                </span>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: item.dotColor }}
                />
              </div>
              <div className="font-display text-lg font-bold text-slate-900 leading-tight mt-0.5">
                {item.count}
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] px-1 text-slate-600">
        <span>Reserved: <strong>{statistics.reserved}</strong></span>
        <span>Registered: <strong>{statistics.registered}</strong></span>
      </div>

      {/* Availability Bar */}
      <div className="px-1">
        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
          <span>Inventory Available</span>
          <span className="font-semibold text-emerald-700">
            {availablePct}% ({statistics.available}/{statistics.total})
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden flex">
          {statistics.total > 0 && (
            <>
              <div
                style={{
                  width: `${(statistics.available / statistics.total) * 100}%`,
                  backgroundColor: STATUS_COLORS.available,
                }}
              />
              <div
                style={{
                  width: `${(statistics.booked / statistics.total) * 100}%`,
                  backgroundColor: STATUS_COLORS.booked,
                }}
              />
              <div
                style={{
                  width: `${(statistics.reserved / statistics.total) * 100}%`,
                  backgroundColor: STATUS_COLORS.reserved,
                }}
              />
              <div
                style={{
                  width: `${(statistics.sold / statistics.total) * 100}%`,
                  backgroundColor: STATUS_COLORS.sold,
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
