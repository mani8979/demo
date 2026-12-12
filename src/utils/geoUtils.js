import * as turf from '@turf/turf';
import { VENTURE_INFO } from '../config/mapConfig.js';

const EARTH_RADIUS_M = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;
const METERS_PER_FOOT = 0.3048;

// Planar scale factors anchored at the sample venture origin
const ORIGIN_LNG = VENTURE_INFO.center[0];
const ORIGIN_LAT = VENTURE_INFO.center[1];
const METERS_PER_DEG_LAT = 110675;
const METERS_PER_DEG_LNG = 111320 * Math.cos(ORIGIN_LAT * DEG_TO_RAD);

/**
 * Convert WGS84 [lng, lat] to local metric coordinates [x, z] for Three.js.
 * +X = East, -Z = North, +Z = South.
 */
export function lngLatToWorld([lng, lat], origin = [ORIGIN_LNG, ORIGIN_LAT]) {
  const [oLng, oLat] = origin;
  const x = (lng - oLng) * METERS_PER_DEG_LNG;
  const z = -(lat - oLat) * METERS_PER_DEG_LAT;
  return [x, z];
}

/**
 * Convert local metric [x, z] back to [lng, lat].
 */
export function worldToLngLat([x, z], origin = [ORIGIN_LNG, ORIGIN_LAT]) {
  const [oLng, oLat] = origin;
  return [
    oLng + x / METERS_PER_DEG_LNG,
    oLat - z / METERS_PER_DEG_LAT,
  ];
}

/**
 * Detect whether a plot coordinates array represents a Polygon (depth 3) or MultiPolygon (depth 4).
 */
export function inferGeometryType(coordinates, explicitType) {
  if (explicitType === 'MultiPolygon' || explicitType === 'Polygon') {
    return explicitType;
  }
  if (!Array.isArray(coordinates) || coordinates.length === 0) return 'Polygon';
  if (Array.isArray(coordinates[0]) && Array.isArray(coordinates[0][0]) && Array.isArray(coordinates[0][0][0])) {
    return 'MultiPolygon';
  }
  return 'Polygon';
}

/**
 * Compute polygon-aware label coordinate [lng, lat] strictly inside a Polygon or MultiPolygon.
 * Uses Turf centroid when verified inside the polygon, falling back to turf.pointOnFeature for concave/L-shaped plots.
 */
export function getPlotCentroid(coordinates, geometryType) {
  const type = inferGeometryType(coordinates, geometryType);
  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    return VENTURE_INFO.center;
  }

  try {
    const feat =
      type === 'MultiPolygon' ? turf.multiPolygon(coordinates) : turf.polygon(coordinates);
    const center = turf.centroid(feat);
    if (turf.booleanPointInPolygon(center, feat)) {
      return center.geometry.coordinates;
    }
    const onSurface = turf.pointOnFeature(feat);
    return onSurface.geometry.coordinates;
  } catch {
    const rings = type === 'MultiPolygon' ? coordinates.flat() : coordinates;
    const outerRing = rings?.[0];
    if (!Array.isArray(outerRing) || outerRing.length === 0) {
      return VENTURE_INFO.center;
    }
    const len =
      outerRing.length > 1 &&
      outerRing[0][0] === outerRing[outerRing.length - 1][0] &&
      outerRing[0][1] === outerRing[outerRing.length - 1][1]
        ? outerRing.length - 1
        : outerRing.length;
    let sumLng = 0;
    let sumLat = 0;
    for (let i = 0; i < len; i++) {
      sumLng += outerRing[i][0];
      sumLat += outerRing[i][1];
    }
    return [sumLng / len, sumLat / len];
  }
}

/**
 * Convert plots array from JSON/state into a MapLibre-ready GeoJSON FeatureCollection
 * plus label point features so plot numbers remain crisp inside every polygon/multipolygon.
 */
