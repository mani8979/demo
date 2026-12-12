import { useState, useCallback, useMemo } from 'react';
import { computePolylineMeters, computePolygonAreaSqMeters } from '../utils/geoUtils';

function computeLocalPolylineMeters(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][1] - points[i - 1][1];
    total += Math.hypot(dx, dz);
  }
  return total;
}

function computeLocalPolygonSqMeters(points) {
  if (!Array.isArray(points) || points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[(i + 1) % points.length];
    sum += x1 * z2 - x2 * z1;
  }
  return Math.abs(sum) / 2;
}

/**
 * Dual-mode measurement hook:
 * - local metric [x, z] points inside 3D Venture / 2D Venture Layout
 * - WGS84 [lng, lat] geodesic points inside 2D World Map / Split View
 */
export function useMeasurement() {
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [localPoints, setLocalPoints] = useState([]);
  const [geoPoints, setGeoPoints] = useState([]);

  const toggleMeasuring = useCallback(() => {
    setIsMeasuring((prev) => {
      if (prev) {
        setLocalPoints([]);
        setGeoPoints([]);
      }
      return !prev;
    });
  }, []);

  const stopMeasuring = useCallback(() => {
    setIsMeasuring(false);
    setLocalPoints([]);
    setGeoPoints([]);
  }, []);

  const addLocalPoint = useCallback((xz) => {
    setLocalPoints((prev) => [...prev, xz]);
  }, []);

  const addGeoPoint = useCallback((lngLat) => {
    setGeoPoints((prev) => [...prev, lngLat]);
  }, []);

  const undoPoint = useCallback(() => {
    setLocalPoints((prev) => prev.slice(0, -1));
    setGeoPoints((prev) => prev.slice(0, -1));
  }, []);

  const clearPoints = useCallback(() => {
    setLocalPoints([]);
    setGeoPoints([]);
  }, []);

  const localDistanceMeters = useMemo(
    () => computeLocalPolylineMeters(localPoints),
    [localPoints]
  );
  const localAreaSqMeters = useMemo(
    () => computeLocalPolygonSqMeters(localPoints),
    [localPoints]
  );

  const geoDistanceMeters = useMemo(
    () => computePolylineMeters(geoPoints),
    [geoPoints]
  );
  const geoAreaSqMeters = useMemo(
    () => computePolygonAreaSqMeters(geoPoints),
    [geoPoints]
  );

  const geojson = useMemo(() => {
    const features = [];
    geoPoints.forEach((pt, idx) => {
      features.push({
        type: 'Feature',
        properties: { kind: 'vertex', index: idx + 1 },
        geometry: { type: 'Point', coordinates: pt },
      });
    });
    if (geoPoints.length >= 2) {
      features.push({
        type: 'Feature',
        properties: { kind: 'line' },
        geometry: { type: 'LineString', coordinates: geoPoints },
      });
    }
    if (geoPoints.length >= 3) {
      features.push({
        type: 'Feature',
        properties: { kind: 'polygon' },
        geometry: { type: 'Polygon', coordinates: [[...geoPoints, geoPoints[0]]] },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [geoPoints]);

  return {
    isMeasuring,
    points: localPoints,
    geoPoints,
    distanceMeters: localDistanceMeters,
    areaSqMeters: localAreaSqMeters,
    geoDistanceMeters,
    geoAreaSqMeters,
    geojson,
    toggleMeasuring,
    stopMeasuring,
    addPoint: addLocalPoint,
    addGeoPoint,
    undoPoint,
    clearPoints,
  };
}
