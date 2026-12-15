import { useEffect, useRef } from 'react';
import type { LineString, Polygon } from 'geojson';
import { MapController } from '@/engine/map/MapController';
import { TimelineLoop } from '@/engine/animation/TimelineLoop';
import {
  computeLabelAnchor,
  countPolygonVertices,
  extractBorderLines,
  mergeTerritories,
  simplifyTerritory,
  snapPolygonToLines,
  splitTerritoryByLine,
  syncAdjacentTerritoryBorders,
} from '@/engine/gis/spatialOps';
import {
  clipTerritoryToCoastline,
  isLandMaskReady,
} from '@/engine/gis/coastlineClipper';
import {
  useAppStore,
  useEditorStore,
  useLayerStore,
  useQuizStore,
  useTimelineStore,
} from '@/store';
import type { SelectionTarget, TerritoryKeyframe } from '@/types';

interface MapCanvasProps {
  onControllerReady?: (controller: MapController | null) => void;
  onQuizTerritoryPick?: (keyframeId: string) => void;
}

function flashEditorToast(msg: string) {
  useEditorStore.getState().setStatusMessage(msg);
  window.setTimeout(() => {
    if (useEditorStore.getState().statusMessage === msg) {
      useEditorStore.getState().setStatusMessage(null);
    }
  }, 3200);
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
  const clipToCoastline = useLayerStore((s) => s.clipToCoastline);
  const hiddenEntityIds = useLayerStore((s) => s.hiddenEntityIds);

  const activeTool = useEditorStore((s) => s.activeTool);
  const penSubMode = useEditorStore((s) => s.penSubMode);
  const snappingEnabled = useEditorStore((s) => s.snappingEnabled);
  const referenceImage = useEditorStore((s) => s.referenceImage);
  const mergeCandidateIds = useEditorStore((s) => s.mergeCandidateIds);
  const editingVerticesKeyframeId = useEditorStore(
    (s) => s.editingVerticesKeyframeId
  );
  const quizIndex = useQuizStore((s) => s.currentIndex);
  const quizResults = useQuizStore((s) => s.results);
  const quizDrawTool = useQuizStore((s) => s.drawTool);

  // 1. Mount MapController once
  useEffect(() => {
    if (!containerRef.current) return;

    const controller = new MapController(
      containerRef.current,
      baseMapStyle,
      {
        onReferenceImageTransform: (patch) => {
          useEditorStore.getState().updateReferenceImage(patch);
        },
      onSelectFeature: (target: SelectionTarget) => {
        const appState = useAppStore.getState();
        const timelineState = useTimelineStore.getState();
        const editorState = useEditorStore.getState();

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

        // 에디터 모드: 잠긴 세력은 편집 차단
        if (target.kind === 'territory') {
          const kf = appState.project.territoryKeyframes.find(
            (k) => k.id === target.id
          );
          if (
            kf &&
            useLayerStore.getState().lockedEntityIds.includes(kf.entityId)
          ) {
            flashEditorToast('잠금 상태인 세력은 편집할 수 없습니다.');
            return;
          }

          // Merge(합치기) 모드: 2개 영토 선택 시 Turf.js Boolean Union 실행
          if (editorState.activeTool === 'merge') {
            const nextCandidates = editorState.toggleMergeCandidate(target.id);
            if (nextCandidates.length === 1) {
              flashEditorToast('병합할 두 번째 인접 영토를 클릭하세요 (1/2)');
              return;
            }
            if (nextCandidates.length === 2) {
              const kfA = appState.project.territoryKeyframes.find(
                (k) => k.id === nextCandidates[0]
              );
              const kfB = appState.project.territoryKeyframes.find(
                (k) => k.id === nextCandidates[1]
              );
              if (kfA && kfB) {
                const mergedGeom = mergeTerritories(kfA.geometry, kfB.geometry);
                if (mergedGeom) {
                  editorState.pushUndoSnapshot(appState.project);
                  const mergedKeyframe: TerritoryKeyframe = {
                    ...kfA,
                    id: `kf-merged-${Date.now()}`,
                    startTime: Math.min(kfA.startTime, kfB.startTime),
                    endTime: Math.max(kfA.endTime, kfB.endTime),
                    geometry: mergedGeom,
                    labelAnchor: computeLabelAnchor(mergedGeom),
                  };
                  appState.replaceTerritoryKeyframes(
                    [kfA.id, kfB.id],
                    [mergedKeyframe]
                  );
                  editorState.clearMergeCandidates();
                  flashEditorToast('선택한 2개 영토가 하나로 병합되었습니다.');
                } else {
                  editorState.clearMergeCandidates();
                  flashEditorToast('영토 병합에 실패했습니다.');
                }
              }
              return;
            }
          }
        }

        // 에디터 기본 선택 모드
        appState.selectTarget(target, false);
      },

      onDrawPolygonComplete: (polygon: Polygon, sourceMode) => {
        const appState = useAppStore.getState();
        if (appState.mode !== 'editor') return;

        const editorState = useEditorStore.getState();
        const now = Math.round(useTimelineStore.getState().currentTime);
        const targetEntity =
          appState.project.entities.find(
            (e) => e.id === editorState.activeEntityId
          ) ?? appState.project.entities[0];
        if (!targetEntity) return;

        let finalPolygon: Polygon = polygon;
        const notes: string[] = [];

        // 1) 자유곡선(Freehand) 자동 정점 단순화 (Section 3.2)
        if (sourceMode === 'freehand') {
          const beforeCount = countPolygonVertices(finalPolygon);
          const simplified = simplifyTerritory(
            finalPolygon,
            editorState.freehandSimplifyTolerance
          );
          if (simplified.type === 'Polygon') {
            finalPolygon = simplified;
            const afterCount = countPolygonVertices(finalPolygon);
            notes.push(`정점 단순화 ${beforeCount}→${afterCount}`);
          }
        }

        // 2) 인접 국경선 자석 스내핑 적용 (Section 3.2)
        if (editorState.snappingEnabled) {
          const activeKeyframes = appState.project.territoryKeyframes.filter(
            (kf) => kf.startTime <= now && now <= kf.endTime
          );
          const refLines = extractBorderLines(activeKeyframes);
          const snapped = snapPolygonToLines(finalPolygon, refLines, 22);
          finalPolygon = snapped.polygon;
          if (snapped.snappedCount > 0) {
            notes.push(`국경 스냅 ${snapped.snappedCount}점`);
          }
        }

        // 3) 전 세계 50m 해안선 자동 클리핑 적용
        let finalGeometry: TerritoryKeyframe['geometry'] = finalPolygon;
        if (editorState.coastlineClipEnabled && isLandMaskReady()) {
          finalGeometry = clipTerritoryToCoastline(finalPolygon);
          notes.push('해안선 클리핑');
        }

        const newKf: TerritoryKeyframe = {
          id: `kf-custom-${Date.now()}`,
          entityId: targetEntity.id,
          startTime: now,
          endTime: Math.min(appState.project.timeRange.end, now + 60),
          geometry: finalGeometry,
          status: 'CORE',
          transitionType: 'MORPH',
          labelAnchor: computeLabelAnchor(finalGeometry),
        };

        editorState.pushUndoSnapshot(appState.project);

        // 4) 접경 인접 세력 국경 자동 연동 (겹친 타 세력 영토를 새 국경선에 맞춰 자동 절단)
        if (editorState.sharedBorderSyncEnabled) {
          const { updatedNeighbors, removedNeighborIds } =
            syncAdjacentTerritoryBorders(
              newKf,
              appState.project.territoryKeyframes,
              { lockedEntityIds: useLayerStore.getState().lockedEntityIds }
            );
          const affectedCount =
            updatedNeighbors.length + removedNeighborIds.length;
          if (affectedCount > 0) {
            appState.replaceTerritoryKeyframes(
              [
                ...updatedNeighbors.map((n) => n.id),
                ...removedNeighborIds,
              ],
              [newKf, ...updatedNeighbors]
            );
            notes.push(`인접 ${affectedCount}개 세력 국경 연동`);
          } else {
            appState.upsertTerritoryKeyframe(newKf);
          }
        } else {
          appState.upsertTerritoryKeyframe(newKf);
        }

        appState.selectTarget({ kind: 'territory', id: newKf.id }, false);
        flashEditorToast(
          `${targetEntity.name} 영토 생성 완료${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`
        );
      },

      onMapClickCoordinate: (coord: [number, number]) => {
        const appState = useAppStore.getState();
        const editorState = useEditorStore.getState();
        if (appState.mode !== 'editor' || editorState.activeTool !== 'battle') {
          return;
        }
        const now = Math.round(useTimelineStore.getState().currentTime);
        const campaignId = appState.project.campaigns[0]?.id ?? 'camp-custom';
        const newBattleId = `battle-${Date.now()}`;
        editorState.pushUndoSnapshot(appState.project);
        appState.upsertBattleNode({
          id: newBattleId,
          campaignId,
          name: `새 전투 (${now})`,
          coordinate: coord,
          startTime: now,
          endTime: Math.min(appState.project.timeRange.end, now + 10),
          winnerEntityId: editorState.activeEntityId || appState.project.entities[0]?.id,
          summary: '전투 요약 정보를 인스펙터에서 입력하세요.',
        });
        appState.selectTarget({ kind: 'battle', id: newBattleId }, false);
        editorState.setActiveTool('select');
        flashEditorToast('교전 마커가 추가되었습니다. 우측 인스펙터에서 세부 정보를 편집하세요.');
      },

      onDrawLineComplete: (line: LineString) => {
        const appState = useAppStore.getState();
        const editorState = useEditorStore.getState();
        if (appState.mode !== 'editor') return;

        // 작전 화살표 / 유닛 이동 경로 생성 (Section 3.4)
        if (editorState.activeTool === 'arrow' || editorState.activeTool === 'unit') {
          const now = Math.round(useTimelineStore.getState().currentTime);
          const entityId =
            editorState.activeEntityId || appState.project.entities[0]?.id;
          if (!entityId || line.coordinates.length < 2) return;

          const newPathId = `path-${Date.now()}`;
          editorState.pushUndoSnapshot(appState.project);
          appState.upsertTacticalPath({
            id: newPathId,
            campaignId: appState.project.campaigns[0]?.id ?? 'camp-custom',
            entityId,
            coordinates: line.coordinates.map(([lng, lat]) => [lng, lat]),
            startTime: now,
            endTime: Math.min(appState.project.timeRange.end, now + 12),
            arrowStyle: 'ADVANCE',
            unitType: editorState.activeTool === 'unit' ? 'CAVALRY' : 'INFANTRY',
          });
          appState.selectTarget({ kind: 'tacticalPath', id: newPathId }, false);
          editorState.setActiveTool('select');
          flashEditorToast('작전 화살표 및 유닛 경로가 생성되었습니다.');
          return;
        }

        if (editorState.activeTool !== 'split') {
          return;
        }

        const now = useTimelineStore.getState().currentTime;
        const lockedSet = new Set(useLayerStore.getState().lockedEntityIds);
        const activeKeyframes = appState.project.territoryKeyframes.filter(
          (kf) =>
            kf.startTime <= now &&
            now <= kf.endTime &&
            !lockedSet.has(kf.entityId)
        );

        // 현재 선택된 영토가 있으면 우선 시도, 없으면 활성 영토 중 절단선과 교차하는 첫 영토 분할
        const orderedTargets = [...activeKeyframes].sort((a, b) => {
          const selId =
            appState.selection?.kind === 'territory'
              ? appState.selection.id
              : null;
          if (a.id === selId) return -1;
          if (b.id === selId) return 1;
          return 0;
        });

        for (const targetKf of orderedTargets) {
          const pieces = splitTerritoryByLine(targetKf.geometry, line);
          if (pieces.length >= 2) {
            editorState.pushUndoSnapshot(appState.project);
            const newKeyframes: TerritoryKeyframe[] = pieces.map(
              (poly, idx) => ({
                ...targetKf,
                id: `${targetKf.id}-split-${Date.now()}-${idx}`,
                geometry: poly,
                labelAnchor: computeLabelAnchor(poly),
              })
            );
            appState.replaceTerritoryKeyframes([targetKf.id], newKeyframes);
            flashEditorToast(
              `영토가 ${pieces.length}개 구역으로 분할되었습니다.`
            );
            return;
          }
        }

        flashEditorToast(
          '절단선이 영토를 완전히 가로지르지 않아 분할되지 않았습니다.'
        );
      },
      },
      useAppStore.getState().project.initialView
    );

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

  // 2-b. 프로젝트 전환 시 초기 배경 지역(initialView)으로 지도 자동 이동
  const lastProjectIdRef = useRef<string>(project.id);
  useEffect(() => {
    if (lastProjectIdRef.current !== project.id) {
      lastProjectIdRef.current = project.id;
      if (project.initialView) {
        controllerRef.current?.flyTo(
          project.initialView.center,
          project.initialView.zoom
        );
      }
    }
  }, [project.id, project.initialView]);

  // 3. Sync layers, time, snapping, and camera to MapController
  useEffect(() => {
    const activeQuiz =
      mode === 'quiz' ? project.quizItems[quizIndex] : undefined;
    const hideLabelsInQuiz =
      activeQuiz?.hiddenLayers.includes('entityLabels') ?? false;
    const hidePinsInQuiz =
      activeQuiz?.hiddenLayers.includes('eventPins') ?? false;
    const hideBattleLabelsInQuiz =
      activeQuiz?.hiddenLayers.includes('battleLabels') ?? false;
    const hasAnsweredActiveQuiz = activeQuiz
      ? quizResults.some((r) => r.quizItemId === activeQuiz.id)
      : false;
    // DRAW_BORDER 퀴즈 중 채점 전에는 정답 영토 폴리곤을 숨겨 백지도 챌린지 구현
    const hiddenKeyframeIds =
      activeQuiz?.type === 'DRAW_BORDER' && !hasAnsweredActiveQuiz
        ? [activeQuiz.targetKeyframeOrNodeId]
        : [];

    const snappingActive =
      mode === 'editor' &&
      snappingEnabled &&
      (activeTool === 'pen' ||
        activeTool === 'freehand' ||
        editingVerticesKeyframeId !== null);

    controllerRef.current?.syncState({
      project,
      currentTime,
      isScrubbing,
      showModernOverlay,
      showTerrain,
      showEntityLabels: showEntityLabels && !hideLabelsInQuiz,
      showCityLabels: showCityLabels && !hideLabelsInQuiz,
      showBattleMarkers,
      showEventPins: showEventPins && !hidePinsInQuiz,
      clipToCoastline,
      showBattleLabels: !hideBattleLabelsInQuiz,
      hiddenEntityIds,
      hiddenKeyframeIds,
      selectedKeyframeId:
        selection?.kind === 'territory' ? selection.id : null,
      selectedTacticalPathId:
        selection?.kind === 'tacticalPath' ? selection.id : null,
      mergeCandidateIds: mode === 'editor' ? mergeCandidateIds : [],
      snappingActive,
      referenceImage: mode === 'editor' ? referenceImage : null,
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
    clipToCoastline,
    hiddenEntityIds,
    selection,
    mergeCandidateIds,
    snappingEnabled,
    referenceImage,
    activeTool,
    editingVerticesKeyframeId,
    cameraScriptingEnabled,
    isPlaying,
    isScrubbing,
    quizIndex,
    quizResults,
  ]);

  // 4. Sync Adobe Bezier Pen & Terra Draw modes
  useEffect(() => {
    const activeQuiz =
      mode === 'quiz' ? project.quizItems[quizIndex] : undefined;
    const isDrawQuiz = activeQuiz?.type === 'DRAW_BORDER';

    if (mode === 'editor') {
      const useBezierPen =
        activeTool === 'pen' && editingVerticesKeyframeId === null;
      controllerRef.current?.setBezierPenMode(useBezierPen, penSubMode);

      const needsTerraDraw =
        !useBezierPen &&
        editingVerticesKeyframeId === null &&
        (activeTool === 'freehand' ||
          activeTool === 'split' ||
          activeTool === 'arrow' ||
          activeTool === 'unit');
      controllerRef.current?.setDrawMode(needsTerraDraw, activeTool, false);
    } else if (isDrawQuiz) {
      controllerRef.current?.setBezierPenMode(false);
      controllerRef.current?.setDrawMode(true, quizDrawTool, true);
    } else {
      controllerRef.current?.setBezierPenMode(false);
      controllerRef.current?.setDrawMode(false);
    }
  }, [
    mode,
    activeTool,
    penSubMode,
    editingVerticesKeyframeId,
    project.quizItems,
    quizIndex,
    quizDrawTool,
  ]);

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
