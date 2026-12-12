import {
  TileMapServiceImageryProvider,
  UrlTemplateImageryProvider,
  buildModuleUrl,
} from 'cesium';
import { TILE_PROVIDERS } from '../config/mapConfig';

/**
 * Builds a MapLibre GL JS style specification for real satellite/streets basemaps
 * with proper provider attribution and graceful background fallback.
 */
export function buildMapLibreSatelliteStyle(mode = 'satellite') {
  const isStreets = mode === 'streets';
  const showLabels = mode === 'satellite';

  const sources = {
    'basemap-tiles': {
      type: 'raster',
      tiles: isStreets ? TILE_PROVIDERS.streets.tiles : TILE_PROVIDERS.satellite.tiles,
      tileSize: 256,
      maxzoom: 19,
      attribution: isStreets
        ? TILE_PROVIDERS.streets.attribution
        : TILE_PROVIDERS.satellite.attribution,
    },
  };

  const layers = [
    {
      id: 'world-fallback-bg',
      type: 'background',
      paint: {
        'background-color': isStreets ? '#e8ecef' : '#08131d',
      },
    },
    {
      id: 'world-basemap-layer',
      type: 'raster',
      source: 'basemap-tiles',
      paint: {
        'raster-opacity': 1,
      },
    },
  ];

  if (showLabels && TILE_PROVIDERS.satellite.labelsTiles?.length) {
    sources['world-labels-tiles'] = {
      type: 'raster',
      tiles: TILE_PROVIDERS.satellite.labelsTiles,
      tileSize: 256,
      maxzoom: 18,
    };
    layers.push({
      id: 'world-labels-layer',
      type: 'raster',
      source: 'world-labels-tiles',
      paint: {
        'raster-opacity': 0.88,
      },
    });
  }

  return {
    version: 8,
    name: `World ${mode}`,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    sources,
    layers,
  };
}

/**
 * Applies satellite/street imagery layers onto a CesiumJS Viewer with
 * instant NaturalEarthII base layer + Esri/OSM high-res satellite + labels
 * and explicit error reporting if primary imagery fails.
 */
export async function applyCesiumSatelliteLayers(viewer, styleMode, onStatusNotice) {
  if (!viewer || viewer.isDestroyed()) return;
  viewer.imageryLayers.removeAll();

  const isStreets = styleMode === 'streets';
  const includeLabels = styleMode === 'satellite';

  // Layer 0: Local NaturalEarthII bundled texture so the globe is never blank black
  try {
    const localBase = await TileMapServiceImageryProvider.fromUrl(
      buildModuleUrl('Assets/Textures/NaturalEarthII')
    );
    if (!viewer.isDestroyed()) {
      viewer.imageryLayers.addImageryProvider(localBase);
    }
  } catch {
    // Continue to external provider
  }

  // Layer 1: Primary Satellite or Streets provider
  try {
    const baseUrl = isStreets
      ? TILE_PROVIDERS.streets.tiles[0]
      : TILE_PROVIDERS.satellite.tiles[0];

    if (!baseUrl) {
      onStatusNotice?.(
        'No satellite imagery URL configured. Set VITE_SATELLITE_TILE_URL or VITE_MAPTILER_API_KEY in .env.'
      );
      return;
    }

    const primaryProvider = new UrlTemplateImageryProvider({
      url: baseUrl,
      maximumLevel: 19,
      credit: isStreets
        ? TILE_PROVIDERS.streets.attribution
        : TILE_PROVIDERS.satellite.attribution,
    });

    primaryProvider.errorEvent.addEventListener(() => {
      if (!viewer.isDestroyed()) {
        onStatusNotice?.(
          'Primary satellite tiles could not be loaded (check network or configure VITE_MAPTILER_API_KEY). Showing offline NaturalEarthII globe.'
        );
      }
    });

    if (!viewer.isDestroyed()) {
      viewer.imageryLayers.addImageryProvider(primaryProvider);
    }

    // Layer 2: Country, Ocean & Place Labels
    if (includeLabels && TILE_PROVIDERS.satellite.labelsTiles?.[0] && !viewer.isDestroyed()) {
      const labelsProvider = new UrlTemplateImageryProvider({
        url: TILE_PROVIDERS.satellite.labelsTiles[0],
        maximumLevel: 18,
      });
      viewer.imageryLayers.addImageryProvider(labelsProvider);
    }

    onStatusNotice?.(null);
  } catch (err) {
    onStatusNotice?.(
      err?.message ||
        'Satellite imagery failed to load; showing Cesium NaturalEarthII fallback basemap.'
    );
  }
}
