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
  Scissors,
  Swords,
  Unlock,
} from 'lucide-react';
import {
  useAppStore,
  useEditorStore,
  useLayerStore,
  type EditorTool,
} from '@/store';

const TOOLS: { id: EditorTool; label: string; icon: typeof MousePointer2 }[] = [
  { id: 'select', label: '선택', icon: MousePointer2 },
  { id: 'pen', label: '펜툴', icon: PenTool },
  { id: 'freehand', label: '자유곡선', icon: Pencil },
  { id: 'split', label: '자르기', icon: Scissors },
  { id: 'merge', label: '합치기', icon: Combine },
  { id: 'arrow', label: '화살표', icon: MoveUpRight },
  { id: 'unit', label: '유닛', icon: Flag },
  { id: 'battle', label: '전투', icon: Swords },
];

export function EditorLeftPanel() {
  const project = useAppStore((s) => s.project);
  const selectTarget = useAppStore((s) => s.selectTarget);

  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const snappingEnabled = useEditorStore((s) => s.snappingEnabled);
  const toggleSnapping = useEditorStore((s) => s.toggleSnapping);

  const hiddenEntityIds = useLayerStore((s) => s.hiddenEntityIds);
  const lockedEntityIds = useLayerStore((s) => s.lockedEntityIds);
  const toggleEntityVisibility = useLayerStore((s) => s.toggleEntityVisibility);
  const toggleEntityLock = useLayerStore((s) => s.toggleEntityLock);

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-950">
      {/* 상단 툴바 */}
      <div className="border-b border-slate-800 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            편집 도구
          </span>
          <button
            type="button"
            onClick={toggleSnapping}
            className={`flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition ${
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

        <div className="grid grid-cols-4 gap-1.5">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id)}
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
      </div>

      {/* 하단 레이어 트리 */}
      <div className="flex-1 overflow-y-auto p-3">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          세력 레이어 트리
        </div>
        <div className="space-y-1">
          {project.entities.map((entity) => {
            const hidden = hiddenEntityIds.includes(entity.id);
            const locked = lockedEntityIds.includes(entity.id);
            return (
              <div
                key={entity.id}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-200 hover:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() =>
                    selectTarget({ kind: 'entity', id: entity.id }, false)
                  }
                  className="flex flex-1 items-center gap-2 text-left"
                >
                  <span
                    className="h-3 w-3 rounded-sm"
                    style={{ backgroundColor: entity.color }}
                  />
                  <span className={hidden ? 'text-slate-500 line-through' : ''}>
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
