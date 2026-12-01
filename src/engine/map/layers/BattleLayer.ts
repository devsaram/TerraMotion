import type { Feature, LineString, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type {
  BattleNode,
  Entity,
  HistoricalTimestamp,
  TacticalPath,
  UnitType,
} from '@/types';

export const TACTICAL_PATH_SOURCE_ID = 'terramotion-tactical-paths';
export const ARROWHEAD_SOURCE_ID = 'terramotion-arrowheads';
export const UNIT_MARKER_SOURCE_ID = 'terramotion-unit-markers';
export const BATTLE_NODE_SOURCE_ID = 'terramotion-battle-nodes';

export const TACTICAL_PATH_SOLID_LAYER_ID = 'terramotion-tactical-path-solid';
export const TACTICAL_PATH_DASHED_LAYER_ID = 'terramotion-tactical-path-dashed';
export const TACTICAL_PATH_NAVAL_LAYER_ID = 'terramotion-tactical-path-naval';
export const ARROWHEAD_LAYER_ID = 'terramotion-arrowhead-symbol';
export const UNIT_MARKER_LAYER_ID = 'terramotion-unit-marker-symbol';
export const BATTLE_PULSE_LAYER_ID = 'terramotion-battle-pulse';
export const BATTLE_NODE_LAYER_ID = 'terramotion-battle-node-circle';
export const BATTLE_NODE_LABEL_LAYER_ID = 'terramotion-battle-node-label';

const ARROWHEAD_ICON_ID = 'terramotion-icon-arrowhead';
const UNIT_ICON_PREFIX = 'terramotion-unit-';

export interface BattleRenderOptions {
  entities: Entity[];
  tacticalPaths: TacticalPath[];
  battleNodes: BattleNode[];
  currentTime: HistoricalTimestamp;
  visible: boolean;
  showBattleLabels?: boolean;
  selectedTacticalPathId?: string | null;
}

/**
 * 제어점 목록을 Catmull-Rom 스플라인 곡선으로 부드럽게 보간
 */
export function sampleSmoothCurve(
  points: [number, number][],
  stepsPerSegment = 10
): [number, number][] {
  if (points.length < 3) return points;

  const result: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    for (let s = 0; s < stepsPerSegment; s += 1) {
      const t = s / stepsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;

      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);

      result.push([x, y]);
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

/**
 * 진행도(0~1)에 따라 경로를 슬라이싱하고 선단 좌표, 방위각(bearing), 유닛 위치를 계산
 */
export function interpolatePathProgress(
  coords: [number, number][],
  progress: number
): {
  sliced: [number, number][];
  head: [number, number];
  unitPos: [number, number];
  bearing: number;
} {
  if (coords.length < 2) {
    const pt = coords[0] ?? [0, 0];
    return { sliced: coords, head: pt, unitPos: pt, bearing: 0 };
  }

  const smooth = sampleSmoothCurve(coords, 10);
  const clamped = Math.min(1, Math.max(0.02, progress));
  const totalSegs = smooth.length - 1;
  const scaled = clamped * totalSegs;
  const segIdx = Math.min(totalSegs - 1, Math.floor(scaled));
  const localT = scaled - segIdx;

  const p1 = smooth[segIdx];
  const p2 = smooth[segIdx + 1];
  const head: [number, number] = [
    p1[0] + (p2[0] - p1[0]) * localT,
    p1[1] + (p2[1] - p1[1]) * localT,
  ];

  // 방위각(북쪽 0도 기준 시계 방향)
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const bearing = (Math.atan2(dx, dy) * 180) / Math.PI;

  const sliced = smooth.slice(0, segIdx + 1);
  sliced.push(head);

  // 유닛 아이콘은 화살촉 약간 뒤쪽(진행도의 82%)에 배치해 가독성 확보
  const unitIdx = Math.max(0, Math.floor((sliced.length - 1) * 0.82));
  const unitPos = sliced[unitIdx] ?? head;

  return { sliced, head, unitPos, bearing };
}

function createArrowheadIcon(): ImageData | null {
  const size = 28;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(size / 2, 2);
  ctx.lineTo(size - 4, size - 4);
  ctx.lineTo(size / 2, size - 10);
  ctx.lineTo(4, size - 4);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
}

function createUnitIcon(unitType: UnitType): ImageData | null {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // NATO 스타일 역사 유닛 배지
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(3, 6, size - 6, size - 12, 4);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#facc15';
  ctx.fillStyle = '#facc15';
  ctx.lineWidth = 2;

  if (unitType === 'INFANTRY') {
    // X 심볼 (보병)
    ctx.beginPath();
    ctx.moveTo(7, 10);
    ctx.lineTo(size - 7, size - 10);
    ctx.moveTo(size - 7, 10);
    ctx.lineTo(7, size - 10);
    ctx.stroke();
  } else if (unitType === 'CAVALRY') {
    // 대각선 슬래시 (기병)
    ctx.beginPath();
    ctx.moveTo(7, size - 10);
    ctx.lineTo(size - 7, 10);
    ctx.stroke();
  } else if (unitType === 'NAVAL') {
    // 물결 + 선체 (함대)
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 5, 0, Math.PI, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(size / 2, 9);
    ctx.lineTo(size / 2, size / 2 + 4);
    ctx.stroke();
  } else {
    // 사단 마크 (별/다이아몬드)
    ctx.beginPath();
    ctx.moveTo(size / 2, 9);
    ctx.lineTo(size / 2 + 5, size / 2);
    ctx.lineTo(size / 2, size - 9);
    ctx.lineTo(size / 2 - 5, size / 2);
    ctx.closePath();
    ctx.fill();
  }

  return ctx.getImageData(0, 0, size, size);
}

export class BattleLayer {
  private map: MapLibreMap;

  constructor(map: MapLibreMap) {
    this.map = map;
  }

  private registerIcons(): void {
    if (!this.map.hasImage(ARROWHEAD_ICON_ID)) {
      const arrow = createArrowheadIcon();
      if (arrow) {
        this.map.addImage(ARROWHEAD_ICON_ID, arrow, {
          pixelRatio: 2,
          sdf: true,
        });
      }
    }

    const unitTypes: UnitType[] = ['INFANTRY', 'CAVALRY', 'NAVAL', 'DIVISION'];
    for (const ut of unitTypes) {
      const iconId = `${UNIT_ICON_PREFIX}${ut}`;
      if (!this.map.hasImage(iconId)) {
        const img = createUnitIcon(ut);
        if (img) {
          this.map.addImage(iconId, img, { pixelRatio: 2 });
        }
      }
    }
  }

  public init(): void {
    this.registerIcons();

    for (const srcId of [
      TACTICAL_PATH_SOURCE_ID,
      ARROWHEAD_SOURCE_ID,
      UNIT_MARKER_SOURCE_ID,
      BATTLE_NODE_SOURCE_ID,
    ]) {
      if (!this.map.getSource(srcId)) {
        this.map.addSource(srcId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
    }

    // 1. 진격 / 우회 실선 화살표
    if (!this.map.getLayer(TACTICAL_PATH_SOLID_LAYER_ID)) {
      this.map.addLayer({
        id: TACTICAL_PATH_SOLID_LAYER_ID,
        type: 'line',
        source: TACTICAL_PATH_SOURCE_ID,
        filter: ['in', ['get', 'arrowStyle'], ['literal', ['ADVANCE', 'FLANK']]],
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'selected'], true],
            '#facc15',
            ['get', 'color'],
          ],
          'line-width': ['case', ['==', ['get', 'arrowStyle'], 'FLANK'], 3.2, 4.2],
          'line-opacity': 0.92,
        },
      });
    }

    // 2. 후퇴 점선 화살표
    if (!this.map.getLayer(TACTICAL_PATH_DASHED_LAYER_ID)) {
      this.map.addLayer({
        id: TACTICAL_PATH_DASHED_LAYER_ID,
        type: 'line',
        source: TACTICAL_PATH_SOURCE_ID,
        filter: ['==', ['get', 'arrowStyle'], 'RETREAT'],
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 3.2,
          'line-dasharray': [2.2, 2],
          'line-opacity': 0.88,
        },
      });
    }

    // 3. 해상 이동 (파란색/물결 점선)
    if (!this.map.getLayer(TACTICAL_PATH_NAVAL_LAYER_ID)) {
      this.map.addLayer({
        id: TACTICAL_PATH_NAVAL_LAYER_ID,
        type: 'line',
        source: TACTICAL_PATH_SOURCE_ID,
        filter: ['==', ['get', 'arrowStyle'], 'NAVAL'],
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#2563eb',
          'line-width': 3.5,
          'line-dasharray': [1.5, 1.5],
          'line-opacity': 0.92,
        },
      });
    }

    // 4. 동적 회전 화살촉 (SDF 아이콘 색상 매핑)
    if (!this.map.getLayer(ARROWHEAD_LAYER_ID)) {
      this.map.addLayer({
        id: ARROWHEAD_LAYER_ID,
        type: 'symbol',
        source: ARROWHEAD_SOURCE_ID,
        layout: {
          'icon-image': ARROWHEAD_ICON_ID,
          'icon-size': 1.0,
          'icon-rotate': ['get', 'bearing'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-color': ['get', 'color'],
        },
      });
    }

    // 5. 경로 동기화 유닛 아이콘 (보병/기병/함대/사단)
    if (!this.map.getLayer(UNIT_MARKER_LAYER_ID)) {
      this.map.addLayer({
        id: UNIT_MARKER_LAYER_ID,
        type: 'symbol',
        source: UNIT_MARKER_SOURCE_ID,
        layout: {
          'icon-image': ['concat', UNIT_ICON_PREFIX, ['get', 'unitType']],
          'icon-size': 1.05,
          'icon-allow-overlap': true,
        },
      });
    }

    // 6. 교전(Battle) 파동 이펙트 링
    if (!this.map.getLayer(BATTLE_PULSE_LAYER_ID)) {
      this.map.addLayer({
        id: BATTLE_PULSE_LAYER_ID,
        type: 'circle',
        source: BATTLE_NODE_SOURCE_ID,
        paint: {
          'circle-radius': ['get', 'pulseRadius'],
          'circle-color': 'rgba(239, 68, 68, 0.22)',
          'circle-stroke-width': 2,
          'circle-stroke-color': 'rgba(254, 240, 138, 0.75)',
          'circle-opacity': ['get', 'pulseOpacity'],
        },
      });
    }

    // 7. 교전 중심 마커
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
          'text-field': ['concat', '⚔ ', ['get', 'name']],
          'text-offset': [0, 1.5],
          'text-size': 12,
          'text-font': ['Open Sans Bold'],
        },
        paint: {
          'text-color': '#991b1b',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.6,
        },
      });
    }
  }

  public update(options: BattleRenderOptions): void {
    const entityMap = new Map(options.entities.map((e) => [e.id, e]));
    const pathFeatures: Feature<LineString>[] = [];
    const arrowheadFeatures: Feature<Point>[] = [];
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
        const { sliced, head, unitPos, bearing } = interpolatePathProgress(
          path.coordinates,
          progress
        );
        const color =
          path.arrowStyle === 'NAVAL'
            ? '#2563eb'
            : (entityMap.get(path.entityId)?.color ?? '#ef4444');

        pathFeatures.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: sliced },
          properties: {
            tacticalPathId: path.id,
            arrowStyle: path.arrowStyle,
            color,
            selected: options.selectedTacticalPathId === path.id,
          },
        });

        arrowheadFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: head },
          properties: {
            tacticalPathId: path.id,
            bearing,
            color,
          },
        });

        unitFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: unitPos },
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
          // 타임라인 진행에 따른 교전 파동 반경/투명도 계산
          const phase = ((options.currentTime - node.startTime) * 1.5) % 1;
          const pulseRadius = 10 + phase * 18;
          const pulseOpacity = Math.max(0.1, 1 - phase);

          battleFeatures.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: node.coordinate },
            properties: {
              battleId: node.id,
              name: node.name,
              pulseRadius,
              pulseOpacity,
            },
          });
        }
      }
    }

    (
      this.map.getSource(TACTICAL_PATH_SOURCE_ID) as GeoJSONSource | undefined
    )?.setData({ type: 'FeatureCollection', features: pathFeatures });
    (
      this.map.getSource(ARROWHEAD_SOURCE_ID) as GeoJSONSource | undefined
    )?.setData({ type: 'FeatureCollection', features: arrowheadFeatures });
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
