import type { Feature, Polygon } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  TerraDraw,
  TerraDrawFreehandMode,
  TerraDrawPolygonMode,
  TerraDrawSelectMode,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import type { EditorTool } from '@/store/useEditorStore';

export type DrawCompleteHandler = (polygon: Polygon) => void;

/**
 * Section 2 & 3.2: Terra Draw 벡터 펜툴 매니저
 * - 정밀 정점 클릭(polygon), 자유곡선(freehand), 선택/정점 편집(select) 지원
 */
export class TerraDrawManager {
  private draw: TerraDraw | null = null;
  private isStarted = false;
  private onComplete?: DrawCompleteHandler;

  public attach(map: MapLibreMap, onComplete?: DrawCompleteHandler): void {
    this.onComplete = onComplete;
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
        new TerraDrawPolygonMode(),
        new TerraDrawFreehandMode(),
      ],
    });

    this.draw.on('finish', (id) => {
      const snapshot = this.draw?.getSnapshot() ?? [];
      const finished = snapshot.find((f) => f.id === id) as
        | Feature<Polygon>
        | undefined;
      if (finished && finished.geometry.type === 'Polygon') {
        this.onComplete?.(finished.geometry);
      }
    });
  }

  public setEnabled(enabled: boolean): void {
    if (!this.draw) return;
    if (enabled && !this.isStarted) {
      this.draw.start();
      this.isStarted = true;
    } else if (!enabled && this.isStarted) {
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
      case 'select':
      default:
        this.draw.setMode('select');
        break;
    }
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
    this.draw?.clear();
  }

  public destroy(): void {
    if (this.draw && this.isStarted) {
      this.draw.stop();
    }
    this.draw = null;
    this.isStarted = false;
  }
}
