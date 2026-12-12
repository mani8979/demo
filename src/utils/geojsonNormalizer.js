import rawVentureGeoJSON from '../data/emerald_meadows_3d_ready.geojson';
import * as turf from '@turf/turf';
import {
  Cartesian3,
  Cartographic,
  Ellipsoid,
  Math as CesiumMath,
  Matrix4,
  Transforms,
} from 'cesium';
import { DEMO_PROPERTY_LOCATION } from '../config/mapConfig.js';
import {
  isPointInRing,
  isPointNearPolygons,
  validateVentureGeometry,
} from './geometryValidator.js';

/**
 * Unified Coordinate Transformation Layer for emerald_meadows_3d_ready.geojson.
 *
 * One shared projection converts:
 *  - Longitude -> local X (East +X)
 *  - Latitude  -> local Z (North -Z, South +Z)
 *  - Elevation -> local Y (Up +Y)
 * Plus deterministic projection onto configurable DEMO_PROPERTY_LOCATION for GIS basemaps.
 */

const DEG_TO_RAD = Math.PI / 180;
const METERS_PER_DEG_LAT = 110574.2727;

export const STATUS_COLORS = {
  available: '#00C853',
  booked: '#FFD600',
  sold: '#F44336',
  registered: '#2196F3',
  reserved: '#FF9800',
  selected: '#00B0FF',
};

export const STATUS_META = {
  available: {
    label: 'Available',
    color: '#00C853',
    badgeBg: 'bg-emerald-50',
    badgeText: 'text-emerald-700',
    badgeBorder: 'border-emerald-200',
    dotClass: 'bg-[#00C853]',
  },
  booked: {
    label: 'Booked',
    color: '#FFD600',
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-800',
    badgeBorder: 'border-amber-300',
    dotClass: 'bg-[#FFD600]',
  },
  sold: {
    label: 'Sold',
    color: '#F44336',
    badgeBg: 'bg-red-50',
    badgeText: 'text-red-700',
    badgeBorder: 'border-red-200',
    dotClass: 'bg-[#F44336]',
  },
  registered: {
    label: 'Registered',
    color: '#2196F3',
    badgeBg: 'bg-blue-50',
    badgeText: 'text-blue-700',
    badgeBorder: 'border-blue-200',
    dotClass: 'bg-[#2196F3]',
  },
  reserved: {
    label: 'Reserved',
    color: '#FF9800',
    badgeBg: 'bg-orange-50',
    badgeText: 'text-orange-700',
    badgeBorder: 'border-orange-200',
    dotClass: 'bg-[#FF9800]',
  },
  selected: {
    label: 'Selected',
    color: '#00B0FF',
    badgeBg: 'bg-sky-50',
    badgeText: 'text-sky-700',
    badgeBorder: 'border-sky-300',
    dotClass: 'bg-[#00B0FF]',
  },
};

function collectCoordsFromGeometry(geometry, out = []) {
  if (!geometry) return out;
  const { type, coordinates } = geometry;
  if (type === 'Point') out.push(coordinates);
  else if (type === 'Polygon') {
    for (const ring of coordinates) for (const pt of ring) out.push(pt);
  } else if (type === 'MultiPolygon') {
    for (const poly of coordinates) {
      for (const ring of poly) for (const pt of ring) out.push(pt);
    }
  } else if (type === 'LineString') {
    for (const pt of coordinates) out.push(pt);
  }
  return out;
}

function computeDatasetOrigin(geojson) {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const feature of geojson.features || []) {
    const pts = collectCoordsFromGeometry(feature.geometry);
    for (const [lng, lat] of pts) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }

  const originLng = (minLng + maxLng) / 2;
  const originLat = (minLat + maxLat) / 2;

  return {
    originLng,
    originLat,
    isSyntheticNearZero: Math.abs(originLng) < 1.0 && Math.abs(originLat) < 1.0,
    metersPerDegLng: 111319.49079 * Math.cos(originLat * DEG_TO_RAD),
    metersPerDegLat: METERS_PER_DEG_LAT,
  };
}

export const DATASET_ORIGIN = computeDatasetOrigin(rawVentureGeoJSON);

export function resolveActiveAnchor(origin = DATASET_ORIGIN, configuredAnchor = DEMO_PROPERTY_LOCATION) {
  if (origin.isSyntheticNearZero) {
    return {
      lng: configuredAnchor.lng,
      lat: configuredAnchor.lat,
      bearingDeg: configuredAnchor.bearingDeg || 0,
      isVisualizationAnchor: true,
    };
  }
  return {
    lng: origin.originLng,
    lat: origin.originLat,
    bearingDeg: 0,
    isVisualizationAnchor: false,
  };
}

/**
 * Compute Cesium East-North-Up (ENU) fixed frame Matrix4 at the resolved WGS84 origin & terrain ground elevation.
 */
export function buildEnuFrame(baseElevationMeters = 0, anchor = resolveActiveAnchor()) {
  const originCart = Cartesian3.fromDegrees(anchor.lng, anchor.lat, baseElevationMeters);
  return Transforms.eastNorthUpToFixedFrame(originCart, Ellipsoid.WGS84);
}

const DEFAULT_FLAT_ENU = buildEnuFrame(0, resolveActiveAnchor());

/**
 * Rotate local engineering coordinates [east, north] by project bearingDeg (clockwise from North).
 */
