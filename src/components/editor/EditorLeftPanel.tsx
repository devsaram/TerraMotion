import { useRef } from 'react';
import {
  Check,
  Combine,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  Image as ImageIcon,
  Link2,
  Lock,
  Magnet,
  MousePointer2,
  Move,
  MoveUpRight,
  Pencil,
  PenTool,
  Plus,
  RotateCcw,
  Scissors,
  Spline,
  Swords,
  Trash2,
  Unlock,
  Upload,
  Waves,
  X,
} from 'lucide-react';
import {
  useAppStore,
  useEditorStore,
  useLayerStore,
  type EditorTool,
} from '@/store';
import type { MapController } from '@/engine/map/MapController';

interface EditorLeftPanelProps {
  mapController: MapController | null;
}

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
  pen: '클릭=직선(리니어), 드래그=베지어 핸들 곡선, 마지막 점 클릭=직선 전환, Alt+드래그=핸들 꺾기, 첫 점 클릭/Enter=완성',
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

export function EditorLeftPanel({ mapController }: EditorLeftPanelProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const project = useAppStore((s) => s.project);
  const selectTarget = useAppStore((s) => s.selectTarget);
  const addEntity = useAppStore((s) => s.addEntity);

  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const penSubMode = useEditorStore((s) => s.penSubMode);
  const setPenSubMode = useEditorStore((s) => s.setPenSubMode);
  const activeEntityId = useEditorStore((s) => s.activeEntityId);
  const setActiveEntityId = useEditorStore((s) => s.setActiveEntityId);
  const snappingEnabled = useEditorStore((s) => s.snappingEnabled);
  const toggleSnapping = useEditorStore((s) => s.toggleSnapping);
  const coastlineClipEnabled = useEditorStore((s) => s.coastlineClipEnabled);
  const toggleCoastlineClip = useEditorStore((s) => s.toggleCoastlineClip);
  const sharedBorderSyncEnabled = useEditorStore(
    (s) => s.sharedBorderSyncEnabled
  );
  const toggleSharedBorderSync = useEditorStore(
    (s) => s.toggleSharedBorderSync
  );
  const mergeCandidateIds = useEditorStore((s) => s.mergeCandidateIds);
  const referenceImage = useEditorStore((s) => s.referenceImage);
  const setReferenceImage = useEditorStore((s) => s.setReferenceImage);
  const updateReferenceImage = useEditorStore((s) => s.updateReferenceImage);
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

  const handleUploadReferenceImage = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const view = mapController?.getViewportSpan() ?? {
        center: [127.3, 37.8] as [number, number],
        halfWidthDeg: 4,
        halfHeightDeg: 3,
      };
      const cosLat = Math.max(0.25, Math.cos((view.center[1] * Math.PI) / 180));
      const halfHeightDeg = view.halfHeightDeg;
      const halfWidthDeg = Number(((halfHeightDeg * aspect) / cosLat).toFixed(4));

      if (referenceImage?.url.startsWith('blob:')) {
        URL.revokeObjectURL(referenceImage.url);
      }

      setReferenceImage({
        url,
        fileName: file.name,
        visible: true,
        transforming: true,
        opacity: 0.55,
        center: view.center,
        halfWidthDeg,
        halfHeightDeg,
        rotationDeg: 0,
      });
      setActiveTool('select');
    };
    img.src = url;
    e.target.value = '';
  };

  const handleRemoveReferenceImage = () => {
    if (referenceImage?.url.startsWith('blob:')) {
      URL.revokeObjectURL(referenceImage.url);
    }
    setReferenceImage(null);
  };

  const handleFitImageToViewport = () => {
    if (!referenceImage) return;
    const view = mapController?.getViewportSpan();
    if (!view) return;
    const ratio =
      referenceImage.halfWidthDeg / Math.max(0.01, referenceImage.halfHeightDeg);
    updateReferenceImage({
      center: view.center,
      halfHeightDeg: view.halfHeightDeg,
      halfWidthDeg: Number((view.halfHeightDeg * ratio).toFixed(4)),
      rotationDeg: 0,
    });
  };

  return (
    <aside className="flex w-68 shrink-0 flex-col overflow-y-auto border-r border-slate-800 bg-slate-950">
      {/* 1. 상단 툴바 */}
      <div className="border-b border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            편집 도구
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleSharedBorderSync}
              className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                sharedBorderSyncEnabled
                  ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                  : 'bg-slate-800 text-slate-500'
              }`}
              title="접경한 세력의 국경 변경 시 인접 세력 국경도 자동으로 함께 수정"
            >
              <Link2 className="h-3 w-3" />
              접경
            </button>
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

        {/* 어도비 베지어 펜툴 세부 옵션 (핸들 곡선 vs 직선 리니어) */}
        {activeTool === 'pen' && (
          <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-2 space-y-2">
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setPenSubMode('auto')}
                className={`flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                  penSubMode === 'auto'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Spline className="h-3.5 w-3.5" />
                곡선+직선
              </button>
              <button
                type="button"
                onClick={() => setPenSubMode('linear')}
                className={`flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                  penSubMode === 'linear'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                직선(리니어)
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => mapController?.undoBezierAnchor()}
                className="flex items-center justify-center gap-1 rounded bg-slate-800 py-1 text-[10px] text-slate-200 hover:bg-slate-700"
                title="마지막 점 취소 (Backspace)"
              >
                <RotateCcw className="h-3 w-3" />
                점 취소
              </button>
              <button
                type="button"
                onClick={() => mapController?.finishBezierPath()}
                className="flex items-center justify-center gap-1 rounded bg-emerald-500/20 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
                title="도형 닫기 (Enter)"
              >
                <Check className="h-3 w-3" />
                완성
              </button>
              <button
                type="button"
                onClick={() => mapController?.cancelBezierPath()}
                className="flex items-center justify-center gap-1 rounded bg-slate-800 py-1 text-[10px] text-slate-400 hover:bg-slate-700 hover:text-white"
                title="그리기 취소 (Esc)"
              >
                <X className="h-3 w-3" />
                초기화
              </button>
            </div>
          </div>
        )}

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

      {/* 2. 참조 이미지 오버레이 (지도 자료 따라 그리기) */}
      <div className="border-b border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
            참조 이미지 오버레이
          </span>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadReferenceImage}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-300 hover:bg-sky-500/25"
          >
            <Upload className="h-3 w-3" />
            {referenceImage ? '교체' : '이미지 불러오기'}
          </button>
        </div>

        {!referenceImage ? (
          <p className="text-[11px] leading-relaxed text-slate-500">
            고지도·역사 지도 이미지를 올려 반투명하게 깔아두고 펜툴로 따라 그릴
            수 있습니다.
          </p>
        ) : (
          <div className="space-y-2.5 rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 text-[11px]">
            <div className="flex items-center justify-between gap-1">
              <span className="truncate font-medium text-slate-200">
                {referenceImage.fileName}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    updateReferenceImage({ visible: !referenceImage.visible })
                  }
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  title="이미지 표시/숨김"
                >
                  {referenceImage.visible ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleRemoveReferenceImage}
                  className="rounded p-1 text-red-400 hover:bg-red-500/10"
                  title="이미지 제거"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* 지도 위 핸들 직접 변형 토글 */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !referenceImage.transforming;
                  if (next) setActiveTool('select');
                  updateReferenceImage({ transforming: next });
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                  referenceImage.transforming
                    ? 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                    : 'bg-slate-800 text-sky-300 hover:bg-slate-700'
                }`}
              >
                {referenceImage.transforming ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    배치 완료 (잠금)
                  </>
                ) : (
                  <>
                    <Move className="h-3.5 w-3.5" />
                    핸들로 위치·크기 조절
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleFitImageToViewport}
                className="inline-flex items-center justify-center rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
                title="현재 화면 중앙에 맞추기 & 회전 초기화"
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
            </div>

            {referenceImage.transforming && (
              <p className="text-[10px] leading-relaxed text-sky-300/90">
                지도 위 이미지 <strong>내부/중앙(파랑)</strong> 드래그=이동,{' '}
                <strong>모서리(흰색)</strong>=크기, <strong>상단(주황)</strong>
                =회전 ({referenceImage.rotationDeg}°)
              </p>
            )}

            {/* 투명도 */}
            <label className="block space-y-1">
              <div className="flex justify-between text-slate-400">
                <span>투명도</span>
                <span className="font-mono text-slate-200">
                  {Math.round(referenceImage.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={referenceImage.opacity}
                onChange={(e) =>
                  updateReferenceImage({ opacity: Number(e.target.value) })
                }
                className="w-full accent-sky-400"
              />
            </label>
          </div>
        )}
      </div>

      {/* 3. 하단 세력 레이어 트리 */}
      <div className="flex-1 p-3">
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
