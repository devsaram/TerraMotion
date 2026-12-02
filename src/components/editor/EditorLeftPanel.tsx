import {
  Combine,
  Eye,
  EyeOff,
  Flag,
  Lock,
  Magnet,
  MousePointer2,
  MoveUpRight,
  Pencil,
  PenTool,
  Plus,
  Scissors,
  Swords,
  Unlock,
  Waves,
} from 'lucide-react';
import {
  useAppStore,
  useEditorStore,
  useLayerStore,
  type EditorTool,
} from '@/store';

const TOOLS: {
  id: EditorTool;
  label: string;
  shortcut?: string;
  icon: typeof MousePointer2;
}[] = [
  { id: 'select', label: '선택', shortcut: 'V', icon: MousePointer2 },
  { id: 'pen', label: '펜툴', shortcut: 'P', icon: PenTool },
  { id: 'freehand', label: '자유곡선', shortcut: 'F', icon: Pencil },
  { id: 'split', label: '자르기', shortcut: 'S', icon: Scissors },
  { id: 'merge', label: '합치기', shortcut: 'M', icon: Combine },
  { id: 'arrow', label: '화살표', icon: MoveUpRight },
  { id: 'unit', label: '유닛', icon: Flag },
  { id: 'battle', label: '전투', icon: Swords },
];

const TOOL_HINTS: Record<EditorTool, string> = {
  select: '지도에서 영토를 클릭해 속성을 편집하거나 정점을 수정하세요.',
  pen: '클릭으로 정점을 찍고 첫 점(또는 더블클릭)으로 영토를 완성하세요. 스냅 ON 시 인접 국경에 자동 정렬됩니다.',
  freehand:
    '드래그하여 자유곡선으로 영토를 그리면 정점이 자동으로 단순화됩니다.',
  split:
    '기존 영토를 가로지르는 절단선을 클릭해 그린 뒤 더블클릭으로 분할하세요.',
  merge: '병합할 인접 영토 2개를 지도에서 차례로 클릭하세요.',
  arrow:
    '지도에서 경로 제어점을 차례로 클릭하고 더블클릭해 작전 화살표를 생성하세요.',
  unit: '유닛이 이동할 경로를 지도에서 클릭해 그린 뒤 더블클릭으로 배치하세요.',
  battle: '지도에서 교전이 발생한 지점을 클릭해 전투 마커를 추가하세요.',
};

const PALETTE = ['#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#06b6d4', '#84cc16'];

export function EditorLeftPanel() {
  const project = useAppStore((s) => s.project);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const addEntity = useAppStore((s) => s.addEntity);

  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const activeEntityId = useEditorStore((s) => s.activeEntityId);
  const setActiveEntityId = useEditorStore((s) => s.setActiveEntityId);
  const snappingEnabled = useEditorStore((s) => s.snappingEnabled);
  const toggleSnapping = useEditorStore((s) => s.toggleSnapping);
  const coastlineClipEnabled = useEditorStore((s) => s.coastlineClipEnabled);
  const toggleCoastlineClip = useEditorStore((s) => s.toggleCoastlineClip);
  const mergeCandidateIds = useEditorStore((s) => s.mergeCandidateIds);
  const pushUndoSnapshot = useEditorStore((s) => s.pushUndoSnapshot);

  const hiddenEntityIds = useLayerStore((s) => s.hiddenEntityIds);
  const lockedEntityIds = useLayerStore((s) => s.lockedEntityIds);
  const toggleEntityVisibility = useLayerStore((s) => s.toggleEntityVisibility);
  const toggleEntityLock = useLayerStore((s) => s.toggleEntityLock);

  const handleAddEntity = () => {
    const idx = project.entities.length + 1;
    const color = PALETTE[project.entities.length % PALETTE.length];
    const newId = `entity-${Date.now()}`;
    pushUndoSnapshot(project);
    addEntity({
      id: newId,
      name: `새 세력 ${idx}`,
      shortName: `세력${idx}`,
      color,
      lifespan: { ...project.timeRange },
      description: '',
    });
    setActiveEntityId(newId);
    selectTarget({ kind: 'entity', id: newId }, false);
  };

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-950">
      {/* 상단 툴바 */}
      <div className="border-b border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            편집 도구
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleCoastlineClip}
              className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                coastlineClipEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                  : 'bg-slate-800 text-slate-500'
              }`}
              title="바다로 그린 영토를 전 세계 실제 해안선에 맞춰 자동 절단"
            >
              <Waves className="h-3 w-3" />
              해안선
            </button>
            <button
              type="button"
              onClick={toggleSnapping}
              className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                snappingEnabled
                  ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40'
                  : 'bg-slate-800 text-slate-500'
              }`}
              title="국경선/해안선 자석 스내핑"
            >
              <Magnet className="h-3 w-3" />
              스냅
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id)}
                title={
                  tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label
                }
                className={`flex flex-col items-center gap-1 rounded-lg p-2 text-[11px] transition ${
                  active
                    ? 'bg-amber-400 font-semibold text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>

        {/* 현재 툴 사용 가이드 */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-[11px] leading-relaxed text-slate-300">
          {TOOL_HINTS[activeTool]}
          {activeTool === 'merge' && (
            <div className="mt-1 font-semibold text-amber-300">
              선택됨: {mergeCandidateIds.length} / 2
            </div>
          )}
        </div>
      </div>

      {/* 하단 레이어 트리 */}
      <div className="flex-1 overflow-y-auto p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            세력 레이어 트리
          </span>
          <button
            type="button"
            onClick={handleAddEntity}
            className="inline-flex items-center gap-0.5 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-amber-300 hover:bg-slate-700"
            title="새 세력 추가"
          >
            <Plus className="h-3 w-3" />
            추가
          </button>
        </div>

        <div className="mb-2 text-[10px] text-slate-500">
          펜툴/자유곡선으로 그릴 때 선택된 세력에 할당됩니다.
        </div>

        <div className="space-y-1">
          {project.entities.map((entity) => {
            const hidden = hiddenEntityIds.includes(entity.id);
            const locked = lockedEntityIds.includes(entity.id);
            const isDrawingTarget = activeEntityId === entity.id;
            return (
              <div
                key={entity.id}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition ${
                  isDrawingTarget
                    ? 'bg-slate-800/90 text-white ring-1 ring-amber-400/50'
                    : 'text-slate-200 hover:bg-slate-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveEntityId(entity.id);
                    selectTarget({ kind: 'entity', id: entity.id }, false);
                  }}
                  className="flex flex-1 items-center gap-2 text-left"
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-sm"
                    style={{ backgroundColor: entity.color }}
                  />
                  <span
                    className={`truncate ${hidden ? 'text-slate-500 line-through' : ''}`}
                  >
                    {entity.name}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleEntityVisibility(entity.id)}
                  className="p-1 text-slate-400 hover:text-white"
                  title="숨김/표시"
                >
                  {hidden ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => toggleEntityLock(entity.id)}
                  className="p-1 text-slate-400 hover:text-white"
                  title="잠금"
                >
                  {locked ? (
                    <Lock className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
