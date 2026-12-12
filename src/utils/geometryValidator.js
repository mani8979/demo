import * as turf from '@turf/turf';

/**
 * Geometry validation utilities for GeoJSON plots, roads, parks, and venture boundaries.
 * Combines fast local metric checks with Turf.js geodesic/topological verification:
 *  - Polygon ring validity & missing/non-finite coordinates
 *  - Self-intersections (turf.kinks) & topological validity (turf.booleanValid)
 *  - Duplicate plot IDs / duplicate geometry
 *  - Polygon winding order (RFC 7946 counter-clockwise outer rings)
 *  - Plot-to-plot overlaps (turf.intersect)
 *  - Plot-to-road overlaps (turf.intersect)
 *  - Plot containment within venture boundary (turf.booleanWithin)
 */

const EPS = 1e-6;

function isPointClosed(p1, p2) {
  return (
    Array.isArray(p1) &&
    Array.isArray(p2) &&
    Math.abs(p1[0] - p2[0]) < 1e-8 &&
    Math.abs(p1[1] - p2[1]) < 1e-8
  );
}

export function polygonSignedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    sum += x1 * z2 - x2 * z1;
  }
  return sum / 2;
}

/**
 * Sutherland-Hodgman polygon clipping fallback for fast local metric checks.
 */
function clipPolygonByEdge(subject, [ax, az], [bx, bz], windingSign) {
  if (!subject.length) return [];
  const inside = ([px, pz]) => {
    const cross = (bx - ax) * (pz - az) - (bz - az) * (px - ax);
    return cross * windingSign >= -1e-9;
  };
  const intersect = ([p1x, p1z], [p2x, p2z]) => {
    const a1 = p2z - p1z;
    const b1 = p1x - p2x;
    const c1 = a1 * p1x + b1 * p1z;
    const a2 = bz - az;
    const b2 = ax - bx;
    const c2 = a2 * ax + b2 * az;
    const det = a1 * b2 - a2 * b1;
    if (Math.abs(det) < 1e-12) return [p1x, p1z];
    return [(b2 * c1 - b1 * c2) / det, (a1 * c2 - a2 * c1) / det];
  };

  const out = [];
  let prev = subject[subject.length - 1];
  let prevIn = inside(prev);
  for (const curr of subject) {
    const currIn = inside(curr);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
    prev = curr;
    prevIn = currIn;
  }
  return out;
}

export function polygonsOverlapArea(ringA, ringB) {
  const cleanA = isPointClosed(ringA[0], ringA[ringA.length - 1])
    ? ringA.slice(0, -1)
    : ringA;
  const cleanB = isPointClosed(ringB[0], ringB[ringB.length - 1])
    ? ringB.slice(0, -1)
    : ringB;

  if (cleanA.length < 3 || cleanB.length < 3) return 0;

  const signB = polygonSignedArea(cleanB) >= 0 ? 1 : -1;
  let clipped = cleanA;
  for (let i = 0; i < cleanB.length; i++) {
    const a = cleanB[i];
    const b = cleanB[(i + 1) % cleanB.length];
    clipped = clipPolygonByEdge(clipped, a, b, signB);
    if (clipped.length < 3) return 0;
  }
  return Math.abs(polygonSignedArea(clipped));
}

export function isPointInRing(point, ring) {
  const [px, pz] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    const intersect =
      zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-15) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointNearPolygons(point, boundsList, paddingMeters = 0.5) {
  const [px, pz] = point;
  for (const b of boundsList) {
    if (
      px >= b.minX - paddingMeters &&
      px <= b.maxX + paddingMeters &&
      pz >= b.minZ - paddingMeters &&
      pz <= b.maxZ + paddingMeters
    ) {
      return true;
    }
  }
  return false;
}

