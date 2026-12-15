import type { Feature, LineString, Point, Polygon } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import type { PenSubMode } from '@/store/useEditorStore';

export interface BezierAnchor {
  point: [number, number];
  handleIn: [number, number] | null;
  handleOut: [number, number] | null;
}

const PEN_PATH_SOURCE_ID = 'terramotion-bezier-path';
const PEN_PREVIEW_SOURCE_ID = 'terramotion-bezier-preview';
const PEN_HANDLES_SOURCE_ID = 'terramotion-bezier-handles';
const PEN_ANCHORS_SOURCE_ID = 'terramotion-bezier-anchors';
const PEN_KNOBS_SOURCE_ID = 'terramotion-bezier-knobs';

const PEN_FILL_LAYER_ID = 'terramotion-bezier-fill';
const PEN_PATH_LAYER_ID = 'terramotion-bezier-path-line';
const PEN_PREVIEW_LAYER_ID = 'terramotion-bezier-preview-line';
const PEN_HANDLE_LINES_LAYER_ID = 'terramotion-bezier-handle-lines';
const PEN_ANCHOR_POINTS_LAYER_ID = 'terramotion-bezier-anchor-points';
const PEN_KNOB_POINTS_LAYER_ID = 'terramotion-bezier-knob-points';

/**
 * 3차 베지어 곡선 샘플링 (핸들이 둘 다 없으면 순수 직선 리니어 세그먼트 2점만 반환)
 */
export function sampleCubicBezier(
  p0: [number, number],
  c1: [number, number] | null,
  c2: [number, number] | null,
  p3: [number, number],
  steps = 18
): [number, number][] {
  if (!c1 && !c2) {
    return [p0, p3];
  }
  const cp1 = c1 ?? p0;
  const cp2 = c2 ?? p3;
  const pts: [number, number][] = [];

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    const u2 = u * u;
    const u3 = u2 * u;
    const t2 = t * t;
    const t3 = t2 * t;

    const x =
      u3 * p0[0] + 3 * u2 * t * cp1[0] + 3 * u * t2 * cp2[0] + t3 * p3[0];
    const y =
      u3 * p0[1] + 3 * u2 * t * cp1[1] + 3 * u * t2 * cp2[1] + t3 * p3[1];
    pts.push([x, y]);
  }
  return pts;
}

/**
 * 베지어 앵커 목록을 닫힌 GeoJSON Polygon으로 변환
 */
export function anchorsToPolygon(
  anchors: BezierAnchor[],
  stepsPerCurve = 18
): Polygon | null {
  if (anchors.length < 3) return null;

  const ring: [number, number][] = [];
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

  if (ring.length < 4) return null;
  // 닫힌 링 보장
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([...first]);
  }

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

function sampleOpenAnchors(anchors: BezierAnchor[]): [number, number][] {
  if (anchors.length === 0) return [];
  if (anchors.length === 1) return [anchors[0].point];

  const coords: [number, number][] = [];
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const curr = anchors[i];
    const next = anchors[i + 1];
    const seg = sampleCubicBezier(
      curr.point,
      curr.handleOut,
      next.handleIn,
      next.point,
      18
    );
    for (let j = 0; j < seg.length; j += 1) {
      if (coords.length > 0 && j === 0) continue;
      coords.push(seg[j]);
    }
  }
  return coords;
}

export interface BezierPenCallbacks {
  onComplete: (polygon: Polygon) => void;
  onAnchorsChange?: (count: number) => void;
}

/**
 * 어도비(Illustrator / Photoshop) 스타일 베지어 펜툴 컨트롤러
 * - 클릭: 직선(리니어) 코너 정점 추가
 * - 클릭 + 드래그: 대칭 베지어 핸들 생성 (Alt 누른 채 드래그 시 출력 핸들만 독립 꺾기)
 * - 마지막 정점 다시 클릭: 출력 핸들 제거(다음 구간을 직선으로 전환)
 * - 첫 번째 정점 클릭(또는 Enter): 곡선 도형 닫기 및 Polygon 완성
 */
export class BezierPenController {
  private map: MapLibreMap;
  private callbacks: BezierPenCallbacks;
  private enabled = false;
  private subMode: PenSubMode = 'auto';

