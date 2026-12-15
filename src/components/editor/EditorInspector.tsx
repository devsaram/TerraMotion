import { Check, Copy, Edit3, Minimize2, Trash2, Video, Waves, X } from 'lucide-react';
import { useAppStore, useEditorStore, useLayerStore } from '@/store';
import type { MapController } from '@/engine/map/MapController';
import type {
  ArrowStyle,
  CameraEasing,
  TerritoryStatus,
  TransitionType,
  UnitType,
} from '@/types';
import {
  computeLabelAnchor,
  countPolygonVertices,
  simplifyTerritory,
  syncAdjacentTerritoryBorders,
} from '@/engine/gis/spatialOps';
import {
  clipTerritoryToCoastline,
  isLandMaskReady,
} from '@/engine/gis/coastlineClipper';
import { YearInput } from '@/components/common/YearInput';

interface EditorInspectorProps {
  mapController: MapController | null;
}

export function EditorInspector({ mapController }: EditorInspectorProps) {
  const project = useAppStore((s) => s.project);
  const selection = useAppStore((s) => s.selection);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const updateEntity = useAppStore((s) => s.updateEntity);
  const upsertTerritoryKeyframe = useAppStore((s) => s.upsertTerritoryKeyframe);
  const replaceTerritoryKeyframes = useAppStore(
    (s) => s.replaceTerritoryKeyframes
  );
  const deleteTerritoryKeyframe = useAppStore((s) => s.deleteTerritoryKeyframe);
  const upsertCameraKeyframe = useAppStore((s) => s.upsertCameraKeyframe);
  const deleteCameraKeyframe = useAppStore((s) => s.deleteCameraKeyframe);
  const upsertTacticalPath = useAppStore((s) => s.upsertTacticalPath);
  const deleteTacticalPath = useAppStore((s) => s.deleteTacticalPath);
  const upsertBattleNode = useAppStore((s) => s.upsertBattleNode);
  const deleteBattleNode = useAppStore((s) => s.deleteBattleNode);

  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);
  const editingVerticesKeyframeId = useEditorStore(
    (s) => s.editingVerticesKeyframeId
  );
  const setEditingVerticesKeyframeId = useEditorStore(
    (s) => s.setEditingVerticesKeyframeId
  );
  const setStatusMessage = useEditorStore((s) => s.setStatusMessage);

  if (!selection) {
    return (
      <aside className="flex w-72 shrink-0 flex-col border-l border-slate-800 bg-slate-950 p-4 text-xs text-slate-400">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          인스펙터
        </div>
        <p className="mt-4 leading-relaxed">
          지도 위의 영토, 전투 마커 또는 좌측 레이어 트리에서 세력을 선택하면
          속성을 편집할 수 있습니다.
        </p>
      </aside>
    );
  }

  if (selection.kind === 'entity') {
    const entity = project.entities.find((e) => e.id === selection.id);
    if (!entity) return null;

    return (
      <aside className="w-72 shrink-0 overflow-y-auto border-l border-slate-800 bg-slate-950 p-4 space-y-4">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          세력 속성
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">국가/세력명</span>
          <input
            type="text"
            value={entity.name}
            onChange={(e) => {
              pushUndoSnapshot(project);
              updateEntity(entity.id, { name: e.target.value });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">약칭 (지도 라벨)</span>
          <input
            type="text"
            value={entity.shortName}
            onChange={(e) => {
              pushUndoSnapshot(project);
              updateEntity(entity.id, { shortName: e.target.value });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">대표 색상</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={entity.color}
              onChange={(e) => {
                pushUndoSnapshot(project);
                updateEntity(entity.id, { color: e.target.value });
              }}
              className="h-8 w-12 cursor-pointer rounded border border-slate-700 bg-slate-900"
            />
            <span className="font-mono text-slate-300">{entity.color}</span>
          </div>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">건국 연도</span>
            <YearInput
              value={entity.lifespan.start}
              onChange={(yr) => {
                pushUndoSnapshot(project);
                updateEntity(entity.id, {
                  lifespan: { ...entity.lifespan, start: yr },
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">멸망 연도</span>
            <YearInput
              value={entity.lifespan.end}
              onChange={(yr) => {
                pushUndoSnapshot(project);
                updateEntity(entity.id, {
                  lifespan: { ...entity.lifespan, end: yr },
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">설명</span>
          <textarea
            rows={3}
            value={entity.description ?? ''}
            onChange={(e) => {
              pushUndoSnapshot(project);
              updateEntity(entity.id, { description: e.target.value });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
        </label>
      </aside>
    );
  }

  if (selection.kind === 'territory') {
    const kf = project.territoryKeyframes.find((k) => k.id === selection.id);
    if (!kf) return null;

    const isEditingThis = editingVerticesKeyframeId === kf.id;
    const vertexCount = countPolygonVertices(kf.geometry);

    const handleStartVertexEdit = () => {
      setEditingVerticesKeyframeId(kf.id);
      mapController?.startVertexEdit(kf.geometry);
      setStatusMessage(
        '흰색 정점=이동 · 하늘색 베지어 핸들=곡률 조절 · 초록 중간점=정점 추가 · 우클릭=삭제'
      );
    };

    const handleApplyVertexEdit = () => {
      const updated = mapController?.finishVertexEdit();
      setEditingVerticesKeyframeId(null);
      if (updated) {
        pushUndoSnapshot(project);
        const updatedKf = {
          ...kf,
          geometry: updated,
          labelAnchor: computeLabelAnchor(updated),
        };

        if (useEditorStore.getState().sharedBorderSyncEnabled) {
          const { updatedNeighbors, removedNeighborIds } =
            syncAdjacentTerritoryBorders(
              updatedKf,
              project.territoryKeyframes,
              {
                previousGeometry: kf.geometry,
                lockedEntityIds: useLayerStore.getState().lockedEntityIds,
              }
            );
          const affected =
            updatedNeighbors.length + removedNeighborIds.length;
          if (affected > 0) {
            replaceTerritoryKeyframes(
              [
                kf.id,
                ...updatedNeighbors.map((n) => n.id),
                ...removedNeighborIds,
              ],
              [updatedKf, ...updatedNeighbors]
            );
            setStatusMessage(
              `정점 수정 및 인접 ${affected}개 세력 국경 자동 연동 완료`
            );
            window.setTimeout(() => setStatusMessage(null), 2800);
            return;
          }
        }

        upsertTerritoryKeyframe(updatedKf);
        setStatusMessage('정점 수정 사항이 영토 키프레임에 반영되었습니다.');
        window.setTimeout(() => setStatusMessage(null), 2500);
      }
    };

    const handleCancelVertexEdit = () => {
      mapController?.cancelVertexEdit();
      setEditingVerticesKeyframeId(null);
      setStatusMessage(null);
    };

    const handleSimplify = () => {
      const simplified = simplifyTerritory(kf.geometry, 0.03);
      pushUndoSnapshot(project);
      upsertTerritoryKeyframe({
        ...kf,
        geometry: simplified,
        labelAnchor: computeLabelAnchor(simplified),
      });
      setStatusMessage(
        `정점 단순화 완료 (${vertexCount} → ${countPolygonVertices(simplified)}개)`
      );
      window.setTimeout(() => setStatusMessage(null), 2500);
    };

    const handleClipCoastline = () => {
      if (!isLandMaskReady()) {
        setStatusMessage('해안선 육지 마스크가 아직 로딩 중입니다.');
        return;
      }
      const clipped = clipTerritoryToCoastline(kf.geometry);
      pushUndoSnapshot(project);
      upsertTerritoryKeyframe({
        ...kf,
        geometry: clipped,
        labelAnchor: computeLabelAnchor(clipped),
      });
      setStatusMessage(
        `실제 해안선에 맞춰 클리핑 완료 (정점 ${countPolygonVertices(clipped)}개)`
      );
      window.setTimeout(() => setStatusMessage(null), 2600);
    };

    const handleDuplicate = () => {
      pushUndoSnapshot(project);
      const copy = {
        ...structuredClone(kf),
        id: `${kf.id}-copy-${Date.now()}`,
      };
      upsertTerritoryKeyframe(copy);
      selectTarget({ kind: 'territory', id: copy.id }, false);
    };

    return (
      <aside className="w-72 shrink-0 overflow-y-auto border-l border-slate-800 bg-slate-950 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            영토 키프레임 속성
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleDuplicate}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="키프레임 복제"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                pushUndoSnapshot(project);
                deleteTerritoryKeyframe(kf.id);
              }}
              className="rounded p-1 text-red-400 hover:bg-red-500/10"
              title="키프레임 삭제"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 지오메트리 편집 액션 */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>지오메트리 ({kf.geometry.type})</span>
            <span className="font-mono text-slate-300">정점 {vertexCount}개</span>
          </div>

          {!isEditingThis ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleStartVertexEdit}
                  className="flex items-center justify-center gap-1 rounded-lg bg-amber-400/15 px-2 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-400/25"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  정점 편집
                </button>
                <button
                  type="button"
                  onClick={handleSimplify}
                  className="flex items-center justify-center gap-1 rounded-lg bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  정점 단순화
                </button>
              </div>
              <button
                type="button"
                onClick={handleClipCoastline}
                className="flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
              >
                <Waves className="h-3.5 w-3.5" />
                실제 해안선에 맞추기 (영구 적용)
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleApplyVertexEdit}
                  className="flex items-center justify-center gap-1 rounded-lg bg-emerald-500 px-2 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <Check className="h-3.5 w-3.5" />
                  정점 적용
                </button>
                <button
                  type="button"
                  onClick={handleCancelVertexEdit}
                  className="flex items-center justify-center gap-1 rounded-lg bg-slate-800 px-2 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                  취소
                </button>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-400">
                <strong className="text-white">흰색 점</strong>=이동 ·{' '}
                <strong className="text-sky-300">하늘색 핸들</strong>=곡률 조절
                (Alt: 한쪽 꺾기) ·{' '}
                <strong className="text-emerald-300">초록 중간점</strong>=정점
                추가 · <strong className="text-red-300">우클릭</strong>=삭제
              </p>
            </div>
          )}
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">소속 세력</span>
          <select
            value={kf.entityId}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertTerritoryKeyframe({ ...kf, entityId: e.target.value });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          >
            {project.entities.map((ent) => (
              <option key={ent.id} value={ent.id}>
                {ent.name}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">시작 시점</span>
            <YearInput
              value={kf.startTime}
              onChange={(yr) => {
                pushUndoSnapshot(project);
                upsertTerritoryKeyframe({
                  ...kf,
                  startTime: yr,
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">종료 시점</span>
            <YearInput
              value={kf.endTime}
              onChange={(yr) => {
                pushUndoSnapshot(project);
                upsertTerritoryKeyframe({
                  ...kf,
                  endTime: yr,
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">영토 상태 (패턴/테두리)</span>
          <select
            value={kf.status}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertTerritoryKeyframe({
                ...kf,
                status: e.target.value as TerritoryStatus,
              });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          >
            <option value="CORE">CORE (본국 - 단색)</option>
            <option value="OCCUPIED">OCCUPIED (점령지 - 빗금)</option>
            <option value="DISPUTED">DISPUTED (분쟁지 - 교차 빗금)</option>
            <option value="UNCERTAIN">UNCERTAIN (불명확 국경 - 점선)</option>
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">전환 애니메이션</span>
          <select
            value={kf.transitionType}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertTerritoryKeyframe({
                ...kf,
                transitionType: e.target.value as TransitionType,
              });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          >
            <option value="MORPH">MORPH (국경 모핑)</option>
            <option value="FADE">FADE (페이드 전환)</option>
            <option value="INSTANT">INSTANT (즉시 전환)</option>
          </select>
        </label>
      </aside>
    );
  }

  if (selection.kind === 'tacticalPath') {
    const path = project.tacticalPaths.find((p) => p.id === selection.id);
    if (!path) return null;

    return (
      <aside className="w-72 shrink-0 overflow-y-auto border-l border-slate-800 bg-slate-950 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            작전 화살표 · 유닛 속성
          </span>
          <button
            type="button"
            onClick={() => {
              pushUndoSnapshot(project);
              deleteTacticalPath(path.id);
            }}
            className="rounded p-1 text-red-400 hover:bg-red-500/10"
            title="작전 경로 삭제"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">소속 세력</span>
          <select
            value={path.entityId}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertTacticalPath({ ...path, entityId: e.target.value });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          >
            {project.entities.map((ent) => (
              <option key={ent.id} value={ent.id}>
                {ent.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">화살표 스타일 프리셋</span>
          <select
            value={path.arrowStyle}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertTacticalPath({
                ...path,
                arrowStyle: e.target.value as ArrowStyle,
              });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          >
            <option value="ADVANCE">ADVANCE (진격 - 실선)</option>
            <option value="RETREAT">RETREAT (후퇴 - 점선)</option>
            <option value="FLANK">FLANK (우회/포위 - 곡선)</option>
            <option value="NAVAL">NAVAL (해상 이동 - 파란색)</option>
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">유닛 아이콘</span>
          <select
            value={path.unitType}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertTacticalPath({
                ...path,
                unitType: e.target.value as UnitType,
              });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          >
            <option value="INFANTRY">INFANTRY (보병 ✕)</option>
            <option value="CAVALRY">CAVALRY (기병 ／)</option>
            <option value="NAVAL">NAVAL (함대 ⚓)</option>
            <option value="DIVISION">DIVISION (사단 ◆)</option>
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">시작 시점</span>
            <YearInput
              value={path.startTime}
              onChange={(yr) => {
                pushUndoSnapshot(project);
                upsertTacticalPath({
                  ...path,
                  startTime: yr,
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">종료 시점</span>
            <YearInput
              value={path.endTime}
              onChange={(yr) => {
                pushUndoSnapshot(project);
                upsertTacticalPath({
                  ...path,
                  endTime: yr,
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">지휘관</span>
          <input
            type="text"
            value={path.commander ?? ''}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertTacticalPath({ ...path, commander: e.target.value });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
          />
        </label>
      </aside>
    );
  }

  if (selection.kind === 'battle') {
    const battle = project.battleNodes.find((b) => b.id === selection.id);
    if (!battle) return null;

    return (
      <aside className="w-72 shrink-0 overflow-y-auto border-l border-slate-800 bg-slate-950 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            교전(Battle) 마커 속성
          </span>
          <button
            type="button"
            onClick={() => {
              pushUndoSnapshot(project);
              deleteBattleNode(battle.id);
            }}
            className="rounded p-1 text-red-400 hover:bg-red-500/10"
            title="교전 삭제"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">전투명</span>
          <input
            type="text"
            value={battle.name}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertBattleNode({ ...battle, name: e.target.value });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">시작 시점</span>
            <YearInput
              value={battle.startTime}
              onChange={(yr) => {
                pushUndoSnapshot(project);
                upsertBattleNode({
                  ...battle,
                  startTime: yr,
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">종료 시점</span>
            <YearInput
              value={battle.endTime}
              onChange={(yr) => {
                pushUndoSnapshot(project);
                upsertBattleNode({
                  ...battle,
                  endTime: yr,
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">승리 세력</span>
          <select
            value={battle.winnerEntityId ?? ''}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertBattleNode({
                ...battle,
                winnerEntityId: e.target.value || undefined,
              });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          >
            <option value="">미상</option>
            {project.entities.map((ent) => (
              <option key={ent.id} value={ent.id}>
                {ent.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">전투 요약</span>
          <textarea
            rows={3}
            value={battle.summary}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertBattleNode({ ...battle, summary: e.target.value });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
        </label>
      </aside>
    );
  }

  if (selection.kind === 'camera') {
    const cam = project.cameraKeyframes.find((c) => c.id === selection.id);
    if (!cam) return null;

    return (
      <aside className="w-72 shrink-0 overflow-y-auto border-l border-slate-800 bg-slate-950 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-400">
            <Video className="h-3.5 w-3.5" />
            카메라 키프레임 속성
          </span>
          <button
            type="button"
            onClick={() => {
              pushUndoSnapshot(project);
              deleteCameraKeyframe(cam.id);
            }}
            className="rounded p-1 text-red-400 hover:bg-red-500/10"
            title="카메라 키프레임 삭제"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            const live = mapController?.getCameraState();
            if (!live) return;
            pushUndoSnapshot(project);
            upsertCameraKeyframe({ ...cam, ...live });
            setStatusMessage('현재 지도 시점이 카메라 키프레임에 반영되었습니다.');
            window.setTimeout(() => setStatusMessage(null), 2200);
          }}
          className="w-full rounded-lg bg-sky-500/20 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/30"
        >
          현재 지도 뷰로 덮어쓰기
        </button>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">시점 (연도)</span>
          <YearInput
            value={cam.time}
            onChange={(yr) => {
              pushUndoSnapshot(project);
              upsertCameraKeyframe({ ...cam, time: yr });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          />
        </label>

        <div className="grid grid-cols-3 gap-2">
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">줌</span>
            <input
              type="number"
              step={0.1}
              value={cam.zoom}
              onChange={(e) => {
                pushUndoSnapshot(project);
                upsertCameraKeyframe({ ...cam, zoom: Number(e.target.value) });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">기울기</span>
            <input
              type="number"
              value={cam.pitch}
              onChange={(e) => {
                pushUndoSnapshot(project);
                upsertCameraKeyframe({ ...cam, pitch: Number(e.target.value) });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">회전</span>
            <input
              type="number"
              value={cam.bearing}
              onChange={(e) => {
                pushUndoSnapshot(project);
                upsertCameraKeyframe({
                  ...cam,
                  bearing: Number(e.target.value),
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">이징(Easing)</span>
          <select
            value={cam.easing}
            onChange={(e) => {
              pushUndoSnapshot(project);
              upsertCameraKeyframe({
                ...cam,
                easing: e.target.value as CameraEasing,
              });
            }}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
          >
            <option value="easeInOut">easeInOut (부드럽게)</option>
            <option value="easeOut">easeOut</option>
            <option value="easeIn">easeIn</option>
            <option value="linear">linear (등속)</option>
          </select>
        </label>
      </aside>
    );
  }

  return (
    <aside className="w-72 shrink-0 border-l border-slate-800 bg-slate-950 p-4 text-xs text-slate-300">
      선택된 항목: {selection.kind} ({selection.id})
    </aside>
  );
}
