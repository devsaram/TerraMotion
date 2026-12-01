import type { Feature, LineString, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type {
  BattleNode,
  Entity,
  HistoricalTimestamp,
  TacticalPath,
} from '@/types';

export const TACTICAL_PATH_SOURCE_ID = 'terramotion-tactical-paths';
export const UNIT_MARKER_SOURCE_ID = 'terramotion-unit-markers';
export const BATTLE_NODE_SOURCE_ID = 'terramotion-battle-nodes';

export const TACTICAL_PATH_LAYER_ID = 'terramotion-tactical-path-line';
export const UNIT_MARKER_LAYER_ID = 'terramotion-unit-marker-circle';
export const BATTLE_NODE_LAYER_ID = 'terramotion-battle-node-circle';
export const BATTLE_NODE_LABEL_LAYER_ID = 'terramotion-battle-node-label';

export interface BattleRenderOptions {
  entities: Entity[];
  tacticalPaths: TacticalPath[];
  battleNodes: BattleNode[];
  currentTime: HistoricalTimestamp;
  visible: boolean;
  showBattleLabels?: boolean;
}

/**
 * 경로 진행도(0~1)에 따라 LineString을 부분 슬라이싱하고 선단 좌표를 반환
 * (Phase 3에서 Deck.gl TripsLayer / PathLayer로 확장 가능)
 */
function interpolateLineProgress(
  coords: [number, number][],
  progress: number
): { sliced: [number, number][]; head: [number, number] } {
  if (coords.length < 2) {
    return { sliced: coords, head: coords[0] ?? [0, 0] };
  }
  const clamped = Math.min(1, Math.max(0, progress));
  const totalSegments = coords.length - 1;
  const scaled = clamped * totalSegments;
  const segIdx = Math.min(totalSegments - 1, Math.floor(scaled));
  const localT = scaled - segIdx;

  const [x1, y1] = coords[segIdx];
  const [x2, y2] = coords[segIdx + 1];
  const head: [number, number] = [x1 + (x2 - x1) * localT, y1 + (y2 - y1) * localT];

  const sliced = coords.slice(0, segIdx + 1);
  sliced.push(head);
  return { sliced, head };
}

export class BattleLayer {
  private map: MapLibreMap;

  constructor(map: MapLibreMap) {
    this.map = map;
  }

  public init(): void {
    if (!this.map.getSource(TACTICAL_PATH_SOURCE_ID)) {
      this.map.addSource(TACTICAL_PATH_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getSource(UNIT_MARKER_SOURCE_ID)) {
      this.map.addSource(UNIT_MARKER_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getSource(BATTLE_NODE_SOURCE_ID)) {
      this.map.addSource(BATTLE_NODE_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!this.map.getLayer(TACTICAL_PATH_LAYER_ID)) {
      this.map.addLayer({
        id: TACTICAL_PATH_LAYER_ID,
        type: 'line',
        source: TACTICAL_PATH_SOURCE_ID,
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'arrowStyle'], 'NAVAL'],
            '#2563eb',
            ['get', 'color'],
          ],
          'line-width': 3.2,
          'line-opacity': 0.92,
        },
      });
    }

    if (!this.map.getLayer(UNIT_MARKER_LAYER_ID)) {
      this.map.addLayer({
        id: UNIT_MARKER_LAYER_ID,
        type: 'circle',
        source: UNIT_MARKER_SOURCE_ID,
        paint: {
          'circle-radius': 6,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    if (!this.map.getLayer(BATTLE_NODE_LAYER_ID)) {
      this.map.addLayer({
        id: BATTLE_NODE_LAYER_ID,
        type: 'circle',
        source: BATTLE_NODE_SOURCE_ID,
        paint: {
          'circle-radius': 8,
          'circle-color': '#dc2626',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#fef08a',
        },
      });
    }

    if (!this.map.getLayer(BATTLE_NODE_LABEL_LAYER_ID)) {
      this.map.addLayer({
        id: BATTLE_NODE_LABEL_LAYER_ID,
        type: 'symbol',
        source: BATTLE_NODE_SOURCE_ID,
        layout: {
          'text-field': ['get', 'name'],
          'text-offset': [0, 1.4],
          'text-size': 12,
          'text-font': ['Open Sans Bold'],
        },
        paint: {
          'text-color': '#991b1b',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      });
    }
  }

  public update(options: BattleRenderOptions): void {
    const entityMap = new Map(options.entities.map((e) => [e.id, e]));
    const pathFeatures: Feature<LineString>[] = [];
    const unitFeatures: Feature<Point>[] = [];
    const battleFeatures: Feature<Point>[] = [];

    if (options.visible) {
      for (const path of options.tacticalPaths) {
        if (
          options.currentTime < path.startTime ||
          options.currentTime > path.endTime
        ) {
          continue;
        }
        const duration = Math.max(0.001, path.endTime - path.startTime);
        const progress = (options.currentTime - path.startTime) / duration;
        const { sliced, head } = interpolateLineProgress(
          path.coordinates,
          progress
        );
        const color = entityMap.get(path.entityId)?.color ?? '#ef4444';

        pathFeatures.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: sliced },
          properties: {
            tacticalPathId: path.id,
            arrowStyle: path.arrowStyle,
            color,
          },
        });

        unitFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: head },
          properties: {
            tacticalPathId: path.id,
            unitType: path.unitType,
            color,
          },
        });
      }

      for (const node of options.battleNodes) {
        if (
          options.currentTime >= node.startTime &&
          options.currentTime <= node.endTime
        ) {
          battleFeatures.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: node.coordinate },
            properties: {
              battleId: node.id,
              name: node.name,
            },
          });
        }
      }
    }

    (
      this.map.getSource(TACTICAL_PATH_SOURCE_ID) as GeoJSONSource | undefined
    )?.setData({ type: 'FeatureCollection', features: pathFeatures });
    (
      this.map.getSource(UNIT_MARKER_SOURCE_ID) as GeoJSONSource | undefined
    )?.setData({ type: 'FeatureCollection', features: unitFeatures });
    (
      this.map.getSource(BATTLE_NODE_SOURCE_ID) as GeoJSONSource | undefined
    )?.setData({ type: 'FeatureCollection', features: battleFeatures });

    if (this.map.getLayer(BATTLE_NODE_LABEL_LAYER_ID)) {
      this.map.setLayoutProperty(
        BATTLE_NODE_LABEL_LAYER_ID,
        'visibility',
        options.visible && options.showBattleLabels !== false
          ? 'visible'
          : 'none'
      );
    }
  }
}
