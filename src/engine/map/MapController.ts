import maplibregl, { type GeoJSONSource, type Map as MapLibreMap } from 'maplibre-gl';
import type { LineString, Polygon } from 'geojson';
import type {
  BaseMapStyleId,
  HistoricalTimestamp,
  Project,
  SelectionTarget,
  TerritoryGeometry,
} from '@/types';
import type {
  EditorTool,
  PenSubMode,
  ReferenceImageOverlay,
} from '@/store/useEditorStore';
import { createHistoricalBasemapStyle } from './basemapStyle';
import {
  TERRITORY_FILL_LAYER_ID,
  TerritoryLayer,
} from './layers/TerritoryLayer';
import { BATTLE_NODE_LAYER_ID, BattleLayer, TACTICAL_PATH_DASHED_LAYER_ID, TACTICAL_PATH_NAVAL_LAYER_ID, TACTICAL_PATH_SOLID_LAYER_ID, UNIT_MARKER_LAYER_ID } from './layers/BattleLayer';
import { EVENT_PIN_LAYER_ID, EventPinLayer } from './layers/EventPinLayer';
import { CityLayer } from './layers/CityLayer';
import { ImageOverlayLayer } from './layers/ImageOverlayLayer';
import { TerraDrawManager } from '@/engine/gis/TerraDrawManager';
import { BezierPenController } from '@/engine/gis/BezierPenController';
import { VertexEditController } from '@/engine/gis/VertexEditController';
import {
  extractBorderLines,
  resolveOverlappingCoreKeyframes,
  snapCoordinateToLines,
} from '@/engine/gis/spatialOps';
import {
  clipTerritoryToCoastline,
  ensureLandMaskLoaded,
  isLandMaskReady,
} from '@/engine/gis/coastlineClipper';
import {
  interpolateCamera,
  type CameraState,
} from '@/engine/animation/cameraScripting';
import {
  MorphPrecomputeManager,
  resolveKeyframesAtTime,
} from '@/engine/animation/morphing';

const SNAP_INDICATOR_SOURCE_ID = 'terramotion-snap-indicator';
const SNAP_INDICATOR_LAYER_ID = 'terramotion-snap-indicator-circle';
const QUIZ_COMPARE_SOURCE_ID = 'terramotion-quiz-compare';
const QUIZ_COMPARE_FILL_LAYER_ID = 'terramotion-quiz-compare-fill';
const QUIZ_COMPARE_LINE_LAYER_ID = 'terramotion-quiz-compare-line';

export interface MapControllerCallbacks {
  onSelectFeature?: (target: SelectionTarget) => void;
  onMapClickCoordinate?: (coord: [number, number]) => void;
  onDrawPolygonComplete?: (
    polygon: Polygon,
    sourceMode: 'pen' | 'freehand'
  ) => void;
  onDrawLineComplete?: (line: LineString) => void;
  onReferenceImageTransform?: (patch: Partial<ReferenceImageOverlay>) => void;
}

export interface MapSyncPayload {
  project: Project;
  currentTime: HistoricalTimestamp;
  isScrubbing: boolean;
  showModernOverlay: boolean;
  showTerrain: boolean;
  showEntityLabels: boolean;
  showCityLabels: boolean;
  showBattleMarkers: boolean;
  showEventPins: boolean;
  clipToCoastline?: boolean;
  showBattleLabels?: boolean;
  hiddenEntityIds: string[];
  hiddenKeyframeIds?: string[];
  selectedKeyframeId?: string | null;
  selectedTacticalPathId?: string | null;
  mergeCandidateIds?: string[];
  snappingActive?: boolean;
  referenceImage?: ReferenceImageOverlay | null;
  applyCameraScript: boolean;
}

/**
 * MapLibre GL JS 엔진 컨트롤러
 * UI 컴포넌트(React)와 지도 렌더링 엔진 간의 결합도를 낮추기 위한 파사드 클래스.
 */
export class MapController {
  private map: MapLibreMap;
  private territoryLayer: TerritoryLayer;
  private battleLayer: BattleLayer;
  private eventPinLayer: EventPinLayer;
  private cityLayer: CityLayer;
  private imageOverlayLayer: ImageOverlayLayer;
  private drawManager: TerraDrawManager;
  private bezierPen: BezierPenController;
  private vertexEditor: VertexEditController;
  private morphManager: MorphPrecomputeManager;
  private isLoaded = false;
  private pendingSync: MapSyncPayload | null = null;
  private lastSyncPayload: MapSyncPayload | null = null;
  private hoveredKeyframeId: string | null = null;
  private currentStyleId: BaseMapStyleId;
  private callbacks: MapControllerCallbacks;

