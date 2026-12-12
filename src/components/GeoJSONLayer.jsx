import { useEffect, useRef } from 'react';
import { Popup } from 'maplibre-gl';
import { DEMO_PROPERTY_LOCATION, PLOT_STATUS_COLORS, PLOT_STATUS_META } from '../config/mapConfig';
import { getPlotCentroid } from '../utils/geoUtils';
import { isCoarseOrMobileViewport } from '../utils/mobilePerf';

const ROUTE_ORIGIN = [78.4294, 17.2403]; // RGIA / Shamshabad Regional Junction

function formatINRShort(amount) {
  if (!Number.isFinite(Number(amount))) return '₹0';
  return `₹${Number(amount).toLocaleString('en-IN')}`;
}

function shiftGeoCoords(coords, dLng, dLat) {
  if (!Array.isArray(coords)) return coords;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    return [coords[0] + dLng, coords[1] + dLat];
  }
  return coords.map((item) => shiftGeoCoords(item, dLng, dLat));
}

export function buildPlotsFeatureCollections(
  plots,
  selectedPlotNumber,
  hoveredPlotNumber,
  matchingPlotSet,
  isFilterActive,
  dragPreviewDelta = null
) {
  const features = [];
  const labelFeatures = [];

  for (const plot of plots || []) {
    let coords = plot.rawCoordinates;
    if (!Array.isArray(coords) || coords.length === 0) continue;

    const geomType =
      plot.geometryType === 'MultiPolygon' ||
      (Array.isArray(coords[0]?.[0]?.[0]))
        ? 'MultiPolygon'
        : 'Polygon';

    const shouldShift =
      dragPreviewDelta &&
      (!dragPreviewDelta.targetPlotNumber ||
        dragPreviewDelta.targetPlotNumber === plot.plotNumber);

    if (shouldShift) {
      coords = shiftGeoCoords(coords, dragPreviewDelta.dLng, dragPreviewDelta.dLat);
    }

    const isSelected = plot.plotNumber === selectedPlotNumber;
    const isHovered = plot.plotNumber === hoveredPlotNumber;
    const isMatched = !isFilterActive || !matchingPlotSet || matchingPlotSet.has(plot.plotNumber);

    features.push({
      type: 'Feature',
      geometry: {
        type: geomType,
        coordinates: coords,
      },
      properties: {
        plotNumber: plot.plotNumber,
        status: plot.status || 'available',
        selected: isSelected,
        hovered: isHovered,
        dimmed: !isMatched,
        areaSqYards: plot.areaSqYards ?? 0,
        priceINR: plot.priceINR ?? 0,
        dimensions: plot.dimensions || '—',
        facing: plot.facing || '—',
        roadWidthFt: plot.roadWidthFt ?? 20,
      },
    });

    const baseCentroid =
      Array.isArray(plot.anchorCentroid) && plot.anchorCentroid.length === 2
        ? plot.anchorCentroid
        : getPlotCentroid(coords, geomType);
    const centroid = shouldShift
      ? [baseCentroid[0] + dragPreviewDelta.dLng, baseCentroid[1] + dragPreviewDelta.dLat]
      : baseCentroid;

    labelFeatures.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: centroid,
      },
      properties: {
        plotNumber: plot.plotNumber,
        shortLabel: plot.plotNumber,
        detailLabel: `${plot.plotNumber}\n${plot.areaSqYards ?? 0} Sq.Yd`,
        selected: isSelected,
        dimmed: !isMatched,
      },
    });
  }

  return {
    polygonsFC: { type: 'FeatureCollection', features },
    labelsFC: { type: 'FeatureCollection', features: labelFeatures },
  };
}

