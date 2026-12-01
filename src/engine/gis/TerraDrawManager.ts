import type { Feature, LineString, Polygon } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  TerraDraw,
  TerraDrawFreehandMode,
  TerraDrawLineStringMode,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import type { EditorTool } from '@/store/useEditorStore';

export type DrawPolygonCompleteHandler = (
  polygon: Polygon,
  sourceMode: 'pen' | 'freehand'
) => void;

export type DrawLineCompleteHandler = (line: LineString) => void;

export interface TerraDrawCallbacks {
  onPolygonComplete?: DrawPolygonCompleteHandler;
  onLineComplete?: DrawLineCompleteHandler;
}

/**
 * Section 2 & 3.2: Terra Draw 벡터 펜툴 매니저
 * - 정밀 정점 클릭(polygon) + 스내핑
 * - 자유곡선(freehand) + 자동 정점 단순화 트리거
 * - 절단선 그리기(linestring) → 영토 Split
 * - 기존 영토 폴리곤 로드 → 정점(Vertex) 핸들 직접 편집
 */
export class TerraDrawManager {
  private draw: TerraDraw | null = null;
  private isStarted = false;
  private callbacks: TerraDrawCallbacks = {};
  private activeEditFeatureId: string | null = null;
  private keepDrawnFeatures = false;

  public attach(map: MapLibreMap, callbacks: TerraDrawCallbacks = {}): void {
    this.callbacks = callbacks;
    if (this.draw) return;

    this.draw = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map }),
      modes: [
        new TerraDrawSelectMode({
          flags: {
            polygon: {
              feature: {
                draggable: true,
                coordinates: {
                  midpoints: true,
                  draggable: true,
                  deletable: true,
                },
              },
            },
          },
        }),
        new TerraDrawPolygonMode({
          snapping: {
            toLine: true,
            toCoordinate: true,
          },
        }),
        new TerraDrawFreehandMode(),
        new TerraDrawLineStringMode(),
      ],
    });

    this.draw.on('finish', (id) => {
      const snapshot = this.draw?.getSnapshot() ?? [];
      const finished = snapshot.find((f) => f.id === id);
      if (!finished) return;

      if (finished.geometry.type === 'Polygon') {
        const modeProp = finished.properties?.mode;
        const sourceMode = modeProp === 'freehand' ? 'freehand' : 'pen';
        this.callbacks.onPolygonComplete?.(
          finished.geometry as Polygon,
          sourceMode
        );
        // 에디터 모드에서는 완료된 폴리곤을 TerritoryLayer로 이관하므로 임시 스케치 정리
        // 퀴즈 DRAW_BORDER 모드(keepDrawnFeatures=true)에서는 채점 전까지 스케치 유지
        if (!this.keepDrawnFeatures && this.activeEditFeatureId !== String(id)) {
          this.draw?.removeFeatures([id]);
        }
      } else if (finished.geometry.type === 'LineString') {
        this.callbacks.onLineComplete?.(finished.geometry as LineString);
        this.draw?.removeFeatures([id]);
      }
    });
  }

  public setKeepDrawnFeatures(keep: boolean): void {
    this.keepDrawnFeatures = keep;
  }

  public setEnabled(enabled: boolean): void {
    if (!this.draw) return;
    if (enabled && !this.isStarted) {
      this.draw.start();
      this.isStarted = true;
    } else if (!enabled && this.isStarted) {
      this.activeEditFeatureId = null;
      this.draw.clear();
      this.draw.stop();
      this.isStarted = false;
    }
  }

  public setTool(tool: EditorTool): void {
    if (!this.draw || !this.isStarted) return;
    switch (tool) {
      case 'pen':
        this.draw.setMode('polygon');
        break;
      case 'freehand':
        this.draw.setMode('freehand');
        break;
      case 'split':
      case 'arrow':
      case 'unit':
        this.draw.setMode('linestring');
        break;
      case 'select':
      default:
        this.draw.setMode('select');
        break;
    }
  }

  /**
   * 기존 TerritoryKeyframe의 Polygon을 Terra Draw에 올려 정점 핸들 편집 시작
   */
  public loadPolygonForVertexEdit(polygon: Polygon): void {
    if (!this.draw) return;
    this.setEnabled(true);
    this.draw.clear();
    const featureId = `edit-poly-${Date.now()}`;
    const result = this.draw.addFeatures([
      {
        id: featureId,
        type: 'Feature',
        geometry: structuredClone(polygon),
        properties: { mode: 'polygon' },
      },
    ]);
    const added = result[0];
    if (added && added.valid) {
      this.activeEditFeatureId = featureId;
      this.draw.setMode('select');
      this.draw.selectFeature(featureId);
    }
  }

  public getEditedPolygon(): Polygon | null {
    if (!this.draw || !this.activeEditFeatureId) return null;
    const snapshot = this.draw.getSnapshot();
    const feat = snapshot.find((f) => String(f.id) === this.activeEditFeatureId) as
      | Feature<Polygon>
      | undefined;
    return feat?.geometry.type === 'Polygon' ? feat.geometry : null;
  }

  public finishVertexEdit(): Polygon | null {
    const edited = this.getEditedPolygon();
    this.activeEditFeatureId = null;
    this.draw?.clear();
    return edited;
  }

  public cancelVertexEdit(): void {
    this.activeEditFeatureId = null;
    this.draw?.clear();
  }

  public getLatestPolygon(): Polygon | null {
    if (!this.draw) return null;
    const snapshot = this.draw.getSnapshot();
    for (let i = snapshot.length - 1; i >= 0; i -= 1) {
      const feature = snapshot[i];
      if (feature.geometry.type === 'Polygon') {
        return feature.geometry as Polygon;
      }
    }
    return null;
  }

  public clear(): void {
    this.activeEditFeatureId = null;
    this.draw?.clear();
  }

  public destroy(): void {
    if (this.draw && this.isStarted) {
      this.draw.stop();
    }
    this.draw = null;
    this.isStarted = false;
    this.activeEditFeatureId = null;
  }
}
