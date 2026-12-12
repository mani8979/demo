import { useState, useMemo, useEffect } from 'react';
import {
  X,
  ShieldAlert,
  Plus,
  Trash2,
  Edit3,
  RotateCcw,
  Save,
  Search,
  MapPin,
  Compass,
  Move,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { DEMO_PROPERTY_LOCATION } from '../config/mapConfig';
import { formatINR, formatAreaSqYards, getStatusMeta } from '../utils/formatters';

const INITIAL_NEW_PLOT = {
  plotNumber: '',
  dimensions: '40 x 45.0 ft',
  areaSqYards: 200,
  priceINR: 2200000,
  facing: 'East',
  roadWidthFt: 20,
  status: 'available',
};

/**
 * Frontend-only Admin Preview Panel backed by browser localStorage.
 */
export function AdminPreviewModal({
  isOpen,
  onClose,
  plots,
  hasLocalChanges,
  propertyAnchor = DEMO_PROPERTY_LOCATION,
  onUpdatePropertyAnchor,
  onNudgePropertyAnchor,
  onResetPropertyAnchor,
  onStartDragMove,
  onUpdatePlot,
  onAddPlot,
  onDeletePlot,
  onResetDemoData,
  onFocusPlot,
}) {
  const [adminSearch, setAdminSearch] = useState('');
  const [editingPlotNumber, setEditingPlotNumber] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPlotDraft, setNewPlotDraft] = useState(INITIAL_NEW_PLOT);
  const [formError, setFormError] = useState('');
  const [anchorLat, setAnchorLat] = useState(String(propertyAnchor?.lat ?? DEMO_PROPERTY_LOCATION.lat));
  const [anchorLng, setAnchorLng] = useState(String(propertyAnchor?.lng ?? DEMO_PROPERTY_LOCATION.lng));
  const [anchorBearing, setAnchorBearing] = useState(
    String(propertyAnchor?.bearingDeg ?? DEMO_PROPERTY_LOCATION.bearingDeg ?? 0)
  );
  const [anchorSavedMsg, setAnchorSavedMsg] = useState('');

  useEffect(() => {
    if (!propertyAnchor) return;
    setAnchorLat(Number(propertyAnchor.lat).toFixed(5));
    setAnchorLng(Number(propertyAnchor.lng).toFixed(5));
    setAnchorBearing(String(Number(propertyAnchor.bearingDeg || 0)));
  }, [propertyAnchor?.lat, propertyAnchor?.lng, propertyAnchor?.bearingDeg, isOpen]);

  const visiblePlots = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    return plots.filter(
      (p) =>
        !q ||
        p.plotNumber.toLowerCase().includes(q) ||
        String(p.status).toLowerCase().includes(q) ||
        String(p.facing).toLowerCase().includes(q)
    );
  }, [plots, adminSearch]);

  if (!isOpen) return null;

  const isCustomAnchor =
    Math.abs((propertyAnchor?.lat ?? DEMO_PROPERTY_LOCATION.lat) - DEMO_PROPERTY_LOCATION.lat) > 0.00001 ||
    Math.abs((propertyAnchor?.lng ?? DEMO_PROPERTY_LOCATION.lng) - DEMO_PROPERTY_LOCATION.lng) > 0.00001 ||
    Math.abs((propertyAnchor?.bearingDeg ?? 0) - (DEMO_PROPERTY_LOCATION.bearingDeg || 0)) > 0.01;

  const handleApplyAnchor = (e) => {
    e.preventDefault();
    const lat = Number(anchorLat);
    const lng = Number(anchorLng);
    const bearingDeg = Number(anchorBearing) || 0;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -85 || lat > 85 || lng < -180 || lng > 180) {
      setAnchorSavedMsg('Invalid coordinates');
      return;
    }
    onUpdatePropertyAnchor?.({ lat, lng, bearingDeg, flyTo: true });
    setAnchorSavedMsg('Venture relocated on 2D & 3D maps');
    setTimeout(() => setAnchorSavedMsg(''), 2500);
  };

  const startEditing = (plot) => {
    setEditingPlotNumber(plot.plotNumber);
    setEditDraft({
      status: plot.status,
      priceINR: plot.priceINR,
      dimensions: plot.dimensions,
      areaSqYards: plot.areaSqYards,
      facing: plot.facing,
      roadWidthFt: plot.roadWidthFt,
      deltaEastM: 0,
      deltaNorthM: 0,
    });
  };

  const handleSaveEdit = (plotNumber) => {
    if (!editDraft) return;
    onUpdatePlot(plotNumber, {
      status: editDraft.status,
      priceINR: Number(editDraft.priceINR) || 0,
      dimensions: editDraft.dimensions.trim() || '40 x 45 ft',
      areaSqYards: Number(editDraft.areaSqYards) || 200,
      facing: editDraft.facing,
      roadWidthFt: Number(editDraft.roadWidthFt) || 30,
      deltaEastM: Number(editDraft.deltaEastM) || 0,
      deltaNorthM: Number(editDraft.deltaNorthM) || 0,
    });
    setEditingPlotNumber(null);
    setEditDraft(null);
  };

  const handleCreatePlot = (e) => {
    e.preventDefault();
    setFormError('');
    const result = onAddPlot(newPlotDraft);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setShowAddForm(false);
    setNewPlotDraft(INITIAL_NEW_PLOT);
    onFocusPlot?.(result.plot);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Preview Mode"
      onWheel={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-slate-950/60 backdrop-blur-sm"
    >
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-white rounded-3xl shadow-2xl border border-emerald-900/15 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/90 flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                Admin Preview Mode
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200">
                Browser LocalStorage Demo
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit availability, prices, dimensions, or add/delete demo plots. Changes immediately update 3D & 2D views.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Preview"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Demo Disclaimer:</strong> This is a frontend-only preview panel, NOT a secure production admin backend. All edits are stored locally in your browser&apos;s <code className="px-1 py-0.5 bg-amber-100 rounded text-[11px]">localStorage</code>.
            </span>
          </div>
          {(hasLocalChanges || isCustomAnchor) && (
            <button
              type="button"
              onClick={() => {
                onResetDemoData?.();
                onResetPropertyAnchor?.();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All to Default
            </button>
          )}
        </div>

        {/* Venture Geographic Anchor Relocation Bar (Updates both 2D Map & 3D Globe live) */}
        <form
          onSubmit={handleApplyAnchor}
          className="px-5 py-3 bg-emerald-50/60 border-b border-emerald-200/70 flex flex-wrap items-end justify-between gap-3"
        >
          <div className="flex flex-wrap items-end gap-2.5">
            <div className="flex items-center gap-1.5 mr-1 self-center">
              <Compass className="w-4 h-4 text-emerald-700 shrink-0" />
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-950">
                  Venture Map Location
                </div>
                <div className="text-[10px] text-emerald-700">
                  Default: Top of Shamshabad Rd (17.24082°, 78.39565°)
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                Latitude (°N)
              </label>
              <input
                type="number"
                step="0.00005"
                value={anchorLat}
                onChange={(e) => setAnchorLat(e.target.value)}
                aria-label="Venture Latitude"
                className="w-28 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                Longitude (°E)
              </label>
              <input
                type="number"
                step="0.00005"
                value={anchorLng}
                onChange={(e) => setAnchorLng(e.target.value)}
                aria-label="Venture Longitude"
                className="w-28 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                Bearing (°)
              </label>
              <input
                type="number"
                step="1"
                min="-180"
                max="180"
                value={anchorBearing}
                onChange={(e) => setAnchorBearing(e.target.value)}
                aria-label="Venture Bearing Degrees"
                className="w-18 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              Apply Location
            </button>

            <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-1.5 py-1">
              <span className="text-[10px] font-bold text-emerald-900 px-1">Move 10m:</span>
              <button
                type="button"
                aria-label="Nudge venture West 10 meters"
                onClick={() => onNudgePropertyAnchor?.(-10, 0)}
                className="p-1 rounded hover:bg-emerald-50 text-slate-700 cursor-pointer"
                title="Move venture 10m West"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Nudge venture North 10 meters"
                onClick={() => onNudgePropertyAnchor?.(0, 10)}
                className="p-1 rounded hover:bg-emerald-50 text-slate-700 cursor-pointer"
                title="Move venture 10m North"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Nudge venture South 10 meters"
                onClick={() => onNudgePropertyAnchor?.(0, -10)}
                className="p-1 rounded hover:bg-emerald-50 text-slate-700 cursor-pointer"
                title="Move venture 10m South"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Nudge venture East 10 meters"
                onClick={() => onNudgePropertyAnchor?.(10, 0)}
                className="p-1 rounded hover:bg-emerald-50 text-slate-700 cursor-pointer"
                title="Move venture 10m East"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {anchorSavedMsg && (
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                {anchorSavedMsg}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onStartDragMove?.('venture');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
              title="Drag the plots directly on the 2D Map or 3D Globe without picking a point"
            >
              <Move className="w-3.5 h-3.5" />
              Drag Plots on Map
            </button>
            <button
              type="button"
              onClick={() => {
                onResetPropertyAnchor?.();
                setAnchorSavedMsg('Reset to Top of Road');
                setTimeout(() => setAnchorSavedMsg(''), 2500);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium transition cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Top of Road
            </button>
          </div>
        </form>

        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[210px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={adminSearch}
              onChange={(e) => setAdminSearch(e.target.value)}
              placeholder="Filter plots in table…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">
              {visiblePlots.length} of {plots.length} plots
            </span>
            <button
              type="button"
              onClick={() => {
                setShowAddForm((prev) => !prev);
                setFormError('');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              {showAddForm ? 'Hide Add Form' : 'Add Demo Plot'}
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleCreatePlot}
            className="px-5 py-4 bg-emerald-50/70 border-b border-emerald-200/70 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                Create New Demo Parcel
              </h3>
              <span className="text-[11px] text-emerald-700">
                Placed on normalized North extension strip
              </span>
            </div>

            {formError && (
              <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Plot Number *
                </label>
                <input
                  type="text"
                  required
                  value={newPlotDraft.plotNumber}
                  onChange={(e) =>
                    setNewPlotDraft((p) => ({ ...p, plotNumber: e.target.value }))
                  }
                  placeholder="e.g. A-121"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Dimensions
                </label>
                <input
                  type="text"
                  value={newPlotDraft.dimensions}
                  onChange={(e) =>
                    setNewPlotDraft((p) => ({ ...p, dimensions: e.target.value }))
                  }
                  placeholder="40 x 45 ft"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Area (Sq. Yds)
                </label>
                <input
                  type="number"
                  min={50}
                  value={newPlotDraft.areaSqYards}
                  onChange={(e) =>
                    setNewPlotDraft((p) => ({
                      ...p,
                      areaSqYards: Number(e.target.value),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Price (₹ INR)
                </label>
                <input
                  type="number"
                  min={100000}
                  step={50000}
                  value={newPlotDraft.priceINR}
                  onChange={(e) =>
                    setNewPlotDraft((p) => ({ ...p, priceINR: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Status
                </label>
                <select
                  value={newPlotDraft.status}
                  onChange={(e) =>
                    setNewPlotDraft((p) => ({ ...p, status: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="available">Available</option>
                  <option value="booked">Booked</option>
                  <option value="sold">Sold</option>
                  <option value="reserved">Reserved</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Facing
                </label>
                <select
                  value={newPlotDraft.facing}
                  onChange={(e) =>
                    setNewPlotDraft((p) => ({ ...p, facing: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="East">East</option>
                  <option value="North">North</option>
                  <option value="West">West</option>
                  <option value="South">South</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Road Width (ft)
                </label>
                <input
                  type="number"
                  value={newPlotDraft.roadWidthFt}
                  onChange={(e) =>
                    setNewPlotDraft((p) => ({
                      ...p,
                      roadWidthFt: Number(e.target.value),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full py-1.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition"
                >
                  Save & Place Plot
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-100/95 backdrop-blur-xs text-[11px] font-bold uppercase tracking-wider text-slate-600 z-10">
              <tr>
                <th className="py-2.5 px-4">Plot #</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Area</th>
                <th className="py-2.5 px-3">Dimensions</th>
                <th className="py-2.5 px-3">Price (₹)</th>
                <th className="py-2.5 px-3">Facing / Road</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {visiblePlots.map((plot) => {
                const isEditing = editingPlotNumber === plot.plotNumber;
                const statusMeta = getStatusMeta(plot.status);

                return (
                  <tr key={plot.plotNumber} className="hover:bg-slate-50/90 transition">
                    <td className="py-2.5 px-4 font-bold text-slate-900">
                      <button
                        type="button"
                        onClick={() => {
                          onFocusPlot?.(plot);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 hover:text-emerald-700"
                        title="Locate plot"
                      >
                        <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                        {plot.plotNumber}
                      </button>
                    </td>

                    <td className="py-2.5 px-3">
                      {isEditing ? (
                        <select
                          value={editDraft.status}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, status: e.target.value }))
                          }
                          className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                        >
                          <option value="available">Available</option>
                          <option value="booked">Booked</option>
                          <option value="sold">Sold</option>
                          <option value="registered">Registered</option>
                          <option value="reserved">Reserved</option>
                        </select>
                      ) : (
                        <select
                          aria-label={`Quick status change for ${plot.plotNumber}`}
                          value={plot.status}
                          onChange={(e) =>
                            onUpdatePlot(plot.plotNumber, { status: e.target.value })
                          }
                          className={`px-2 py-1 rounded-full text-[11px] font-semibold border cursor-pointer focus:outline-none ${statusMeta.badgeBg} ${statusMeta.badgeText} ${statusMeta.badgeBorder}`}
                        >
                          <option value="available">Available</option>
                          <option value="booked">Booked</option>
                          <option value="sold">Sold</option>
                          <option value="registered">Registered</option>
                          <option value="reserved">Reserved</option>
                        </select>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-slate-700">
                      {isEditing ? (
                        <input
                          type="number"
                          value={editDraft.areaSqYards}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, areaSqYards: e.target.value }))
                          }
                          className="w-20 px-2 py-1 rounded-lg border border-slate-300 text-xs"
                        />
                      ) : (
                        formatAreaSqYards(plot.areaSqYards)
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-slate-700">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDraft.dimensions}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, dimensions: e.target.value }))
                          }
                          className="w-28 px-2 py-1 rounded-lg border border-slate-300 text-xs"
                        />
                      ) : (
                        plot.dimensions
                      )}
                    </td>

                    <td className="py-2.5 px-3 font-semibold text-emerald-700">
                      {isEditing ? (
                        <input
                          type="number"
                          step={50000}
                          value={editDraft.priceINR}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, priceINR: e.target.value }))
                          }
                          className="w-28 px-2 py-1 rounded-lg border border-slate-300 text-xs text-slate-900"
                        />
                      ) : (
                        formatINR(plot.priceINR)
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-slate-600">
                      {isEditing ? (
                        <div className="space-y-1.5">
                          <div className="flex gap-1">
                            <select
                              value={editDraft.facing}
                              onChange={(e) =>
                                setEditDraft((d) => ({ ...d, facing: e.target.value }))
                              }
                              className="px-1.5 py-1 rounded-lg border border-slate-300 text-xs"
                            >
                              <option value="East">East</option>
                              <option value="North">North</option>
                              <option value="West">West</option>
                              <option value="South">South</option>
                            </select>
                            <input
                              type="number"
                              value={editDraft.roadWidthFt}
                              onChange={(e) =>
                                setEditDraft((d) => ({ ...d, roadWidthFt: e.target.value }))
                              }
                              className="w-16 px-1.5 py-1 rounded-lg border border-slate-300 text-xs"
                            />
                          </div>
                          <div
                            className="flex items-center gap-1 text-[10px] text-slate-600"
                            title="Shift individual plot parcel location East(+)/West(-) and North(+)/South(-) in meters"
                          >
                            <Move className="w-3 h-3 text-emerald-700 shrink-0" />
                            <span>ΔE</span>
                            <input
                              type="number"
                              step="1"
                              aria-label={`Shift ${plot.plotNumber} East meters`}
                              value={editDraft.deltaEastM}
                              onChange={(e) =>
                                setEditDraft((d) => ({ ...d, deltaEastM: e.target.value }))
                              }
                              className="w-12 px-1 py-0.5 rounded border border-emerald-300 bg-emerald-50/40 text-[11px] font-mono"
                            />
                            <span>ΔN</span>
                            <input
                              type="number"
                              step="1"
                              aria-label={`Shift ${plot.plotNumber} North meters`}
                              value={editDraft.deltaNorthM}
                              onChange={(e) =>
                                setEditDraft((d) => ({ ...d, deltaNorthM: e.target.value }))
                              }
                              className="w-12 px-1 py-0.5 rounded border border-emerald-300 bg-emerald-50/40 text-[11px] font-mono"
                            />
                            <span>m</span>
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div>{`${plot.facing} • ${plot.roadWidthFt} ft`}</div>
                          {plot.anchorCentroid && (
                            <div className="text-[10px] font-mono text-slate-400">
                              {plot.anchorCentroid[1].toFixed(5)}°, {plot.anchorCentroid[0].toFixed(5)}°
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(plot.plotNumber)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 transition"
                            >
                              <Save className="w-3.5 h-3.5" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPlotNumber(null);
                                setEditDraft(null);
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 transition"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditing(plot)}
                              aria-label={`Edit plot ${plot.plotNumber}`}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePlot(plot.plotNumber)}
                              aria-label={`Delete plot ${plot.plotNumber}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
