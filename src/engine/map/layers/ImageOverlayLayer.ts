import type { Feature, LineString, Point } from 'geojson';
import type {
  GeoJSONSource,
  ImageSource,
  Map as MapLibreMap,
  MapMouseEvent,
} from 'maplibre-gl';
import type { ReferenceImageOverlay } from '@/store/useEditorStore';
import { TERRITORY_FILL_LAYER_ID } from './TerritoryLayer';

export const REF_IMAGE_SOURCE_ID = 'terramotion-ref-image-source';
export const REF_IMAGE_LAYER_ID = 'terramotion-ref-image-layer';

const HANDLE_LINES_SOURCE_ID = 'terramotion-ref-image-handle-lines';
const HANDLE_POINTS_SOURCE_ID = 'terramotion-ref-image-handle-points';
const HANDLE_LINES_LAYER_ID = 'terramotion-ref-image-handle-lines-layer';
const HANDLE_POINTS_LAYER_ID = 'terramotion-ref-image-handle-points-layer';

type DragKind = 'move' | 'scale' | 'rotate';

interface DragSession {
  kind: DragKind;
  startOverlay: ReferenceImageOverlay;
  startLngLat: [number, number];
  startDistFromCenter: number;
  startAngleRad: number;
}

/**
 * 중심 좌표, 가로/세로 반폭, 회전각으로 MapLibre ImageSource용 [NW, NE, SE, SW] 4개 꼭짓점 계산
 */
