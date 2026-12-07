import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FilePlus2,
  Globe2,
  PackageCheck,
  Redo2,
  Share2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  useAppStore,
  useEditorStore,
  useLayerStore,
  useTimelineStore,
} from '@/store';
import {
  exportProjectToJson,
  exportProjectToTopoJsonFile,
  importProjectFromFile,
  saveProjectToIndexedDBCache,
  saveProjectToLocalStorage,
} from '@/services/projectStorage';
import { NewProjectModal } from '@/components/common/NewProjectModal';
import { ThemeToggleButton } from '@/components/common/ThemeToggleButton';
import { BrandLogo } from '@/components/common/BrandLogo';

export function EditorHeader() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);

  const project = useAppStore((s) => s.project);
  const setProject = useAppStore((s) => s.setProject);
  const setMode = useAppStore((s) => s.setMode);
  const updateProjectTitle = useAppStore((s) => s.updateProjectTitle);

  const saveStatus = useEditorStore((s) => s.saveStatus);
  const setSaveStatus = useEditorStore((s) => s.setSaveStatus);
  const setActiveEntityId = useEditorStore((s) => s.setActiveEntityId);
  const setStatusMessage = useEditorStore((s) => s.setStatusMessage);
  const undoStack = useEditorStore((s) => s.undoStack);
  const redoStack = useEditorStore((s) => s.redoStack);
  const popUndo = useEditorStore((s) => s.popUndo);
  const popRedo = useEditorStore((s) => s.popRedo);

  const setTimeRange = useTimelineStore((s) => s.setTimeRange);
  const jumpToTime = useTimelineStore((s) => s.jumpToTime);
  const projection = useLayerStore((s) => s.projection);
  const toggleProjection = useLayerStore((s) => s.toggleProjection);

  // 자동 저장 (변경 감지 후 1.2초 디바운스)
  useEffect(() => {
    if (saveStatus !== 'unsaved') return;
    const timer = window.setTimeout(() => {
      setSaveStatus('saving');
      saveProjectToLocalStorage(useAppStore.getState().project);
      window.setTimeout(() => setSaveStatus('saved'), 220);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [project, saveStatus, setSaveStatus]);

  const handleUndo = () => {
    const prev = popUndo(project);
    if (prev) setProject(prev);
  };

  const handleRedo = () => {
    const next = popRedo(project);
    if (next) setProject(next);
  };

  const handlePublish = async () => {
    setSaveStatus('saving');
    saveProjectToLocalStorage(project);
    const stats = await saveProjectToIndexedDBCache(project);
    setSaveStatus('saved');
    const summary = stats
      ? `IndexedDB L2 캐시 + TopoJSON 저장 완료 (${stats.savedPercent}% 경량화, 아크 ${stats.arcCount}개)`
      : '프로젝트가 로컬 저장소에 저장되었습니다.';
    setStatusMessage(summary);
    window.setTimeout(() => setStatusMessage(null), 3500);
  };

  const handleExportTopoJson = () => {
    const stats = exportProjectToTopoJsonFile(project);
    setStatusMessage(
      `TopoJSON 배포 번들 내보내기 완료 (${stats.geojsonBytes}B → ${stats.topojsonBytes}B, ${stats.savedPercent}% 절감)`
    );
    window.setTimeout(() => setStatusMessage(null), 3500);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await importProjectFromFile(file);
      setProject(loaded);
      setTimeRange(loaded.timeRange);
      jumpToTime(loaded.timeRange.start);
      if (loaded.entities[0]) {
        setActiveEntityId(loaded.entities[0].id);
      }
      setSaveStatus('saved');
      setStatusMessage(`"${loaded.title}" 프로젝트를 불러왔습니다.`);
      window.setTimeout(() => setStatusMessage(null), 2800);
    } catch (err) {
      alert(err instanceof Error ? err.message : '불러오기에 실패했습니다.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950 px-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setMode('home')}
          className="rounded-lg p-0.5 transition hover:opacity-85"
          title="시작화면으로 돌아가기"
        >
          <BrandLogo className="h-8 w-8 rounded-md" />
        </button>
        <input
          type="text"
          value={project.title}
          onChange={(e) => {
            updateProjectTitle(e.target.value);
            setSaveStatus('unsaved');
          }}
          className="w-72 rounded bg-transparent px-1.5 py-1 text-sm font-semibold text-white hover:bg-slate-900 focus:bg-slate-900 focus:outline-none"
        />
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] ${saveStatus === 'saved'
              ? 'bg-emerald-500/10 text-emerald-400'
              : saveStatus === 'saving'
                ? 'bg-sky-500/10 text-sky-300'
                : 'bg-amber-500/10 text-amber-300'
            }`}
        >
          {saveStatus === 'saved'
            ? '자동 저장됨'
            : saveStatus === 'saving'
              ? '저장 중...'
              : '변경사항 있음'}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleProjection}
          className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition ${
            projection === 'equal-earth'
              ? 'border-sky-400/60 bg-sky-500/20 text-sky-300'
              : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
          title="메르카토르 ↔ 이퀄 어스 도법 전환"
        >
          <Globe2 className="h-3.5 w-3.5" />
          {projection === 'equal-earth' ? '이퀄 어스' : '메르카토르'}
        </button>

        <ThemeToggleButton className="rounded-md px-2 py-1.5" />

        <button
          type="button"
          onClick={() => setNewProjectOpen(true)}
          className="flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
          title="새 프로젝트 만들기 또는 예시 불러오기"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
          새 프로젝트
        </button>

        <div className="mx-1 h-5 w-px bg-slate-800" />

        <button
          type="button"
          onClick={handleUndo}
          disabled={undoStack.length === 0}
          className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
          title="실행 취소 (Cmd/Ctrl+Z)"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleRedo}
          disabled={redoStack.length === 0}
          className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
          title="다시 실행 (Cmd/Ctrl+Shift+Z)"
        >
          <Redo2 className="h-4 w-4" />
        </button>

        <div className="mx-1.5 h-5 w-px bg-slate-800" />

        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          onChange={handleImport}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
        >
          <Upload className="h-3.5 w-3.5" />
          JSON 불러오기
        </button>
        <button
          type="button"
          onClick={() => exportProjectToJson(project)}
          className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          JSON
        </button>
        <button
          type="button"
          onClick={handleExportTopoJson}
          className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-sky-300 hover:bg-slate-800"
          title="공유 국경선 압축 TopoJSON 배포 번들 내보내기"
        >
          <PackageCheck className="h-3.5 w-3.5" />
          TopoJSON
        </button>

        <button
          type="button"
          onClick={() => setMode('viewer')}
          className="ml-2 flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <Eye className="h-3.5 w-3.5" />
          뷰어로 미리보기
        </button>
        <button
          type="button"
          onClick={handlePublish}
          className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
        >
          <Share2 className="h-3.5 w-3.5" />
          저장/배포
        </button>
      </div>

      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
      />
    </header>
  );
}
