import type { Feature, LineString, Point, Polygon, Position } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import type { TerritoryGeometry } from '@/types';
import { snapCoordinateToLines } from './spatialOps';
import {
  type BezierAnchor,
  sampleCubicBezier,
} from './BezierPenController';

const VE_POLY_SOURCE_ID = 'terramotion-vertex-edit-poly';
const VE_HANDLE_LINES_SOURCE_ID = 'terramotion-vertex-edit-handle-lines';
const VE_HANDLE_KNOBS_SOURCE_ID = 'terramotion-vertex-edit-handle-knobs';
const VE_MIDPOINTS_SOURCE_ID = 'terramotion-vertex-edit-midpoints';
const VE_VERTICES_SOURCE_ID = 'terramotion-vertex-edit-vertices';

const VE_FILL_LAYER_ID = 'terramotion-vertex-edit-fill';
const VE_LINE_LAYER_ID = 'terramotion-vertex-edit-line';
const VE_HANDLE_LINES_LAYER_ID = 'terramotion-vertex-edit-handle-lines-layer';
const VE_HANDLE_KNOBS_LAYER_ID = 'terramotion-vertex-edit-handle-knobs-layer';
const VE_MIDPOINT_LAYER_ID = 'terramotion-vertex-edit-midpoint-dots';
const VE_VERTEX_LAYER_ID = 'terramotion-vertex-edit-vertex-dots';

interface VertexRef {
  polyIdx: number;
  ringIdx: number;
  vertIdx: number;
}

interface HandleKnobRef extends VertexRef {
  side: 'in' | 'out';
}

interface MidpointRef {
  polyIdx: number;
  ringIdx: number;
  insertAfterIdx: number;
  coord: [number, number];
}

/**
 * 기존 폴리곤 링을 초기 형태 왜곡 없이 베지어 앵커 목록으로 변환
 * 각 정점의 양쪽 변 25% 위치에 handleIn / handleOut을 자동 배치해 즉시 곡선 조절 가능
 */
function ringToBezierAnchors(ring: Position[]): BezierAnchor[] {
  const count = Math.max(0, ring.length - 1);
  const anchors: BezierAnchor[] = [];
  for (let i = 0; i < count; i += 1) {
    const prev = ring[(i - 1 + count) % count];
    const curr = ring[i];
    const next = ring[(i + 1) % count];
    anchors.push({
      point: [curr[0], curr[1]],
      handleIn: [
        curr[0] + (prev[0] - curr[0]) * 0.25,
        curr[1] + (prev[1] - curr[1]) * 0.25,
      ],
      handleOut: [
        curr[0] + (next[0] - curr[0]) * 0.25,
        curr[1] + (next[1] - curr[1]) * 0.25,
      ],
    });
  }
  return anchors;
}

function bezierAnchorsToRing(
  anchors: BezierAnchor[],
  stepsPerCurve = 14
): Position[] {
  if (anchors.length < 3) return [];
  const ring: Position[] = [];
  for (let i = 0; i < anchors.length; i += 1) {
    const curr = anchors[i];
    const next = anchors[(i + 1) % anchors.length];
    const seg = sampleCubicBezier(
      curr.point,
      curr.handleOut,
      next.handleIn,
      next.point,
      stepsPerCurve
    );
    for (let j = 0; j < seg.length; j += 1) {
      if (ring.length > 0 && j === 0) continue;
      ring.push(seg[j]);
    }
  }
  if (ring.length > 0) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      ring.push([...first]);
    }
  }
  return ring;
}

/**
 * 자유로운 경계 정점 + 어도비 베지어 핸들 편집 컨트롤러 (Polygon & MultiPolygon 모두 지원)
 * - 흰색 정점 핸들 드래그: 정점 및 연결 핸들 함께 이동 (스냅 ON 시 인접 국경 자동 정렬)
 * - 하늘색 원형 베지어 핸들 드래그: 경계선을 부드러운 곡선으로 자유롭게 구부리기 (Alt+드래그 시 한쪽만 독립 꺾기)
 * - 중간점(+) 드래그: 새 정점 즉시 추가
 * - 정점 우클릭 / Alt+클릭: 해당 정점 삭제
 */
export class VertexEditController {
  private map: MapLibreMap;
  private active = false;
  private sourceType: 'Polygon' | 'MultiPolygon' = 'Polygon';
  /** polyIdx -> ringIdx -> BezierAnchor[] */
  private anchorPolys: BezierAnchor[][][] = [];
  private snappingEnabled = true;
  private getReferenceLines?: () => Feature<LineString>[];