export function computeOverlayCorners(
  overlay: Pick<
    ReferenceImageOverlay,
    'center' | 'halfWidthDeg' | 'halfHeightDeg' | 'rotationDeg'
  >
): [[number, number], [number, number], [number, number], [number, number]] {
  const [cx, cy] = overlay.center;
  const hw = overlay.halfWidthDeg;
  const hh = overlay.halfHeightDeg;
  const rad = (-overlay.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cosLat = Math.max(0.2, Math.cos((cy * Math.PI) / 180));

  const transform = (dx: number, dy: number): [number, number] => {
    const sx = dx * cosLat;
    const rx = sx * cos - dy * sin;
    const ry = sx * sin + dy * cos;
    return [cx + rx / cosLat, cy + ry];
  };

  return [
    transform(-hw, hh), // NW (top-left)
    transform(hw, hh),  // NE (top-right)
    transform(hw, -hh), // SE (bottom-right)
    transform(-hw, -hh), // SW (bottom-left)
  ];
}

function computeRotateHandle(
  overlay: Pick<
    ReferenceImageOverlay,
    'center' | 'halfWidthDeg' | 'halfHeightDeg' | 'rotationDeg'
  >
): { topMid: [number, number]; rotatePt: [number, number] } {
  const [nw, ne] = computeOverlayCorners(overlay);
  const topMid: [number, number] = [
    (nw[0] + ne[0]) / 2,
    (nw[1] + ne[1]) / 2,
  ];
  const [cx, cy] = overlay.center;
  const rad = (-overlay.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cosLat = Math.max(0.2, Math.cos((cy * Math.PI) / 180));

  const stemDy = overlay.halfHeightDeg * 1.28;
  const rx = -stemDy * sin;
  const ry = stemDy * cos;
  const rotatePt: [number, number] = [cx + rx / cosLat, cy + ry];
  return { topMid, rotatePt };
}

function pointInQuad(
  pt: [number, number],
  quad: [number, number][]
): boolean {
  let inside = false;
  for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
    const xi = quad[i][0];
    const yi = quad[i][1];
    const xj = quad[j][0];
    const yj = quad[j][1];
    const intersect =
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * 지도 자료 따라 그리기(Tracing)용 참조 이미지 오버레이 + 캔버스 직접 변형 핸들 레이어
 * - 이미지 내부/중앙 핸들 드래그: 위치 이동
 * - 4개 모서리 핸들 드래그: 비율 유지 크기 조절
 * - 상단 회전 핸들 드래그: 중심 기준 자유 회전
 */
export class ImageOverlayLayer {
  private map: MapLibreMap;
  private onTransformChange?: (patch: Partial<ReferenceImageOverlay>) => void;
  private currentUrl: string | null = null;
  private currentOverlay: ReferenceImageOverlay | null = null;
  private interactionBound = false;
  private dragSession: DragSession | null = null;

  constructor(
    map: MapLibreMap,
    onTransformChange?: (patch: Partial<ReferenceImageOverlay>) => void
  ) {
    this.map = map;
    this.onTransformChange = onTransformChange;
  }

  private ensureHandleLayers(): void {
    if (!this.map.getSource(HANDLE_LINES_SOURCE_ID)) {
      this.map.addSource(HANDLE_LINES_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getSource(HANDLE_POINTS_SOURCE_ID)) {
      this.map.addSource(HANDLE_POINTS_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    if (!this.map.getLayer(HANDLE_LINES_LAYER_ID)) {
      this.map.addLayer({
        id: HANDLE_LINES_LAYER_ID,
        type: 'line',
        source: HANDLE_LINES_SOURCE_ID,
        paint: {
          'line-color': '#38bdf8',
          'line-width': 2,
          'line-dasharray': [3, 2],
        },
      });
    }

    if (!this.map.getLayer(HANDLE_POINTS_LAYER_ID)) {
      this.map.addLayer({
        id: HANDLE_POINTS_LAYER_ID,
        type: 'circle',
        source: HANDLE_POINTS_SOURCE_ID,
        paint: {
          'circle-radius': [
            'case',
            ['==', ['get', 'kind'], 'rotate'],
            7.5,
            ['==', ['get', 'kind'], 'move'],
            7,
            6.5,
          ],
          'circle-color': [
            'case',
            ['==', ['get', 'kind'], 'rotate'],
            '#f59e0b',
            ['==', ['get', 'kind'], 'move'],
            '#38bdf8',
            '#ffffff',
          ],
          'circle-stroke-width': 2.2,
          'circle-stroke-color': '#0f172a',
        },
      });
    }
  }

  private bindInteraction(): void {
    if (this.interactionBound) return;
    this.interactionBound = true;
    this.map.on('mousedown', this.handleMouseDown);
    this.map.on('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleWindowMouseUp);
  }

  private unbindInteraction(): void {
    if (!this.interactionBound) return;
    this.interactionBound = false;
    this.map.off('mousedown', this.handleMouseDown);
    this.map.off('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleWindowMouseUp);
    if (this.dragSession) {
      this.dragSession = null;
      this.map.dragPan.enable();
    }
  }

  private hitTestHandle(
    ptPx: { x: number; y: number },
    lngLat: [number, number]
  ): DragKind | null {
    const ov = this.currentOverlay;
    if (!ov || !ov.visible || !ov.transforming) return null;

    const near = (coord: [number, number], radius = 15) => {
      const p = this.map.project(coord);
      return Math.hypot(p.x - ptPx.x, p.y - ptPx.y) <= radius;
    };

    const { rotatePt } = computeRotateHandle(ov);
    if (near(rotatePt, 16)) return 'rotate';

    const corners = computeOverlayCorners(ov);
    for (const c of corners) {
      if (near(c, 15)) return 'scale';
    }

    if (near(ov.center, 16) || pointInQuad(lngLat, corners)) {
      return 'move';
    }

    return null;
  }

  private handleMouseDown = (e: MapMouseEvent): void => {
    if (e.originalEvent.button !== 0) return;
    const ov = this.currentOverlay;
    if (!ov || !ov.visible || !ov.transforming) return;

    const lngLat: [number, number] = [e.lngLat.lng, e.lngLat.lat];
    const kind = this.hitTestHandle(e.point, lngLat);
    if (!kind) return;

    e.preventDefault();
    this.map.dragPan.disable();

    const cosLat = Math.max(0.2, Math.cos((ov.center[1] * Math.PI) / 180));
    const dx = (lngLat[0] - ov.center[0]) * cosLat;
    const dy = lngLat[1] - ov.center[1];

    this.dragSession = {
      kind,
      startOverlay: { ...ov, center: [...ov.center] },
      startLngLat: lngLat,
      startDistFromCenter: Math.max(0.05, Math.hypot(dx, dy)),
      startAngleRad: Math.atan2(dx, dy),
    };
  };

  private handleMouseMove = (e: MapMouseEvent): void => {
    const ov = this.currentOverlay;
    if (!ov || !ov.visible || !ov.transforming) return;

    const lngLat: [number, number] = [e.lngLat.lng, e.lngLat.lat];

    if (!this.dragSession) {
      const hit = this.hitTestHandle(e.point, lngLat);
      if (hit === 'rotate') {
        this.map.getCanvas().style.cursor = 'grab';
      } else if (hit === 'scale') {
        this.map.getCanvas().style.cursor = 'nwse-resize';
      } else if (hit === 'move') {
        this.map.getCanvas().style.cursor = 'move';
      } else {
        this.map.getCanvas().style.cursor = '';
      }
      return;
    }

    const { kind, startOverlay, startLngLat, startDistFromCenter, startAngleRad } =
      this.dragSession;

    if (kind === 'move') {
      const dLng = lngLat[0] - startLngLat[0];
      const dLat = lngLat[1] - startLngLat[1];
      this.onTransformChange?.({
        center: [
          Number((startOverlay.center[0] + dLng).toFixed(4)),
          Number((startOverlay.center[1] + dLat).toFixed(4)),
        ],
      });
      return;
    }

    const cosLat = Math.max(
      0.2,
      Math.cos((startOverlay.center[1] * Math.PI) / 180)
    );
    const dx = (lngLat[0] - startOverlay.center[0]) * cosLat;
    const dy = lngLat[1] - startOverlay.center[1];

    if (kind === 'scale') {
      const curDist = Math.max(0.05, Math.hypot(dx, dy));
      const factor = Math.min(8, Math.max(0.15, curDist / startDistFromCenter));
      this.onTransformChange?.({
        halfWidthDeg: Number(
          Math.max(0.1, startOverlay.halfWidthDeg * factor).toFixed(4)
        ),
        halfHeightDeg: Number(
          Math.max(0.1, startOverlay.halfHeightDeg * factor).toFixed(4)
        ),
      });
      return;
    }

    if (kind === 'rotate') {
      const curAngleRad = Math.atan2(dx, dy);
      const deltaDeg = ((curAngleRad - startAngleRad) * 180) / Math.PI;
      let nextDeg = Math.round(startOverlay.rotationDeg + deltaDeg);
      if (nextDeg > 180) nextDeg -= 360;
      if (nextDeg < -180) nextDeg += 360;
      this.onTransformChange?.({ rotationDeg: nextDeg });
    }
  };

  private handleWindowMouseUp = (): void => {
    if (!this.dragSession) return;
    this.dragSession = null;
    this.map.dragPan.enable();
    this.map.getCanvas().style.cursor = '';
  };

  private updateHandles(overlay: ReferenceImageOverlay | null): void {
    this.ensureHandleLayers();
    const linesSrc = this.map.getSource(HANDLE_LINES_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    const ptsSrc = this.map.getSource(HANDLE_POINTS_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    if (!linesSrc || !ptsSrc) return;

    if (!overlay || !overlay.visible || !overlay.transforming) {
      linesSrc.setData({ type: 'FeatureCollection', features: [] });
      ptsSrc.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const corners = computeOverlayCorners(overlay);
    const { topMid, rotatePt } = computeRotateHandle(overlay);

    const lineFeatures: Feature<LineString>[] = [
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [...corners, corners[0]],
        },
        properties: {},
      },
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [topMid, rotatePt],
        },
        properties: {},
      },
    ];

    const pointFeatures: Feature<Point>[] = [
      ...corners.map(
        (c): Feature<Point> => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: c },
          properties: { kind: 'scale' },
        })
      ),
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: overlay.center },
        properties: { kind: 'move' },
      },
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: rotatePt },
        properties: { kind: 'rotate' },
      },
    ];

    linesSrc.setData({ type: 'FeatureCollection', features: lineFeatures });
    ptsSrc.setData({ type: 'FeatureCollection', features: pointFeatures });
  }

  public remove(): void {
    if (this.map.getLayer(REF_IMAGE_LAYER_ID)) {
      this.map.removeLayer(REF_IMAGE_LAYER_ID);
    }
    if (this.map.getSource(REF_IMAGE_SOURCE_ID)) {
      this.map.removeSource(REF_IMAGE_SOURCE_ID);
    }
    this.currentUrl = null;
    this.currentOverlay = null;
    this.updateHandles(null);
    this.unbindInteraction();
  }

  public update(overlay: ReferenceImageOverlay | null): void {
    this.currentOverlay = overlay;
    if (!overlay || !overlay.url) {
      this.remove();
      return;
    }

    const corners = computeOverlayCorners(overlay);

    if (
      this.currentUrl !== overlay.url ||
      !this.map.getSource(REF_IMAGE_SOURCE_ID)
    ) {
      if (this.map.getLayer(REF_IMAGE_LAYER_ID)) {
        this.map.removeLayer(REF_IMAGE_LAYER_ID);
      }
      if (this.map.getSource(REF_IMAGE_SOURCE_ID)) {
        this.map.removeSource(REF_IMAGE_SOURCE_ID);
      }
      this.map.addSource(REF_IMAGE_SOURCE_ID, {
        type: 'image',
        url: overlay.url,
        coordinates: corners,
      });

      const beforeId = this.map.getLayer(TERRITORY_FILL_LAYER_ID)
        ? TERRITORY_FILL_LAYER_ID
        : undefined;

      this.map.addLayer(
        {
          id: REF_IMAGE_LAYER_ID,
          type: 'raster',
          source: REF_IMAGE_SOURCE_ID,
          layout: {
            visibility: overlay.visible ? 'visible' : 'none',
          },
          paint: {
            'raster-opacity': overlay.opacity,
            'raster-fade-duration': 0,
          },
        },
        beforeId
      );
      this.currentUrl = overlay.url;
    } else {
      const src = this.map.getSource(REF_IMAGE_SOURCE_ID) as
        | ImageSource
        | undefined;
      src?.setCoordinates(corners);

      if (this.map.getLayer(REF_IMAGE_LAYER_ID)) {
        this.map.setLayoutProperty(
          REF_IMAGE_LAYER_ID,
          'visibility',
          overlay.visible ? 'visible' : 'none'
        );
        this.map.setPaintProperty(
          REF_IMAGE_LAYER_ID,
          'raster-opacity',
          overlay.opacity
        );
      }
    }

    if (overlay.visible && overlay.transforming) {
      this.bindInteraction();
    } else {
      this.unbindInteraction();
    }
    this.updateHandles(overlay);
  }

  public destroy(): void {
    this.unbindInteraction();
  }
}
