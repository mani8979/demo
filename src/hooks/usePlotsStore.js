import { useState, useEffect, useMemo, useCallback } from 'react';
import rawVentureGeoJSON from '../data/emerald_meadows_3d_ready.geojson';
import { DEMO_PROPERTY_LOCATION } from '../config/mapConfig';
import {
  buildAnchoredLayoutGeoJSON,
  buildEnuFrame,
  buildVentureBoundaryLocalRing,
  computeLocalBounds,
  computeRingCentroid,
  deriveLayoutObjectPlacements,
  localMetersToAnchorLngLat,
  localPolygonsToAnchorGeoJSON,
  parseVentureGeoJSON,
  reanchorPlotGeometry,
  shiftLocalPolygons,
} from '../utils/geojsonNormalizer';
import { validateVentureGeometry } from '../utils/geometryValidator';

const STORAGE_KEY = 'emerald_meadows_3d_ready_v1';

const BASE_PARSED_VENTURE = parseVentureGeoJSON(rawVentureGeoJSON);
const BASE_LAYOUT_OBJECTS = deriveLayoutObjectPlacements(BASE_PARSED_VENTURE);

function loadStoredPlots() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage access errors
  }
  return BASE_PARSED_VENTURE.plots;
}

export function usePlotsStore(propertyAnchor = DEMO_PROPERTY_LOCATION) {
  const [rawPlots, setRawPlots] = useState(loadStoredPlots);
  const [hasLocalChanges, setHasLocalChanges] = useState(() => {
    try {
      return Boolean(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      return false;
    }
  });
  const [selectedPlotNumber, setSelectedPlotNumber] = useState(null);
  const [hoveredPlotNumber, setHoveredPlotNumber] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('plotNumber');

  useEffect(() => {
    if (!hasLocalChanges) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rawPlots));
    } catch {
      // Ignore quota errors
    }
  }, [rawPlots, hasLocalChanges]);

  // Dynamically project all plots & infrastructure onto live propertyAnchor (including Admin overrides!)
  const plots = useMemo(() => {
    const enuMat = buildEnuFrame(0, propertyAnchor);
    return rawPlots.map((p) => reanchorPlotGeometry(p, propertyAnchor, enuMat));
  }, [rawPlots, propertyAnchor]);

  const anchoredLayoutGeoJSON = useMemo(
    () =>
      buildAnchoredLayoutGeoJSON(
        {
          plots,
          roads: BASE_PARSED_VENTURE.roads,
          parks: BASE_PARSED_VENTURE.parks,
          amenities: BASE_PARSED_VENTURE.amenities,
          ventureBounds: BASE_PARSED_VENTURE.ventureBounds,
        },
        propertyAnchor
      ),
    [plots, propertyAnchor]
  );

  const liveValidation = useMemo(() => {
    if (!hasLocalChanges) return BASE_PARSED_VENTURE.validation;
    const enuMat = buildEnuFrame(0, propertyAnchor);
    const boundaryLocal = buildVentureBoundaryLocalRing(BASE_PARSED_VENTURE.ventureBounds, 9, 8);
    const ventureBoundaryRing = localPolygonsToAnchorGeoJSON(
      [[boundaryLocal]],
      'Polygon',
      propertyAnchor,
      enuMat
    )[0];
    const anchoredRoads = BASE_PARSED_VENTURE.roads.map((r) => ({
      ...r,
      anchorCoordinates: localPolygonsToAnchorGeoJSON(r.polygons, 'Polygon', propertyAnchor, enuMat),
    }));
    return validateVentureGeometry({
      plots,
      roads: anchoredRoads,
      parks: BASE_PARSED_VENTURE.parks,
      amenities: BASE_PARSED_VENTURE.amenities,
      ventureBoundaryRing,
    });
  }, [hasLocalChanges, plots, propertyAnchor]);

  const statistics = useMemo(() => {
    return plots.reduce(
      (acc, plot) => {
        acc.total += 1;
        const st = String(plot.status || 'available').toLowerCase();
        if (st === 'available') acc.available += 1;
        else if (st === 'booked') acc.booked += 1;
        else if (st === 'sold') acc.sold += 1;
        else if (st === 'registered') acc.registered += 1;
        else if (st === 'reserved') acc.reserved += 1;
        return acc;
      },
      { total: 0, available: 0, booked: 0, sold: 0, reserved: 0, registered: 0 }
    );
  }, [plots]);

  const filteredPlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = plots.filter((plot) => {
      const st = String(plot.status || 'available').toLowerCase();
      if (statusFilter !== 'all' && st !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        String(plot.plotNumber || '').toLowerCase().includes(q) ||
        String(plot.facing || '').toLowerCase().includes(q) ||
        String(plot.status || '').toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'priceAsc') return Number(a.priceINR) - Number(b.priceINR);
      if (sortBy === 'priceDesc') return Number(b.priceINR) - Number(a.priceINR);
      if (sortBy === 'areaAsc') return Number(a.areaSqYards) - Number(b.areaSqYards);
      if (sortBy === 'areaDesc') return Number(b.areaSqYards) - Number(a.areaSqYards);
      return String(a.plotNumber).localeCompare(String(b.plotNumber), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });

    return sorted;
  }, [plots, searchQuery, statusFilter, sortBy]);

  const isFilterActive = Boolean(searchQuery.trim() || statusFilter !== 'all');

  const matchingPlotSet = useMemo(() => {
    if (!isFilterActive) return null;
    return new Set(filteredPlots.map((p) => p.plotNumber));
  }, [filteredPlots, isFilterActive]);

  const selectedPlot = useMemo(() => {
    if (!selectedPlotNumber) return null;
    return plots.find((p) => p.plotNumber === selectedPlotNumber) || null;
  }, [plots, selectedPlotNumber]);

  const selectPlot = useCallback((plotNumber) => {
    setSelectedPlotNumber(plotNumber);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedPlotNumber(null);
  }, []);

  const updatePlot = useCallback((plotNumber, updates) => {
    const deltaEastM = Number(updates.deltaEastM || 0);
    const deltaNorthM = Number(updates.deltaNorthM || 0);

    setRawPlots((prev) =>
      prev.map((plot) => {
        if (plot.plotNumber !== plotNumber) return plot;

        let nextPolygons = plot.polygons;
        let nextBounds = plot.bounds;
        let nextCentroid = plot.centroid;
        if (deltaEastM !== 0 || deltaNorthM !== 0) {
          nextPolygons = shiftLocalPolygons(plot.polygons, deltaEastM, deltaNorthM);
          nextBounds = computeLocalBounds(nextPolygons.map((p) => p[0]));
          nextCentroid = computeRingCentroid(nextPolygons[0][0]);
        }

        const { deltaEastM: _de, deltaNorthM: _dn, ...cleanFields } = updates;
        return {
          ...plot,
          ...cleanFields,
          polygons: nextPolygons,
          bounds: nextBounds,
          centroid: nextCentroid,
          areaSqYards:
            updates.areaSqYards !== undefined
              ? Number(updates.areaSqYards) || plot.areaSqYards
              : plot.areaSqYards,
          priceINR:
            updates.priceINR !== undefined
              ? Number(updates.priceINR) || plot.priceINR
              : plot.priceINR,
          roadWidthFt:
            updates.roadWidthFt !== undefined
              ? Number(updates.roadWidthFt) || plot.roadWidthFt
              : plot.roadWidthFt,
        };
      })
    );
    setHasLocalChanges(true);
  }, []);

  const addPlot = useCallback(
    (input) => {
      const normalized = String(input.plotNumber || '').trim().toUpperCase();
      if (!normalized) {
        return { ok: false, error: 'Plot number is required.' };
      }
      if (rawPlots.some((p) => p.plotNumber.toUpperCase() === normalized)) {
        return { ok: false, error: `Plot "${normalized}" already exists.` };
      }

      const extraCount = Math.max(0, rawPlots.length - BASE_PARSED_VENTURE.plots.length);
      const col = extraCount % 5;
      const row = Math.floor(extraCount / 5);
      const vb = BASE_PARSED_VENTURE.ventureBounds;
      const cx = (Number(input.offsetEastM) || 0) + vb.minX + 12 + col * 20;
      const cz = -(Number(input.offsetNorthM) || 0) + (vb.minZ - 14 - row * 18);
      const halfW = 8;
      const halfD = 7;

      const localRing = [
        [cx - halfW, cz + halfD],
        [cx + halfW, cz + halfD],
        [cx + halfW, cz - halfD],
        [cx - halfW, cz - halfD],
        [cx - halfW, cz + halfD],
      ];

      const polygons = [[localRing]];
      const centroid = computeRingCentroid(localRing);
      const created = {
        id: normalized,
        plotNumber: normalized,
        areaSqYards: Number(input.areaSqYards) || 200,
        dimensions: input.dimensions || '40 x 45 ft',
        priceINR: Number(input.priceINR) || 2200000,
        facing: input.facing || 'East',
        roadWidthFt: Number(input.roadWidthFt) || 30,
        status: input.status || 'available',
        demoOnly: true,
        geometryType: 'Polygon',
        render3D: {
          layer: 'plot-surface',
          baseElevationM: 0.12,
          extrusionHeightM: 0.18,
          boundaryHeightM: 0.35,
          labelHeightM: 0.42,
          labelAnchor: 'polygon-centroid',
          renderHintOnly: true,
        },
        rawCoordinates: localPolygonsToAnchorGeoJSON(polygons, 'Polygon', propertyAnchor),
        anchorCentroid: localMetersToAnchorLngLat(centroid, propertyAnchor),
        polygons,
        bounds: computeLocalBounds([localRing]),
        centroid,
      };

      setRawPlots((prev) => [created, ...prev]);
      setHasLocalChanges(true);
      setSelectedPlotNumber(created.plotNumber);
      return { ok: true, plot: created };
    },
    [rawPlots, propertyAnchor]
  );

  const deletePlot = useCallback(
    (plotNumber) => {
      setRawPlots((prev) => prev.filter((p) => p.plotNumber !== plotNumber));
      setHasLocalChanges(true);
      if (selectedPlotNumber === plotNumber) {
        setSelectedPlotNumber(null);
      }
    },
    [selectedPlotNumber]
  );

  const resetDemoData = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    setRawPlots(BASE_PARSED_VENTURE.plots);
    setHasLocalChanges(false);
    setSelectedPlotNumber(null);
  }, []);

  return {
    ventureMeta: BASE_PARSED_VENTURE.metadata,
    ventureName: BASE_PARSED_VENTURE.ventureName,
    validation: liveValidation,
    roads: BASE_PARSED_VENTURE.roads,
    parks: BASE_PARSED_VENTURE.parks,
    amenities: BASE_PARSED_VENTURE.amenities,
    ventureBounds: BASE_PARSED_VENTURE.ventureBounds,
    anchoredLayoutGeoJSON,
    layoutObjects: BASE_LAYOUT_OBJECTS,
    plots,
    filteredPlots,
    matchingPlotSet,
    isFilterActive,
    statistics,
    selectedPlot,
    selectedPlotNumber,
    hoveredPlotNumber,
    setHoveredPlotNumber,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    sortBy,
    setSortBy,
    selectPlot,
    clearSelection,
    updatePlot,
    addPlot,
    deletePlot,
    resetDemoData,
    hasLocalChanges,
  };
}
