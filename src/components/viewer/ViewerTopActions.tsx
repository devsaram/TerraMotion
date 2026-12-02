import { useState } from 'react';
import { Check, FilePlus2, GitFork, HelpCircle, Home, Link2 } from 'lucide-react';
import { useAppStore, useQuizStore, useTimelineStore } from '@/store';
import { buildMapDeepLink } from '@/services/timelineBridge';
import { NewProjectModal } from '@/components/common/NewProjectModal';
import { ThemeToggleButton } from '@/components/common/ThemeToggleButton';

export function ViewerTopActions() {
  const [copied, setCopied] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);

  const setMode = useAppStore((s) => s.setMode);
  const forkProjectToEditor = useAppStore((s) => s.forkProjectToEditor);
  const project = useAppStore((s) => s.project);
  const selection = useAppStore((s) => s.selection);
  const currentTime = useTimelineStore((s) => s.currentTime);
  const pause = useTimelineStore((s) => s.pause);
  const jumpToTime = useTimelineStore((s) => s.jumpToTime);
  const startQuiz = useQuizStore((s) => s.startQuiz);

  const handleEnterQuiz = () => {
    pause();
    const firstQuiz = project.quizItems[0];
    if (firstQuiz?.targetTime !== undefined) {
      jumpToTime(firstQuiz.targetTime);
    }
    startQuiz(Math.round(currentTime));
    setMode('quiz');
  };

  const handleCopyDeepLink = async () => {
    const link = buildMapDeepLink({
      scenario: project.id,
      time: Math.round(currentTime),
      focus: selection?.id,
    });
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('딥링크 URL을 복사하세요:', link);
    }
  };

  return (
    <div className="fixed top-4 right-4 z-20 flex items-center gap-2">
      <button
        type="button"
        onClick={() => {
          pause();
          setMode('home');
        }}
        className="flex items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/90 p-2 text-slate-200 shadow-xl backdrop-blur-md transition hover:bg-slate-800 hover:text-amber-300"
        title="시작화면으로 돌아가기"
      >
        <Home className="h-4 w-4" />
      </button>

      <ThemeToggleButton className="shadow-xl" />

      <button
        type="button"
        onClick={handleEnterQuiz}
        className="flex items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-600/90 px-3.5 py-2 text-sm font-medium text-white shadow-xl backdrop-blur-md transition hover:bg-emerald-500"
      >
        <HelpCircle className="h-4 w-4" />
        퀴즈 모드
      </button>

      <button
        type="button"
        onClick={handleCopyDeepLink}
        className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-sm font-medium text-slate-200 shadow-xl backdrop-blur-md transition hover:bg-slate-800"
        title="현재 시점 및 선택 대상 딥링크 복사"
      >
        {copied ? (
          <>
            <Check className="h-4 w-4 text-emerald-400" />
            <span className="text-emerald-300">복사됨</span>
          </>
        ) : (
          <>
            <Link2 className="h-4 w-4" />
            시점 링크
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          pause();
          setNewProjectOpen(true);
        }}
        className="flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-slate-900/90 px-3.5 py-2 text-sm font-medium text-sky-300 shadow-xl backdrop-blur-md transition hover:bg-slate-800"
      >
        <FilePlus2 className="h-4 w-4" />
        새 프로젝트
      </button>

      <button
        type="button"
        onClick={() => {
          pause();
          forkProjectToEditor();
        }}
        className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-slate-900/90 px-3.5 py-2 text-sm font-medium text-amber-300 shadow-xl backdrop-blur-md transition hover:bg-slate-800"
      >
        <GitFork className="h-4 w-4" />
        이 지도를 기반으로 편집(포크)
      </button>

      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
      />
    </div>
  );
}