export function rotateLocalEN(east, north, bearingDeg = 0) {
  if (!bearingDeg) return [east, north];
  const rad = -bearingDeg * DEG_TO_RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [east * c - north * s, east * s + north * c];
}

/**
 * Convert local metric [x, z] (where +x = East, -z = North) + vertical height (upMeters)
 * directly to a WGS84 ECEF Cartesian3 using the unified ENU transform.
 */
export function localXZToWGS84Cartesian(
  x,
  z,
  upMeters = 0,
  enuMatrix = DEFAULT_FLAT_ENU,
  bearingDeg = DEMO_PROPERTY_LOCATION.bearingDeg || 0
) {
  const [east, north] = rotateLocalEN(x, -z, bearingDeg);
  return Matrix4.multiplyByPoint(enuMatrix, new Cartesian3(east, north, upMeters), new Cartesian3());
}

/**
 * Convert a local metric [x, z] ring into Cesium flat degrees array [lng1, lat1, lng2, lat2, ...].
 */
export function localXZRingToWGS84Degrees(
  ring,
  enuMatrix = DEFAULT_FLAT_ENU,
  bearingDeg = DEMO_PROPERTY_LOCATION.bearingDeg || 0
) {
  const flat = [];
  for (const [x, z] of ring) {
    const cart = localXZToWGS84Cartesian(x, z, 0, enuMatrix, bearingDeg);
    const carto = Ellipsoid.WGS84.cartesianToCartographic(cart);
    flat.push(
      CesiumMath.toDegrees(carto.longitude),
      CesiumMath.toDegrees(carto.latitude)
    );
  }
  return flat;
}

/**
 * 1) Raw GeoJSON [lng, lat] -> Local engineering frame meters [x, z] (+X East, -Z North)
 */
export function normalizeLngLatToLocal([lng, lat], origin = DATASET_ORIGIN) {
  const x = (lng - origin.originLng) * origin.metersPerDegLng;
  const z = -(lat - origin.originLat) * origin.metersPerDegLat;
  return [x, z];
}

/**
 * Unified 3D coordinate projection: Longitude -> X, Elevation -> Y, Latitude -> Z.
 */
export function projectGeoCoordToLocalXYZ(
  [lng, lat, elevationMeters = 0],
  origin = DATASET_ORIGIN
) {
  const [x, z] = normalizeLngLatToLocal([lng, lat], origin);
  return { x, y: Number(elevationMeters) || 0, z };
}

/**
 * 2) Local engineering [x, z] -> Geographic WGS84 [lng, lat] via ENU frame (only shifted when synthetic).
 */
export function localMetersToAnchorLngLat(
  [x, z],
  anchor = DEMO_PROPERTY_LOCATION,
  enuMatrix = null
) {
  const mat = enuMatrix || buildEnuFrame(0, anchor);
  const cart = localXZToWGS84Cartesian(x, z, 0, mat, anchor.bearingDeg || 0);
  const carto = Cartographic.fromCartesian(cart, Ellipsoid.WGS84);
  return [
    Number(CesiumMath.toDegrees(carto.longitude).toFixed(7)),
    Number(CesiumMath.toDegrees(carto.latitude).toFixed(7)),
  ];
}

export function getPolygonRingsLocal(geometry, origin = DATASET_ORIGIN) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') {
    return [geometry.coordinates.map((ring) => ring.map((c) => normalizeLngLatToLocal(c, origin)))];
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.map((poly) =>
      poly.map((ring) => ring.map((c) => normalizeLngLatToLocal(c, origin)))
    );
  }
  return [];
}

export function localPolygonsToAnchorGeoJSON(
  localPolygons,
  geometryType = 'Polygon',
  anchor = DEMO_PROPERTY_LOCATION,
  enuMatrix = null
) {
  const mat = enuMatrix || buildEnuFrame(0, anchor);
  if (geometryType === 'MultiPolygon') {
    return localPolygons.map((poly) =>
      poly.map((ring) => ring.map((pt) => localMetersToAnchorLngLat(pt, anchor, mat)))
    );
  }
  const primary = localPolygons[0] || [];
  return primary.map((ring) => ring.map((pt) => localMetersToAnchorLngLat(pt, anchor, mat)));
}

/**
 * Translate a plot's local [x, z] polygons by metric East/North deltas (meters).
 */
export function shiftLocalPolygons(localPolygons, deltaEastM = 0, deltaNorthM = 0) {
  const dx = Number(deltaEastM) || 0;
  const dz = -(Number(deltaNorthM) || 0); // North is -Z in local frame
  return localPolygons.map((poly) =>
    poly.map((ring) => ring.map(([x, z]) => [x + dx, z + dz]))
  );
}

/**
 * Compute polygon-aware label point in WGS84 [lng, lat] guaranteed inside the parcel polygon.
 */
export function computeAnchoredPointOnSurface(coords, geometryType = 'Polygon', fallback = null) {
  if (!Array.isArray(coords) || coords.length === 0) return fallback;
  try {
    const feat =
      geometryType === 'MultiPolygon' ? turf.multiPolygon(coords) : turf.polygon(coords);
    const c = turf.centroid(feat);
    if (turf.booleanPointInPolygon(c, feat)) {
      return c.geometry.coordinates;
    }
    return turf.pointOnFeature(feat).geometry.coordinates;
  } catch {
    return fallback;
  }
}

