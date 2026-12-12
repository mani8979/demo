import { EllipsoidTerrainProvider, createWorldTerrainAsync } from 'cesium';
import { TILE_PROVIDERS } from '../config/mapConfig';

/**
 * Configures 3D terrain elevation on a CesiumJS Viewer.
 * Uses Cesium World Terrain when VITE_CESIUM_ION_TOKEN is configured,
 * and falls back cleanly to EllipsoidTerrainProvider when no Ion token is set.
 */
export async function applyCesiumTerrain(viewer, onTerrainStatus) {
  if (!viewer || viewer.isDestroyed()) return;

  if (TILE_PROVIDERS.cesiumIonToken) {
    try {
      const worldTerrain = await createWorldTerrainAsync({
        requestWaterMask: true,
        requestVertexNormals: true,
      });
      if (!viewer.isDestroyed()) {
        viewer.terrainProvider = worldTerrain;
        onTerrainStatus?.('3D World Terrain Active');
      }
      return;
    } catch {
      // Fall back to ellipsoid terrain if Ion token fails
    }
  }

  if (!viewer.isDestroyed()) {
    viewer.terrainProvider = new EllipsoidTerrainProvider();
    onTerrainStatus?.('Ellipsoid Terrain (Set VITE_CESIUM_ION_TOKEN for DEM elevation)');
  }
}
