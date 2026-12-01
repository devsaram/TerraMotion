import { useEffect, useRef } from 'react';
import type { Polygon } from 'geojson';
import { MapController } from '@/engine/map/MapController';
import { TimelineLoop } from '@/engine/animation/TimelineLoop';
import { computeLabelAnchor } from '@/engine/gis/spatialOps';
import {
  useAppStore,
  useEditorStore,
  useLayerStore,
  useQuizStore,
  useTimelineStore,
} from '@/store';
import type { SelectionTarget } from '@/types';

interface MapCanvasProps {
  onControllerReady?: (controller: MapController | null) => void;
  onQuizTerritoryPick?: (keyframeId: string) => void;
}

export function MapCanvas({
  onControllerReady,
  onQuizTerritoryPick,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MapController | null>(null);
  const onQuizTerritoryPickRef = useRef(onQuizTerritoryPick);
  onQuizTerritoryPickRef.current = onQuizTerritoryPick;

  const mode = useAppStore((s) => s.mode);
  const project = useAppStore((s) => s.project);
  const selection = useAppStore((s) => s.selection);

  const currentTime = useTimelineStore((s) => s.currentTime);
  const isPlaying = useTimelineStore((s) => s.isPlaying);
  const playbackSpeed = useTimelineStore((s) => s.playbackSpeed);
  const isScrubbing = useTimelineStore((s) => s.isScrubbing);
  const cameraScriptingEnabled = useTimelineStore(
    (s) => s.cameraScriptingEnabled
  );

  const baseMapStyle = useLayerStore((s) => s.baseMapStyle);
  const showModernOverlay = useLayerStore((s) => s.showModernOverlay);
  const showTerrain = useLayerStore((s) => s.showTerrain);
  const showEntityLabels = useLayerStore((s) => s.showEntityLabels);
  const showCityLabels = useLayerStore((s) => s.showCityLabels);
  const showBattleMarkers = useLayerStore((s) => s.showBattleMarkers);
  const showEventPins = useLayerStore((s) => s.showEventPins);
  const hiddenEntityIds = useLayerStore((s) => s.hiddenEntityIds);

  const activeTool = useEditorStore((s) => s.activeTool);
  const quizIndex = useQuizStore((s) => s.currentIndex);

  // 1. Mount MapController once
  useEffect(() => {
    if (!containerRef.current) return;

    const controller = new MapController(containerRef.current, baseMapStyle, {
      onSelectFeature: (target: SelectionTarget) => {
        const appState = useAppStore.getState();
        const timelineState = useTimelineStore.getState();

        // 퀴즈 모드: 영토 클릭 판정
        if (appState.mode === 'quiz') {
          if (target.kind === 'territory') {
            onQuizTerritoryPickRef.current?.(target.id);
          }
          return;
        }

        // 뷰어 모드: 클릭 시 애니메이션 자동 일시정지 + 상세 드로어 표시 (Section 4.1)
        if (appState.mode === 'viewer') {
          timelineState.pause();
          appState.selectTarget(target, true);
          return;
        }

        // 에디터 모드: 객체 선택 (인스펙터 표시)
        appState.selectTarget(target, false);
      },
      onDrawPolygonComplete: (polygon: Polygon) => {
        const appState = useAppStore.getState();
        if (appState.mode !== 'editor') return;

        const firstEntity = appState.project.entities[0];
        if (!firstEntity) return;

        const now = Math.round(useTimelineStore.getState().currentTime);
        useEditorStore.getState().pushUndoSnapshot(appState.project);
        appState.upsertTerritoryKeyframe({
          id: `kf-custom-${Date.now()}`,
          entityId: firstEntity.id,
          startTime: now,
          endTime: Math.min(appState.project.timeRange.end, now + 50),
          geometry: polygon,
          status: 'CORE',
          transitionType: 'MORPH',
          labelAnchor: computeLabelAnchor(polygon),
        });
      },
    });

    controllerRef.current = controller;
    onControllerReady?.(controller);

    const observer = new ResizeObserver(() => controller.resize());
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      controller.destroy();
      controllerRef.current = null;
      onControllerReady?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Sync base map style changes
  useEffect(() => {
    controllerRef.current?.setBaseMapStyle(
      baseMapStyle,
      showModernOverlay,
      showTerrain
    );
  }, [baseMapStyle, showModernOverlay, showTerrain]);

  // 3. Sync layers, time, and camera to MapController
  useEffect(() => {
    const activeQuiz =
      mode === 'quiz' ? project.quizItems[quizIndex] : undefined;
    const hideLabelsInQuiz =
      activeQuiz?.hiddenLayers.includes('entityLabels') ?? false;
    const hidePinsInQuiz =
      activeQuiz?.hiddenLayers.includes('eventPins') ?? false;
    const hideBattleLabelsInQuiz =
      activeQuiz?.hiddenLayers.includes('battleLabels') ?? false;

    controllerRef.current?.syncState({
      project,
      currentTime,
      showModernOverlay,
      showTerrain,
      showEntityLabels: showEntityLabels && !hideLabelsInQuiz,
      showCityLabels: showCityLabels && !hideLabelsInQuiz,
      showBattleMarkers,
      showEventPins: showEventPins && !hidePinsInQuiz,
      showBattleLabels: !hideBattleLabelsInQuiz,
      hiddenEntityIds,
      selectedKeyframeId:
        selection?.kind === 'territory' ? selection.id : null,
      applyCameraScript:
        mode === 'viewer' && cameraScriptingEnabled && isPlaying && !isScrubbing,
    });
  }, [
    mode,
    project,
    currentTime,
    showModernOverlay,
    showTerrain,
    showEntityLabels,
    showCityLabels,
    showBattleMarkers,
    showEventPins,
    hiddenEntityIds,
    selection,
    cameraScriptingEnabled,
    isPlaying,
    isScrubbing,
    quizIndex,
  ]);

  // 4. Sync Terra Draw mode (Editor or DRAW_BORDER quiz)
  useEffect(() => {
    const activeQuiz =
      mode === 'quiz' ? project.quizItems[quizIndex] : undefined;
    const isDrawQuiz = activeQuiz?.type === 'DRAW_BORDER';

    if (mode === 'editor') {
      const drawTools = activeTool === 'pen' || activeTool === 'freehand' || activeTool === 'select';
      controllerRef.current?.setDrawMode(drawTools, activeTool);
    } else if (isDrawQuiz) {
      controllerRef.current?.setDrawMode(true, 'pen');
    } else {
      controllerRef.current?.setDrawMode(false);
    }
  }, [mode, activeTool, project.quizItems, quizIndex]);

  // 5. Timeline requestAnimationFrame playback loop
  useEffect(() => {
    if (!isPlaying) return;

    const loop = new TimelineLoop((deltaSeconds) => {
      const { currentTime: t, timeRange, setCurrentTime, pause } =
        useTimelineStore.getState();
      const speed = useAppStore.getState().project.defaultSpeed * playbackSpeed;
      const nextTime = t + deltaSeconds * speed;
      if (nextTime >= timeRange.end) {
        setCurrentTime(timeRange.end);
        pause();
      } else {
        setCurrentTime(nextTime);
      }
    });

    loop.start();
    return () => loop.stop();
  }, [isPlaying, playbackSpeed]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full bg-slate-900"
      data-testid="terramotion-map-canvas"
    />
  );
}