  private anchors: BezierAnchor[] = [];
  private cursorCoord: [number, number] | null = null;
  private hoveringFirstAnchor = false;
  private isDraggingHandle = false;
  private dragStartPx: { x: number; y: number } | null = null;
  private dragAnchorIndex = -1;
  private dragClosing = false;
  /** 기존 앵커나 핸들 노브를 그리기 도중 직접 수정할 때의 모드 */
  private dragExistingKind: 'anchor' | 'handleIn' | 'handleOut' | null = null;

  constructor(map: MapLibreMap, callbacks: BezierPenCallbacks) {
    this.map = map;
    this.callbacks = callbacks;
  }

  public initLayers(): void {
    for (const srcId of [
      PEN_PATH_SOURCE_ID,
      PEN_PREVIEW_SOURCE_ID,
      PEN_HANDLES_SOURCE_ID,
      PEN_ANCHORS_SOURCE_ID,
      PEN_KNOBS_SOURCE_ID,
    ]) {
      if (!this.map.getSource(srcId)) {
        this.map.addSource(srcId, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
    }

    if (!this.map.getLayer(PEN_FILL_LAYER_ID)) {
      this.map.addLayer({
        id: PEN_FILL_LAYER_ID,
        type: 'fill',
        source: PEN_PATH_SOURCE_ID,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: {
          'fill-color': '#f59e0b',
          'fill-opacity': 0.2,
        },
      });
    }

    if (!this.map.getLayer(PEN_PATH_LAYER_ID)) {
      this.map.addLayer({
        id: PEN_PATH_LAYER_ID,
        type: 'line',
        source: PEN_PATH_SOURCE_ID,
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: {
          'line-color': '#f59e0b',
          'line-width': 2.6,
        },
      });
    }

    if (!this.map.getLayer(PEN_PREVIEW_LAYER_ID)) {
      this.map.addLayer({
        id: PEN_PREVIEW_LAYER_ID,
        type: 'line',
        source: PEN_PREVIEW_SOURCE_ID,
        paint: {
          'line-color': '#38bdf8',
          'line-width': 2,
          'line-dasharray': [2.5, 2],
        },
      });
    }

    if (!this.map.getLayer(PEN_HANDLE_LINES_LAYER_ID)) {
      this.map.addLayer({
        id: PEN_HANDLE_LINES_LAYER_ID,
        type: 'line',
        source: PEN_HANDLES_SOURCE_ID,
        paint: {
          'line-color': '#38bdf8',
          'line-width': 1.5,
          'line-opacity': 0.9,
        },
      });
    }

    if (!this.map.getLayer(PEN_ANCHOR_POINTS_LAYER_ID)) {
      this.map.addLayer({
        id: PEN_ANCHOR_POINTS_LAYER_ID,
        type: 'circle',
        source: PEN_ANCHORS_SOURCE_ID,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'isCloseTarget'], true], 7.5, 5],
          'circle-color': [
            'case',
            ['==', ['get', 'isCloseTarget'], true],
            '#10b981',
            ['==', ['get', 'isActive'], true],
            '#facc15',
            '#ffffff',
          ],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#0f172a',
        },
      });
    }

    if (!this.map.getLayer(PEN_KNOB_POINTS_LAYER_ID)) {
      this.map.addLayer({
        id: PEN_KNOB_POINTS_LAYER_ID,
        type: 'circle',
        source: PEN_KNOBS_SOURCE_ID,
        paint: {
          'circle-radius': 4,
          'circle-color': '#0f172a',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#38bdf8',
        },
      });
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;

    if (enabled) {
      this.map.dragPan.disable();
      this.map.doubleClickZoom.disable();
      this.map.getCanvas().style.cursor = 'crosshair';
      this.map.on('mousedown', this.handleMouseDown);
      this.map.on('mousemove', this.handleMouseMove);
      this.map.on('contextmenu', this.handleContextMenu);
      window.addEventListener('mouseup', this.handleWindowMouseUp);
      this.render();
    } else {
      this.map.dragPan.enable();
      this.map.doubleClickZoom.enable();
      this.map.getCanvas().style.cursor = '';
      this.map.off('mousedown', this.handleMouseDown);
      this.map.off('mousemove', this.handleMouseMove);
      this.map.off('contextmenu', this.handleContextMenu);
      window.removeEventListener('mouseup', this.handleWindowMouseUp);
      // 다른 툴(선택 툴 등)로 전환해도 그리던 베지어 경계(anchors)는 유지하고 러버밴드 프리뷰만 숨김
      this.cursorCoord = null;
      this.hoveringFirstAnchor = false;
      this.isDraggingHandle = false;
      this.dragAnchorIndex = -1;
      this.dragStartPx = null;
      this.dragClosing = false;
      this.dragExistingKind = null;
      this.render();
    }
  }

  public setSubMode(mode: PenSubMode): void {
    this.subMode = mode;
  }

  public undoLastAnchor(): void {
    if (this.anchors.length === 0) return;
    this.anchors = this.anchors.slice(0, -1);
    this.callbacks.onAnchorsChange?.(this.anchors.length);
    this.render();
  }

  public finish(): boolean {
    if (this.anchors.length < 3) return false;
    const polygon = anchorsToPolygon(this.anchors, 18);
    this.anchors = [];
    this.cursorCoord = null;
    this.hoveringFirstAnchor = false;
    this.callbacks.onAnchorsChange?.(0);
    this.render();
    if (polygon) {
      this.callbacks.onComplete(polygon);
      return true;
    }
    return false;
  }

  public cancel(): void {
    this.anchors = [];
    this.cursorCoord = null;
    this.hoveringFirstAnchor = false;
    this.isDraggingHandle = false;
    this.dragAnchorIndex = -1;
    this.dragClosing = false;
    this.callbacks.onAnchorsChange?.(0);
    this.render();
  }

  private isNearPoint(
    eventPoint: { x: number; y: number },
    coord: [number, number],
    radiusPx = 14
  ): boolean {
    const projected = this.map.project(coord);
    return Math.hypot(projected.x - eventPoint.x, projected.y - eventPoint.y) <= radiusPx;
  }

  private handleContextMenu = (e: MapMouseEvent): void => {
    if (!this.enabled) return;
    // 이미 찍은 정점을 우클릭하면 해당 정점 삭제
    for (let i = this.anchors.length - 1; i >= 0; i -= 1) {
      if (this.isNearPoint(e.point, this.anchors[i].point, 13)) {
        e.preventDefault();
        this.anchors.splice(i, 1);
        this.callbacks.onAnchorsChange?.(this.anchors.length);
        this.render();
        return;
      }
    }
  };

  private handleMouseDown = (e: MapMouseEvent): void => {
    if (!this.enabled || e.originalEvent.button !== 0) return;
    e.preventDefault();

    const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat];

    // 0. 기존 베지어 핸들 노브(handleIn / handleOut)를 클릭하면 바로 곡률 재조절
    for (let i = this.anchors.length - 1; i >= 0; i -= 1) {
      const a = this.anchors[i];
      if (a.handleOut && this.isNearPoint(e.point, a.handleOut, 12)) {
        this.isDraggingHandle = true;
        this.dragExistingKind = 'handleOut';
        this.dragAnchorIndex = i;
        this.dragStartPx = { x: e.point.x, y: e.point.y };
        return;
      }
      if (a.handleIn && this.isNearPoint(e.point, a.handleIn, 12)) {
        this.isDraggingHandle = true;
        this.dragExistingKind = 'handleIn';
        this.dragAnchorIndex = i;
        this.dragStartPx = { x: e.point.x, y: e.point.y };
        return;
      }
    }

    // 0-b. 기존에 찍은 중간 앵커(첫 점/마지막 점 제외, 또는 Cmd/Ctrl 누른 상태)를 드래그해 위치 자유 이동
    for (let i = 0; i < this.anchors.length; i += 1) {
      const isCloseFirst = i === 0 && this.anchors.length >= 3 && !e.originalEvent.metaKey && !e.originalEvent.ctrlKey;
      const isLastReset = i === this.anchors.length - 1 && !e.originalEvent.metaKey && !e.originalEvent.ctrlKey;
      if (isCloseFirst || isLastReset) continue;
      if (this.isNearPoint(e.point, this.anchors[i].point, 12)) {
        this.isDraggingHandle = true;
        this.dragExistingKind = 'anchor';
        this.dragAnchorIndex = i;
        this.dragStartPx = { x: e.point.x, y: e.point.y };
        return;
      }
    }

    // 1. 첫 번째 앵커 클릭 시 도형 닫기 (≥ 3개 앵커)
    if (
      this.anchors.length >= 3 &&
      this.isNearPoint(e.point, this.anchors[0].point, 14)
    ) {
      if (this.subMode === 'linear') {
        this.finish();
        return;
      }
      // 닫는 지점에서도 드래그로 곡률 조절 가능
      this.isDraggingHandle = true;
      this.dragClosing = true;
      this.dragAnchorIndex = 0;
      this.dragStartPx = { x: e.point.x, y: e.point.y };
      return;
    }

    // 2. 마지막 앵커를 다시 클릭하면 출력 핸들을 끊어 다음 구간을 직선(리니어)으로 전환 (어도비 펜툴 핵심 조작)
    if (
      this.anchors.length >= 1 &&
      this.isNearPoint(
        e.point,
        this.anchors[this.anchors.length - 1].point,
        12
      )
    ) {
      const last = this.anchors[this.anchors.length - 1];
      last.handleOut = null;
      this.render();
      return;
    }

    // 3. 새 앵커 추가 (auto 모드에서는 이전 점과의 변 25% 위치에 베지어 핸들을 자동 생성해 즉시 곡선 조절 가능)
    const prevAnchor = this.anchors[this.anchors.length - 1];
    let autoHandleIn: [number, number] | null = null;
    if (this.subMode === 'auto' && prevAnchor) {
      const [px, py] = prevAnchor.point;
      const [cx, cy] = coord;
      if (!prevAnchor.handleOut) {
        prevAnchor.handleOut = [px + (cx - px) * 0.25, py + (cy - py) * 0.25];
      }
      autoHandleIn = [cx + (px - cx) * 0.25, cy + (py - cy) * 0.25];
    }

    this.anchors.push({
      point: coord,
      handleIn: autoHandleIn,
      handleOut: null,
    });
    this.callbacks.onAnchorsChange?.(this.anchors.length);

    if (this.subMode === 'auto') {
      this.isDraggingHandle = true;
      this.dragClosing = false;
      this.dragAnchorIndex = this.anchors.length - 1;
      this.dragStartPx = { x: e.point.x, y: e.point.y };
    }

    this.render();
  };

  private handleMouseMove = (e: MapMouseEvent): void => {
    if (!this.enabled) return;
    const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat];
    this.cursorCoord = coord;

    // 핸들 또는 기존 앵커 드래그 중
    if (
      this.isDraggingHandle &&
      this.dragAnchorIndex >= 0 &&
      this.dragStartPx
    ) {
      const anchor = this.anchors[this.dragAnchorIndex];

      // 기존 앵커 위치 이동 (연결된 핸들도 함께 평행 이동)
      if (this.dragExistingKind === 'anchor') {
        const dx = coord[0] - anchor.point[0];
        const dy = coord[1] - anchor.point[1];
        anchor.point = coord;
        if (anchor.handleIn) {
          anchor.handleIn = [anchor.handleIn[0] + dx, anchor.handleIn[1] + dy];
        }
        if (anchor.handleOut) {
          anchor.handleOut = [anchor.handleOut[0] + dx, anchor.handleOut[1] + dy];
        }
        this.render();
        return;
      }

      // 기존 핸들 노브(handleIn / handleOut) 직접 재조절
      if (
        this.dragExistingKind === 'handleIn' ||
        this.dragExistingKind === 'handleOut'
      ) {
        const [ax, ay] = anchor.point;
        const [cx, cy] = coord;
        const mirrored: [number, number] = [2 * ax - cx, 2 * ay - cy];
        if (this.dragExistingKind === 'handleOut') {
          anchor.handleOut = [cx, cy];
          if (!e.originalEvent.altKey && anchor.handleIn) {
            anchor.handleIn = mirrored;
          }
        } else {
          anchor.handleIn = [cx, cy];
          if (!e.originalEvent.altKey && anchor.handleOut) {
            anchor.handleOut = mirrored;
          }
        }
        this.render();
        return;
      }

      const movedPx = Math.hypot(
        e.point.x - this.dragStartPx.x,
        e.point.y - this.dragStartPx.y
      );
      if (movedPx >= 4) {
        const [ax, ay] = anchor.point;
        const [cx, cy] = coord;
        const mirrored: [number, number] = [2 * ax - cx, 2 * ay - cy];

        if (this.dragClosing) {
          // 첫 점으로 닫을 때는 들어오는 핸들(handleIn)을 반대편에 배치
          anchor.handleOut = [cx, cy];
          anchor.handleIn = mirrored;
        } else if (e.originalEvent.altKey) {
          // Alt 드래그: 출력 핸들만 독립적으로 꺾기
          anchor.handleOut = [cx, cy];
        } else {
          // 기본 대칭 스무스 핸들
          anchor.handleOut = [cx, cy];
          anchor.handleIn = mirrored;
        }
      }
      this.render();
      return;
    }

    this.hoveringFirstAnchor =
      this.anchors.length >= 3 &&
      this.isNearPoint(e.point, this.anchors[0].point, 14);
    this.render();
  };

  private handleWindowMouseUp = (): void => {
    if (!this.isDraggingHandle) return;
    const shouldClose = this.dragClosing;
    this.isDraggingHandle = false;
    this.dragAnchorIndex = -1;
    this.dragStartPx = null;
    this.dragClosing = false;
    this.dragExistingKind = null;

    if (shouldClose) {
      this.finish();
    } else {
      this.render();
    }
  };

  private render(): void {
    const pathSource = this.map.getSource(PEN_PATH_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const previewSource = this.map.getSource(PEN_PREVIEW_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const handlesSource = this.map.getSource(PEN_HANDLES_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const anchorsSource = this.map.getSource(PEN_ANCHORS_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const knobsSource = this.map.getSource(PEN_KNOBS_SOURCE_ID) as
      | GeoJSONSource
      | undefined;

    if (!pathSource || !previewSource || !handlesSource || !anchorsSource || !knobsSource) {
      return;
    }

    // 1. 확정된 베지어 경로 + 반투명 미리보기 면
    const pathFeatures: Feature<LineString | Polygon>[] = [];
    const openCoords = sampleOpenAnchors(this.anchors);
    if (openCoords.length >= 2) {
      pathFeatures.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: openCoords },
        properties: {},
      });
    }
    if (this.anchors.length >= 3) {
      const poly = anchorsToPolygon(this.anchors, 14);
      if (poly) {
        pathFeatures.push({
          type: 'Feature',
          geometry: poly,
          properties: {},
        });
      }
    }
    pathSource.setData({ type: 'FeatureCollection', features: pathFeatures });

    // 2. 실시간 러버밴드 프리뷰 곡선 (마지막 앵커 -> 커서)
    const previewFeatures: Feature<LineString>[] = [];
    if (
      this.anchors.length >= 1 &&
      this.cursorCoord &&
      !this.isDraggingHandle
    ) {
      const last = this.anchors[this.anchors.length - 1];
      const targetPt = this.hoveringFirstAnchor
        ? this.anchors[0].point
        : this.cursorCoord;
      const targetIn = this.hoveringFirstAnchor
        ? this.anchors[0].handleIn
        : null;
      const previewCoords = sampleCubicBezier(
        last.point,
        last.handleOut,
        targetIn,
        targetPt,
        16
      );
      previewFeatures.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: previewCoords },
        properties: {},
      });
    }
    previewSource.setData({
      type: 'FeatureCollection',
      features: previewFeatures,
    });

    // 3. 베지어 핸들 선 & 핸들 노브
    const handleLines: Feature<LineString>[] = [];
    const knobPoints: Feature<Point>[] = [];
    const anchorPoints: Feature<Point>[] = [];

    this.anchors.forEach((anchor, idx) => {
      anchorPoints.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: anchor.point },
        properties: {
          isCloseTarget: idx === 0 && this.hoveringFirstAnchor,
          isActive: idx === this.anchors.length - 1,
        },
      });

      if (anchor.handleIn) {
        handleLines.push({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [anchor.point, anchor.handleIn],
          },
          properties: {},
        });
        knobPoints.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: anchor.handleIn },
          properties: {},
        });
      }

      if (anchor.handleOut) {
        handleLines.push({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [anchor.point, anchor.handleOut],
          },
          properties: {},
        });
        knobPoints.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: anchor.handleOut },
          properties: {},
        });
      }
    });

    handlesSource.setData({ type: 'FeatureCollection', features: handleLines });
    anchorsSource.setData({ type: 'FeatureCollection', features: anchorPoints });
    knobsSource.setData({ type: 'FeatureCollection', features: knobPoints });
  }

  public destroy(): void {
    this.setEnabled(false);
    this.cancel();
  }
}