export function plotsToGeoJSON(plots, selectedPlotId, matchingPlotIdsSet = null) {
  const polygonFeatures = [];
  const labelFeatures = [];

  for (const plot of plots) {
    const coords = plot.rawCoordinates || plot.coordinates;
    if (!coords || coords.length === 0) continue;
    const geometryType = inferGeometryType(coords, plot.geometryType);
    const isSelected = plot.plotNumber === selectedPlotId;
    const isDimmed = matchingPlotIdsSet ? !matchingPlotIdsSet.has(plot.plotNumber) : false;
    const areaVal = plot.areaSqYards ?? plot.area ?? 0;
    const priceVal = plot.priceINR ?? plot.price ?? 0;
    const roadVal = plot.roadWidthFt ? `${plot.roadWidthFt} ft` : plot.roadWidth || '30 ft';

    polygonFeatures.push({
      type: 'Feature',
      id: plot.plotNumber,
      properties: {
        plotNumber: plot.plotNumber,
        area: areaVal,
        price: priceVal,
        dimensions: plot.dimensions,
        facing: plot.facing,
        roadWidth: roadVal,
        status: plot.status,
        category: plot.category || 'residential',
        isSelected,
        isDimmed,
        renderStatus: isSelected ? 'selected' : plot.status,
      },
      geometry: {
        type: geometryType,
        coordinates: coords,
      },
    });

    // Place a label feature per polygon part
    const parts = geometryType === 'MultiPolygon' ? coords : [coords];
    parts.forEach((polyRings, idx) => {
      if (idx > 0) return;
      const center = getPlotCentroid(polyRings, 'Polygon');
      labelFeatures.push({
        type: 'Feature',
        properties: {
          plotNumber: plot.plotNumber,
          area: areaVal,
          status: plot.status,
          isSelected,
          isDimmed,
          category: plot.category || 'residential',
        },
        geometry: {
          type: 'Point',
          coordinates: center,
        },
      });
    });
  }

  return {
    polygons: {
      type: 'FeatureCollection',
      features: polygonFeatures,
    },
    labels: {
      type: 'FeatureCollection',
      features: labelFeatures,
    },
  };
}

/**
 * Generate a rectangular plot polygon around a center [lng, lat] using widthFt x depthFt.
 * Useful when adding a new demo plot from Admin Preview Mode.
 */
export function createRectangularPlotCoordinates(centerLngLat, widthFt = 40, depthFt = 45) {
  const [cLng, cLat] = centerLngLat;
  const halfWidthM = (widthFt * METERS_PER_FOOT) / 2;
  const halfDepthM = (depthFt * METERS_PER_FOOT) / 2;
  const dLng = halfWidthM / METERS_PER_DEG_LNG;
  const dLat = halfDepthM / METERS_PER_DEG_LAT;

  const ring = [
    [Number((cLng - dLng).toFixed(7)), Number((cLat - dLat).toFixed(7))],
    [Number((cLng + dLng).toFixed(7)), Number((cLat - dLat).toFixed(7))],
    [Number((cLng + dLng).toFixed(7)), Number((cLat + dLat).toFixed(7))],
    [Number((cLng - dLng).toFixed(7)), Number((cLat + dLat).toFixed(7))],
    [Number((cLng - dLng).toFixed(7)), Number((cLat - dLat).toFixed(7))],
  ];

  return [ring];
}

/**
 * Parse dimension text like "40 x 45 ft" into [widthFt, depthFt].
 */
export function parseDimensionsFeet(dimensionsText) {
  if (!dimensionsText) return [40, 45];
  const matches = String(dimensionsText).match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/i);
  if (!matches) return [40, 45];
  return [Number(matches[1]) || 40, Number(matches[2]) || 45];
}

/**
 * Haversine distance in meters between two [lng, lat] points.
 */
export function haversineDistanceMeters(coordA, coordB) {
  const [lng1, lat1] = coordA;
  const [lng2, lat2] = coordB;
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Total polyline length in meters.
 */
export function computePolylineMeters(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineDistanceMeters(points[i - 1], points[i]);
  }
  return total;
}

/**
 * Compute polygon area in square meters using local equirectangular Shoelace formula
 * (highly accurate at parcel / venture scales).
 */
export function computePolygonAreaSqMeters(points) {
  if (!Array.isArray(points) || points.length < 3) return 0;
  const metric = points.map((pt) => lngLatToWorld(pt, points[0]));
  let sum = 0;
  for (let i = 0; i < metric.length; i++) {
    const [x1, y1] = metric[i];
    const [x2, y2] = metric[(i + 1) % metric.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

/**
 * Compute LngLatBounds [[minLng, minLat], [maxLng, maxLat]] for a plot.
 */
export function getPlotBounds(coordinates, geometryType) {
  const type = inferGeometryType(coordinates, geometryType);
  const rings = type === 'MultiPolygon' ? coordinates.flat() : coordinates;
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  for (const ring of rings) {
    for (const [lng, lat] of ring) {
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
    }
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}
