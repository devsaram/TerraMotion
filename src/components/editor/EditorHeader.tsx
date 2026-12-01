import { useRef } from 'react';
import {
  Download,
  Eye,
  Redo2,
  Share2,
  Undo2,
  Upload,
} from 'lucide-react';
import { useAppStore, useEditorStore } from '@/store';
import {
  exportProjectToJson,
  importProjectFromFile,
  saveProjectToLocalStorage,
} from '@/services/projectStorage';

export function EditorHeader() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const project = useAppStore((s) => s.project);
  const setProject = useAppStore((s) => s.setProject);
  const setMode = useAppStore((s) => s.setMode);
  const updateProjectTitle = useAppStore((s) => s.updateProjectTitle);

  const saveStatus = useEditorStore((s) => s.saveStatus);
  const setSaveStatus = useEditorStore((s) => s.setSaveStatus);
  const undoStack = useEditorStore((s) => s.undoStack);
  const redoStack = useEditorStore((s) => s.redoStack);
  const popUndo = useEditorStore((s) => s.popUndo);
  const popRedo = useEditorStore((s) => s.popRedo);

  const handleUndo = () => {
    const prev = popUndo(project);
    if (prev) setProject(prev);
  };

  const handleRedo = () => {
    const next = popRedo(project);
    if (next) setProject(next);
  };

  const handlePublish = () => {
    setSaveStatus('saving');
    saveProjectToLocalStorage(project);
    setTimeout(() => setSaveStatus('saved'), 250);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await importProjectFromFile(file);
      setProject(loaded);
      setSaveStatus('saved');
    } catch (err) {
      alert(err instanceof Error ? err.message : '불러오기에 실패했습니다.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950 px-4">
      <div className="flex items-center gap-3">
        <span className="rounded bg-amber-400 px-1.5 py-0.5 text-xs font-extrabold text-slate-950">
          TM
        </span>
        <input
          type="text"
          value={project.title}
          onChange={(e) => {
            updateProjectTitle(e.target.value);
            setSaveStatus('unsaved');
          }}
          className="w-72 rounded bg-transparent px-1.5 py-1 text-sm font-semibold text-white hover:bg-slate-900 focus:bg-slate-900 focus:outline-none"
        />
        <span className="text-xs text-slate-400">
          {saveStatus === 'saved'
            ? '저장됨'
            : saveStatus === 'saving'
              ? '저장 중...'
              : '변경사항 있음'}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleUndo}
          disabled={undoStack.length === 0}
          className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
          title="실행 취소 (Undo)"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleRedo}
          disabled={redoStack.length === 0}
          className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
          title="다시 실행 (Redo)"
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
          불러오기
        </button>
        <button
          type="button"
          onClick={() => exportProjectToJson(project)}
          className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          JSON 내보내기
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
          배포/공유
        </button>
      </div>
    </header>
  );
}