  constructor(
    container: HTMLElement,
    initialStyle: BaseMapStyleId,
    callbacks: MapControllerCallbacks = {},
    initialView?: { center: [number, number]; zoom: number }
  ) {
    this.currentStyleId = initialStyle;
    this.callbacks = callbacks;

    this.map = new maplibregl.Map({
      container,
      style: createHistoricalBasemapStyle(initialStyle),
      center: initialView?.center ?? [127.3, 37.8],
      zoom: initialView?.zoom ?? 5.4,
      attributionControl: false,
    });

    this.map.addControl(
      new maplibregl.NavigationControl({ visualizePitch: true }),
      'bottom-right'
    );

    this.territoryLayer = new TerritoryLayer(this.map);
    this.battleLayer = new BattleLayer(this.map);
    this.eventPinLayer = new EventPinLayer(this.map);
    this.cityLayer = new CityLayer(this.map);
    this.imageOverlayLayer = new ImageOverlayLayer(this.map, (patch) => {
      this.callbacks.onReferenceImageTransform?.(patch);
    });
    this.drawManager = new TerraDrawManager();
    this.bezierPen = new BezierPenController(this.map, {
      onComplete: (polygon) => {
        this.callbacks.onDrawPolygonComplete?.(polygon, 'pen');
      },
    });
    this.vertexEditor = new VertexEditController(this.map, () => {
      const payload = this.lastSyncPayload;
      if (!payload) return [];
      const activeKfs = payload.project.territoryKeyframes.filter(
        (kf) =>
          kf.startTime <= payload.currentTime &&
          payload.currentTime <= kf.endTime
      );
      return extractBorderLines(
        activeKfs,
        payload.selectedKeyframeId ?? undefined
      );
    });
    this.morphManager = new MorphPrecomputeManager(() => {
      if (this.isLoaded && this.lastSyncPayload) {
        this.refreshTerritoryLayer(this.lastSyncPayload);
      }
    });

    // 전 세계 1:50m 해안선 육지 마스크 비동기 로드 완료 시 영토 레이어 즉시 갱신
    void ensureLandMaskLoaded().then((loaded) => {
      if (loaded && this.isLoaded && this.lastSyncPayload) {
        this.refreshTerritoryLayer(this.lastSyncPayload);
      }
    });

    this.map.on('load', () => {
      this.isLoaded = true;
      this.initCustomLayers();
      this.bindInteractions();
      this.drawManager.attach(this.map, {
        onPolygonComplete: (polygon, sourceMode) => {
          this.callbacks.onDrawPolygonComplete?.(polygon, sourceMode);
        },
        onLineComplete: (line) => {
          this.callbacks.onDrawLineComplete?.(line);
        },
      });
      if (this.pendingSync) {
        this.syncState(this.pendingSync);
        this.pendingSync = null;
      }
    });
  }

