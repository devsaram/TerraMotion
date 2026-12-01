import { Trash2 } from 'lucide-react';
import { useAppStore, useEditorStore } from '@/store';
import type { TerritoryStatus, TransitionType } from '@/types';

export function EditorInspector() {
  const project = useAppStore((s) => s.project);
  const selection = useAppStore((s) => s.selection);
  const updateEntity = useAppStore((s) => s.updateEntity);
  const upsertTerritoryKeyframe = useAppStore((s) => s.upsertTerritoryKeyframe);
  const deleteTerritoryKeyframe = useAppStore((s) => s.deleteTerritoryKeyframe);
  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);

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
      </aside>
    );
  }

  if (selection.kind === 'territory') {
    const kf = project.territoryKeyframes.find((k) => k.id === selection.id);
    if (!kf) return null;

    return (
      <aside className="w-72 shrink-0 overflow-y-auto border-l border-slate-800 bg-slate-950 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            영토 키프레임 속성
          </span>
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
            <option value="OCCUPIED">OCCUPIED (점령지)</option>
            <option value="DISPUTED">DISPUTED (분쟁지)</option>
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
