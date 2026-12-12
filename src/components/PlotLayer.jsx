import { useEffect, useMemo, useRef } from 'react';
import { Popup } from 'maplibre-gl';
import ventureLayout from '../data/ventureLayout.geojson';
import {
  PLOT_STATUS_COLORS,
  TILE_PROVIDERS,
  buildSurveyGridGeoJSON,
} from '../config/mapConfig';
import { plotsToGeoJSON } from '../utils/geoUtils';
import { formatINRCompact, getStatusMeta } from '../utils/formatters';

const SURVEY_GRID_GEOJSON = buildSurveyGridGeoJSON();

/**
 * PlotLayer manages the GeoJSON sources, styled MapLibre layers,
 * hover tooltips, and click selection on the MapLibre GL instance.
 */
export function PlotLayer({
  map,
  styleVersion,
  plots,
  selectedPlotNumber,
  matchingPlotSet,
  mapStyleMode,
  isMeasuring,
  measurementGeojson,
  onSelectPlot,
  onHoverPlot,
  onAddMeasurePoint,
}) {
  const popupRef = useRef(null);
  const isMeasuringRef = useRef(isMeasuring);
  isMeasuringRef.current = isMeasuring;

  const onSelectPlotRef = useRef(onSelectPlot);
  onSelectPlotRef.current = onSelectPlot;

  const onHoverPlotRef = useRef(onHoverPlot);
  onHoverPlotRef.current = onHoverPlot;

  const onAddMeasurePointRef = useRef(onAddMeasurePoint);
  onAddMeasurePointRef.current = onAddMeasurePoint;

  const plotsGeoData = useMemo(
    () => plotsToGeoJSON(plots, selectedPlotNumber, matchingPlotSet),
    [plots, selectedPlotNumber, matchingPlotSet]
  );

  const plotsGeoDataRef = useRef(plotsGeoData);
  plotsGeoDataRef.current = plotsGeoData;

  const measurementRef = useRef(measurementGeojson);
  measurementRef.current = measurementGeojson;

  // 1. Add all sources & layers whenever map style reloads
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    if (!map.isStyleLoaded()) return;

    const isSat = mapStyleMode === 'satellite';
    const hasTiles = isSat
      ? TILE_PROVIDERS.hasConfiguredSatellite
      : TILE_PROVIDERS.hasConfiguredStreets;

    // Survey grid fallback (shown when no live basemap tiles are configured)
    if (!hasTiles && !map.getSource('survey-grid')) {
      map.addSource('survey-grid', {
        type: 'geojson',
        data: SURVEY_GRID_GEOJSON,
      });
      map.addLayer({
        id: 'survey-grid-lines',
        type: 'line',
        source: 'survey-grid',
        paint: {
          'line-color': isSat ? 'rgba(52, 211, 153, 0.14)' : 'rgba(22, 101, 52, 0.1)',
          'line-width': ['case', ['get', 'major'], 1.3, 0.6],
        },
      });
    }

    // Venture masterplan layout source (roads, parks, amenities, buildings, labels)
    if (!map.getSource('venture-layout')) {
      map.addSource('venture-layout', {
        type: 'geojson',
        data: ventureLayout,
      });
    }

    // Venture ground slab
    if (!map.getLayer('venture-base-fill')) {
      map.addLayer({
        id: 'venture-base-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'venture_boundary'],
        paint: {
          'fill-color': isSat ? '#15251f' : '#e6efe9',
          'fill-opacity': hasTiles ? 0.48 : 0.92,
        },
      });
    }

    // Approach highway
    if (!map.getLayer('venture-highway-fill')) {
      map.addLayer({
        id: 'venture-highway-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'approach_highway'],
        paint: {
          'fill-color': isSat ? '#27303f' : '#cbd5e1',
          'fill-opacity': 0.92,
        },
      });
    }

    // Open spaces & buffers
    if (!map.getLayer('venture-open-space-fill')) {
      map.addLayer({
        id: 'venture-open-space-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'open_space'],
        paint: {
          'fill-color': isSat ? '#1b4332' : '#bbf7d0',
          'fill-opacity': 0.85,
        },
      });
    }

    // Landscaped parks
    if (!map.getLayer('venture-park-fill')) {
      map.addLayer({
        id: 'venture-park-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'park'],
        paint: {
          'fill-color': isSat ? '#1e5f3d' : '#86efac',
          'fill-opacity': 0.88,
        },
      });
      map.addLayer({
        id: 'venture-park-outline',
        type: 'line',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'park'],
        paint: {
          'line-color': isSat ? '#4ade80' : '#16a34a',
          'line-width': 1.5,
        },
      });
    }

    // Amenities (Clubhouse, Utility Park)
    if (!map.getLayer('venture-amenity-fill')) {
      map.addLayer({
        id: 'venture-amenity-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'amenity'],
        paint: {
          'fill-color': isSat ? '#1f4b43' : '#ccfbf1',
          'fill-opacity': 0.88,
        },
      });
      map.addLayer({
        id: 'venture-amenity-outline',
        type: 'line',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'amenity'],
        paint: {
          'line-color': '#14b8a6',
          'line-width': 1.5,
        },
      });
    }

    // Internal roads
    if (!map.getLayer('venture-road-fill')) {
      map.addLayer({
        id: 'venture-road-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'road'],
        paint: {
          'fill-color': isSat ? '#334155' : '#94a3b8',
          'fill-opacity': 0.95,
        },
      });
      map.addLayer({
        id: 'venture-road-outline',
        type: 'line',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'road'],
        paint: {
          'line-color': isSat ? '#64748b' : '#cbd5e1',
          'line-width': 1,
        },
      });
    }

    // Boulevard median dividers
    if (!map.getLayer('venture-divider-fill')) {
      map.addLayer({
        id: 'venture-divider-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'road_divider'],
        paint: {
          'fill-color': '#16a34a',
          'fill-opacity': 0.95,
        },
      });
    }

    // Buildings & Swimming pool
    if (!map.getLayer('venture-building-fill')) {
      map.addLayer({
        id: 'venture-building-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'building_footprint'],
        paint: {
          'fill-color': isSat ? '#e2e8f0' : '#475569',
          'fill-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'venture-water-fill',
        type: 'fill',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'water_feature'],
        paint: {
          'fill-color': '#0ea5e9',
          'fill-opacity': 0.92,
        },
      });
    }

    // Compound wall perimeter
    if (!map.getLayer('venture-compound-wall')) {
      map.addLayer({
        id: 'venture-compound-wall',
        type: 'line',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'compound_wall'],
        paint: {
          'line-color': isSat ? '#cbd5e1' : '#334155',
          'line-width': 3,
        },
      });
    }

    // Plots GeoJSON source (Polygon & MultiPolygon)
    if (!map.getSource('plots-source')) {
      map.addSource('plots-source', {
        type: 'geojson',
        data: plotsGeoDataRef.current.polygons,
        promoteId: 'plotNumber',
      });
    }

    if (!map.getSource('plot-labels-source')) {
      map.addSource('plot-labels-source', {
        type: 'geojson',
        data: plotsGeoDataRef.current.labels,
      });
    }

    if (!map.getLayer('plots-fill')) {
      map.addLayer({
        id: 'plots-fill',
        type: 'fill',
        source: 'plots-source',
        paint: {
          'fill-color': [
            'match',
            ['get', 'renderStatus'],
            'available',
            PLOT_STATUS_COLORS.available,
            'booked',
            PLOT_STATUS_COLORS.booked,
            'sold',
            PLOT_STATUS_COLORS.sold,
            'reserved',
            PLOT_STATUS_COLORS.reserved,
            'selected',
            PLOT_STATUS_COLORS.selected,
            PLOT_STATUS_COLORS.available,
          ],
          'fill-opacity': [
            'case',
            ['get', 'isSelected'],
            0.88,
            ['get', 'isDimmed'],
            0.18,
            0.72,
          ],
        },
      });
    }

    if (!map.getLayer('plots-outline')) {
      map.addLayer({
        id: 'plots-outline',
        type: 'line',
        source: 'plots-source',
        paint: {
          'line-color': isSat ? '#f8fafc' : '#1e293b',
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            15,
            0.7,
            18,
            1.4,
            20,
            2.2,
          ],
          'line-opacity': ['case', ['get', 'isDimmed'], 0.35, 0.9],
        },
      });
    }

    if (!map.getLayer('plots-hover-outline')) {
      map.addLayer({
        id: 'plots-hover-outline',
        type: 'line',
        source: 'plots-source',
        filter: ['==', ['get', 'plotNumber'], ''],
        paint: {
          'line-color': '#ffffff',
          'line-width': 3,
        },
      });
    }

    if (!map.getLayer('plots-selected-outline')) {
      map.addLayer({
        id: 'plots-selected-outline',
        type: 'line',
        source: 'plots-source',
        filter: ['==', ['get', 'plotNumber'], selectedPlotNumber || ''],
        paint: {
          'line-color': '#1d4ed8',
          'line-width': 3.5,
        },
      });
    }

    // Road centerlines labels
    if (!map.getLayer('venture-road-labels')) {
      map.addLayer({
        id: 'venture-road-labels',
        type: 'symbol',
        source: 'venture-layout',
        filter: ['==', ['get', 'featureType'], 'road_centerline'],
        minzoom: 16.2,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'name'],
          'text-font': ['Open Sans Semibold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 16.2, 9.5, 19, 12.5],
          'text-max-angle': 30,
          'text-letter-spacing': 0.04,
        },
        paint: {
          'text-color': isSat ? '#f1f5f9' : '#0f172a',
          'text-halo-color': isSat ? '#1e293b' : '#ffffff',
          'text-halo-width': 1.6,
        },
      });
    }

    // Park / Amenity / Entrance labels
    if (!map.getLayer('venture-area-labels')) {
      map.addLayer({
        id: 'venture-area-labels',
        type: 'symbol',
        source: 'venture-layout',
        filter: [
          'in',
          ['get', 'featureType'],
          ['literal', ['park', 'amenity', 'entrance_gate']],
        ],
        minzoom: 16.4,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Open Sans Semibold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 16.4, 9.5, 19, 12],
          'text-max-width': 10,
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': isSat ? '#ecfdf5' : '#064e3b',
          'text-halo-color': isSat ? '#064e3b' : '#ffffff',
          'text-halo-width': 1.8,
        },
      });
    }

    // Plot numbers inside polygons
    if (!map.getLayer('plots-numbers')) {
      map.addLayer({
        id: 'plots-numbers',
        type: 'symbol',
        source: 'plot-labels-source',
        minzoom: 16.2,
        layout: {
          'text-field': [
            'step',
            ['zoom'],
            ['get', 'plotNumber'],
            18.8,
            ['concat', ['get', 'plotNumber'], '\n', ['to-string', ['get', 'area']], ' yd²'],
          ],
          'text-font': ['Open Sans Semibold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 16.2, 8.5, 18.5, 11.5, 20.5, 13.5],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
          'text-justify': 'center',
        },
        paint: {
          'text-color': [
            'case',
            ['get', 'isSelected'],
            '#ffffff',
            ['==', ['get', 'status'], 'booked'],
            '#1e293b',
            '#0f172a',
          ],
          'text-halo-color': [
            'case',
            ['get', 'isSelected'],
            '#1e3a8a',
            'rgba(255, 255, 255, 0.92)',
          ],
          'text-halo-width': 1.5,
          'text-opacity': ['case', ['get', 'isDimmed'], 0.3, 1],
        },
      });
    }

    // Measurement overlay layers
    if (!map.getSource('measurement-source')) {
      map.addSource('measurement-source', {
        type: 'geojson',
        data: measurementRef.current,
      });
    }
    if (!map.getLayer('measurement-fill')) {
      map.addLayer({
        id: 'measurement-fill',
        type: 'fill',
        source: 'measurement-source',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: {
          'fill-color': '#2196F3',
          'fill-opacity': 0.18,
        },
      });
      map.addLayer({
        id: 'measurement-line',
        type: 'line',
        source: 'measurement-source',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        paint: {
          'line-color': '#1d4ed8',
          'line-width': 2.5,
          'line-dasharray': [2, 1.5],
        },
      });
      map.addLayer({
        id: 'measurement-vertices',
        type: 'circle',
        source: 'measurement-source',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 5.5,
          'circle-color': '#ffffff',
          'circle-stroke-color': '#1d4ed8',
          'circle-stroke-width': 2.5,
        },
      });
    }
  }, [map, styleVersion, mapStyleMode]);

  // 2. Sync dynamic plot GeoJSON data without rebuilding the map
  useEffect(() => {
    if (!map || !map.isStyleLoaded()) return;
    const polySource = map.getSource('plots-source');
    const labelSource = map.getSource('plot-labels-source');
    if (polySource) polySource.setData(plotsGeoData.polygons);
    if (labelSource) labelSource.setData(plotsGeoData.labels);
    if (map.getLayer('plots-selected-outline')) {
      map.setFilter('plots-selected-outline', ['==', ['get', 'plotNumber'], selectedPlotNumber || '']);
    }
  }, [map, plotsGeoData, selectedPlotNumber, styleVersion]);

  // 3. Sync measurement GeoJSON
  useEffect(() => {
    if (!map || !map.isStyleLoaded()) return;
    const mSource = map.getSource('measurement-source');
    if (mSource) {
      mSource.setData(measurementGeojson);
    }
  }, [map, measurementGeojson, styleVersion]);

  // 4. Bind hover tooltip & click handlers once per map instance
  useEffect(() => {
    if (!map) return;

    const popup = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      className: 'plot-tooltip',
    });
    popupRef.current = popup;

    const handleMouseMove = (e) => {
      if (isMeasuringRef.current) {
        map.getCanvas().style.cursor = 'crosshair';
        popup.remove();
        return;
      }

      const feature = e.features?.[0];
      if (!feature) return;

      const props = feature.properties;
      map.getCanvas().style.cursor = 'pointer';
      onHoverPlotRef.current?.(props.plotNumber);

      if (map.getLayer('plots-hover-outline')) {
        map.setFilter('plots-hover-outline', ['==', ['get', 'plotNumber'], props.plotNumber]);
      }

      const meta = getStatusMeta(props.status);
      popup
        .setLngLat(e.lngLat)
        .setHTML(
          `<div style="min-width:140px;font-size:12px;line-height:1.35;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:3px;">
              <strong style="color:#0f172a;font-size:13px;">Plot ${props.plotNumber}</strong>
              <span style="display:inline-flex;align-items:center;gap:4px;font-size:10px;font-weight:700;padding:1px 6px;border-radius:9999px;background:${meta.color}22;color:#0f172a;border:1px solid ${meta.color};">
                ${meta.label}
              </span>
            </div>
            <div style="color:#475569;font-size:11px;">${props.area} Sq. Yards • ${props.dimensions}</div>
            <div style="color:#15803d;font-weight:700;font-size:12px;margin-top:2px;">${formatINRCompact(props.price)}</div>
          </div>`
        )
        .addTo(map);
    };

    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = isMeasuringRef.current ? 'crosshair' : '';
      onHoverPlotRef.current?.(null);
      if (map.getLayer('plots-hover-outline')) {
        map.setFilter('plots-hover-outline', ['==', ['get', 'plotNumber'], '']);
      }
      popup.remove();
    };

    const handleMapClick = (e) => {
      if (isMeasuringRef.current) {
        onAddMeasurePointRef.current?.([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      const features = map.queryRenderedFeatures(e.point, { layers: ['plots-fill'] });
      if (features.length > 0) {
        const plotNumber = features[0].properties.plotNumber;
        onSelectPlotRef.current?.(plotNumber);
      }
    };

    map.on('mousemove', 'plots-fill', handleMouseMove);
    map.on('mouseleave', 'plots-fill', handleMouseLeave);
    map.on('click', handleMapClick);

    return () => {
      map.off('mousemove', 'plots-fill', handleMouseMove);
      map.off('mouseleave', 'plots-fill', handleMouseLeave);
      map.off('click', handleMapClick);
      popup.remove();
    };
  }, [map]);

  // Update cursor immediately when measurement mode changes
  useEffect(() => {
    if (!map) return;
    map.getCanvas().style.cursor = isMeasuring ? 'crosshair' : '';
    if (isMeasuring && popupRef.current) {
      popupRef.current.remove();
    }
  }, [map, isMeasuring]);

  return null;
}