/**
 * Build closed local [x, z] venture boundary ring matching the 3D perimeter fence footprint.
 */
export function buildVentureBoundaryLocalRing(ventureBounds, padX = 9, padZ = 8) {
  if (!ventureBounds) return [];
  const minX = ventureBounds.minX - padX;
  const maxX = ventureBounds.maxX + padX;
  const minZ = ventureBounds.minZ - padZ;
  const maxZ = ventureBounds.maxZ + padZ;
  // SW -> SE -> NE -> NW -> SW in local frame (+X East, -Z North) -> CCW in ENU [East, North]
  return [
    [minX, maxZ],
    [maxX, maxZ],
    [maxX, minZ],
    [minX, minZ],
    [minX, maxZ],
  ];
}

/**
 * Re-project a plot's WGS84 coordinates onto a new geographic anchor dynamically (preserving real CRS data).
 */
export function reanchorPlotGeometry(plot, anchor = DEMO_PROPERTY_LOCATION, enuMatrix = null) {
  if (!plot?.polygons?.length) return plot;
  if (plot.isRealGeoCRS && Array.isArray(plot.rawCoordinates) && plot.rawCoordinates.length) {
    return {
      ...plot,
      anchorCentroid:
        computeAnchoredPointOnSurface(
          plot.rawCoordinates,
          plot.geometryType || 'Polygon',
          plot.anchorCentroid
        ) || plot.anchorCentroid,
    };
  }
  const mat = enuMatrix || buildEnuFrame(0, anchor);
  const centroid = plot.centroid || computeRingCentroid(plot.polygons[0][0]);
  const rawCoordinates = localPolygonsToAnchorGeoJSON(
    plot.polygons,
    plot.geometryType || 'Polygon',
    anchor,
    mat
  );
  const fallbackAnchorPt = localMetersToAnchorLngLat(centroid, anchor, mat);
  return {
    ...plot,
    rawCoordinates,
    anchorCentroid:
      computeAnchoredPointOnSurface(
        rawCoordinates,
        plot.geometryType || 'Polygon',
        fallbackAnchorPt
      ) || fallbackAnchorPt,
  };
}

/**
 * Build anchored GeoJSON FeatureCollection for MapLibre:
 * - Venture Outer Boundary + Label (far zoom)
 * - Merged Road Network Union (seamless asphalt + curbs without interior intersection seams)
 * - Individual Road Polygons, Road Centerlines (axis + street names) & Entrance Corridor
 * - Parks & Amenities
 */
