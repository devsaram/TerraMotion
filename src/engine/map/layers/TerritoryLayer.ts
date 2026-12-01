import type { Feature, FeatureCollection, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type {
  Entity,
  HistoricalTimestamp,
  TerritoryGeometry,
  TerritoryKeyframe,
} from '@/types';

export const TERRITORY_SOURCE_ID = 'terramotion-territories';
export const TERRITORY_LABEL_SOURCE_ID = 'terramotion-territory-labels';
export const TERRITORY_FILL_LAYER_ID = 'terramotion-territory-fill';
export const TERRITORY_HATCH_LAYER_ID = 'terramotion-territory-hatch';
export const TERRITORY_BORDER_LAYER_ID = 'terramotion-territory-border';
export const TERRITORY_UNCERTAIN_BORDER_LAYER_ID =
  'terramotion-territory-uncertain-border';
export const TERRITORY_LABEL_LAYER_ID = 'terramotion-territory-label';

const HATCH_OCCUPIED_IMAGE_ID = 'terramotion-hatch-occupied';
const HATCH_DISPUTED_IMAGE_ID = 'terramotion-hatch-disputed';

export interface TerritoryRenderOptions {
  entities: Entity[];
  keyframes: TerritoryKeyframe[];
  currentTime: HistoricalTimestamp;
  hiddenEntityIds: string[];
  showLabels: boolean;
  selectedKeyframeId?: string | null;
  hoveredKeyframeId?: string | null;
  mergeCandidateIds?: string[];
}

/**
 * Canvas 기반 대각선 빗금(Hatch) 패턴 이미지 생성
 * - OCCUPIED: 단일 대각선 빗금
 * - DISPUTED: 교차 대각선(Cross-hatch) 빗금
 */
function createHatchPattern(cross: boolean): ImageData | null {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(-4, size + 4);
  ctx.lineTo(size + 4, -4);
  ctx.moveTo(-4, 4);
  ctx.lineTo(4, -4);
  ctx.moveTo(size - 4, size + 4);
  ctx.lineTo(size + 4, size - 4);
  ctx.stroke();

  if (cross) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.moveTo(-4, -4);
    ctx.lineTo(size + 4, size + 4);
    ctx.moveTo(size - 4, -4);
    ctx.lineTo(size + 4, 4);
    ctx.moveTo(-4, size - 4);
    ctx.lineTo(4, size + 4);
    ctx.stroke();
  }

  return ctx.getImageData(0, 0, size, size);
}

export class TerritoryLayer {
  private map: MapLibreMap;

  constructor(map: MapLibreMap) {
    this.map = map;
  }

  private registerPatterns(): void {
    if (!this.map.hasImage(HATCH_OCCUPIED_IMAGE_ID)) {
      const occupied = createHatchPattern(false);
      if (occupied) {
        this.map.addImage(HATCH_OCCUPIED_IMAGE_ID, occupied, { pixelRatio: 2 });
      }
    }
    if (!this.map.hasImage(HATCH_DISPUTED_IMAGE_ID)) {
      const disputed = createHatchPattern(true);
      if (disputed) {
        this.map.addImage(HATCH_DISPUTED_IMAGE_ID, disputed, { pixelRatio: 2 });
      }
    }
  }