export default function GeoJSONLayer({
  map,
  styleVersion,
  plots,
  anchoredLayoutGeoJSON,
  propertyAnchor = DEMO_PROPERTY_LOCATION,
  dragPreviewDelta = null,
  selectedPlotNumber,
  hoveredPlotNumber,
  matchingPlotSet,
  isFilterActive,
  showRoute,
  measurePoints = [],
  measureMode = null,
  onSelectPlot,
  onHoverPlot,
}) {
  const popupRef = useRef(null);
  const handlersBoundRef = useRef(false);

  const onSelectPlotRef = useRef(onSelectPlot);
  const onHoverPlotRef = useRef(onHoverPlot);
  onSelectPlotRef.current = onSelectPlot;
  onHoverPlotRef.current = onHoverPlot;

  // Ensure sources and layers exist whenever styleVersion advances
  useEffect(() => {
    if (!map || styleVersion === 0) return;

    const safeAdd = () => {
      try {
        if (!map.getSource('venture-layout-src')) {
          map.addSource('venture-layout-src', {
            type: 'geojson',
            data: anchoredLayoutGeoJSON || { type: 'FeatureCollection', features: [] },
          });
        }

        if (!map.getLayer('venture-boundary-fill')) {
          map.addLayer({
            id: 'venture-boundary-fill',
            type: 'fill',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'venture_boundary'],
            minzoom: 8,
            paint: {
              'fill-color': '#10b981',
              'fill-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.28, 13.5, 0.14, 16, 0.04],
            },
          });
        }

        if (!map.getLayer('venture-boundary-outline')) {
          map.addLayer({
            id: 'venture-boundary-outline',
            type: 'line',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'venture_boundary'],
            minzoom: 8,
            paint: {
              'line-color': '#34d399',
              'line-width': ['interpolate', ['linear'], ['zoom'], 9, 2, 16, 2.2, 19, 2.8],
              'line-dasharray': [4, 2],
              'line-opacity': 0.92,
            },
          });
        }

        if (!map.getLayer('venture-park-fill')) {
          map.addLayer({
            id: 'venture-park-fill',
            type: 'fill',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'park'],
            minzoom: 13.5,
            paint: {
              'fill-color': '#16a34a',
              'fill-opacity': 0.36,
            },
          });
        }

        if (!map.getLayer('venture-park-outline')) {
          map.addLayer({
            id: 'venture-park-outline',
            type: 'line',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'park'],
            minzoom: 13.5,
            paint: {
              'line-color': '#4ade80',
              'line-width': 1.4,
            },
          });
        }

        // Seamless Turf-unioned road network (eliminates crossing seams inside junctions)
        if (!map.getLayer('venture-roads-casing')) {
          map.addLayer({
            id: 'venture-roads-casing',
            type: 'line',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'road_union'],
            minzoom: 13.5,
            paint: {
              'line-color': '#e2e8f0',
              'line-width': 2.2,
              'line-opacity': 0.72,
            },
          });
        }

        if (!map.getLayer('venture-roads-fill')) {
          map.addLayer({
            id: 'venture-roads-fill',
            type: 'fill',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'road_union'],
            minzoom: 13.5,
            paint: {
              'fill-color': '#1e293b',
              'fill-opacity': 0.85,
            },
          });
        }

        if (!map.getLayer('venture-roads-centerline')) {
          map.addLayer({
            id: 'venture-roads-centerline',
            type: 'line',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'road_centerline'],
            minzoom: 15.8,
            paint: {
              'line-color': '#f8fafc',
              'line-width': 1.0,
              'line-dasharray': [3, 3],
              'line-opacity': 0.45,
            },
          });
        }

        const { polygonsFC, labelsFC } = buildPlotsFeatureCollections(
          plots,
          selectedPlotNumber,
          hoveredPlotNumber,
          matchingPlotSet,
          isFilterActive
        );

        if (!map.getSource('venture-plots-src')) {
          map.addSource('venture-plots-src', {
            type: 'geojson',
            data: polygonsFC,
          });
        }

        if (!map.getSource('venture-plot-labels-src')) {
          map.addSource('venture-plot-labels-src', {
            type: 'geojson',
            data: labelsFC,
          });
        }

        if (!map.getLayer('venture-plots-fill')) {
          map.addLayer({
            id: 'venture-plots-fill',
            type: 'fill',
            source: 'venture-plots-src',
            minzoom: 13.5,
            paint: {
              'fill-color': [
                'case',
                ['boolean', ['get', 'selected'], false],
                PLOT_STATUS_COLORS.selected,
                [
                  'match',
                  ['get', 'status'],
                  'available',
                  PLOT_STATUS_COLORS.available,
                  'booked',
                  PLOT_STATUS_COLORS.booked,
                  'sold',
                  PLOT_STATUS_COLORS.sold,
                  'registered',
                  PLOT_STATUS_COLORS.registered,
                  'reserved',
                  PLOT_STATUS_COLORS.reserved,
                  PLOT_STATUS_COLORS.available,
                ],
              ],
              'fill-opacity': [
                'case',
                ['boolean', ['get', 'selected'], false],
                0.56,
                ['boolean', ['get', 'hovered'], false],
                0.52,
                ['boolean', ['get', 'dimmed'], false],
                0.14,
                0.38,
              ],
            },
          });
        }

        if (!map.getLayer('venture-plots-outline')) {
          map.addLayer({
            id: 'venture-plots-outline',
            type: 'line',
            source: 'venture-plots-src',
            minzoom: 13.5,
            paint: {
              'line-color': 'rgba(255,255,255,0.9)',
              'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.7, 17, 1.15, 19.5, 1.6],
              'line-opacity': [
                'case',
                ['boolean', ['get', 'dimmed'], false],
                0.28,
                0.92,
              ],
            },
          });
        }

        if (!map.getLayer('venture-plots-hover-outline')) {
          map.addLayer({
            id: 'venture-plots-hover-outline',
            type: 'line',
            source: 'venture-plots-src',
            filter: ['==', ['get', 'hovered'], true],
            minzoom: 13.5,
            paint: {
              'line-color': '#ffffff',
              'line-width': 2.4,
            },
          });
        }

        if (!map.getLayer('venture-plots-selected-outline')) {
          map.addLayer({
            id: 'venture-plots-selected-outline',
            type: 'line',
            source: 'venture-plots-src',
            filter: ['==', ['get', 'selected'], true],
            minzoom: 13.5,
            paint: {
              'line-color': '#1d4ed8',
              'line-width': 3.4,
            },
          });
        }

        if (!map.getLayer('venture-boundary-label')) {
          map.addLayer({
            id: 'venture-boundary-label',
            type: 'symbol',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'venture_boundary_label'],
            minzoom: 10.5,
            maxzoom: 15.6,
            layout: {
              'text-field': ['get', 'name'],
              'text-size': 12,
              'text-allow-overlap': true,
            },
            paint: {
              'text-color': '#ecfdf5',
              'text-halo-color': '#064e3b',
              'text-halo-width': 1.8,
            },
          });
        }

        if (!map.getLayer('venture-road-labels')) {
          map.addLayer({
            id: 'venture-road-labels',
            type: 'symbol',
            source: 'venture-layout-src',
            filter: ['==', ['get', 'featureType'], 'road_centerline'],
            minzoom: 16.5,
            layout: {
              'symbol-placement': 'line',
              'text-field': ['get', 'name'],
              'text-size': 9.5,
              'text-max-angle': 30,
              'symbol-spacing': 120,
            },
            paint: {
              'text-color': '#e2e8f0',
              'text-halo-color': '#0f172a',
              'text-halo-width': 1.4,
              'text-opacity': 0.9,
            },
          });
        }

        if (!map.getLayer('venture-plot-numbers')) {
          map.addLayer({
            id: 'venture-plot-numbers',
            type: 'symbol',
            source: 'venture-plot-labels-src',
            minzoom: 15.6,
            layout: {
              'text-field': [
                'step',
                ['zoom'],
                ['get', 'shortLabel'],
                18.2,
                ['get', 'detailLabel'],
              ],
              'text-size': ['interpolate', ['linear'], ['zoom'], 15.6, 9, 17.5, 11, 19.5, 12.5],
              'text-allow-overlap': false,
              'text-ignore-placement': false,
              'text-padding': 2,
              'text-line-height': 1.15,
            },
            paint: {
              'text-color': '#ffffff',
              'text-halo-color': '#0b1912',
              'text-halo-width': 1.7,
              'text-opacity': [
                'case',
                ['boolean', ['get', 'dimmed'], false],
                0.35,
                1,
              ],
            },
          });
        }

        if (!map.getLayer('venture-amenity-labels')) {
          map.addLayer({
            id: 'venture-amenity-labels',
            type: 'symbol',
            source: 'venture-layout-src',
            filter: ['in', ['get', 'featureType'], ['literal', ['park', 'amenity']]],
            minzoom: 16.0,
            layout: {
              'text-field': ['get', 'name'],
              'text-size': 11,
              'text-allow-overlap': false,
            },
            paint: {
              'text-color': '#ecfdf5',
              'text-halo-color': '#064e3b',
              'text-halo-width': 1.5,
            },
          });
        }

        // Route layer
        if (!map.getSource('venture-route-src')) {
          map.addSource('venture-route-src', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
        }

        if (!map.getLayer('venture-route-line')) {
          map.addLayer({
            id: 'venture-route-line',
            type: 'line',
            source: 'venture-route-src',
            filter: ['==', ['geometry-type'], 'LineString'],
            paint: {
              'line-color': '#00e676',
              'line-width': 3.5,
              'line-dasharray': [2, 1.5],
              'line-opacity': 0.92,
            },
          });
        }

        if (!map.getLayer('venture-route-origin')) {
          map.addLayer({
            id: 'venture-route-origin',
            type: 'circle',
            source: 'venture-route-src',
            filter: ['==', ['geometry-type'], 'Point'],
            paint: {
              'circle-radius': 6,
              'circle-color': '#0ea5e9',
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 2,
            },
          });
        }

        // Measurement overlay layer
        if (!map.getSource('venture-measure-src')) {
          map.addSource('venture-measure-src', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
        }

        if (!map.getLayer('venture-measure-fill')) {
          map.addLayer({
            id: 'venture-measure-fill',
            type: 'fill',
            source: 'venture-measure-src',
            filter: ['==', ['geometry-type'], 'Polygon'],
            paint: {
              'fill-color': '#38bdf8',
              'fill-opacity': 0.22,
            },
          });
        }

        if (!map.getLayer('venture-measure-line')) {
          map.addLayer({
            id: 'venture-measure-line',
            type: 'line',
            source: 'venture-measure-src',
            filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
            paint: {
              'line-color': '#38bdf8',
              'line-width': 2.5,
            },
          });
        }

        if (!map.getLayer('venture-measure-points')) {
          map.addLayer({
            id: 'venture-measure-points',
            type: 'circle',
            source: 'venture-measure-src',
            filter: ['==', ['geometry-type'], 'Point'],
            paint: {
              'circle-radius': 5,
              'circle-color': '#0ea5e9',
              'circle-stroke-color': '#ffffff',
              'circle-stroke-width': 2,
            },
          });
        }

        if (!handlersBoundRef.current) {
          handlersBoundRef.current = true;
          popupRef.current = new Popup({
            closeButton: false,
            closeOnClick: false,
            offset: 12,
          });

          map.on('mousemove', 'venture-plots-fill', (e) => {
            if (isCoarseOrMobileViewport()) return;
            const feature = e.features?.[0];
            if (!feature) return;
            map.getCanvas().style.cursor = 'pointer';
            const props = feature.properties;
            onHoverPlotRef.current?.(props.plotNumber);

            const statusMeta = PLOT_STATUS_META[props.status] || PLOT_STATUS_META.available;
            const html = `
              <div style="font-family:Inter,system-ui,sans-serif;min-width:148px;color:#0f172a;font-size:12px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:700;">
                  <span>Plot ${props.plotNumber}</span>
                  <span style="padding:1px 6px;border-radius:999px;font-size:10px;background:${statusMeta.color}22;color:#0f172a;border:1px solid ${statusMeta.color};">
                    ${statusMeta.label}
                  </span>
                </div>
                <div style="margin-top:4px;color:#475569;font-size:11px;">
                  ${props.areaSqYards} Sq.Yds · ${props.dimensions}
                </div>
                <div style="margin-top:2px;font-weight:700;color:#047857;">
                  ${formatINRShort(props.priceINR)}
                </div>
              </div>
            `;
            popupRef.current.setLngLat(e.lngLat).setHTML(html).addTo(map);
          });

          map.on('mouseleave', 'venture-plots-fill', () => {
            if (isCoarseOrMobileViewport()) return;
            map.getCanvas().style.cursor = '';
            onHoverPlotRef.current?.(null);
            popupRef.current?.remove();
          });

          map.on('click', 'venture-plots-fill', (e) => {
            const feature = e.features?.[0];
            if (!feature) return;
            e.originalEvent.__plotHandled = true;
            onSelectPlotRef.current?.(feature.properties.plotNumber);
          });
        }
      } catch (err) {
        console.warn('GeoJSONLayer setup deferred:', err?.message || err);
      }
    };

    safeAdd();
  }, [map, styleVersion]);

  // Cleanup popup on unmount
  useEffect(() => {
    return () => {
      popupRef.current?.remove();
      handlersBoundRef.current = false;
    };
  }, []);

  // Update plot polygons & labels dynamically when plots / selection / filters change
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const polySrc = map.getSource('venture-plots-src');
    const lblSrc = map.getSource('venture-plot-labels-src');
    if (!polySrc || !lblSrc) return;

    const { polygonsFC, labelsFC } = buildPlotsFeatureCollections(
      plots,
      selectedPlotNumber,
      hoveredPlotNumber,
      matchingPlotSet,
      isFilterActive,
      dragPreviewDelta
    );
    polySrc.setData(polygonsFC);
    lblSrc.setData(labelsFC);
  }, [
    map,
    styleVersion,
    plots,
    selectedPlotNumber,
    hoveredPlotNumber,
    matchingPlotSet,
    isFilterActive,
    dragPreviewDelta,
  ]);

  // Sync static layout GeoJSON when changed or dragged
  useEffect(() => {
    if (!map || styleVersion === 0 || !anchoredLayoutGeoJSON) return;
    const src = map.getSource('venture-layout-src');
    if (!src) return;
    if (dragPreviewDelta && !dragPreviewDelta.targetPlotNumber) {
      src.setData({
        ...anchoredLayoutGeoJSON,
        features: (anchoredLayoutGeoJSON.features || []).map((f) => ({
          ...f,
          geometry: {
            ...f.geometry,
            coordinates: shiftGeoCoords(
              f.geometry.coordinates,
              dragPreviewDelta.dLng,
              dragPreviewDelta.dLat
            ),
          },
        })),
      });
      return;
    }
    src.setData(anchoredLayoutGeoJSON);
  }, [map, styleVersion, anchoredLayoutGeoJSON, dragPreviewDelta]);

  // Update Route polyline when showRoute toggles or anchor moves
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const src = map.getSource('venture-route-src');
    if (!src) return;

    if (!showRoute) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const anchorLng = propertyAnchor?.lng ?? DEMO_PROPERTY_LOCATION.lng;
    const anchorLat = propertyAnchor?.lat ?? DEMO_PROPERTY_LOCATION.lat;

    src.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              ROUTE_ORIGIN,
              [anchorLng + 0.015, anchorLat + 0.004],
              [anchorLng, anchorLat],
            ],
          },
          properties: { label: 'Route from Shamshabad Airport Hub' },
        },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: ROUTE_ORIGIN },
          properties: { label: 'Shamshabad Reference Hub' },
        },
      ],
    });
  }, [map, styleVersion, showRoute, propertyAnchor?.lng, propertyAnchor?.lat]);

  // Update Measurement overlay
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const src = map.getSource('venture-measure-src');
    if (!src) return;

    if (!measurePoints.length) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const features = measurePoints.map((pt, idx) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: pt },
      properties: { index: idx + 1 },
    }));

    if (measurePoints.length >= 2) {
      if (measureMode === 'area' && measurePoints.length >= 3) {
        features.push({
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [[...measurePoints, measurePoints[0]]],
          },
          properties: {},
        });
      } else {
        features.push({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: measurePoints,
          },
          properties: {},
        });
      }
    }

    src.setData({ type: 'FeatureCollection', features });
  }, [map, styleVersion, measurePoints, measureMode]);

  return null;
}
