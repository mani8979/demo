import * as THREE from 'three';

function cleanRing(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return [];
  const first = ring[0];
  const last = ring[ring.length - 1];
  const isClosed =
    ring.length > 3 &&
    Math.abs(first[0] - last[0]) < 1e-8 &&
    Math.abs(first[1] - last[1]) < 1e-8;
  return isClosed ? ring.slice(0, -1) : ring;
}

/**
 * Offset a polygon ring radially / edge-inward or outward in XZ meters around its centroid.
 * For orthogonal parcels, applies exact axis-aligned inset so wall thickness is uniform.
 */
export function offsetRingPoints(ring, insetMeters = 0) {
  const pts = cleanRing(ring);
  if (pts.length < 3 || insetMeters === 0) return pts;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of pts) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  return pts.map(([px, pz]) => {
    const dx = px - cx;
    const dz = pz - cz;
    const nextX =
      Math.abs(dx) > Math.abs(insetMeters)
        ? px + Math.sign(dx) * insetMeters
        : cx;
    const nextZ =
      Math.abs(dz) > Math.abs(insetMeters)
        ? pz + Math.sign(dz) * insetMeters
        : cz;
    return [nextX, nextZ];
  });
}

/**
 * Convert a normalized local [x, z] polygon ring (with optional hole rings)
 * into a 2D THREE.Shape mapped onto XZ after rotateX(-Math.PI / 2).
 */
export function localRingToShape(ring, expandMeters = 0, holes = []) {
  const pts = expandMeters !== 0 ? offsetRingPoints(ring, expandMeters) : cleanRing(ring);
  if (!pts.length || pts.length < 3) return null;

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }
  shape.closePath();

  if (Array.isArray(holes) && holes.length > 0) {
    for (const holeRing of holes) {
      const hPts = cleanRing(holeRing);
      if (hPts.length < 3) continue;
      const path = new THREE.Path();
      path.moveTo(hPts[0][0], -hPts[0][1]);
      for (let i = 1; i < hPts.length; i++) {
        path.lineTo(hPts[i][0], -hPts[i][1]);
      }
      path.closePath();
      shape.holes.push(path);
    }
  }

  return shape;
}

/**
 * Create an extruded 3D BufferGeometry lying on XZ plane using Earcut polygon triangulation
 * directly from normalized GeoJSON polygon coordinates.
 */
export function createExtrudedPolygonGeometry(
  ring,
  {
    depth = 0.18,
    bevel = false,
    bevelThickness = 0.025,
    bevelSize = 0.025,
    expandMeters = 0,
    holes = [],
  } = {}
) {
  const shape = localRingToShape(ring, expandMeters, holes);
  if (!shape) return null;

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel,
    bevelThickness: bevel ? bevelThickness : 0,
    bevelSize: bevel ? bevelSize : 0,
    bevelSegments: bevel ? 2 : 0,
    curveSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a raised inset boundary curb wall strictly INSIDE the GeoJSON plot polygon
 * (outer edge inset by outerInset, inner edge inset by outerInset + wallThickness).
 */
export function createInsetBoundaryWallGeometry(
  ring,
  { outerInset = 0.06, wallThickness = 0.16, height = 0.23 } = {}
) {
  const outerPts = offsetRingPoints(ring, -outerInset);
  const innerPts = offsetRingPoints(ring, -(outerInset + wallThickness));
  if (outerPts.length < 3 || innerPts.length < 3) return null;

  const shape = new THREE.Shape();
  shape.moveTo(outerPts[0][0], -outerPts[0][1]);
  for (let i = 1; i < outerPts.length; i++) {
    shape.lineTo(outerPts[i][0], -outerPts[i][1]);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(innerPts[0][0], -innerPts[0][1]);
  for (let i = innerPts.length - 1; i >= 1; i--) {
    hole.lineTo(innerPts[i][0], -innerPts[i][1]);
  }
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Compute architectural plot label badge placement and corner peg coordinates
 * directly from normalized polygon vertices.
 */
export function computePlotLabelFrame(ring) {
  const pts = cleanRing(ring);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const [wx, wz] of pts) {
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }

  const spanX = Math.max(4, maxX - minX);
  const spanZ = Math.max(4, maxZ - minZ);
  const width = Math.min(spanX * 0.72, 9.4);
  const height = Math.min(spanZ * 0.44, width * 0.46);
  const corners = offsetRingPoints(pts, -0.14);

  return {
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    width,
    height,
    corners,
  };
}
