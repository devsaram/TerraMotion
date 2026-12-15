import type { Feature, LineString, Point, Polygon, Position } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import type { TerritoryGeometry } from '@/types';
import { snapCoordinateToLines } from './spatialOps';

const VE_POLY_SOURCE_ID = 'terramotion-vertex-edit-poly';
const VE_MIDPOINTS_SOURCE_ID = 'terramotion-vertex-edit-midpoints';
const VE_VERTICES_SOURCE_ID = 'terramotion-vertex-edit-vertices';

const VE_FILL_LAYER_ID = 'terramotion-vertex-edit-fill';
const VE_LINE_LAYER_ID = 'terramotion-vertex-edit-line';
const VE_MIDPOINT_LAYER_ID = 'terramotion-vertex-edit-midpoint-dots';
const VE_VERTEX_LAYER_ID = 'terramotion-vertex-edit-vertex-dots';

interface VertexRef {
  polyIdx: number;
  ringIdx: number;
  vertIdx: number;
}

interface MidpointRef {
  polyIdx: number;
  ringIdx: number;
  insertAfterIdx: number;
  coord: [number, number];
}

/**
 * 자유로운 경계 정점 편집 컨트롤러 (Polygon & MultiPolygon 모두 지원)
 * - 흰색 정점 핸들 드래그: 정점 자유 이동 (스냅 ON 시 인접 국경선 자동 정렬)
 * - 파란색 중간점 핸들 클릭/드래그: 새 정점 즉시 추가 및 이동
 * - 정점 우클릭 또는 Alt+클릭: 해당 정점 삭제
 */
export class VertexEditController {
  private map: MapLibreMap;
  private active = false;
  private geometry: TerritoryGeometry | null = null;
  private snappingEnabled = true;
  private getReferenceLines?: () => Feature<LineString>[];

  private draggingVertex: VertexRef | null = null;
  private hoveredVertex: VertexRef | null = null;
  private hoveredMidpoint: MidpointRef | null = null;

  constructor(
    map: MapLibreMap,
    getReferenceLines?: () => Feature<LineString>[]
  ) {
    this.map = map;
    this.getReferenceLines = getReferenceLines;
  }