export function buildAnchoredLayoutGeoJSON(
  { plots = [], roads = [], parks = [], amenities = [], ventureBounds = null },
  anchor = DEMO_PROPERTY_LOCATION
) {
  const enuMatrix = buildEnuFrame(0, anchor);
  const features = [];

  // 1) Venture Boundary Polygon + Far-Zoom Center Label
  if (ventureBounds) {
    const boundaryRingLocal = buildVentureBoundaryLocalRing(ventureBounds, 9, 8);
    const boundaryGeoCoords = localPolygonsToAnchorGeoJSON(
      [[boundaryRingLocal]],
      'Polygon',
      anchor,
      enuMatrix
    );
    const boundaryCenter = localMetersToAnchorLngLat(
      [ventureBounds.centerX, ventureBounds.centerZ],
      anchor,
      enuMatrix
    );
    features.push({
      type: 'Feature',
      properties: {
        featureType: 'venture_boundary',
        name: 'Emerald Meadows',
        plotCount: plots.length,
      },
      geometry: { type: 'Polygon', coordinates: boundaryGeoCoords },
    });
    features.push({
      type: 'Feature',
      properties: {
        featureType: 'venture_boundary_label',
        name: `Emerald Meadows\n${plots.length} Plots Layout`,
      },
      geometry: { type: 'Point', coordinates: boundaryCenter },
    });
  }

  // 2) Road Polygons + Turf Union (seamless intersection network) + Centerlines
  const anchoredRoadPolys = [];
  for (const r of roads || []) {
    const roadCoords = r.isRealGeoCRS
      ? r.anchorCoordinates
      : localPolygonsToAnchorGeoJSON(r.polygons, 'Polygon', anchor, enuMatrix);
    const roadFeat = {
      type: 'Feature',
      properties: { featureType: 'road', name: r.name, roadWidthFt: r.roadWidthFt },
      geometry: { type: 'Polygon', coordinates: roadCoords },
    };
    features.push(roadFeat);
    try {
      anchoredRoadPolys.push(turf.polygon(roadCoords, { name: r.name }));
    } catch {
      // Ignore degenerate road polygon in union
    }

    // Derive crisp local road centerline along dominant axis (does not invent road widths)
    if (r.bounds) {
      const isHoriz = r.orientation === 'horizontal';
      const p1Local = isHoriz
        ? [r.bounds.minX, r.bounds.centerZ]
        : [r.bounds.centerX, r.bounds.minZ];
      const p2Local = isHoriz
        ? [r.bounds.maxX, r.bounds.centerZ]
        : [r.bounds.centerX, r.bounds.maxZ];
      features.push({
        type: 'Feature',
        properties: {
          featureType: 'road_centerline',
          name: `${r.name} (${r.roadWidthFt || 20} ft)`,
          roadName: r.name,
          roadWidthFt: r.roadWidthFt || 20,
          orientation: r.orientation,
        },
        geometry: {
          type: 'LineString',
          coordinates: [
            localMetersToAnchorLngLat(p1Local, anchor, enuMatrix),
            localMetersToAnchorLngLat(p2Local, anchor, enuMatrix),
          ],
        },
      });
    }
  }

  // Entrance approach apron connecting Main Entrance cleanly into internal road grid
  const entrance = (amenities || []).find((a) => a.amenityType === 'entrance');
  const firstHorizRoad = (roads || []).find((r) => r.orientation === 'horizontal');
  if (entrance && firstHorizRoad?.bounds && plots.length) {
    const minPlotX = Math.min(...plots.map((p) => p.bounds.minX));
    const approachX = Math.min(entrance.position[0], minPlotX - 4.8);
    const halfW = 2.6;
    const zStart = entrance.position[1] + 1.2;
    const zEnd = firstHorizRoad.bounds.minZ;
    const apronRing = [
      [approachX - halfW, Math.max(zStart, zEnd)],
      [approachX + halfW, Math.max(zStart, zEnd)],
      [approachX + halfW, Math.min(zStart, zEnd)],
      [approachX - halfW, Math.min(zStart, zEnd)],
      [approachX - halfW, Math.max(zStart, zEnd)],
    ];
    const joinMinX = Math.min(approachX - halfW, firstHorizRoad.bounds.minX);
    const joinMaxX = Math.max(approachX + halfW, firstHorizRoad.bounds.minX + 1.0);
    const joinRing = [
      [joinMinX, firstHorizRoad.bounds.maxZ],
      [joinMaxX, firstHorizRoad.bounds.maxZ],
      [joinMaxX, firstHorizRoad.bounds.minZ],
      [joinMinX, firstHorizRoad.bounds.minZ],
      [joinMinX, firstHorizRoad.bounds.maxZ],
    ];
    for (const ring of [apronRing, joinRing]) {
      const coords = localPolygonsToAnchorGeoJSON([[ring]], 'Polygon', anchor, enuMatrix);
      try {
        anchoredRoadPolys.push(turf.polygon(coords, { name: 'Entrance Approach' }));
      } catch {
        // Ignore
      }
    }
  }

  if (anchoredRoadPolys.length > 0) {
    try {
      const mergedRoad =
        anchoredRoadPolys.length === 1
          ? anchoredRoadPolys[0]
          : turf.union(turf.featureCollection(anchoredRoadPolys));
      if (mergedRoad?.geometry) {
        features.push({
          type: 'Feature',
          properties: { featureType: 'road_union', name: 'Internal Road Network' },
          geometry: mergedRoad.geometry,
        });
      }
    } catch {
      // Fallback: push individual roads as road_union
      for (const rp of anchoredRoadPolys) {
        features.push({
          type: 'Feature',
          properties: { featureType: 'road_union', name: rp.properties?.name || 'Road' },
          geometry: rp.geometry,
        });
      }
    }
  }

  // 3) Parks
  for (const p of parks || []) {
    features.push({
      type: 'Feature',
      properties: { featureType: 'park', name: p.name },
      geometry: {
        type: 'Polygon',
        coordinates: p.isRealGeoCRS
          ? p.anchorCoordinates
          : localPolygonsToAnchorGeoJSON(p.polygons, 'Polygon', anchor, enuMatrix),
      },
    });
  }

  // 4) Amenities
  for (const a of amenities || []) {
    features.push({
      type: 'Feature',
      properties: { featureType: 'amenity', name: a.name, amenityType: a.amenityType },
      geometry: {
        type: 'Point',
        coordinates: a.isRealGeoCRS
          ? a.anchorCoordinates
          : localMetersToAnchorLngLat(a.position, anchor, enuMatrix),
      },
    });
  }

  return { type: 'FeatureCollection', features };
}

export function computeLocalBounds(ringsList) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const ring of ringsList) {
    for (const [x, z] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }

  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    depth: maxZ - minZ,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
  };
}

/**
 * Signed-area polygon centroid in local [x, z] meters, guaranteed strictly inside the ring.
 * Falls back to interior scanline midpoint when a concave polygon's area centroid falls outside.
 */
export function computeRingCentroid(ring) {
  if (!ring || ring.length === 0) return [0, 0];
  const isClosed =
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1];
  const pts = isClosed ? ring.slice(0, -1) : ring;
  if (pts.length < 3) return [pts[0][0], pts[0][1]];

  let twiceArea = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    const cross = x0 * z1 - x1 * z0;
    twiceArea += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }

  if (Math.abs(twiceArea) > 1e-6) {
    const areaCentroid = [cx / (3 * twiceArea), cz / (3 * twiceArea)];
    if (isPointInRing(areaCentroid, ring)) {
      return areaCentroid;
    }
  }

  // Horizontal scanline midpoint fallback strictly inside concave polygons
  const zs = pts.map((p) => p[1]);
  const midZ = (Math.min(...zs) + Math.max(...zs)) / 2;
  const xsAtMid = [];
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    if ((z1 <= midZ && z2 > midZ) || (z2 <= midZ && z1 > midZ)) {
      xsAtMid.push(x1 + ((midZ - z1) * (x2 - x1)) / (z2 - z1));
    }
  }
  xsAtMid.sort((a, b) => a - b);
  if (xsAtMid.length >= 2) {
    return [(xsAtMid[0] + xsAtMid[1]) / 2, midZ];
  }

  let sx = 0;
  let sz = 0;
  for (const [px, pz] of pts) {
    sx += px;
    sz += pz;
  }
  return [sx / pts.length, sz / pts.length];
}

