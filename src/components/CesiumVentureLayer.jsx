import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  Color,
  ColorMaterialProperty,
  DistanceDisplayCondition,
  EllipsoidTerrainProvider,
  HeadingPitchRoll,
  LabelStyle,
  PolygonHierarchy,
  ShadowMode,
  Transforms,
  VerticalOrigin,
  sampleTerrainMostDetailed,
} from 'cesium';
import { PLOT_STATUS_COLORS } from '../config/mapConfig';
import { isCoarseOrMobileViewport } from '../utils/mobilePerf';
import {
  buildEnuFrame,
  localXZToWGS84Cartesian,
  resolveActiveAnchor,
} from '../utils/geojsonNormalizer';
import { offsetRingPoints } from '../utils/threeGeometry';

const GLB_URLS = {
  gate: '/models/entrance-gate.glb',
  guardhouse: '/models/guardhouse.glb',
  clubhouse: '/models/clubhouse.glb',
  gazebo: '/models/gazebo.glb',
  bench: '/models/bench.glb',
  streetlight: '/models/streetlight.glb',
  canopy: '/models/tree-canopy.glb',
  ornamental: '/models/tree-ornamental.glb',
  palm: '/models/tree-palm.glb',
  shrub: '/models/plant-shrub.glb',
  human: '/models/human.glb',
};

let preloadStarted = false;
function preloadMasterplanGlbAssets() {
  if (preloadStarted || typeof fetch !== 'function') return;
  preloadStarted = true;
  Object.values(GLB_URLS).forEach((url) => {
    fetch(url).catch(() => {});
  });
}

function boxLocalCorners(cx, cz, width, depth) {
  const hw = width / 2;
  const hd = depth / 2;
  return [
    [cx - hw, cz - hd],
    [cx + hw, cz - hd],
    [cx + hw, cz + hd],
    [cx - hw, cz + hd],
  ];
}

function localRingToCartesians(ring, enuMatrix, bearingDeg, upMeters = 0) {
  return ring.map(([x, z]) => localXZToWGS84Cartesian(x, z, upMeters, enuMatrix, bearingDeg));
}

function createOrientedQuaternion(positionCartesian, rotY = 0, headingOffsetRad = 0) {
  const hpr = new HeadingPitchRoll(-rotY + headingOffsetRad, 0, 0);
  return Transforms.headingPitchRollQuaternion(positionCartesian, hpr);
}

/**
 * Resolve bright architectural Cesium color for a plot status / hover / selection / filter state.
 */
function resolvePlotVisualColors(plot, { isSelected, isHovered, isMatched }) {
  const baseHex = isSelected
    ? PLOT_STATUS_COLORS.selected
    : PLOT_STATUS_COLORS[plot.status] || PLOT_STATUS_COLORS.available;

  let fillColor = Color.fromCssColorString(baseHex);
  if (isHovered && !isSelected) {
    fillColor = fillColor.brighten(0.18, new Color());
  }
  const fillAlpha = !isMatched ? 0.28 : isSelected ? 0.98 : isHovered ? 0.96 : 0.94;

  const wallHex = isSelected ? '#2563eb' : isHovered ? '#ffffff' : '#ece7dc';
  const wallColor = Color.fromCssColorString(wallHex).withAlpha(!isMatched ? 0.45 : 1.0);
  const wallOutlineColor = Color.fromCssColorString(
    isSelected ? '#93c5fd' : isHovered ? '#0f172a' : '#64748b'
  );

  return {
    washColor: fillColor.withAlpha(fillAlpha),
    soilAlpha: !isMatched ? 0.42 : 1.0,
    wallColor,
    wallOutlineColor,
  };
}

/**
 * Progressive-LOD 3D Real Estate Venture Layer anchored directly onto Cesium WGS84 Earth.
 * - Zero entity recreation on hover/selection/filter (eliminates Worker geometry flicker)
 * - Separated vertical clearance tiers (zero coplanar Z-fighting)
 * - Vibrant daylight status colors matching BBG Maps 2D layers
 */