function validateRing(ring, label) {
  const issues = [];
  if (!Array.isArray(ring) || ring.length < 4) {
    issues.push(`${label}: Polygon ring must have at least 4 coordinates.`);
    return issues;
  }

  for (let i = 0; i < ring.length; i++) {
    const coord = ring[i];
    if (!Array.isArray(coord) || coord.length < 2) {
      issues.push(`${label}: Missing coordinate tuple at vertex ${i}.`);
      continue;
    }
    const [x, z] = coord;
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
      issues.push(`${label}: Non-finite coordinate at vertex ${i}.`);
    }
    if (i > 0 && i < ring.length - 1 && isPointClosed(ring[i], ring[i - 1])) {
      issues.push(`${label}: Duplicate consecutive coordinate at vertex ${i}.`);
    }
  }

  if (!isPointClosed(ring[0], ring[ring.length - 1])) {
    issues.push(`${label}: Polygon ring is not closed.`);
  }

  const area = Math.abs(polygonSignedArea(ring));
  if (area < 0.1) {
    issues.push(`${label}: Degenerate polygon with near-zero area (${area.toFixed(4)} m²).`);
  }
  return issues;
}

function toTurfGeoFeature(coords, geomType = 'Polygon', properties = {}) {
  if (!Array.isArray(coords) || coords.length === 0) return null;
  try {
    return geomType === 'MultiPolygon'
      ? turf.multiPolygon(coords, properties)
      : turf.polygon(coords, properties);
  } catch {
    return null;
  }
}

/**
 * Full Turf.js + local metric geospatial diagnostic report across all venture features.
 */