  private initCustomLayers(): void {
    this.territoryLayer.init();
    this.cityLayer.init();
    this.battleLayer.init();
    this.eventPinLayer.init();
    this.bezierPen.initLayers();
    this.vertexEditor.initLayers();

    // 자석 스내핑 가이드 포인트 레이어
    if (!this.map.getSource(SNAP_INDICATOR_SOURCE_ID)) {
      this.map.addSource(SNAP_INDICATOR_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getLayer(SNAP_INDICATOR_LAYER_ID)) {
      this.map.addLayer({
        id: SNAP_INDICATOR_LAYER_ID,
        type: 'circle',
        source: SNAP_INDICATOR_SOURCE_ID,
        paint: {
          'circle-radius': 6,
          'circle-color': '#38bdf8',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    // 퀴즈 DRAW_BORDER 채점 비교(정답 vs 사용자 폴리곤) 오버레이 레이어
    if (!this.map.getSource(QUIZ_COMPARE_SOURCE_ID)) {
      this.map.addSource(QUIZ_COMPARE_SOURCE_ID, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!this.map.getLayer(QUIZ_COMPARE_FILL_LAYER_ID)) {
      this.map.addLayer({
        id: QUIZ_COMPARE_FILL_LAYER_ID,
        type: 'fill',
        source: QUIZ_COMPARE_SOURCE_ID,
        paint: {
          'fill-color': [
            'case',
            ['==', ['get', 'role'], 'target'],
            '#10b981',
            '#f59e0b',
          ],
          'fill-opacity': 0.28,
        },
      });
    }
    if (!this.map.getLayer(QUIZ_COMPARE_LINE_LAYER_ID)) {
      this.map.addLayer({
        id: QUIZ_COMPARE_LINE_LAYER_ID,
        type: 'line',
        source: QUIZ_COMPARE_SOURCE_ID,
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'role'], 'target'],
            '#34d399',
            '#fbbf24',
          ],
          'line-width': 3,
          'line-dasharray': [2, 1.5],
        },
      });
    }
  }

  private bindInteractions(): void {
    this.map.on('click', (e) => {
      // 정점 편집 중이거나 베지어 펜툴 활성 중에는 일반 객체 선택 클릭을 막아 편집이 끊기지 않도록 보호
      if (this.vertexEditor.isActive() || this.bezierPen.isEnabled()) {
        return;
      }

      this.callbacks.onMapClickCoordinate?.([e.lngLat.lng, e.lngLat.lat]);

      const battleFeatures = this.map.queryRenderedFeatures(e.point, {
        layers: [BATTLE_NODE_LAYER_ID],
      });
      if (battleFeatures.length > 0) {
        const battleId = battleFeatures[0].properties?.battleId as
          | string
          | undefined;
        if (battleId) {
          this.callbacks.onSelectFeature?.({ kind: 'battle', id: battleId });
          return;
        }
      }

      const pathLayers = [
        UNIT_MARKER_LAYER_ID,
        TACTICAL_PATH_SOLID_LAYER_ID,
        TACTICAL_PATH_DASHED_LAYER_ID,
        TACTICAL_PATH_NAVAL_LAYER_ID,
      ].filter((id) => Boolean(this.map.getLayer(id)));
      const pathFeatures =
        pathLayers.length > 0
          ? this.map.queryRenderedFeatures(e.point, { layers: pathLayers })
          : [];
      if (pathFeatures.length > 0) {
        const pathId = pathFeatures[0].properties?.tacticalPathId as
          | string
          | undefined;
        if (pathId) {
          this.callbacks.onSelectFeature?.({
            kind: 'tacticalPath',
            id: pathId,
          });
          return;
        }
      }

      const pinFeatures = this.map.queryRenderedFeatures(e.point, {
        layers: [EVENT_PIN_LAYER_ID],
      });
      if (pinFeatures.length > 0) {
        const eventPinId = pinFeatures[0].properties?.eventPinId as
          | string
          | undefined;
        if (eventPinId) {
          this.callbacks.onSelectFeature?.({
            kind: 'eventPin',
            id: eventPinId,
          });
          return;
        }
      }

      const territoryFeatures = this.map.queryRenderedFeatures(e.point, {
        layers: [TERRITORY_FILL_LAYER_ID],
      });
      if (territoryFeatures.length > 0) {
        const keyframeId = territoryFeatures[0].properties?.keyframeId as
          | string
          | undefined;
        if (keyframeId) {
          this.callbacks.onSelectFeature?.({
            kind: 'territory',
            id: keyframeId,
          });
        }
      }
    });

    const interactiveLayers = [
      TERRITORY_FILL_LAYER_ID,
      BATTLE_NODE_LAYER_ID,
      EVENT_PIN_LAYER_ID,
    ];
    for (const layerId of interactiveLayers) {
      this.map.on('mouseenter', layerId, () => {
        this.map.getCanvas().style.cursor = 'pointer';
      });
      this.map.on('mouseleave', layerId, () => {
        this.map.getCanvas().style.cursor = '';
      });
    }

    // 영토 호버 하이라이트
    this.map.on('mousemove', TERRITORY_FILL_LAYER_ID, (e) => {
      const kfId = (e.features?.[0]?.properties?.keyframeId as string) ?? null;
      if (kfId !== this.hoveredKeyframeId) {
        this.hoveredKeyframeId = kfId;
        if (this.lastSyncPayload) {
          this.refreshTerritoryLayer(this.lastSyncPayload);
        }
      }
    });

    this.map.on('mouseleave', TERRITORY_FILL_LAYER_ID, () => {
      if (this.hoveredKeyframeId !== null) {
        this.hoveredKeyframeId = null;
        if (this.lastSyncPayload) {
          this.refreshTerritoryLayer(this.lastSyncPayload);
        }
      }
    });

    // 에디터 스내핑 가이드라인/포인트 실시간 표시
    this.map.on('mousemove', (e) => {
      const payload = this.lastSyncPayload;
      const snapSource = this.map.getSource(SNAP_INDICATOR_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (!snapSource) return;

      if (!payload?.snappingActive) {
        snapSource.setData({ type: 'FeatureCollection', features: [] });
        return;
      }

      const activeKeyframes = payload.project.territoryKeyframes.filter(
        (kf) =>
          kf.startTime <= payload.currentTime &&
          payload.currentTime <= kf.endTime
      );
      const borderLines = extractBorderLines(activeKeyframes);
      const result = snapCoordinateToLines(
        [e.lngLat.lng, e.lngLat.lat],
        borderLines,
        22
      );

      snapSource.setData({
        type: 'FeatureCollection',
        features: result.snapped
          ? [
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: result.coord },
                properties: {},
              },
            ]
          : [],
      });
    });
  }

  private refreshTerritoryLayer(payload: MapSyncPayload): void {
    this.morphManager.precomputeForKeyframes(
      payload.project.territoryKeyframes
    );

    const hiddenKfSet = new Set(payload.hiddenKeyframeIds ?? []);
    const activeResolved = resolveKeyframesAtTime(
      payload.project.territoryKeyframes,
      payload.currentTime,
      {
        isScrubbing: payload.isScrubbing,
        precompute: this.morphManager,
      }
    ).filter((kf) => !hiddenKfSet.has(kf.id));

    // 접경한 CORE 세력들이 모핑/전환 중 겹칠 때 인접 세력의 국경도 함께 밀려나도록 자동 보정
    const nonOverlapping = resolveOverlappingCoreKeyframes(activeResolved);

    const resolvedKeyframes = nonOverlapping.map((kf) => {
      if (payload.clipToCoastline === false || !isLandMaskReady()) {
        return kf;
      }
      return {
        ...kf,
        geometry: clipTerritoryToCoastline(kf.geometry, kf.renderCacheKey),
      };
    });

    this.territoryLayer.update({
      entities: payload.project.entities,
      keyframes: resolvedKeyframes,
      currentTime: payload.currentTime,
      hiddenEntityIds: payload.hiddenEntityIds,
      showLabels: payload.showEntityLabels,
      selectedKeyframeId: payload.selectedKeyframeId,
      hoveredKeyframeId: this.hoveredKeyframeId,
      mergeCandidateIds: payload.mergeCandidateIds,
    });
  }

  public syncState(payload: MapSyncPayload): void {
    this.lastSyncPayload = payload;
    if (!this.isLoaded) {
      this.pendingSync = payload;
      return;
    }

    if (this.map.getLayer('modern-overlay-layer')) {
      this.map.setLayoutProperty(
        'modern-overlay-layer',
        'visibility',
        payload.showModernOverlay ? 'visible' : 'none'
      );
    }

    if (this.map.getLayer('historical-terrain-layer')) {
      this.map.setLayoutProperty(
        'historical-terrain-layer',
        'visibility',
        payload.showTerrain ? 'visible' : 'none'
      );
    }

    this.vertexEditor.setSnappingEnabled(Boolean(payload.snappingActive));
    this.imageOverlayLayer.update(payload.referenceImage ?? null);

    this.refreshTerritoryLayer(payload);

    this.cityLayer.update({
      cities: payload.project.cities ?? [],
      currentTime: payload.currentTime,
      visible: payload.showCityLabels,
    });

    this.battleLayer.update({
      entities: payload.project.entities,
      tacticalPaths: payload.project.tacticalPaths,
      battleNodes: payload.project.battleNodes,
      currentTime: payload.currentTime,
      visible: payload.showBattleMarkers,
      showBattleLabels: payload.showBattleLabels,
      selectedTacticalPathId: payload.selectedTacticalPathId,
    });

    this.eventPinLayer.update({
      eventPins: payload.project.eventPins,
      currentTime: payload.currentTime,
      visible: payload.showEventPins,
    });

    if (payload.applyCameraScript && payload.project.cameraKeyframes.length > 0) {
      const cam = interpolateCamera(
        payload.project.cameraKeyframes,
        payload.currentTime
      );
      if (cam) {
        this.map.jumpTo({
          center: cam.center,
          zoom: cam.zoom,
          bearing: cam.bearing,
          pitch: cam.pitch,
        });
      }
    }
  }

  public setBaseMapStyle(
    styleId: BaseMapStyleId,
    showModernOverlay: boolean,
    showTerrain: boolean
  ): void {
    if (this.currentStyleId === styleId) return;
    this.currentStyleId = styleId;
    this.isLoaded = false;
    this.map.setStyle(
      createHistoricalBasemapStyle(styleId, { showModernOverlay, showTerrain })
    );
    this.map.once('style.load', () => {
      this.isLoaded = true;
      this.initCustomLayers();
      this.vertexEditor.reattachAfterStyleLoad();
      const toSync = this.pendingSync ?? this.lastSyncPayload;
      if (toSync) {
        this.syncState(toSync);
        this.pendingSync = null;
      }
    });
  }

  public setDrawMode(
    enabled: boolean,
    tool: EditorTool = 'select',
    keepDrawnFeatures = false
  ): void {
    if (!this.isLoaded) return;
    this.drawManager.setKeepDrawnFeatures(keepDrawnFeatures);
    this.drawManager.setEnabled(enabled);
    if (enabled) {
      this.drawManager.setTool(tool);
    }
  }

  public setQuizComparison(
    drawn: TerritoryGeometry | null,
    target: TerritoryGeometry | null
  ): void {
    const src = this.map.getSource(QUIZ_COMPARE_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    if (!src) return;
    const features = [];
    if (target) {
      features.push({
        type: 'Feature' as const,
        geometry: target,
        properties: { role: 'target' },
      });
    }
    if (drawn) {
      features.push({
        type: 'Feature' as const,
        geometry: drawn,
        properties: { role: 'drawn' },
      });
    }
    src.setData({ type: 'FeatureCollection', features });
  }

  public clearQuizComparison(): void {
    this.setQuizComparison(null, null);
  }

  public getLatestDrawnPolygon(): Polygon | null {
    return this.drawManager.getLatestPolygon();
  }

  public startVertexEdit(geometry: TerritoryGeometry): void {
    if (!this.isLoaded) return;
    this.vertexEditor.start(geometry);
  }

  public finishVertexEdit(): TerritoryGeometry | null {
    return this.vertexEditor.finish();
  }

  public cancelVertexEdit(): void {
    this.vertexEditor.cancel();
  }

  public clearDrawnShapes(): void {
    this.drawManager.clear();
  }

  public flyTo(center: [number, number], zoom = 6): void {
    this.map.flyTo({ center, zoom, duration: 900 });
  }

  public getCameraState(): CameraState {
    const c = this.map.getCenter();
    return {
      center: [Number(c.lng.toFixed(4)), Number(c.lat.toFixed(4))],
      zoom: Number(this.map.getZoom().toFixed(2)),
      bearing: Number(this.map.getBearing().toFixed(1)),
      pitch: Number(this.map.getPitch().toFixed(1)),
    };
  }

  public applyCameraState(cam: CameraState): void {
    this.map.flyTo({
      center: cam.center,
      zoom: cam.zoom,
      bearing: cam.bearing,
      pitch: cam.pitch,
      duration: 650,
    });
  }

  public resize(): void {
    this.map.resize();
  }

  public setBezierPenMode(enabled: boolean, subMode: PenSubMode = 'auto'): void {
    if (!this.isLoaded) return;
    this.bezierPen.setSubMode(subMode);
    this.bezierPen.setEnabled(enabled);
  }

  public undoBezierAnchor(): void {
    this.bezierPen.undoLastAnchor();
  }

  public finishBezierPath(): boolean {
    return this.bezierPen.finish();
  }

  public cancelBezierPath(): void {
    this.bezierPen.cancel();
  }

  public getViewportSpan(): {
    center: [number, number];
    halfWidthDeg: number;
    halfHeightDeg: number;
  } {
    const bounds = this.map.getBounds();
    const center = this.map.getCenter();
    const halfWidthDeg = Math.max(
      0.2,
      ((bounds.getEast() - bounds.getWest()) * 0.65) / 2
    );
    const halfHeightDeg = Math.max(
      0.2,
      ((bounds.getNorth() - bounds.getSouth()) * 0.65) / 2
    );
    return {
      center: [Number(center.lng.toFixed(4)), Number(center.lat.toFixed(4))],
      halfWidthDeg: Number(halfWidthDeg.toFixed(4)),
      halfHeightDeg: Number(halfHeightDeg.toFixed(4)),
    };
  }

  public destroy(): void {
    this.vertexEditor.destroy();
    this.imageOverlayLayer.destroy();
    this.bezierPen.destroy();
    this.morphManager.destroy();
    this.drawManager.destroy();
    this.map.remove();
  }
}