export default function CesiumVentureLayer({
  viewer,
  propertyAnchor = null,
  plots,
  roads,
  parks,
  ventureBounds,
  layoutObjects,
  selectedPlotNumber,
  hoveredPlotNumber,
  matchingPlotSet,
  isFilterActive,
  detailTier = 'far', // 'far' | 'preload' | 'near'
  onTerrainInfoChange,
}) {
  const staticEntityIdsRef = useRef([]);
  const detailAssetIdsRef = useRef([]);
  const plotEntitiesRef = useRef([]); // Array of { plotNumber, soilEnt, washEnt, wallEnt, lblEnt }
  const selectionBeaconRef = useRef(null);

  const [groundBaseElev, setGroundBaseElev] = useState(0);
  const [enableDetailedAssets, setEnableDetailedAssets] = useState(() => detailTier === 'near');

  const anchor = propertyAnchor || resolveActiveAnchor();
  const bearingDeg = anchor.bearingDeg || 0;

  // Build structural key so Plot geometry ONLY rebuilds when plots are added/removed/relocated/resized,
  // NEVER when status color, selection, or hover changes!
  const plotGeometryKey = useMemo(() => {
    return (plots || [])
      .map((p) => {
        const firstPt = p.polygons?.[0]?.[0]?.[0];
        const ptSig = firstPt ? `${firstPt[0].toFixed(2)},${firstPt[1].toFixed(2)}` : '';
        return `${p.plotNumber}:${p.polygons?.[0]?.[0]?.length || 0}:${ptSig}`;
      })
      .join('|');
  }, [plots]);

  // 1. Preload GLB assets smoothly at regional zoom; activate 3D GLB assets at venture proximity
  useEffect(() => {
    if (detailTier === 'preload' || detailTier === 'near') {
      preloadMasterplanGlbAssets();
    }
    if (detailTier === 'near' && !enableDetailedAssets) {
      setEnableDetailedAssets(true);
    }
  }, [detailTier, enableDetailedAssets]);

  // 2. Sample real terrain elevation at anchor origin if World DEM terrain is configured
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    let cancelled = false;

    const sampleOriginTerrain = async () => {
      const provider = viewer.terrainProvider;
      if (!provider || provider instanceof EllipsoidTerrainProvider) {
        if (!cancelled) {
          setGroundBaseElev(0);
          onTerrainInfoChange?.('WGS84 Ellipsoid (0.0m reference)');
        }
        return;
      }

      try {
        const samples = [Cartographic.fromDegrees(anchor.lng, anchor.lat)];
        const updated = await sampleTerrainMostDetailed(provider, samples);
        if (cancelled || viewer.isDestroyed()) return;
        const elev = Number.isFinite(updated?.[0]?.height) ? updated[0].height : 0;
        setGroundBaseElev(elev);
        onTerrainInfoChange?.(`Cesium DEM Terrain (${elev.toFixed(1)}m MSL)`);
      } catch {
        if (!cancelled) {
          setGroundBaseElev(0);
          onTerrainInfoChange?.('WGS84 Ellipsoid (terrain fallback)');
        }
      }
    };

    sampleOriginTerrain();
    const removeListener = viewer.terrainProviderChanged?.addEventListener?.(sampleOriginTerrain);

    return () => {
      cancelled = true;
      if (typeof removeListener === 'function') removeListener();
    };
  }, [viewer, anchor.lng, anchor.lat]);

  const removeEntitiesById = (idsRef) => {
    if (!viewer || viewer.isDestroyed()) return;
    for (const id of idsRef.current) {
      viewer.entities.removeById(id);
    }
    idsRef.current = [];
  };

  // 3. Static Infrastructure (Footprint, Perimeter Walls, Roads, Sidewalks, Crosswalks, Park)
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !ventureBounds || !roads?.length) return;

    removeEntitiesById(staticEntityIdsRef);
    const ids = [];
    const addEntity = (spec) => {
      if (viewer.isDestroyed()) return null;
      const ent = viewer.entities.add(spec);
      ids.push(ent.id);
      return ent;
    };

    const mobilePerf = isCoarseOrMobileViewport();
    const shadowCast = mobilePerf ? ShadowMode.DISABLED : ShadowMode.ENABLED;
    const shadowReceive = mobilePerf ? ShadowMode.DISABLED : ShadowMode.RECEIVE_ONLY;

    const enu = buildEnuFrame(groundBaseElev, anchor);
    const distVentureDetail = new DistanceDisplayCondition(0, mobilePerf ? 2600 : 3800);
    const distRoadMarks = new DistanceDisplayCondition(0, mobilePerf ? 650 : 1600);
    const distRegionalOutline = new DistanceDisplayCondition(1500, 65000);

    const padX = 9;
    const padZ = 8;
    const minX = ventureBounds.minX - padX;
    const maxX = ventureBounds.maxX + padX;
    const minZ = ventureBounds.minZ - padZ;
    const maxZ = ventureBounds.maxZ + padZ;

    // A) Regional Footprint Polyline (1.5 km - 65 km)
    const footprintCorners = [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
      [minX, minZ],
    ];
    addEntity({
      id: 'venture-regional-footprint',
      polyline: {
        positions: localRingToCartesians(footprintCorners, enu, bearingDeg, 2),
        width: 3,
        material: Color.fromCssColorString('#00e676').withAlpha(0.92),
        clampToGround: true,
        distanceDisplayCondition: distRegionalOutline,
      },
    });

    // B) Site Perimeter Terrace (tight inside perimeter walls; outside remains natural satellite terrain)
    const terraceCorners = [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
    ];
    addEntity({
      id: 'venture-site-terrace',
      polygon: {
        hierarchy: new PolygonHierarchy(localRingToCartesians(terraceCorners, enu, bearingDeg, 0)),
        height: groundBaseElev - 0.3,
        extrudedHeight: groundBaseElev + 0.02,
        material: Color.fromCssColorString('#527442').withAlpha(0.86),
        shadows: shadowReceive,
        distanceDisplayCondition: distVentureDetail,
      },
    });

    // C) Compound Masonry Perimeter Walls + Pillars
    const entPos = layoutObjects?.entrance?.position || [minX + 6, maxZ];
    const gateCenterX = Math.min(entPos[0], ventureBounds.minX + 1.5);
    const gateGapHalf = 4.4;
    const swLeftLen = Math.max(0, gateCenterX - gateGapHalf - minX);
    const swRightLen = Math.max(0, maxX - (gateCenterX + gateGapHalf));

    const wallSegments = [
      boxLocalCorners((minX + maxX) / 2, minZ, maxX - minX, 0.36),
      boxLocalCorners(maxX, (minZ + maxZ) / 2, 0.36, maxZ - minZ),
      boxLocalCorners(minX, (minZ + maxZ) / 2, 0.36, maxZ - minZ),
    ];
    if (swLeftLen > 0.5) {
      wallSegments.push(boxLocalCorners(minX + swLeftLen / 2, maxZ, swLeftLen, 0.36));
    }
    if (swRightLen > 0.5) {
      wallSegments.push(boxLocalCorners(maxX - swRightLen / 2, maxZ, swRightLen, 0.36));
    }

    wallSegments.forEach((corners, idx) => {
      addEntity({
        id: `venture-compound-wall-${idx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(localRingToCartesians(corners, enu, bearingDeg, 0)),
          height: groundBaseElev - 0.15,
          extrudedHeight: groundBaseElev + 1.55,
          material: Color.fromCssColorString('#ebe6db'),
          outline: true,
          outlineColor: Color.fromCssColorString('#94a3b8'),
          shadows: shadowCast,
          distanceDisplayCondition: distVentureDetail,
        },
      });
    });

    const piers = [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
    ];
    const pierStep = mobilePerf ? 26 : 13;
    for (let x = minX + 13; x < maxX - 8; x += pierStep) {
      piers.push([x, minZ]);
      if (Math.abs(x - gateCenterX) > gateGapHalf + 1.5) piers.push([x, maxZ]);
    }
    for (let z = minZ + 13; z < maxZ - 8; z += pierStep) {
      piers.push([minX, z]);
      piers.push([maxX, z]);
    }
    piers.forEach(([px, pz], idx) => {
      addEntity({
        id: `venture-wall-pier-${idx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(boxLocalCorners(px, pz, 0.65, 0.65), enu, bearingDeg, 0)
          ),
          height: groundBaseElev - 0.15,
          extrudedHeight: groundBaseElev + 1.95,
          material: Color.fromCssColorString('#dcd6c8'),
          shadows: shadowCast,
          distanceDisplayCondition: distVentureDetail,
        },
      });
    });

    // D) Engineered Road Network (Strictly inset & non-overlapping vertical tiers)
    const horizontalRoads = roads.filter((r) => r.orientation === 'horizontal');
    const verticalRoads = roads.filter((r) => r.orientation === 'vertical');
    const SIDEWALK_W = 0.68;

    roads.forEach((road, rIdx) => {
      road.polygons.forEach((poly, pIdx) => {
        if (!poly?.[0]) return;
        addEntity({
          id: `venture-road-paver-${rIdx}-${pIdx}`,
          polygon: {
            hierarchy: new PolygonHierarchy(localRingToCartesians(poly[0], enu, bearingDeg, 0)),
            height: groundBaseElev - 0.12,
            extrudedHeight: groundBaseElev + 0.06,
            material: Color.fromCssColorString('#dcd7ca'),
            shadows: shadowReceive,
            distanceDisplayCondition: distVentureDetail,
          },
        });
      });
    });

    horizontalRoads.forEach((hRoad, hIdx) => {
      const { minX: hx1, maxX: hx2, minZ: hz1, maxZ: hz2, depth, centerZ } = hRoad.bounds;

      addEntity({
        id: `venture-hroad-asphalt-${hIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(
              boxLocalCorners((hx1 + hx2) / 2, centerZ, Math.max(1, hx2 - hx1 - 0.5), Math.max(1, depth - SIDEWALK_W * 2)),
              enu,
              bearingDeg,
              0
            )
          ),
          height: groundBaseElev + 0.065,
          extrudedHeight: groundBaseElev + 0.095,
          material: Color.fromCssColorString('#2c333e'),
          shadows: shadowReceive,
          distanceDisplayCondition: distVentureDetail,
        },
      });

      const sortedV = [...verticalRoads].sort((a, b) => a.bounds.minX - b.bounds.minX);
      let curX = hx1 + 0.1;
      const curbSegs = [];
      for (const vRoad of sortedV) {
        const segEnd = Math.min(hx2 - 0.1, vRoad.bounds.minX);
        if (segEnd - curX > 0.6) {
          curbSegs.push([(curX + segEnd) / 2, segEnd - curX]);
        }
        curX = Math.max(curX, vRoad.bounds.maxX);
      }
      if (hx2 - 0.1 - curX > 0.6) curbSegs.push([(curX + hx2 - 0.1) / 2, hx2 - 0.1 - curX]);

      curbSegs.forEach(([segCx, segLen], cIdx) => {
        [hz1 + SIDEWALK_W / 2, hz2 - SIDEWALK_W / 2].forEach((czSide, sIdx) => {
          addEntity({
            id: `venture-hcurb-${hIdx}-${cIdx}-${sIdx}`,
            polygon: {
              hierarchy: new PolygonHierarchy(
                localRingToCartesians(boxLocalCorners(segCx, czSide, segLen, SIDEWALK_W), enu, bearingDeg, 0)
              ),
              height: groundBaseElev + 0.065,
              extrudedHeight: groundBaseElev + 0.135,
              material: Color.fromCssColorString('#ede8de'),
              distanceDisplayCondition: distRoadMarks,
            },
          });
        });
      });

      const dashStep = mobilePerf ? 7.6 : 3.8;
      for (let x = hx1 + 2.4; x <= hx2 - 2.4; x += dashStep) {
        const inJ = verticalRoads.some((v) => x >= v.bounds.minX - 1.2 && x <= v.bounds.maxX + 1.2);
        if (inJ) continue;
        addEntity({
          id: `venture-hdash-${hIdx}-${Math.round(x * 10)}`,
          polygon: {
            hierarchy: new PolygonHierarchy(
              localRingToCartesians(boxLocalCorners(x, centerZ, 1.85, 0.14), enu, bearingDeg, 0)
            ),
            height: groundBaseElev + 0.106,
            extrudedHeight: groundBaseElev + 0.118,
            material: Color.fromCssColorString('#f8fafc'),
            distanceDisplayCondition: distRoadMarks,
          },
        });
      }
    });

    verticalRoads.forEach((vRoad, vIdx) => {
      const { minZ: vz1, maxZ: vz2, width, centerX } = vRoad.bounds;

      addEntity({
        id: `venture-vroad-asphalt-${vIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(
              boxLocalCorners(centerX, (vz1 + vz2) / 2, Math.max(1, width - SIDEWALK_W * 2), Math.max(1, vz2 - vz1 - 0.5)),
              enu,
              bearingDeg,
              0
            )
          ),
          height: groundBaseElev + 0.068,
          extrudedHeight: groundBaseElev + 0.098,
          material: Color.fromCssColorString('#2c333e'),
          shadows: shadowReceive,
          distanceDisplayCondition: distVentureDetail,
        },
      });

      const vDashStep = mobilePerf ? 7.6 : 3.8;
      for (let z = vz1 + 2.4; z <= vz2 - 2.4; z += vDashStep) {
        const inJ = horizontalRoads.some((h) => z >= h.bounds.minZ - 1.2 && z <= h.bounds.maxZ + 1.2);
        if (inJ) continue;
        addEntity({
          id: `venture-vdash-${vIdx}-${Math.round(z * 10)}`,
          polygon: {
            hierarchy: new PolygonHierarchy(
              localRingToCartesians(boxLocalCorners(centerX, z, 0.14, 1.85), enu, bearingDeg, 0)
            ),
            height: groundBaseElev + 0.106,
            extrudedHeight: groundBaseElev + 0.118,
            material: Color.fromCssColorString('#f8fafc'),
            distanceDisplayCondition: distRoadMarks,
          },
        });
      }
    });

    horizontalRoads.forEach((hRoad, hIdx) => {
      verticalRoads.forEach((vRoad, vIdx) => {
        const jMinX = Math.max(hRoad.bounds.minX, vRoad.bounds.minX);
        const jMaxX = Math.min(hRoad.bounds.maxX, vRoad.bounds.maxX);
        const jMinZ = Math.max(hRoad.bounds.minZ, vRoad.bounds.minZ);
        const jMaxZ = Math.min(hRoad.bounds.maxZ, vRoad.bounds.maxZ);
        if (jMaxX <= jMinX || jMaxZ <= jMinZ) return;

        const cx = (jMinX + jMaxX) / 2;
        const cz = (jMinZ + jMaxZ) / 2;
        const jWidth = jMaxX - jMinX - 0.12;
        const jDepth = jMaxZ - jMinZ - 0.12;

        addEntity({
          id: `venture-junction-${hIdx}-${vIdx}`,
          polygon: {
            hierarchy: new PolygonHierarchy(
              localRingToCartesians(boxLocalCorners(cx, cz, jWidth, jDepth), enu, bearingDeg, 0)
            ),
            height: groundBaseElev + 0.068,
            extrudedHeight: groundBaseElev + 0.102,
            material: Color.fromCssColorString('#2c333e'),
            shadows: shadowReceive,
            distanceDisplayCondition: distVentureDetail,
          },
        });

        if (hRoad.name === 'Central Avenue 1') {
          [-1, 1].forEach((dir, dIdx) => {
            const cwX = cx + dir * (jWidth / 2 + 1.0);
            if (cwX > hRoad.bounds.minX + 1 && cwX < hRoad.bounds.maxX - 1) {
              for (let k = -1.5; k <= 1.5; k += 0.68) {
                addEntity({
                  id: `venture-cw-${vIdx}-${dIdx}-${Math.round((k + 2) * 10)}`,
                  polygon: {
                    hierarchy: new PolygonHierarchy(
                      localRingToCartesians(boxLocalCorners(cwX, cz + k, 0.9, 0.3), enu, bearingDeg, 0)
                    ),
                    height: groundBaseElev + 0.106,
                    extrudedHeight: groundBaseElev + 0.118,
                    material: Color.fromCssColorString('#f8fafc'),
                    distanceDisplayCondition: distRoadMarks,
                  },
                });
              }
            }
          });
        }
      });
    });

    (layoutObjects?.roadConnectors || []).forEach((conn, cIdx) => {
      addEntity({
        id: `venture-entrance-paver-${cIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(
              boxLocalCorners(conn.x, conn.zCenter + 1.5, conn.width + 0.6, conn.length + 10),
              enu,
              bearingDeg,
              0
            )
          ),
          height: groundBaseElev - 0.1,
          extrudedHeight: groundBaseElev + 0.065,
          material: Color.fromCssColorString('#dcd7ca'),
          distanceDisplayCondition: distVentureDetail,
        },
      });
      addEntity({
        id: `venture-entrance-asphalt-${cIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(
              boxLocalCorners(conn.x, conn.zCenter + 1.5, conn.width - 0.85, conn.length + 10),
              enu,
              bearingDeg,
              0
            )
          ),
          height: groundBaseElev + 0.068,
          extrudedHeight: groundBaseElev + 0.098,
          material: Color.fromCssColorString('#2c333e'),
          distanceDisplayCondition: distVentureDetail,
        },
      });
      addEntity({
        id: `venture-entrance-join-${cIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(
              boxLocalCorners(conn.joinX, conn.joinZ, conn.joinWidth, conn.joinDepth - 1.36),
              enu,
              bearingDeg,
              0
            )
          ),
          height: groundBaseElev + 0.068,
          extrudedHeight: groundBaseElev + 0.102,
          material: Color.fromCssColorString('#2c333e'),
          distanceDisplayCondition: distVentureDetail,
        },
      });
    });

    // E) Community Green Park
    (parks || []).forEach((park, pIdx) => {
      const outer = park.polygons?.[0]?.[0];
      if (!outer) return;

      addEntity({
        id: `venture-park-curb-${pIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(localRingToCartesians(outer, enu, bearingDeg, 0)),
          height: groundBaseElev - 0.1,
          extrudedHeight: groundBaseElev + 0.06,
          material: Color.fromCssColorString('#dedad0'),
          distanceDisplayCondition: distVentureDetail,
        },
      });

      const innerLawn = offsetRingPoints(outer, -0.35);
      addEntity({
        id: `venture-park-lawn-${pIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(localRingToCartesians(innerLawn, enu, bearingDeg, 0)),
          height: groundBaseElev + 0.065,
          extrudedHeight: groundBaseElev + 0.09,
          material: Color.fromCssColorString('#4eb857'),
          shadows: shadowReceive,
          distanceDisplayCondition: distVentureDetail,
        },
      });

      const b = park.bounds;
      addEntity({
        id: `venture-park-walk-h-${pIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(
              boxLocalCorners(b.centerX, b.centerZ, Math.max(1, b.width - 0.7), 1.3),
              enu,
              bearingDeg,
              0
            )
          ),
          height: groundBaseElev + 0.095,
          extrudedHeight: groundBaseElev + 0.115,
          material: Color.fromCssColorString('#ece7dc'),
          distanceDisplayCondition: distRoadMarks,
        },
      });
      addEntity({
        id: `venture-park-walk-v-${pIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(
              boxLocalCorners(b.centerX, b.centerZ, 1.3, Math.max(1, b.depth - 0.7)),
              enu,
              bearingDeg,
              0
            )
          ),
          height: groundBaseElev + 0.095,
          extrudedHeight: groundBaseElev + 0.115,
          material: Color.fromCssColorString('#ece7dc'),
          distanceDisplayCondition: distRoadMarks,
        },
      });
      const rPlaza = Math.max(1.8, Math.min(b.width, b.depth) * 0.24);
      const circlePts = [];
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        circlePts.push([b.centerX + Math.cos(a) * rPlaza, b.centerZ + Math.sin(a) * rPlaza]);
      }
      addEntity({
        id: `venture-park-plaza-${pIdx}`,
        polygon: {
          hierarchy: new PolygonHierarchy(localRingToCartesians(circlePts, enu, bearingDeg, 0)),
          height: groundBaseElev + 0.118,
          extrudedHeight: groundBaseElev + 0.138,
          material: Color.fromCssColorString('#f2eee6'),
          distanceDisplayCondition: distRoadMarks,
        },
      });

      addEntity({
        id: `venture-park-label-${pIdx}`,
        position: localXZToWGS84Cartesian(b.centerX, b.centerZ, groundBaseElev + 3.0, enu, bearingDeg),
        label: {
          text: park.name || 'Community Green Park',
          font: '700 11px Inter, sans-serif',
          fillColor: Color.fromCssColorString('#dcfce7'),
          outlineColor: Color.fromCssColorString('#064e3b'),
          outlineWidth: 3,
          style: LabelStyle.FILL_AND_OUTLINE,
          verticalOrigin: VerticalOrigin.BOTTOM,
          distanceDisplayCondition: new DistanceDisplayCondition(0, 950),
        },
      });
    });

    staticEntityIdsRef.current = ids;
    viewer.scene?.requestRender?.();

    return () => {
      removeEntitiesById(staticEntityIdsRef);
      if (!viewer.isDestroyed()) viewer.scene?.requestRender?.();
    };
  }, [viewer, roads, parks, ventureBounds, layoutObjects, groundBaseElev, anchor.lng, anchor.lat, bearingDeg]);

  // 4A. Create Plot Geometry Entities ONCE per structural layout (NEVER torn down on hover or selection!)
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !plots?.length) return;

    // Clear previous structural plot entities only when structural keys / terrain elevation change
    for (const item of plotEntitiesRef.current) {
      viewer.entities.remove(item.soilEnt);
      viewer.entities.remove(item.washEnt);
      viewer.entities.remove(item.wallEnt);
      viewer.entities.remove(item.lblEnt);
    }
    plotEntitiesRef.current = [];

    if (selectionBeaconRef.current) {
      viewer.entities.remove(selectionBeaconRef.current);
      selectionBeaconRef.current = null;
    }

    const mobilePerf = isCoarseOrMobileViewport();
    const shadowCast = mobilePerf ? ShadowMode.DISABLED : ShadowMode.ENABLED;
    const shadowReceive = mobilePerf ? ShadowMode.DISABLED : ShadowMode.RECEIVE_ONLY;

    const enu = buildEnuFrame(groundBaseElev, anchor);
    const distPlots = new DistanceDisplayCondition(0, mobilePerf ? 3000 : 4800);
    const distLabels = new DistanceDisplayCondition(0, mobilePerf ? 420 : 580);

    for (const plot of plots) {
      const outer = plot.polygons?.[0]?.[0];
      if (!outer || outer.length < 3) continue;

      const r3d = plot.render3D || {};
      const baseElev = Number.isFinite(r3d.baseElevationM) ? r3d.baseElevationM : 0.12;
      const extrudeH = Number.isFinite(r3d.extrusionHeightM) ? r3d.extrusionHeightM : 0.18;
      const boundaryH = Number.isFinite(r3d.boundaryHeightM) ? r3d.boundaryHeightM : 0.35;
      const labelH = Number.isFinite(r3d.labelHeightM) ? r3d.labelHeightM : 0.42;

      const vis = resolvePlotVisualColors(plot, {
        isSelected: false,
        isHovered: false,
        isMatched: true,
      });

      // Vertical gap >= +0.02m between soil cap and colored top so coplanar Z-fighting is impossible!
      const soilEnt = viewer.entities.add({
        id: `cesium-plot-soil-${plot.plotNumber}`,
        properties: { plotNumber: plot.plotNumber },
        polygon: {
          hierarchy: new PolygonHierarchy(localRingToCartesians(outer, enu, bearingDeg, 0)),
          height: groundBaseElev - 0.3,
          extrudedHeight: groundBaseElev + baseElev + 0.04,
          material: new ColorMaterialProperty(
            Color.fromCssColorString('#d4ccb8').withAlpha(vis.soilAlpha)
          ),
          shadows: shadowCast,
          distanceDisplayCondition: distPlots,
        },
      });

      const insetSurface = offsetRingPoints(outer, -0.18);
      const washEnt = viewer.entities.add({
        id: `cesium-plot-wash-${plot.plotNumber}`,
        properties: { plotNumber: plot.plotNumber },
        polygon: {
          hierarchy: new PolygonHierarchy(localRingToCartesians(insetSurface, enu, bearingDeg, 0)),
          height: groundBaseElev + baseElev + 0.06,
          extrudedHeight: groundBaseElev + baseElev + extrudeH,
          material: new ColorMaterialProperty(vis.washColor),
          shadows: shadowReceive,
          distanceDisplayCondition: distPlots,
        },
      });

      const wallOuter = offsetRingPoints(outer, -0.04);
      const wallInner = offsetRingPoints(outer, -0.2);
      const wallEnt = viewer.entities.add({
        id: `cesium-plot-wall-${plot.plotNumber}`,
        properties: { plotNumber: plot.plotNumber },
        polygon: {
          hierarchy: new PolygonHierarchy(
            localRingToCartesians(wallOuter, enu, bearingDeg, 0),
            [new PolygonHierarchy(localRingToCartesians(wallInner, enu, bearingDeg, 0))]
          ),
          height: groundBaseElev + baseElev,
          extrudedHeight: groundBaseElev + boundaryH + 0.02,
          material: new ColorMaterialProperty(vis.wallColor),
          outline: true,
          outlineColor: vis.wallOutlineColor,
          shadows: shadowCast,
          distanceDisplayCondition: distPlots,
        },
      });

      const [cx, cz] = plot.centroid || [0, 0];
      const lblEnt = viewer.entities.add({
        id: `cesium-plot-lbl-${plot.plotNumber}`,
        properties: { plotNumber: plot.plotNumber },
        position: localXZToWGS84Cartesian(
          cx,
          cz,
          groundBaseElev + labelH + 0.55,
          enu,
          bearingDeg
        ),
        label: {
          text: plot.plotNumber,
          font: '700 11px Inter, sans-serif',
          fillColor: Color.WHITE,
          outlineColor: Color.fromCssColorString('#0f172a'),
          outlineWidth: 3.5,
          style: LabelStyle.FILL_AND_OUTLINE,
          showBackground: true,
          backgroundColor: Color.fromCssColorString('#0f172a').withAlpha(0.75),
          backgroundPadding: new Cartesian2(6, 3),
          verticalOrigin: VerticalOrigin.BOTTOM,
          eyeOffset: new Cartesian3(0, 0.25, -1.2),
          distanceDisplayCondition: distLabels,
        },
      });

      plotEntitiesRef.current.push({
        plotNumber: plot.plotNumber,
        centroid: [cx, cz],
        soilEnt,
        washEnt,
        wallEnt,
        lblEnt,
      });
    }

    // Persistent Selected Plot Floating Sphere Beacon (0ms move when switching selected plot!)
    selectionBeaconRef.current = viewer.entities.add({
      id: 'cesium-selected-plot-beacon',
      show: false,
      position: localXZToWGS84Cartesian(0, 0, groundBaseElev + 1.5, enu, bearingDeg),
      ellipsoid: {
        radii: new Cartesian3(0.45, 0.45, 0.45),
        material: new ColorMaterialProperty(Color.fromCssColorString('#3b82f6')),
        outline: true,
        outlineColor: Color.WHITE,
      },
      distanceDisplayCondition: distLabels,
    });

    viewer.scene?.requestRender?.();

    return () => {
      for (const item of plotEntitiesRef.current) {
        if (!viewer.isDestroyed()) {
          viewer.entities.remove(item.soilEnt);
          viewer.entities.remove(item.washEnt);
          viewer.entities.remove(item.wallEnt);
          viewer.entities.remove(item.lblEnt);
        }
      }
      plotEntitiesRef.current = [];
      if (selectionBeaconRef.current && !viewer.isDestroyed()) {
        viewer.entities.remove(selectionBeaconRef.current);
        selectionBeaconRef.current = null;
      }
      if (!viewer.isDestroyed()) viewer.scene?.requestRender?.();
    };
  }, [viewer, plotGeometryKey, groundBaseElev, anchor.lng, anchor.lat, bearingDeg]);

  // 4B. In-Place Material / Label / Beacon Updates ONLY (Zero geometry removal or Worker rebuild -> Zero blinking!)
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !plotEntitiesRef.current.length) return;

    const plotByNumber = new Map((plots || []).map((p) => [p.plotNumber, p]));
    const enu = buildEnuFrame(groundBaseElev, anchor);

    for (const item of plotEntitiesRef.current) {
      const plot = plotByNumber.get(item.plotNumber);
      if (!plot) continue;

      const isSelected = plot.plotNumber === selectedPlotNumber;
      const isHovered = plot.plotNumber === hoveredPlotNumber;
      const isMatched = !isFilterActive || !matchingPlotSet || matchingPlotSet.has(plot.plotNumber);

      const vis = resolvePlotVisualColors(plot, {
        isSelected,
        isHovered,
        isMatched,
      });

      // Mutate ColorMaterialProperty values in-place on GPU uniform with ZERO blinking
      item.washEnt.polygon.material.color.setValue(vis.washColor);
      item.soilEnt.polygon.material.color.setValue(
        Color.fromCssColorString('#d4ccb8').withAlpha(vis.soilAlpha)
      );
      item.wallEnt.polygon.material.color.setValue(vis.wallColor);
      item.wallEnt.polygon.outlineColor.setValue(vis.wallOutlineColor);

      item.lblEnt.label.text.setValue(
        isSelected ? `${plot.plotNumber}\n${plot.areaSqYards} Sq.Yds` : plot.plotNumber
      );
      item.lblEnt.label.font.setValue(
        isSelected ? '800 13px Inter, sans-serif' : '700 11px Inter, sans-serif'
      );
      item.lblEnt.label.backgroundColor.setValue(
        Color.fromCssColorString(isSelected ? '#1d4ed8' : '#0f172a').withAlpha(
          isSelected ? 0.94 : 0.74
        )
      );
    }

    if (selectionBeaconRef.current) {
      const activePlot = selectedPlotNumber ? plotByNumber.get(selectedPlotNumber) : null;
      if (activePlot?.centroid) {
        selectionBeaconRef.current.show = true;
        selectionBeaconRef.current.position = localXZToWGS84Cartesian(
          activePlot.centroid[0],
          activePlot.centroid[1],
          groundBaseElev + 1.5,
          enu,
          bearingDeg
        );
      } else {
        selectionBeaconRef.current.show = false;
      }
    }
    viewer.scene?.requestRender?.();
  }, [
    viewer,
    plots,
    groundBaseElev,
    anchor.lng,
    anchor.lat,
    bearingDeg,
    selectedPlotNumber,
    hoveredPlotNumber,
    matchingPlotSet,
    isFilterActive,
  ]);

  // 5. Lazy-loaded 3D GLTF/GLB Assets positioned in ENU frame
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !enableDetailedAssets || !layoutObjects) return;

    const mobilePerf = isCoarseOrMobileViewport();
    const shadowCast = mobilePerf ? ShadowMode.DISABLED : ShadowMode.ENABLED;

    removeEntitiesById(detailAssetIdsRef);
    const ids = [];
    const enu = buildEnuFrame(groundBaseElev, anchor);
    const distModels = new DistanceDisplayCondition(0, mobilePerf ? 950 : 2200);
    const distSmallDetails = new DistanceDisplayCondition(0, mobilePerf ? 420 : 1400);

    const bearingRad = (bearingDeg * Math.PI) / 180;
    const addGlb = (
      id,
      uri,
      { x, z, yOffset = 0.04, rotY = 0, scale = 1, headingOffset = 0 },
      dist = distModels
    ) => {
      if (viewer.isDestroyed()) return;
      const pos = localXZToWGS84Cartesian(x, z, groundBaseElev + yOffset, enu, bearingDeg);
      const ent = viewer.entities.add({
        id,
        position: pos,
        orientation: createOrientedQuaternion(pos, rotY, headingOffset + bearingRad),
        model: {
          uri,
          scale,
          shadows: shadowCast,
          distanceDisplayCondition: dist,
        },
      });
      ids.push(ent.id);
    };

    if (layoutObjects.gatePlacement) {
      addGlb('cesium-glb-gate', GLB_URLS.gate, {
        ...layoutObjects.gatePlacement,
        yOffset: 0.03,
        headingOffset: Math.PI / 2,
      });
    }
    if (layoutObjects.guardhousePlacement) {
      addGlb('cesium-glb-guardhouse', GLB_URLS.guardhouse, {
        ...layoutObjects.guardhousePlacement,
        yOffset: 0.03,
      });
    }
    if (layoutObjects.siteOfficePlacement) {
      addGlb('cesium-glb-clubhouse', GLB_URLS.clubhouse, {
        ...layoutObjects.siteOfficePlacement,
        yOffset: 0.03,
      });
    }

    (layoutObjects.gazebos || []).forEach((g, idx) => {
      addGlb(`cesium-glb-gazebo-${idx}`, GLB_URLS.gazebo, { ...g, yOffset: 0.09 }, distSmallDetails);
    });
    (layoutObjects.parkBenches || []).forEach((b, idx) => {
      addGlb(
        `cesium-glb-bench-${idx}`,
        GLB_URLS.bench,
        { ...b, yOffset: 0.08, scale: 0.72 },
        distSmallDetails
      );
    });

    const allSiteTrees = [
      ...(layoutObjects.roadTrees || []),
      ...(layoutObjects.parkTrees || []),
    ];
    allSiteTrees.forEach((t, idx) => {
      const uri = GLB_URLS[t.variant] || GLB_URLS.canopy;
      addGlb(`cesium-glb-tree-${idx}`, uri, { ...t, yOffset: 0.02 });
    });

    (layoutObjects.shrubs || []).forEach((s, idx) => {
      addGlb(`cesium-glb-shrub-${idx}`, GLB_URLS.shrub, { ...s, yOffset: 0.03 }, distSmallDetails);
    });

    (layoutObjects.streetlights || []).forEach((l, idx) => {
      addGlb(
        `cesium-glb-light-${idx}`,
        GLB_URLS.streetlight,
        { ...l, yOffset: 0.04, scale: 0.86 },
        distSmallDetails
      );
    });

    (layoutObjects.humans || []).forEach((h, idx) => {
      addGlb(
        `cesium-glb-human-${idx}`,
        GLB_URLS.human,
        { ...h, yOffset: 0.08, scale: 1.05 },
        distSmallDetails
      );
    });

    detailAssetIdsRef.current = ids;
    viewer.scene?.requestRender?.();

    return () => {
      removeEntitiesById(detailAssetIdsRef);
      if (!viewer.isDestroyed()) viewer.scene?.requestRender?.();
    };
  }, [viewer, enableDetailedAssets, layoutObjects, groundBaseElev, anchor.lng, anchor.lat, bearingDeg]);

  return null;
}
