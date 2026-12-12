import rawVentureGeoJSON from '../data/emerald_meadows_3d_ready.geojson';

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};

const MAPTILER_KEY = env.VITE_MAPTILER_API_KEY || '';
const CESIUM_ION_TOKEN = env.VITE_CESIUM_ION_TOKEN || '';
const CUSTOM_SATELLITE_URL = env.VITE_SATELLITE_TILE_URL || '';
const CUSTOM_STREETS_URL = env.VITE_STREETS_TILE_URL || '';

/**
 * Extract raw synthetic centroid from sample_real_estate_venture_corrected.geojson.
 * Note: The sample GeoJSON uses fictional coordinates near (0, 0) for geometry testing.
 */
function extractRawGeoJSONCenter(geojson) {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const visit = (coords) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      if (coords[0] < minLng) minLng = coords[0];
      if (coords[0] > maxLng) maxLng = coords[0];
      if (coords[1] < minLat) minLat = coords[1];
      if (coords[1] > maxLat) maxLat = coords[1];
      return;
    }
    coords.forEach(visit);
  };

  for (const f of geojson.features || []) {
    visit(f.geometry?.coordinates);
  }

  if (!Number.isFinite(minLng)) return [0, 0];
  return [
    Number(((minLng + maxLng) / 2).toFixed(6)),
    Number(((minLat + maxLat) / 2).toFixed(6)),
  ];
}

export const RAW_GEOJSON_CENTER = extractRawGeoJSONCenter(rawVentureGeoJSON);

/**
 * Configurable DEMO_PROPERTY_LOCATION visualization anchor.
 *
 * IMPORTANT:
 * - sample_real_estate_venture_corrected.geojson contains synthetic offsets near (0, 0).
 * - Those offsets are projected onto DEMO_PROPERTY_LOCATION solely so the demo venture
 *   displays over real satellite imagery (high-resolution tiles exist up to zoom 19 here)
 *   rather than empty Atlantic Ocean tiles ("Map data not yet available").
 * - Replace VITE_DEMO_PROPERTY_LNG / VITE_DEMO_PROPERTY_LAT or load verified survey
 *   GeoJSON coordinates directly when deploying a real property.
 */
const ANCHOR_LNG = env.VITE_DEMO_PROPERTY_LNG ? Number(env.VITE_DEMO_PROPERTY_LNG) : 78.39565;
const ANCHOR_LAT = env.VITE_DEMO_PROPERTY_LAT ? Number(env.VITE_DEMO_PROPERTY_LAT) : 17.24082;

export const DEMO_PROPERTY_LOCATION = {
  lng: Number.isFinite(ANCHOR_LNG) ? ANCHOR_LNG : 78.39565,
  lat: Number.isFinite(ANCHOR_LAT) ? ANCHOR_LAT : 17.24082,
  bearingDeg: 0,
  label: 'Emerald Meadows (Demo Visualization Anchor)',
  isVisualizationAnchor: true,
  rawGeoJSONCenter: RAW_GEOJSON_CENTER,
  disclaimer:
    'Visualization anchor only (17.2408°N, 78.3957°E above Shamshabad road) — synthetic GeoJSON demo layout anchored via WGS84 ENU frame for geographic preview, not verified legal survey coordinates.',
};

export const PLOT_STATUS_COLORS = {
  available: '#00C853',
  booked: '#FFD600',
  sold: '#F44336',
  registered: '#2196F3',
  reserved: '#FF9800',
  selected: '#00B0FF',
};