/**
 * Parse sample_real_estate_venture_corrected.geojson dynamically into:
 * - Local metric geometry (for Three.js 3D Venture & 2D Top-Down Venture)
 * - Anchor WGS84 GeoJSON geometry (for MapLibre 2D Satellite & Cesium 3D Globe)
 * Runs pre-render geometry validation across all features.
 */
export function parseVentureGeoJSON(geojson = rawVentureGeoJSON) {
  const origin = computeDatasetOrigin(geojson);
  const plots = [];
  const roads = [];
  const parks = [];
  const amenities = [];

  for (const feature of geojson.features || []) {
    const props = feature.properties || {};
    const featureType = props.featureType;

    if (featureType === 'plot') {
      const polygons = getPolygonRingsLocal(feature.geometry, origin);
      if (polygons.length === 0) continue;
      const primaryOuter = polygons[0][0];
      const bounds = computeLocalBounds([primaryOuter]);
      const centroid = computeRingCentroid(primaryOuter);
      const fallbackAnchorPt = origin.isSyntheticNearZero
        ? localMetersToAnchorLngLat(centroid)
        : [feature.geometry.coordinates?.[0]?.[0]?.[0] || 0, feature.geometry.coordinates?.[0]?.[0]?.[1] || 0];
      const anchorCoordinates = origin.isSyntheticNearZero
        ? localPolygonsToAnchorGeoJSON(polygons, feature.geometry.type)
        : feature.geometry.coordinates;
      const anchorCentroid =
        computeAnchoredPointOnSurface(anchorCoordinates, feature.geometry.type, fallbackAnchorPt) ||
        fallbackAnchorPt;

      plots.push({
        id: feature.id || props.plotNumber,
        plotNumber: props.plotNumber,
        areaSqYards: props.areaSqYards,
        dimensions: props.dimensions,
        frontageFt: props.frontageFt,
        depthFt: props.depthFt,
        priceINR: props.priceINR,
        facing: props.facing,
        roadWidthFt: props.roadWidthFt,
        status: String(props.status || 'available').toLowerCase(),
        demoOnly: Boolean(props.demoOnly),
        isRealGeoCRS: !origin.isSyntheticNearZero,
        geometryType: feature.geometry.type,
        render3D: props.render3D || {
          layer: 'plot-surface',
          baseElevationM: 0.12,
          extrusionHeightM: 0.18,
          boundaryHeightM: 0.35,
          labelHeightM: 0.42,
          labelAnchor: 'polygon-centroid',
          renderHintOnly: true,
        },
        rawCoordinates: anchorCoordinates,
        anchorCentroid,
        polygons,
        bounds,
        centroid,
      });
    } else if (featureType === 'road') {
      // Support both explicit road polygons and LineString centerlines buffered by roadWidthFt
      let effectiveGeom = feature.geometry;
      if (effectiveGeom?.type === 'LineString' && Array.isArray(effectiveGeom.coordinates)) {
        const widthFt = Number(props.roadWidthFt || 20);
        const halfWidthKm = (widthFt * 0.3048) / 2000;
        try {
          const lineFeat = origin.isSyntheticNearZero
            ? turf.lineString(
                effectiveGeom.coordinates.map((pt) =>
                  localMetersToAnchorLngLat(normalizeLngLatToLocal(pt, origin))
                )
              )
            : turf.lineString(effectiveGeom.coordinates);
          const buffered = turf.buffer(lineFeat, halfWidthKm, { units: 'kilometers' });
          if (buffered?.geometry?.type === 'Polygon') {
            if (origin.isSyntheticNearZero) {
              // Convert back to dataset synthetic frame around origin for uniform processing
              const anchorObj = resolveActiveAnchor(origin);
              const invCos = Math.cos(anchorObj.lat * DEG_TO_RAD);
              effectiveGeom = {
                type: 'Polygon',
                coordinates: buffered.geometry.coordinates.map((ring) =>
                  ring.map(([lng, lat]) => [
                    origin.originLng +
                      ((lng - anchorObj.lng) * 111319.49079 * invCos) / origin.metersPerDegLng,
                    origin.originLat +
                      ((lat - anchorObj.lat) * METERS_PER_DEG_LAT) / origin.metersPerDegLat,
                  ])
                ),
              };
            } else {
              effectiveGeom = buffered.geometry;
            }
          }
        } catch {
          // Keep original geometry if buffer fails
        }
      }

      const polygons = getPolygonRingsLocal(effectiveGeom, origin);
      if (polygons.length === 0) continue;
      const bounds = computeLocalBounds(polygons.map((p) => p[0]));
      roads.push({
        name: props.name || 'Internal Road',
        surface: props.surface || 'asphalt',
        roadWidthFt: props.roadWidthFt || 20,
        demoOnly: Boolean(props.demoOnly),
        isRealGeoCRS: !origin.isSyntheticNearZero,
        render3D: props.render3D || {
          layer: 'road-surface',
          baseElevationM: 0.04,
          extrusionHeightM: 0.03,
          surface: 'asphalt',
          renderHintOnly: true,
        },
        anchorCoordinates: origin.isSyntheticNearZero
          ? localPolygonsToAnchorGeoJSON(polygons, 'Polygon')
          : effectiveGeom.coordinates,
        polygons,
        bounds,
        orientation: bounds.width >= bounds.depth ? 'horizontal' : 'vertical',
      });
    } else if (featureType === 'park') {
      const polygons = getPolygonRingsLocal(feature.geometry, origin);
      if (polygons.length === 0) continue;
      const bounds = computeLocalBounds(polygons.map((p) => p[0]));
      const centroid = computeRingCentroid(polygons[0][0]);
      parks.push({
        name: props.name || 'Community Park',
        demoOnly: Boolean(props.demoOnly),
        isRealGeoCRS: !origin.isSyntheticNearZero,
        render3D: props.render3D || {
          layer: 'park-surface',
          baseElevationM: 0.02,
          extrusionHeightM: 0.04,
          surface: 'grass',
          renderHintOnly: true,
        },
        anchorCoordinates: origin.isSyntheticNearZero
          ? localPolygonsToAnchorGeoJSON(polygons, 'Polygon')
          : feature.geometry.coordinates,
        polygons,
        bounds,
        centroid,
      });
    } else if (featureType === 'amenity') {
      const coords =
        feature.geometry?.type === 'Point'
          ? normalizeLngLatToLocal(feature.geometry.coordinates, origin)
          : [0, 0];
      amenities.push({
        name: props.name || 'Amenity',
        amenityType: props.amenityType || 'amenity',
        demoOnly: Boolean(props.demoOnly),
        isRealGeoCRS: !origin.isSyntheticNearZero,
        render3D: props.render3D || {
          layer: 'amenity-marker',
          baseElevationM: 0.05,
          renderHintOnly: true,
        },
        position: coords,
        anchorCoordinates: origin.isSyntheticNearZero
          ? localMetersToAnchorLngLat(coords)
          : feature.geometry.coordinates,
      });
    }
  }

  const allOuterRings = [
    ...plots.flatMap((p) => p.polygons.map((poly) => poly[0])),
    ...roads.flatMap((r) => r.polygons.map((poly) => poly[0])),
    ...parks.flatMap((pk) => pk.polygons.map((poly) => poly[0])),
  ];
  const ventureBounds = computeLocalBounds(allOuterRings);

  for (const am of amenities) {
    const [ax, az] = am.position;
    if (ax < ventureBounds.minX) ventureBounds.minX = ax;
    if (ax > ventureBounds.maxX) ventureBounds.maxX = ax;
    if (az < ventureBounds.minZ) ventureBounds.minZ = az;
    if (az > ventureBounds.maxZ) ventureBounds.maxZ = az;
  }
  ventureBounds.width = ventureBounds.maxX - ventureBounds.minX;
  ventureBounds.depth = ventureBounds.maxZ - ventureBounds.minZ;
  ventureBounds.centerX = (ventureBounds.minX + ventureBounds.maxX) / 2;
  ventureBounds.centerZ = (ventureBounds.minZ + ventureBounds.maxZ) / 2;

  const activeAnchor = resolveActiveAnchor(origin);
  const anchoredLayoutGeoJSON = buildAnchoredLayoutGeoJSON(
    { plots, roads, parks, amenities, ventureBounds },
    activeAnchor
  );
  const boundaryRingLocal = buildVentureBoundaryLocalRing(ventureBounds, 9, 8);
  const ventureBoundaryRing = localPolygonsToAnchorGeoJSON(
    [[boundaryRingLocal]],
    'Polygon',
    activeAnchor
  )[0];

  const parsed = {
    metadata: geojson.metadata || {},
    ventureName: geojson.name || 'fictional_real_estate_venture_demo_corrected',
    origin,
    plots,
    roads,
    parks,
    amenities,
    ventureBounds,
    ventureBoundaryRing,
    anchoredLayoutGeoJSON,
  };

  parsed.validation = validateVentureGeometry(parsed);
  return parsed;
}