  private draggingVertex: VertexRef | null = null;
  private draggingKnob: HandleKnobRef | null = null;
  private selectedVertex: VertexRef | null = null;
  private hoveredVertex: VertexRef | null = null;
  private hoveredKnob: HandleKnobRef | null = null;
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
      VE_HANDLE_LINES_SOURCE_ID,
      VE_HANDLE_KNOBS_SOURCE_ID,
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

    // 베지어 핸들 연결선
    if (!this.map.getLayer(VE_HANDLE_LINES_LAYER_ID)) {
      this.map.addLayer({
        id: VE_HANDLE_LINES_LAYER_ID,
        type: 'line',
        source: VE_HANDLE_LINES_SOURCE_ID,
        paint: {
          'line-color': '#38bdf8',
          'line-width': 1.6,
          'line-opacity': 0.92,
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
          'circle-radius': ['case', ['==', ['get', 'hovered'], true], 7, 4.5],
          'circle-color': [
            'case',
            ['==', ['get', 'hovered'], true],
            '#10b981',
            '#34d399',
          ],
          'circle-stroke-width': 1.6,
          'circle-stroke-color': '#0f172a',
        },
      });
    }

    // 베지어 곡률 조절 핸들 노브 (하늘색 테두리 원)
    if (!this.map.getLayer(VE_HANDLE_KNOBS_LAYER_ID)) {
      this.map.addLayer({
        id: VE_HANDLE_KNOBS_LAYER_ID,
        type: 'circle',
        source: VE_HANDLE_KNOBS_SOURCE_ID,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'active'], true], 7, 4.8],
          'circle-color': [
            'case',
            ['==', ['get', 'active'], true],
            '#38bdf8',
            '#0f172a',
          ],
          'circle-stroke-width': 2.2,
          'circle-stroke-color': '#38bdf8',
        },
      });
    }

    // 실제 경계 정점 핸들 — 선명한 흰색 원(호버/드래그 시 노란색 확대)
    if (!this.map.getLayer(VE_VERTEX_LAYER_ID)) {
      this.map.addLayer({
        id: VE_VERTEX_LAYER_ID,
        type: 'circle',
        source: VE_VERTICES_SOURCE_ID,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'active'], true], 9.5, 7],
          'circle-color': [
            'case',
            ['==', ['get', 'active'], true],
            '#facc15',
            '#ffffff',
          ],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#0f172a',
        },
      });
    }
  }

  public bringToFront(): void {
    for (const layerId of [
      VE_FILL_LAYER_ID,
      VE_LINE_LAYER_ID,
      VE_HANDLE_LINES_LAYER_ID,
      VE_MIDPOINT_LAYER_ID,
      VE_HANDLE_KNOBS_LAYER_ID,
      VE_VERTEX_LAYER_ID,
    ]) {
      if (this.map.getLayer(layerId)) {
        this.map.moveLayer(layerId);
      }
    }
  }

  public reattachAfterStyleLoad(): void {
    this.initLayers();
    if (this.active && this.anchorPolys.length > 0) {
      this.bringToFront();
      this.render();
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
    this.bringToFront();

    this.sourceType = geometry.type;
    if (geometry.type === 'Polygon') {
      this.anchorPolys = [geometry.coordinates.map(ringToBezierAnchors)];
    } else {
      this.anchorPolys = geometry.coordinates.map((poly) =>
        poly.map(ringToBezierAnchors)
      );
    }

    this.draggingVertex = null;
    this.draggingKnob = null;
    this.selectedVertex =
      this.anchorPolys[0]?.[0]?.length > 0
        ? { polyIdx: 0, ringIdx: 0, vertIdx: 0 }
        : null;
    this.hoveredVertex = null;
    this.hoveredKnob = null;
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

  private buildCurrentGeometry(): TerritoryGeometry | null {
    if (this.anchorPolys.length === 0) return null;
    if (this.sourceType === 'Polygon') {
      const rings = this.anchorPolys[0]
        .map((anchors) => bezierAnchorsToRing(anchors))
        .filter((r) => r.length >= 4);
      if (rings.length === 0) return null;
      return { type: 'Polygon', coordinates: rings };
    }
    const polys = this.anchorPolys
      .map((poly) =>
        poly
          .map((anchors) => bezierAnchorsToRing(anchors))
          .filter((r) => r.length >= 4)
      )
      .filter((p) => p.length > 0);
    if (polys.length === 0) return null;
    return { type: 'MultiPolygon', coordinates: polys };
  }

  public finish(): TerritoryGeometry | null {
    const result = this.buildCurrentGeometry();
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
    this.anchorPolys = [];
    this.draggingVertex = null;
    this.draggingKnob = null;
    this.selectedVertex = null;
    this.hoveredVertex = null;
    this.hoveredKnob = null;
    this.hoveredMidpoint = null;
    this.render();
  }

  private shouldShowHandlesForVertex(
    polyIdx: number,
    ringIdx: number,
    vertIdx: number,
    ringLength: number
  ): boolean {
    // 정점이 28개 이하인 일반 영토는 모든 정점의 베지어 핸들을 자동 표시
    if (ringLength <= 28) return true;
    // 해안선 클리핑 등으로 정점이 매우 많은 경우 선택/호버/드래그 중인 정점의 핸들 표시
    const matches = (ref: VertexRef | null) =>
      ref !== null &&
      ref.polyIdx === polyIdx &&
      ref.ringIdx === ringIdx &&
      ref.vertIdx === vertIdx;
    return (
      matches(this.selectedVertex) ||
      matches(this.hoveredVertex) ||
      matches(this.draggingVertex) ||
      matches(this.draggingKnob)
    );
  }

  private hitTestHandleKnob(ptPx: { x: number; y: number }): HandleKnobRef | null {
    let best: HandleKnobRef | null = null;
    let bestDist = 13;

    this.anchorPolys.forEach((poly, polyIdx) => {
      poly.forEach((ring, ringIdx) => {
        ring.forEach((anchor, vertIdx) => {
          if (
            !this.shouldShowHandlesForVertex(
              polyIdx,
              ringIdx,
              vertIdx,
              ring.length
            )
          ) {
            return;
          }
          for (const side of ['out', 'in'] as const) {
            const coord = side === 'out' ? anchor.handleOut : anchor.handleIn;
            if (!coord) continue;
            const proj = this.map.project(coord);
            const d = Math.hypot(proj.x - ptPx.x, proj.y - ptPx.y);
            if (d < bestDist) {
              bestDist = d;
              best = { polyIdx, ringIdx, vertIdx, side };
            }
          }
        });
      });
    });

    return best;
  }

  private hitTestVertex(ptPx: { x: number; y: number }): VertexRef | null {
    let best: VertexRef | null = null;
    let bestDist = 14;

    this.anchorPolys.forEach((poly, polyIdx) => {
      poly.forEach((ring, ringIdx) => {
        ring.forEach((anchor, vertIdx) => {
          const proj = this.map.project(anchor.point);
          const d = Math.hypot(proj.x - ptPx.x, proj.y - ptPx.y);
          if (d < bestDist) {
            bestDist = d;
            best = { polyIdx, ringIdx, vertIdx };
          }
        });
      });
    });

    return best;
  }

  private hitTestMidpoint(ptPx: { x: number; y: number }): MidpointRef | null {
    let best: MidpointRef | null = null;
    let bestDist = 11;

    this.anchorPolys.forEach((poly, polyIdx) => {
      poly.forEach((ring, ringIdx) => {
        const n = ring.length;
        for (let i = 0; i < n; i += 1) {
          const curr = ring[i];
          const next = ring[(i + 1) % n];
          const seg = sampleCubicBezier(
            curr.point,
            curr.handleOut,
            next.handleIn,
            next.point,
            8
          );
          const mid = seg[Math.floor(seg.length / 2)];
          const proj = this.map.project(mid);
          const d = Math.hypot(proj.x - ptPx.x, proj.y - ptPx.y);
          if (d < bestDist) {
            bestDist = d;
            best = { polyIdx, ringIdx, insertAfterIdx: i, coord: mid };
          }
        }
      });
    });

    return best;
  }

  private deleteVertex(ref: VertexRef): boolean {
    const ring = this.anchorPolys[ref.polyIdx]?.[ref.ringIdx];
    if (!ring || ring.length <= 3) return false;
    ring.splice(ref.vertIdx, 1);
    this.hoveredVertex = null;
    this.selectedVertex = null;
    this.render();
    return true;
  }

  private handleMouseDown = (e: MapMouseEvent): void => {
    if (!this.active || e.originalEvent.button !== 0) return;

    // 1. 베지어 핸들 노브(handleIn / handleOut) 히트 우선
    const kHit = this.hitTestHandleKnob(e.point);
    if (kHit) {
      e.preventDefault();
      this.draggingKnob = kHit;
      this.selectedVertex = {
        polyIdx: kHit.polyIdx,
        ringIdx: kHit.ringIdx,
        vertIdx: kHit.vertIdx,
      };
      this.map.dragPan.disable();
      this.map.getCanvas().style.cursor = 'grabbing';
      this.render();
      return;
    }

    // 2. 정점 핸들 히트
    const vHit = this.hitTestVertex(e.point);
    if (vHit) {
      e.preventDefault();
      if (e.originalEvent.altKey) {
        this.deleteVertex(vHit);
        return;
      }
      this.draggingVertex = vHit;
      this.selectedVertex = vHit;
      this.map.dragPan.disable();
      this.map.getCanvas().style.cursor = 'grabbing';
      this.render();
      return;
    }

    // 3. 중간점(+) 클릭/드래그: 새 정점 + 자동 베지어 핸들 삽입 후 즉시 드래그
    const mHit = this.hitTestMidpoint(e.point);
    if (mHit) {
      e.preventDefault();
      const ring = this.anchorPolys[mHit.polyIdx]?.[mHit.ringIdx];
      if (!ring) return;
      const prev = ring[mHit.insertAfterIdx];
      const next = ring[(mHit.insertAfterIdx + 1) % ring.length];
      const [mx, my] = mHit.coord;
      const newAnchor: BezierAnchor = {
        point: [mx, my],
        handleIn: [
          mx + (prev.point[0] - mx) * 0.25,
          my + (prev.point[1] - my) * 0.25,
        ],
        handleOut: [
          mx + (next.point[0] - mx) * 0.25,
          my + (next.point[1] - my) * 0.25,
        ],
      };
      const insertIdx = mHit.insertAfterIdx + 1;
      ring.splice(insertIdx, 0, newAnchor);
      const newRef: VertexRef = {
        polyIdx: mHit.polyIdx,
        ringIdx: mHit.ringIdx,
        vertIdx: insertIdx,
      };
      this.draggingVertex = newRef;
      this.selectedVertex = newRef;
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

    const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat];

    // 베지어 핸들 노브 드래그 중 (곡률 조절)
    if (this.draggingKnob) {
      const anchor =
        this.anchorPolys[this.draggingKnob.polyIdx]?.[
          this.draggingKnob.ringIdx
        ]?.[this.draggingKnob.vertIdx];
      if (!anchor) return;

      const [ax, ay] = anchor.point;
      const [cx, cy] = coord;
      const mirrored: [number, number] = [2 * ax - cx, 2 * ay - cy];

      if (this.draggingKnob.side === 'out') {
        anchor.handleOut = [cx, cy];
        if (!e.originalEvent.altKey) {
          anchor.handleIn = mirrored;
        }
      } else {
        anchor.handleIn = [cx, cy];
        if (!e.originalEvent.altKey) {
          anchor.handleOut = mirrored;
        }
      }
      this.render();
      return;
    }

    // 정점 드래그 중 (정점 + 연결된 양쪽 핸들 함께 평행 이동)
    if (this.draggingVertex) {
      const anchor =
        this.anchorPolys[this.draggingVertex.polyIdx]?.[
          this.draggingVertex.ringIdx
        ]?.[this.draggingVertex.vertIdx];
      if (!anchor) return;

      let nextCoord: [number, number] = coord;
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

      const dx = nextCoord[0] - anchor.point[0];
      const dy = nextCoord[1] - anchor.point[1];
      anchor.point = nextCoord;
      if (anchor.handleIn) {
        anchor.handleIn = [anchor.handleIn[0] + dx, anchor.handleIn[1] + dy];
      }
      if (anchor.handleOut) {
        anchor.handleOut = [anchor.handleOut[0] + dx, anchor.handleOut[1] + dy];
      }
      this.render();
      return;
    }

    const kHit = this.hitTestHandleKnob(e.point);
    const vHit = kHit ? null : this.hitTestVertex(e.point);
    const mHit = kHit || vHit ? null : this.hitTestMidpoint(e.point);

    const changed =
      JSON.stringify(kHit) !== JSON.stringify(this.hoveredKnob) ||
      JSON.stringify(vHit) !== JSON.stringify(this.hoveredVertex) ||
      JSON.stringify(mHit) !== JSON.stringify(this.hoveredMidpoint);

    this.hoveredKnob = kHit;
    this.hoveredVertex = vHit;
    this.hoveredMidpoint = mHit;

    if (kHit) {
      this.map.getCanvas().style.cursor = 'grab';
    } else if (vHit) {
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
    if (!this.draggingVertex && !this.draggingKnob) return;
    this.draggingVertex = null;
    this.draggingKnob = null;
    this.map.dragPan.enable();
    this.map.getCanvas().style.cursor = '';
    this.render();
  };

  private render(): void {
    const polySrc = this.map.getSource(VE_POLY_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const handleLinesSrc = this.map.getSource(VE_HANDLE_LINES_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const handleKnobsSrc = this.map.getSource(VE_HANDLE_KNOBS_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const midSrc = this.map.getSource(VE_MIDPOINTS_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const vertSrc = this.map.getSource(VE_VERTICES_SOURCE_ID) as
      | GeoJSONSource
      | undefined;

    if (
      !polySrc ||
      !handleLinesSrc ||
      !handleKnobsSrc ||
      !midSrc ||
      !vertSrc
    ) {
      return;
    }

    if (!this.active || this.anchorPolys.length === 0) {
      polySrc.setData({ type: 'FeatureCollection', features: [] });
      handleLinesSrc.setData({ type: 'FeatureCollection', features: [] });
      handleKnobsSrc.setData({ type: 'FeatureCollection', features: [] });
      midSrc.setData({ type: 'FeatureCollection', features: [] });
      vertSrc.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const currentGeom = this.buildCurrentGeometry();
    const polyFeatures: Feature<Polygon | TerritoryGeometry>[] = currentGeom
      ? [{ type: 'Feature', geometry: currentGeom, properties: {} }]
      : [];

    const handleLines: Feature<LineString>[] = [];
    const handleKnobs: Feature<Point>[] = [];
    const vertexFeatures: Feature<Point>[] = [];
    const midpointFeatures: Feature<Point>[] = [];

    this.anchorPolys.forEach((poly, polyIdx) => {
      poly.forEach((ring, ringIdx) => {
        const n = ring.length;
        for (let i = 0; i < n; i += 1) {
          const anchor = ring[i];
          const isActiveVert =
            (this.draggingVertex?.polyIdx === polyIdx &&
              this.draggingVertex?.ringIdx === ringIdx &&
              this.draggingVertex?.vertIdx === i) ||
            (this.hoveredVertex?.polyIdx === polyIdx &&
              this.hoveredVertex?.ringIdx === ringIdx &&
              this.hoveredVertex?.vertIdx === i) ||
            (this.selectedVertex?.polyIdx === polyIdx &&
              this.selectedVertex?.ringIdx === ringIdx &&
              this.selectedVertex?.vertIdx === i);

          vertexFeatures.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: anchor.point },
            properties: { active: isActiveVert },
          });

          if (this.shouldShowHandlesForVertex(polyIdx, ringIdx, i, n)) {
            for (const side of ['in', 'out'] as const) {
              const knob = side === 'out' ? anchor.handleOut : anchor.handleIn;
              if (!knob) continue;
              const isActiveKnob =
                (this.draggingKnob?.polyIdx === polyIdx &&
                  this.draggingKnob?.ringIdx === ringIdx &&
                  this.draggingKnob?.vertIdx === i &&
                  this.draggingKnob?.side === side) ||
                (this.hoveredKnob?.polyIdx === polyIdx &&
                  this.hoveredKnob?.ringIdx === ringIdx &&
                  this.hoveredKnob?.vertIdx === i &&
                  this.hoveredKnob?.side === side);

              handleLines.push({
                type: 'Feature',
                geometry: {
                  type: 'LineString',
                  coordinates: [anchor.point, knob],
                },
                properties: {},
              });
              handleKnobs.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: knob },
                properties: { active: isActiveKnob },
              });
            }
          }

          const next = ring[(i + 1) % n];
          const seg = sampleCubicBezier(
            anchor.point,
            anchor.handleOut,
            next.handleIn,
            next.point,
            8
          );
          const mid = seg[Math.floor(seg.length / 2)];
          const isMidHovered =
            this.hoveredMidpoint?.polyIdx === polyIdx &&
            this.hoveredMidpoint?.ringIdx === ringIdx &&
            this.hoveredMidpoint?.insertAfterIdx === i;

          midpointFeatures.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: mid },
            properties: { hovered: isMidHovered },
          });
        }
      });
    });

    polySrc.setData({ type: 'FeatureCollection', features: polyFeatures });
    handleLinesSrc.setData({ type: 'FeatureCollection', features: handleLines });
    handleKnobsSrc.setData({ type: 'FeatureCollection', features: handleKnobs });
    midSrc.setData({ type: 'FeatureCollection', features: midpointFeatures });
    vertSrc.setData({ type: 'FeatureCollection', features: vertexFeatures });
  }

  public destroy(): void {
    this.stop();
  }
}
