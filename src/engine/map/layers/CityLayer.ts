import type { Feature, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { HistoricalCity, HistoricalTimestamp } from '@/types';

export const CITY_SOURCE_ID = 'terramotion-cities';
export const CITY_DOT_LAYER_ID = 'terramotion-city-dots';
export const CITY_LABEL_LAYER_ID = 'terramotion-city-labels';

export interface CityRenderOptions {
  cities: HistoricalCity[];
  currentTime: HistoricalTimestamp;
  visible: boolean;
}

/**
 * Section 3.1: 시대별 역사 도시/수도 스마트 라벨링 레이어
 * - 줌 레벨에 따른 겹침 방지(text-allow-overlap: false) 및 수도 강조 스타일
 */
export class CityLayer {
  private map: MapLibreMap;

  constructor(map: MapLibreMap) {
    this.map = map;
  }

  public init(): void {
    if (!this.map.getSource(CITY_SOURCE_ID)) {
      this.map.addSource(CITY_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!this.map.getLayer(CITY_DOT_LAYER_ID)) {
      this.map.addLayer({
        id: CITY_DOT_LAYER_ID,
        type: 'circle',
        source: CITY_SOURCE_ID,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'isCapital'], true], 4.5, 3],
          'circle-color': ['case', ['==', ['get', 'isCapital'], true], '#fef08a', '#f8fafc'],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#1e293b',
        },
      });
    }

    if (!this.map.getLayer(CITY_LABEL_LAYER_ID)) {
      this.map.addLayer({
        id: CITY_LABEL_LAYER_ID,
        type: 'symbol',
        source: CITY_SOURCE_ID,
        layout: {
          'text-field': [
            'case',
            ['==', ['get', 'isCapital'], true],
            ['concat', '★ ', ['get', 'name']],
            ['get', 'name'],
          ],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 8, 13],
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-font': ['Open Sans Semibold'],
          'text-allow-overlap': false,
          'text-padding': 3,
        },
        paint: {
          'text-color': '#1e293b',
          'text-halo-color': 'rgba(255, 255, 255, 0.92)',
          'text-halo-width': 1.4,
        },
      });
    }
  }

  public update(options: CityRenderOptions): void {
    const features: Feature<Point>[] = options.visible
      ? options.cities
          .filter(
            (city) =>
              city.startTime <= options.currentTime &&
              options.currentTime <= city.endTime
          )
          .map((city) => ({
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: city.coordinate,
            },
            properties: {
              cityId: city.id,
              name: city.name,
              isCapital: Boolean(city.isCapital),
            },
          }))
      : [];

    (
      this.map.getSource(CITY_SOURCE_ID) as GeoJSONSource | undefined
    )?.setData({ type: 'FeatureCollection', features });
  }
}