  public init(): void {
    this.registerPatterns();

    if (!this.map.getSource(TERRITORY_SOURCE_ID)) {
      this.map.addSource(TERRITORY_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!this.map.getSource(TERRITORY_LABEL_SOURCE_ID)) {
      this.map.addSource(TERRITORY_LABEL_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    // 1. 영토 기본 채우기 (단색 본국, 속국/점령/분쟁/불명확 명도/투명도 차별화 + 호버/선택 강조)
    if (!this.map.getLayer(TERRITORY_FILL_LAYER_ID)) {
      this.map.addLayer({
        id: TERRITORY_FILL_LAYER_ID,
        type: 'fill',
        source: TERRITORY_SOURCE_ID,
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': [
            'case',
            ['==', ['get', 'selected'], true],
            0.78,
            ['==', ['get', 'hovered'], true],
            0.7,
            ['has', 'customOpacity'],
            ['get', 'customOpacity'],
            ['==', ['get', 'status'], 'OCCUPIED'],
            0.42,
            ['==', ['get', 'status'], 'DISPUTED'],
            0.38,
            ['==', ['get', 'status'], 'UNCERTAIN'],
            0.28,
            0.56,
          ],
        },
      });
    }

    // 2. 점령지(OCCUPIED) / 분쟁지(DISPUTED) 빗금 패턴 오버레이
    if (!this.map.getLayer(TERRITORY_HATCH_LAYER_ID)) {
      this.map.addLayer({
        id: TERRITORY_HATCH_LAYER_ID,
        type: 'fill',
        source: TERRITORY_SOURCE_ID,
        filter: ['in', ['get', 'status'], ['literal', ['OCCUPIED', 'DISPUTED']]],
        paint: {
          'fill-pattern': [
            'case',
            ['==', ['get', 'status'], 'DISPUTED'],
            HATCH_DISPUTED_IMAGE_ID,
            HATCH_OCCUPIED_IMAGE_ID,
          ],
          'fill-opacity': 0.85,
        },
      });
    }

    // 3. 확정 국경선 (실선)
    if (!this.map.getLayer(TERRITORY_BORDER_LAYER_ID)) {
      this.map.addLayer({
        id: TERRITORY_BORDER_LAYER_ID,
        type: 'line',
        source: TERRITORY_SOURCE_ID,
        filter: ['!=', ['get', 'status'], 'UNCERTAIN'],
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'selected'], true],
            '#facc15',
            ['==', ['get', 'hovered'], true],
            '#ffffff',
            ['get', 'color'],
          ],
          'line-width': [
            'case',
            ['==', ['get', 'selected'], true],
            3.2,
            ['==', ['get', 'hovered'], true],
            2.4,
            1.8,
          ],
          'line-opacity': 0.92,
        },
      });
    }

    // 4. 불명확한 국경/유목 제국 (점선 테두리)
    if (!this.map.getLayer(TERRITORY_UNCERTAIN_BORDER_LAYER_ID)) {
      this.map.addLayer({
        id: TERRITORY_UNCERTAIN_BORDER_LAYER_ID,
        type: 'line',
        source: TERRITORY_SOURCE_ID,
        filter: ['==', ['get', 'status'], 'UNCERTAIN'],
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'selected'], true],
            '#facc15',
            ['get', 'color'],
          ],
          'line-width': ['case', ['==', ['get', 'selected'], true], 3, 2.2],
          'line-dasharray': [3, 2.5],
          'line-opacity': 0.9,
        },
      });
    }

    // 5. 스마트 라벨링 (Centroid / labelAnchor 기반 겹침 방지)
    if (!this.map.getLayer(TERRITORY_LABEL_LAYER_ID)) {
      this.map.addLayer({
        id: TERRITORY_LABEL_LAYER_ID,
        type: 'symbol',
        source: TERRITORY_LABEL_SOURCE_ID,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 7, 16],
          'text-font': ['Open Sans Bold'],
          'text-allow-overlap': false,
          'text-padding': 4,
        },
        paint: {
          'text-color': '#0f172a',
          'text-halo-color': 'rgba(255, 255, 255, 0.9)',
          'text-halo-width': 1.8,
        },
      });
    }
  }

  public update(options: TerritoryRenderOptions): void {
    const entityMap = new Map(options.entities.map((e) => [e.id, e]));
    const hiddenSet = new Set(options.hiddenEntityIds);

    const activeKeyframes = options.keyframes.filter(
      (kf) =>
        kf.startTime <= options.currentTime &&
        options.currentTime <= kf.endTime &&
        !hiddenSet.has(kf.entityId)
    );

    const polygonFeatures: Feature<TerritoryGeometry>[] = [];
    const labelFeatures: Feature<Point>[] = [];

    for (const kf of activeKeyframes) {
      const entity = entityMap.get(kf.entityId);
      if (!entity) continue;

      const isMergeCandidate =
        options.mergeCandidateIds?.includes(kf.id) ?? false;

      const props: Record<string, unknown> = {
        keyframeId: kf.id,
        entityId: entity.id,
        name: entity.name,
        shortName: entity.shortName,
        color: entity.color,
        status: kf.status,
        selected: options.selectedKeyframeId === kf.id || isMergeCandidate,
        hovered: options.hoveredKeyframeId === kf.id,
      };
      if (kf.opacity !== undefined) {
        props.customOpacity = kf.opacity;
      }

      polygonFeatures.push({
        type: 'Feature',
        id: kf.id,
        geometry: kf.geometry,
        properties: props,
      });

      if (kf.labelAnchor && kf.status === 'CORE') {
        labelFeatures.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: kf.labelAnchor,
          },
          properties: {
            entityId: entity.id,
            name: entity.name,
            color: entity.color,
          },
        });
      } else if (kf.labelAnchor && kf.status === 'UNCERTAIN') {
        labelFeatures.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: kf.labelAnchor,
          },
          properties: {
            entityId: entity.id,
            name: entity.name,
            color: entity.color,
          },
        });
      }
    }

    const territorySource = this.map.getSource(TERRITORY_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    territorySource?.setData({
      type: 'FeatureCollection',
      features: polygonFeatures,
    } as FeatureCollection);

    const labelSource = this.map.getSource(TERRITORY_LABEL_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    labelSource?.setData({
      type: 'FeatureCollection',
      features: labelFeatures,
    });

    if (this.map.getLayer(TERRITORY_LABEL_LAYER_ID)) {
      this.map.setLayoutProperty(
        TERRITORY_LABEL_LAYER_ID,
        'visibility',
        options.showLabels ? 'visible' : 'none'
      );
    }
  }
}
