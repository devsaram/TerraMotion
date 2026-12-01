import { Check, Copy, Edit3, Minimize2, Trash2, X } from 'lucide-react';
import { useAppStore, useEditorStore } from '@/store';
import type { MapController } from '@/engine/map/MapController';
import type { TerritoryStatus, TransitionType } from '@/types';
import {
  computeLabelAnchor,
  countPolygonVertices,
  simplifyTerritory,
} from '@/engine/gis/spatialOps';

interface EditorInspectorProps {
  mapController: MapController | null;
}

export function EditorInspector({ mapController }: EditorInspectorProps) {
  const project = useAppStore((s) => s.project);
  const selection = useAppStore((s) => s.selection);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const updateEntity = useAppStore((s) => s.updateEntity);
  const upsertTerritoryKeyframe = useAppStore((s) => s.upsertTerritoryKeyframe);
  const deleteTerritoryKeyframe = useAppStore((s) => s.deleteTerritoryKeyframe);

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
            <input
              type="number"
              value={entity.lifespan.start}
              onChange={(e) => {
                pushUndoSnapshot(project);
                updateEntity(entity.id, {
                  lifespan: { ...entity.lifespan, start: Number(e.target.value) },
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">멸망 연도</span>
            <input
              type="number"
              value={entity.lifespan.end}
              onChange={(e) => {
                pushUndoSnapshot(project);
                updateEntity(entity.id, {
                  lifespan: { ...entity.lifespan, end: Number(e.target.value) },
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
      if (kf.geometry.type !== 'Polygon') {
        setStatusMessage('MultiPolygon은 분할 후 개별 Polygon으로 정점 편집이 가능합니다.');
        return;
      }
      setEditingVerticesKeyframeId(kf.id);
      mapController?.startVertexEdit(kf.geometry);
      setStatusMessage('정점(Vertex) 핸들을 드래그해 국경선을 수정한 뒤 [적용]을 누르세요.');
    };

    const handleApplyVertexEdit = () => {
      const updated = mapController?.finishVertexEdit();
      setEditingVerticesKeyframeId(null);
      if (updated) {
        pushUndoSnapshot(project);
        upsertTerritoryKeyframe({
          ...kf,
          geometry: updated,
          labelAnchor: computeLabelAnchor(updated),
        });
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
          ) : (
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
            <input
              type="number"
              value={kf.startTime}
              onChange={(e) => {
                pushUndoSnapshot(project);
                upsertTerritoryKeyframe({
                  ...kf,
                  startTime: Number(e.target.value),
                });
              }}
              className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-white"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">종료 시점</span>
            <input
              type="number"
              value={kf.endTime}
              onChange={(e) => {
                pushUndoSnapshot(project);
                upsertTerritoryKeyframe({
                  ...kf,
                  endTime: Number(e.target.value),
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

  return (
    <aside className="w-72 shrink-0 border-l border-slate-800 bg-slate-950 p-4 text-xs text-slate-300">
      선택된 항목: {selection.kind} ({selection.id})
    </aside>
  );
}