  public initLayers(): void {
    for (const srcId of [
      VE_POLY_SOURCE_ID,
      VE_MIDPOINTS_SOURCE_ID,
      VE_VERTICES_SOURCE_ID,
    ]) {
      if (!this.map.getSource(srcId)) {
        this.map.addSource(srcId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
    }

    if (!this.map.getLayer(VE_FILL_LAYER_ID)) {
      this.map.addLayer({
        id: VE_FILL_LAYER_ID,
        type: 'fill',
        source: VE_POLY_SOURCE_ID,
        paint: {
          'fill-color': '#facc15',
          'fill-opacity': 0.22,
        },
      });
    }

    if (!this.map.getLayer(VE_LINE_LAYER_ID)) {
      this.map.addLayer({
        id: VE_LINE_LAYER_ID,
        type: 'line',
        source: VE_POLY_SOURCE_ID,
        paint: {
          'line-color': '#facc15',
          'line-width': 2.6,
        },
      });
    }

    // 변의 중간점(+) 핸들 — 클릭/드래그로 새 정점 추가
    if (!this.map.getLayer(VE_MIDPOINT_LAYER_ID)) {
      this.map.addLayer({
        id: VE_MIDPOINT_LAYER_ID,
        type: 'circle',
        source: VE_MIDPOINTS_SOURCE_ID,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'hovered'], true], 6.5, 4.2],
          'circle-color': [
            'case',
            ['==', ['get', 'hovered'], true],
            '#38bdf8',
            'rgba(56, 189, 248, 0.72)',
          ],
          'circle-stroke-width': 1.6,
          'circle-stroke-color': '#0f172a',
        },
      });
    }

    // 실제 경계 정점 핸들 — 흰색 원(호버/드래그 시 노란색 확대)
    if (!this.map.getLayer(VE_VERTEX_LAYER_ID)) {
      this.map.addLayer({
        id: VE_VERTEX_LAYER_ID,
        type: 'circle',
        source: VE_VERTICES_SOURCE_ID,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'active'], true], 8, 5.8],
          'circle-color': [
            'case',
            ['==', ['get', 'active'], true],
            '#facc15',
            '#ffffff',
          ],
          'circle-stroke-width': 2.2,
          'circle-stroke-color': '#0f172a',
        },
      });
    }
  }

  public setSnappingEnabled(enabled: boolean): void {
    this.snappingEnabled = enabled;
  }

  public isActive(): boolean {
    return this.active;
  }

  public start(geometry: TerritoryGeometry): void {
    this.initLayers();
    this.geometry = structuredClone(geometry);
    this.draggingVertex = null;
    this.hoveredVertex = null;
    this.hoveredMidpoint = null;

    if (!this.active) {
      this.active = true;
      this.map.on('mousedown', this.handleMouseDown);
      this.map.on('mousemove', this.handleMouseMove);
      this.map.on('contextmenu', this.handleContextMenu);
      window.addEventListener('mouseup', this.handleWindowMouseUp);
    }
    this.render();
  }

  public finish(): TerritoryGeometry | null {
    const result = this.geometry ? structuredClone(this.geometry) : null;
    this.stop();
    return result;
  }

  public cancel(): void {
    this.stop();
  }

  private stop(): void {
    if (this.active) {
      this.active = false;
      this.map.off('mousedown', this.handleMouseDown);
      this.map.off('mousemove', this.handleMouseMove);
      this.map.off('contextmenu', this.handleContextMenu);
      window.removeEventListener('mouseup', this.handleWindowMouseUp);
      this.map.dragPan.enable();
      this.map.getCanvas().style.cursor = '';
    }
    this.geometry = null;
    this.draggingVertex = null;
    this.hoveredVertex = null;
    this.hoveredMidpoint = null;
    this.render();
  }

  private getRingsList(): { polyIdx: number; ringIdx: number; ring: Position[] }[] {
    if (!this.geometry) return [];
    const list: { polyIdx: number; ringIdx: number; ring: Position[] }[] = [];
    if (this.geometry.type === 'Polygon') {
      this.geometry.coordinates.forEach((ring, ringIdx) => {
        list.push({ polyIdx: 0, ringIdx, ring });
      });
    } else {
      this.geometry.coordinates.forEach((poly, polyIdx) => {
        poly.forEach((ring, ringIdx) => {
          list.push({ polyIdx, ringIdx, ring });
        });
      });
    }
    return list;
  }

  private getRing(polyIdx: number, ringIdx: number): Position[] | null {
    if (!this.geometry) return null;
    if (this.geometry.type === 'Polygon') {
      return this.geometry.coordinates[ringIdx] ?? null;
    }
    return this.geometry.coordinates[polyIdx]?.[ringIdx] ?? null;
  }

  private hitTestVertex(ptPx: { x: number; y: number }): VertexRef | null {
    let best: VertexRef | null = null;
    let bestDist = 13;

    for (const { polyIdx, ringIdx, ring } of this.getRingsList()) {
      const count = Math.max(0, ring.length - 1);
      for (let i = 0; i < count; i += 1) {
        const proj = this.map.project([ring[i][0], ring[i][1]]);
        const d = Math.hypot(proj.x - ptPx.x, proj.y - ptPx.y);
        if (d < bestDist) {
          bestDist = d;
          best = { polyIdx, ringIdx, vertIdx: i };
        }
      }
    }
    return best;
  }

  private hitTestMidpoint(ptPx: { x: number; y: number }): MidpointRef | null {
    let best: MidpointRef | null = null;
    let bestDist = 11;

    for (const { polyIdx, ringIdx, ring } of this.getRingsList()) {
      const count = Math.max(0, ring.length - 1);
      for (let i = 0; i < count; i += 1) {
        const p1 = ring[i];
        const p2 = ring[i + 1];
        if (!p2) continue;
        const mid: [number, number] = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
        const proj = this.map.project(mid);
        const d = Math.hypot(proj.x - ptPx.x, proj.y - ptPx.y);
        if (d < bestDist) {
          bestDist = d;
          best = { polyIdx, ringIdx, insertAfterIdx: i, coord: mid };
        }
      }
    }
    return best;
  }

  private deleteVertex(ref: VertexRef): boolean {
    const ring = this.getRing(ref.polyIdx, ref.ringIdx);
    // 최소 삼각형(닫힌 링 기준 4점) 유지
    if (!ring || ring.length <= 4) return false;

    ring.splice(ref.vertIdx, 1);
    // 첫 번째 정점을 지웠으면 닫힘 끝점도 새 첫 점으로 동기화
    if (ref.vertIdx === 0) {
      ring[ring.length - 1] = [...ring[0]];
    }
    this.hoveredVertex = null;
    this.render();
    return true;
  }

  private handleMouseDown = (e: MapMouseEvent): void => {
    if (!this.active || e.originalEvent.button !== 0) return;

    const vHit = this.hitTestVertex(e.point);
    if (vHit) {
      e.preventDefault();
      // Alt + 클릭: 정점 즉시 삭제
      if (e.originalEvent.altKey) {
        this.deleteVertex(vHit);
        return;
      }
      this.draggingVertex = vHit;
      this.map.dragPan.disable();
      this.map.getCanvas().style.cursor = 'grabbing';
      this.render();
      return;
    }

    // 중간점 클릭/드래그: 새 정점 삽입 후 바로 드래그 시작
    const mHit = this.hitTestMidpoint(e.point);
    if (mHit) {
      e.preventDefault();
      const ring = this.getRing(mHit.polyIdx, mHit.ringIdx);
      if (!ring) return;
      const insertIdx = mHit.insertAfterIdx + 1;
      ring.splice(insertIdx, 0, [...mHit.coord]);
      this.draggingVertex = {
        polyIdx: mHit.polyIdx,
        ringIdx: mHit.ringIdx,
        vertIdx: insertIdx,
      };
      this.hoveredMidpoint = null;
      this.map.dragPan.disable();
      this.map.getCanvas().style.cursor = 'grabbing';
      this.render();
    }
  };

  private handleContextMenu = (e: MapMouseEvent): void => {
    if (!this.active) return;
    const vHit = this.hitTestVertex(e.point);
    if (vHit) {
      e.preventDefault();
      this.deleteVertex(vHit);
    }
  };

  private handleMouseMove = (e: MapMouseEvent): void => {
    if (!this.active) return;

    if (this.draggingVertex) {
      const ring = this.getRing(
        this.draggingVertex.polyIdx,
        this.draggingVertex.ringIdx
      );
      if (!ring) return;

      let nextCoord: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      if (this.snappingEnabled && this.getReferenceLines) {
        const snapped = snapCoordinateToLines(
          nextCoord,
          this.getReferenceLines(),
          18
        );
        if (snapped.snapped) {
          nextCoord = snapped.coord;
        }
      }

      ring[this.draggingVertex.vertIdx] = nextCoord;
      if (this.draggingVertex.vertIdx === 0) {
        ring[ring.length - 1] = [...nextCoord];
      }
      this.render();
      return;
    }

    const vHit = this.hitTestVertex(e.point);
    const mHit = vHit ? null : this.hitTestMidpoint(e.point);
    const changed =
      JSON.stringify(vHit) !== JSON.stringify(this.hoveredVertex) ||
      JSON.stringify(mHit) !== JSON.stringify(this.hoveredMidpoint);

    this.hoveredVertex = vHit;
    this.hoveredMidpoint = mHit;

    if (vHit) {
      this.map.getCanvas().style.cursor = e.originalEvent.altKey
        ? 'not-allowed'
        : 'grab';
    } else if (mHit) {
      this.map.getCanvas().style.cursor = 'copy';
    } else {
      this.map.getCanvas().style.cursor = '';
    }

    if (changed) {
      this.render();
    }
  };

  private handleWindowMouseUp = (): void => {
    if (!this.draggingVertex) return;
    this.draggingVertex = null;
    this.map.dragPan.enable();
    this.map.getCanvas().style.cursor = '';
    this.render();
  };

  private render(): void {
    const polySrc = this.map.getSource(VE_POLY_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const midSrc = this.map.getSource(VE_MIDPOINTS_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const vertSrc = this.map.getSource(VE_VERTICES_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    if (!polySrc || !midSrc || !vertSrc) return;

    if (!this.active || !this.geometry) {
      polySrc.setData({ type: 'FeatureCollection', features: [] });
      midSrc.setData({ type: 'FeatureCollection', features: [] });
      vertSrc.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const polyFeatures: Feature<Polygon | TerritoryGeometry>[] = [
      {
        type: 'Feature',
        geometry: this.geometry,
        properties: {},
      },
    ];

    const vertexFeatures: Feature<Point>[] = [];
    const midpointFeatures: Feature<Point>[] = [];

    for (const { polyIdx, ringIdx, ring } of this.getRingsList()) {
      const count = Math.max(0, ring.length - 1);
      for (let i = 0; i < count; i += 1) {
        const isDragging =
          this.draggingVertex?.polyIdx === polyIdx &&
          this.draggingVertex?.ringIdx === ringIdx &&
          this.draggingVertex?.vertIdx === i;
        const isHovered =
          this.hoveredVertex?.polyIdx === polyIdx &&
          this.hoveredVertex?.ringIdx === ringIdx &&
          this.hoveredVertex?.vertIdx === i;

        vertexFeatures.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: ring[i] },
          properties: { active: isDragging || isHovered },
        });

        const nextPt = ring[i + 1];
        if (nextPt) {
          const isMidHovered =
            this.hoveredMidpoint?.polyIdx === polyIdx &&
            this.hoveredMidpoint?.ringIdx === ringIdx &&
            this.hoveredMidpoint?.insertAfterIdx === i;

          midpointFeatures.push({
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: [
                (ring[i][0] + nextPt[0]) / 2,
                (ring[i][1] + nextPt[1]) / 2,
              ],
            },
            properties: { hovered: isMidHovered },
          });
        }
      }
    }

    polySrc.setData({ type: 'FeatureCollection', features: polyFeatures });
    midSrc.setData({ type: 'FeatureCollection', features: midpointFeatures });
    vertSrc.setData({ type: 'FeatureCollection', features: vertexFeatures });
  }

  public destroy(): void {
    this.stop();
  }
}