export const PLOT_STATUS_META = {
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

export const VENTURE_INFO = {
  name: 'Emerald Meadows',
  tagline: 'BBG Maps Style Dual-GIS & 3D Venture Visualization',
  isSampleData: true,
  center: [DEMO_PROPERTY_LOCATION.lng, DEMO_PROPERTY_LOCATION.lat],
  defaultZoom: 17.8,
  minZoom: 1,
  maxZoom: 20.5,
};

/**
 * Six Continuous Geographical Navigation Scales on the WGS84 Globe:
 * WORLD -> CONTINENT -> COUNTRY (INDIA) -> REGIONAL -> PROPERTY -> PLOT
 */
export const GEO_SCALE_PRESETS = [
  {
    key: 'world',
    label: 'World',
    description: 'Level 1: Complete 3D Earth Globe & Satellite World Map',
    lng: 56.0,
    lat: 18.0,
    zoom2D: 1.75,
    cesiumHeight: 17500000,
    cesiumRangeM: 17500000,
    cesiumPitchDeg: -90,
    cesiumHeadingDeg: 0,
  },
  {
    key: 'continent',
    label: 'Continent',
    description: 'Level 2: Asia Continent View',
    lng: 82.0,
    lat: 26.0,
    zoom2D: 3.1,
    cesiumHeight: 7500000,
    cesiumRangeM: 7500000,
    cesiumPitchDeg: -90,
    cesiumHeadingDeg: 0,
  },
  {
    key: 'country',
    label: 'India',
    description: 'Level 3: India Country View',
    lng: 78.9629,
    lat: 20.5937,
    zoom2D: 4.5,
    cesiumHeight: 3200000,
    cesiumRangeM: 3200000,
    cesiumPitchDeg: -90,
    cesiumHeadingDeg: 0,
  },
  {
    key: 'regional',
    label: 'Regional',
    description: 'Level 4: Hyderabad / Shamshabad Regional Footprint',
    lng: DEMO_PROPERTY_LOCATION.lng,
    lat: DEMO_PROPERTY_LOCATION.lat,
    zoom2D: 11.4,
    cesiumHeight: 38000,
    cesiumRangeM: 38000,
    cesiumPitchDeg: -52,
    cesiumHeadingDeg: 0,
  },
  {
    key: 'property',
    label: 'Property',
    description: 'Level 5: 3D Emerald Meadows Venture on Earth Terrain',
    lng: DEMO_PROPERTY_LOCATION.lng,
    lat: DEMO_PROPERTY_LOCATION.lat,
    zoom2D: 17.8,
    cesiumHeight: 225,
    cesiumRangeM: 225,
    cesiumPitchDeg: -38,
    cesiumHeadingDeg: -22,
  },
];

/**
 * Satellite & Streets tile provider configuration.
 * Uses public Esri World Imagery + Labels by default; supports optional MapTiler,
 * Cesium Ion, or custom tile endpoints via `.env`.
 */
export const TILE_PROVIDERS = {
  cesiumIonToken: CESIUM_ION_TOKEN,
  maptilerKey: MAPTILER_KEY,
  hasConfiguredSatellite: true,
  hasConfiguredStreets: true,
  satellite: {
    name: CUSTOM_SATELLITE_URL
      ? 'Configured Satellite Provider'
      : MAPTILER_KEY
        ? 'MapTiler Satellite'
        : 'Esri World Imagery',
    tiles: CUSTOM_SATELLITE_URL
      ? [CUSTOM_SATELLITE_URL]
      : MAPTILER_KEY
        ? [`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${MAPTILER_KEY}`]
        : ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    labelsTiles: [
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    ],
    attribution:
      CUSTOM_SATELLITE_URL || MAPTILER_KEY
        ? '© Satellite Imagery Provider'
        : 'Tiles © Esri — Maxar, Earthstar Geographics & GIS User Community',
    tileSize: 256,
    maxzoom: 19,
  },
  streets: {
    name: CUSTOM_STREETS_URL
      ? 'Configured Street Map'
      : MAPTILER_KEY
        ? 'MapTiler Streets'
        : 'OpenStreetMap Streets',
    tiles: CUSTOM_STREETS_URL
      ? [CUSTOM_STREETS_URL]
      : MAPTILER_KEY
        ? [`https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`]
        : ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
    attribution: '© OpenStreetMap contributors',
    tileSize: 256,
    maxzoom: 19,
  },
};

export function altitudeFromMapLibreZoom(zoom, lat = 17.24) {
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const metersPerPixel = (156543.03392 * cosLat) / Math.pow(2, zoom);
  const alt = metersPerPixel * 420;
  return Math.min(22000000, Math.max(220, alt));
}

export function mapLibreZoomFromAltitude(altitudeMeters, lat = 17.24) {
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const z = Math.log2((156543.03392 * cosLat * 420) / Math.max(150, altitudeMeters));
  return Math.min(20, Math.max(1.2, z));
}

export function computeScaleDisplay(zoom, lat = 17.24) {
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const metersPerPixel = (156543.03392 * cosLat) / Math.pow(2, zoom);
  const rawMeters = metersPerPixel * 80;

  if (rawMeters >= 1000) {
    const km = rawMeters / 1000;
    if (km >= 1000) return `${Math.round(km / 100) * 100} km`;
    if (km >= 100) return `${Math.round(km / 10) * 10} km`;
    if (km >= 10) return `${Math.round(km)} km`;
    return `${km.toFixed(1)} km`;
  }
  if (rawMeters >= 100) return `${Math.round(rawMeters / 10) * 10} m`;
  return `${Math.max(1, Math.round(rawMeters))} m`;
}
