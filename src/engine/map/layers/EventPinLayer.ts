import type { Feature, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { EventPin, HistoricalTimestamp } from '@/types';

export const EVENT_PIN_SOURCE_ID = 'terramotion-event-pins';
export const EVENT_PIN_LAYER_ID = 'terramotion-event-pin-circle';

export interface EventPinRenderOptions {
  eventPins: EventPin[];
  currentTime: HistoricalTimestamp;
  visible: boolean;
  /** 현재 시점 기준 전후 표시 윈도우 (연 단위) */
  windowYears?: number;
}

export class EventPinLayer {
  private map: MapLibreMap;

  constructor(map: MapLibreMap) {
    this.map = map;
  }

  public init(): void {
    if (!this.map.getSource(EVENT_PIN_SOURCE_ID)) {
      this.map.addSource(EVENT_PIN_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!this.map.getLayer(EVENT_PIN_LAYER_ID)) {
      this.map.addLayer({
        id: EVENT_PIN_LAYER_ID,
        type: 'circle',
        source: EVENT_PIN_SOURCE_ID,
        paint: {
          'circle-radius': 6.5,
          'circle-color': '#f59e0b',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }
  }

  public update(options: EventPinRenderOptions): void {
    const windowYears = options.windowYears ?? 25;
    const features: Feature<Point>[] = options.visible
      ? options.eventPins
          .filter((pin) => Math.abs(pin.time - options.currentTime) <= windowYears)
          .map((pin) => ({
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: pin.coordinate,
            },
            properties: {
              eventPinId: pin.id,
              title: pin.title,
            },
          }))
      : [];

    (
      this.map.getSource(EVENT_PIN_SOURCE_ID) as GeoJSONSource | undefined
    )?.setData({ type: 'FeatureCollection', features });
  }
}