/**
 * Derive collision-free 3D object placements outside all plot and road polygons.
 */
export function deriveLayoutObjectPlacements(parsedVenture) {
  const { plots, roads, parks, amenities, ventureBounds } = parsedVenture;
  const plotBoundsList = plots.map((p) => p.bounds);
  const roadBoundsList = roads.map((r) => r.bounds);

  const entrance = amenities.find((a) => a.amenityType === 'entrance') || {
    name: 'Main Entrance',
    position: [ventureBounds.minX, ventureBounds.maxZ],
  };

  const [entX, entZ] = entrance.position;
  const minPlotX = Math.min(...plots.map((p) => p.bounds.minX));
  const firstHorizontalRoad = roads.find((r) => r.orientation === 'horizontal');

  const approachX = Math.min(entX, minPlotX - 4.8);
  const roadConnectors = [];
  if (firstHorizontalRoad) {
    const zStart = entZ + 1.2;
    const zEnd = firstHorizontalRoad.bounds.minZ;
    roadConnectors.push({
      x: approachX,
      zCenter: (zStart + zEnd) / 2,
      width: 5.2,
      length: Math.abs(zStart - zEnd),
      joinX: (approachX + firstHorizontalRoad.bounds.minX) / 2,
      joinZ: firstHorizontalRoad.bounds.centerZ,
      joinWidth: Math.abs(firstHorizontalRoad.bounds.minX - approachX) + 1.0,
      joinDepth: firstHorizontalRoad.bounds.depth,
    });
  }

  const isClearForGreenery = (x, z, plotPad = 1.6, roadPad = 0.65) =>
    !isPointNearPolygons([x, z], plotBoundsList, plotPad) &&
    !isPointNearPolygons([x, z], roadBoundsList, roadPad);

  const roadTrees = [];
  const parkTrees = [];
  const surroundingTrees = [];
  const streetlights = [];
  const parkBenches = [];
  const shrubs = [];
  const humans = [];
  const gazebos = [];

  // Entrance boulevard palm avenue & guardhouse lights (outside plot boundaries)
  if (firstHorizontalRoad) {
    for (let z = firstHorizontalRoad.bounds.maxZ + 3.5; z <= entZ - 2.5; z += 7.5) {
      if (isClearForGreenery(approachX - 4.0, z)) {
        roadTrees.push({ x: approachX - 4.0, z, variant: 'palm', scale: 0.94, rotY: z * 0.5 });
      }
      if (isClearForGreenery(approachX + 4.1, z, 2.0, 0.7)) {
        shrubs.push({ x: approachX + 4.1, z, scale: 0.78, rotY: z * 0.4 });
      }
      streetlights.push({ x: approachX - 2.4, z: z + 2.2, rotY: Math.PI / 2 });
    }
  }

  const verticalRoads = roads.filter((r) => r.orientation === 'vertical');
  const horizontalRoads = roads.filter((r) => r.orientation === 'horizontal');

  // Streetlights placed neatly along avenue sidewalk edges (never inside plots or intersections)
  horizontalRoads.forEach((hRoad, rIdx) => {
    for (let x = hRoad.bounds.minX + 5.5; x <= hRoad.bounds.maxX - 5.5; x += 11.5) {
      const nearCross = verticalRoads.some(
        (v) => x >= v.bounds.minX - 2.8 && x <= v.bounds.maxX + 2.8
      );
      if (nearCross) continue;
      const southSide = (rIdx + Math.round(x)) % 2 === 0;
      streetlights.push({
        x,
        z: southSide ? hRoad.bounds.maxZ - 0.36 : hRoad.bounds.minZ + 0.36,
        rotY: southSide ? Math.PI : 0,
      });
    }
  });

  // North-South Cross Street sidewalk lamps in central & north blocks
  verticalRoads.forEach((vRoad, vIdx) => {
    for (let z = vRoad.bounds.minZ + 6; z <= vRoad.bounds.maxZ - 6; z += 21) {
      const nearH = horizontalRoads.some(
        (h) => z >= h.bounds.minZ - 3.2 && z <= h.bounds.maxZ + 3.2
      );
      if (nearH) continue;
      const westSide = vIdx % 2 === 0;
      streetlights.push({
        x: westSide ? vRoad.bounds.minX + 0.36 : vRoad.bounds.maxX - 0.36,
        z,
        rotY: westSide ? Math.PI / 2 : -Math.PI / 2,
      });
    }
  });

  const plotMaxX = Math.max(...plots.map((p) => p.bounds.maxX));
  const plotMinZ = Math.min(...plots.map((p) => p.bounds.minZ));
  const plotMaxZ = Math.max(...plots.map((p) => p.bounds.maxZ));

  // Greenbelt perimeter avenues (North, South, West, East)
  for (let x = minPlotX - 4; x <= ventureBounds.maxX + 4; x += 9.5) {
    if (isClearForGreenery(x, plotMinZ - 4.2)) {
      roadTrees.push({
        x,
        z: plotMinZ - 4.2,
        variant: Math.round(x) % 2 === 0 ? 'canopy' : 'ornamental',
        scale: 0.92 + ((Math.abs(Math.round(x)) % 3) * 0.06),
        rotY: x * 0.35,
      });
    }
    if (isClearForGreenery(x, plotMaxZ + 4.4)) {
      roadTrees.push({
        x,
        z: plotMaxZ + 4.4,
        variant: Math.round(x) % 2 === 0 ? 'ornamental' : 'palm',
        scale: 0.9,
        rotY: x * 0.6,
      });
    }
  }

  for (let z = plotMinZ; z <= plotMaxZ; z += 9.5) {
    if (isClearForGreenery(approachX - 5.2, z)) {
      roadTrees.push({
        x: approachX - 5.2,
        z,
        variant: 'canopy',
        scale: 0.95,
        rotY: z * 0.4,
      });
    }
    // 6.1m Landscaped Green Corridor between Col 5 Plots and Community Green Park
    const gapGreenX = (plotMaxX + (parks[0]?.bounds.minX ?? ventureBounds.maxX)) / 2;
    if (parks[0] && isClearForGreenery(gapGreenX, z, 1.8, 0.8)) {
      roadTrees.push({
        x: gapGreenX,
        z,
        variant: Math.round(z) % 2 === 0 ? 'ornamental' : 'palm',
        scale: 0.72,
        rotY: z * 0.7,
      });
      shrubs.push({ x: gapGreenX, z: z + 4.2, scale: 0.65, rotY: z * 0.3 });
    }
    if (isClearForGreenery(ventureBounds.maxX + 4.2, z)) {
      roadTrees.push({
        x: ventureBounds.maxX + 4.2,
        z,
        variant: 'canopy',
        scale: 0.94,
        rotY: z * 0.8,
      });
    }
  }

  // Entrance plaza flanking ornamental palms & hedges
  [
    [approachX - 5.6, entZ + 2.8],
    [approachX + 5.6, entZ + 2.8],
    [approachX - 4.2, entZ + 5.8],
    [approachX + 4.2, entZ + 5.8],
  ].forEach(([px, pz], idx) => {
    if (isClearForGreenery(px, pz, 1.5, 0.8)) {
      roadTrees.push({ x: px, z: pz, variant: 'palm', scale: 0.96, rotY: idx * 0.9 });
    }
  });
  [
    [approachX - 3.6, entZ + 1.4],
    [approachX + 3.6, entZ + 1.4],
    [approachX - 3.6, entZ - 0.8],
    [approachX + 3.6, entZ - 0.8],
  ].forEach(([sx, sz], idx) => {
    if (isClearForGreenery(sx, sz, 1.2, 0.7)) {
      shrubs.push({ x: sx, z: sz, scale: 0.88, rotY: idx * 0.7 });
    }
  });

  // Exterior countryside groves well outside compound boundary walls (for landscape depth)
  const siteMinX = ventureBounds.minX - 18;
  const siteMaxX = ventureBounds.maxX + 18;
  const siteMinZ = ventureBounds.minZ - 16;
  const siteMaxZ = ventureBounds.maxZ + 16;
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2;
    const radiusX = 76 + (i % 4) * 18;
    const radiusZ = 68 + ((i + 2) % 4) * 16;
    const tx = ventureBounds.centerX + Math.cos(angle) * radiusX;
    const tz = ventureBounds.centerZ + Math.sin(angle) * radiusZ;
    // Keep front highway entry corridor clear
    if (tz > siteMaxZ && Math.abs(tx - approachX) < 16) continue;
    if (tx < siteMinX || tx > siteMaxX || tz < siteMinZ || tz > siteMaxZ) {
      surroundingTrees.push({
        x: tx,
        z: tz,
        variant: i % 3 === 0 ? 'ornamental' : 'canopy',
        scale: 1.05 + (i % 3) * 0.22,
        rotY: angle * 2,
      });
    }
  }

  parks.forEach((park) => {
    const { minX, maxX, minZ, maxZ, centerX, centerZ, width, depth } = park.bounds;
    const padX = Math.min(1.6, width * 0.18);
    const padZ = Math.min(1.8, depth * 0.15);

    [
      [minX + padX, minZ + padZ, 'ornamental'],
      [maxX - padX, minZ + padZ, 'ornamental'],
      [minX + padX, maxZ - padZ, 'canopy'],
      [maxX - padX, maxZ - padZ, 'canopy'],
    ].forEach(([x, z, variant], i) => {
      parkTrees.push({ x, z, variant, scale: 0.7, rotY: i * 1.1 });
    });

    parkBenches.push(
      { x: centerX, z: minZ + Math.min(3.0, depth * 0.24), rotY: 0 },
      { x: centerX, z: maxZ - Math.min(3.0, depth * 0.24), rotY: Math.PI }
    );

    shrubs.push(
      { x: minX + 0.9, z: centerZ - 1.5, scale: 0.7, rotY: 0.4 },
      { x: minX + 0.9, z: centerZ + 1.5, scale: 0.7, rotY: 1.2 },
      { x: maxX - 0.9, z: centerZ - 1.5, scale: 0.7, rotY: 2.0 },
      { x: maxX - 0.9, z: centerZ + 1.5, scale: 0.7, rotY: 2.8 }
    );

    gazebos.push({ x: centerX, z: centerZ, scale: 0.44 });

    humans.push(
      { x: centerX - 1.9, z: centerZ + 1.3, rotY: 0.8, shirtTone: 'emerald' },
      { x: centerX + 1.9, z: centerZ - 1.1, rotY: -2.1, shirtTone: 'navy' }
    );
  });

  const gatePlacement = { x: approachX, z: entZ + 1.5, rotY: 0, scale: 0.46 };
  const guardhousePlacement = { x: approachX - 4.7, z: entZ - 1.4, rotY: 0, scale: 0.78 };
  const firstPark = parks[0];
  const siteOfficePlacement = firstPark
    ? {
        x: firstPark.bounds.centerX,
        z: firstPark.bounds.maxZ + 9.2,
        rotY: Math.PI,
        scale: 0.48,
      }
    : {
        x: approachX + 10,
        z: entZ + 12,
        rotY: 0,
        scale: 0.48,
      };

  humans.push(
    { x: approachX + 1.3, z: entZ - 1.1, rotY: -0.4, shirtTone: 'amber' },
    { x: approachX - 1.3, z: entZ - 2.1, rotY: 0.5, shirtTone: 'slate' }
  );
  if (horizontalRoads[0]) {
    humans.push({
      x: horizontalRoads[0].bounds.minX + 14,
      z: horizontalRoads[0].bounds.minZ + 0.45,
      rotY: 1.57,
      shirtTone: 'emerald',
    });
  }

  return {
    entrance,
    roadConnectors,
    roadTrees,
    parkTrees,
    surroundingTrees,
    streetlights,
    parkBenches,
    shrubs,
    humans,
    gazebos,
    gatePlacement,
    guardhousePlacement,
    siteOfficePlacement,
  };
}