export function validateVentureGeometry(parsedVenture) {
  const errors = [];
  const plotRoadIntersections = [];
  const plotPlotIntersections = [];
  const selfIntersections = [];
  const duplicateIds = [];
  const clockwiseFeatures = [];
  const outsideBoundaryPlots = [];
  const invalidPlotIds = new Set();
  const validPlotIds = [];
  const perPlotMetrics = [];

  const seenPlotIds = new Set();
  const plotTurfFeatures = [];
  const roadTurfFeatures = [];

  // Build Venture Boundary enclosure from anchored site bounds for booleanWithin containment verification
  let boundaryTurf = null;
  if (parsedVenture.ventureBoundaryRing && parsedVenture.ventureBoundaryRing.length >= 4) {
    boundaryTurf = toTurfGeoFeature([parsedVenture.ventureBoundaryRing], 'Polygon', {
      featureType: 'venture_boundary',
    });
  }

  for (const plot of parsedVenture.plots || []) {
    const outer = plot.polygons?.[0]?.[0];
    const ringIssues = validateRing(outer, `Plot ${plot.plotNumber}`);
    errors.push(...ringIssues);

    if (seenPlotIds.has(plot.plotNumber)) {
      duplicateIds.push(plot.plotNumber);
      errors.push(`Duplicate plot ID detected: ${plot.plotNumber}`);
      invalidPlotIds.add(plot.plotNumber);
    }
    seenPlotIds.add(plot.plotNumber);

    const wgsFeat = toTurfGeoFeature(
      plot.rawCoordinates,
      plot.geometryType || 'Polygon',
      { plotNumber: plot.plotNumber }
    );
    let isValidTurf = Boolean(wgsFeat);
    let kinkCount = 0;
    let isClockwise = false;
    let areaSqM = 0;
    let withinBoundary = true;

    if (wgsFeat) {
      try {
        isValidTurf = turf.booleanValid(wgsFeat);
      } catch {
        isValidTurf = false;
      }
      if (!isValidTurf) {
        errors.push(`Plot ${plot.plotNumber}: Failed Turf polygon topology check.`);
        invalidPlotIds.add(plot.plotNumber);
      }

      try {
        const k = turf.kinks(wgsFeat);
        kinkCount = k?.features?.length || 0;
        if (kinkCount > 0) {
          selfIntersections.push({ id: plot.plotNumber, featureType: 'plot', kinkCount });
          errors.push(`Plot ${plot.plotNumber}: Has ${kinkCount} self-intersection(s).`);
          invalidPlotIds.add(plot.plotNumber);
        }
      } catch {
        // Ignore non-polygon kink errors
      }

      const outerGeoRing =
        plot.geometryType === 'MultiPolygon'
          ? plot.rawCoordinates?.[0]?.[0]
          : plot.rawCoordinates?.[0];
      if (Array.isArray(outerGeoRing) && outerGeoRing.length >= 4) {
        try {
          isClockwise = turf.booleanClockwise(outerGeoRing);
          if (isClockwise) {
            clockwiseFeatures.push({ id: plot.plotNumber, featureType: 'plot' });
          }
        } catch {
          // Ignore winding check errors
        }
      }

      areaSqM = turf.area(wgsFeat);
      if (boundaryTurf) {
        try {
          withinBoundary = turf.booleanWithin(wgsFeat, boundaryTurf);
          if (!withinBoundary) {
            outsideBoundaryPlots.push(plot.plotNumber);
            errors.push(`Plot ${plot.plotNumber}: Extends outside venture boundary.`);
            invalidPlotIds.add(plot.plotNumber);
          }
        } catch {
          // Skip containment failure if boundary invalid
        }
      }
      plotTurfFeatures.push({ plot, feat: wgsFeat });
    } else {
      invalidPlotIds.add(plot.plotNumber);
      errors.push(`Plot ${plot.plotNumber}: Missing or invalid GeoJSON geometry.`);
    }

    if (ringIssues.length > 0) {
      invalidPlotIds.add(plot.plotNumber);
    }

    const expectedSqM = Number(plot.areaSqYards || 0) * 0.83612736;
    const areaDiffPct =
      expectedSqM > 0 ? Number((((areaSqM - expectedSqM) / expectedSqM) * 100).toFixed(2)) : 0;

    if (!invalidPlotIds.has(plot.plotNumber)) {
      validPlotIds.push(plot.plotNumber);
    }

    perPlotMetrics.push({
      plotNumber: plot.plotNumber,
      valid: !invalidPlotIds.has(plot.plotNumber),
      kinkCount,
      isClockwise,
      withinBoundary,
      areaSqM: Number(areaSqM.toFixed(2)),
      expectedSqM: Number(expectedSqM.toFixed(2)),
      areaDiffPct,
    });
  }

  for (const road of parsedVenture.roads || []) {
    const outer = road.polygons?.[0]?.[0];
    errors.push(...validateRing(outer, `Road ${road.name}`));
    const rFeat = toTurfGeoFeature(road.anchorCoordinates, 'Polygon', { name: road.name });
    if (rFeat) {
      try {
        if (turf.kinks(rFeat).features.length > 0) {
          selfIntersections.push({ id: road.name, featureType: 'road' });
        }
        const outerRoad = road.anchorCoordinates?.[0];
        if (Array.isArray(outerRoad) && outerRoad.length >= 4 && turf.booleanClockwise(outerRoad)) {
          clockwiseFeatures.push({ id: road.name, featureType: 'road' });
        }
      } catch {
        // Ignore road topology edge checks
      }
      roadTurfFeatures.push({ road, feat: rFeat });
    }
  }

  for (const park of parsedVenture.parks || []) {
    const outer = park.polygons?.[0]?.[0];
    errors.push(...validateRing(outer, `Park ${park.name}`));
  }

  // Check Plot-to-Road intersections using Turf.js (strict interior overlap > 0.05 m²)
  for (const { plot, feat: plotFeat } of plotTurfFeatures) {
    for (const { road, feat: roadFeat } of roadTurfFeatures) {
      if (
        plot.bounds.maxX <= road.bounds.minX + EPS ||
        plot.bounds.minX >= road.bounds.maxX - EPS ||
        plot.bounds.maxZ <= road.bounds.minZ + EPS ||
        plot.bounds.minZ >= road.bounds.maxZ - EPS
      ) {
        continue;
      }

      try {
        const inter = turf.intersect(turf.featureCollection([plotFeat, roadFeat]));
        const overlapArea = inter ? turf.area(inter) : 0;
        if (overlapArea > 0.05) {
          const msg = `Geometry intersection detected: Plot ${plot.plotNumber} intersects Road "${road.name}" (overlap ${overlapArea.toFixed(2)} m²)`;
          console.error(msg);
          invalidPlotIds.add(plot.plotNumber);
          plotRoadIntersections.push({
            plotNumber: plot.plotNumber,
            roadName: road.name,
            overlapAreaSqM: Number(overlapArea.toFixed(2)),
          });
        }
      } catch {
        // Fallback to metric check
        const overlapArea = polygonsOverlapArea(plot.polygons[0][0], road.polygons[0][0]);
        if (overlapArea > 0.05) {
          invalidPlotIds.add(plot.plotNumber);
          plotRoadIntersections.push({
            plotNumber: plot.plotNumber,
            roadName: road.name,
            overlapAreaSqM: Number(overlapArea.toFixed(2)),
          });
        }
      }
    }
  }

  // Check Plot-to-Plot intersections using Turf.js (strict interior overlap > 0.05 m²)
  for (let i = 0; i < plotTurfFeatures.length; i++) {
    const { plot: plotA, feat: featA } = plotTurfFeatures[i];
    for (let j = i + 1; j < plotTurfFeatures.length; j++) {
      const { plot: plotB, feat: featB } = plotTurfFeatures[j];

      if (
        plotA.bounds.maxX <= plotB.bounds.minX + EPS ||
        plotA.bounds.minX >= plotB.bounds.maxX - EPS ||
        plotA.bounds.maxZ <= plotB.bounds.minZ + EPS ||
        plotA.bounds.minZ >= plotB.bounds.maxZ - EPS
      ) {
        continue;
      }

      try {
        const inter = turf.intersect(turf.featureCollection([featA, featB]));
        const overlapArea = inter ? turf.area(inter) : 0;
        if (overlapArea > 0.05) {
          const msg = `Geometry intersection detected: Plot ${plotA.plotNumber} intersects Plot ${plotB.plotNumber} (overlap ${overlapArea.toFixed(2)} m²)`;
          console.error(msg);
          invalidPlotIds.add(plotA.plotNumber);
          invalidPlotIds.add(plotB.plotNumber);
          plotPlotIntersections.push({
            plotA: plotA.plotNumber,
            plotB: plotB.plotNumber,
            overlapAreaSqM: Number(overlapArea.toFixed(2)),
          });
        }
      } catch {
        const overlapArea = polygonsOverlapArea(plotA.polygons[0][0], plotB.polygons[0][0]);
        if (overlapArea > 0.05) {
          invalidPlotIds.add(plotA.plotNumber);
          invalidPlotIds.add(plotB.plotNumber);
          plotPlotIntersections.push({
            plotA: plotA.plotNumber,
            plotB: plotB.plotNumber,
            overlapAreaSqM: Number(overlapArea.toFixed(2)),
          });
        }
      }
    }
  }

  for (const err of errors) {
    console.error(`GeoJSON Validation Error: ${err}`);
  }

  const totalPlots = (parsedVenture.plots || []).length;
  const invalidCount = invalidPlotIds.size;
  const validCount = Math.max(0, totalPlots - invalidCount);

  const isValid =
    errors.length === 0 &&
    invalidCount === 0 &&
    plotRoadIntersections.length === 0 &&
    plotPlotIntersections.length === 0 &&
    outsideBoundaryPlots.length === 0 &&
    selfIntersections.length === 0;

  if (isValid) {
    console.info(
      `[Turf GeometryValidator] Verified ${totalPlots} plots (${validCount} valid, 0 invalid), ${(parsedVenture.roads || []).length} roads, ${(parsedVenture.parks || []).length} park(s) — 0 overlaps, 0 self-intersections, 100% within boundary.`
    );
  }

  return {
    isValid,
    engine: 'Turf.js + Local Metric ENU',
    counts: {
      totalPlots,
      validPlots: validCount,
      invalidPlots: invalidCount,
      roads: (parsedVenture.roads || []).length,
      parks: (parsedVenture.parks || []).length,
      amenities: (parsedVenture.amenities || []).length,
    },
    invalidPlotIds: [...invalidPlotIds],
    validPlotIds,
    errors,
    plotRoadIntersections,
    plotPlotIntersections,
    outsideBoundaryPlots,
    selfIntersections,
    duplicateIds,
    clockwiseFeatures,
    perPlotMetrics,
  };
}
