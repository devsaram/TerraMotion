import { GitFork, HelpCircle } from 'lucide-react';
import { useAppStore, useQuizStore, useTimelineStore } from '@/store';

export function ViewerTopActions() {
  const setMode = useAppStore((s) => s.setMode);
  const forkProjectToEditor = useAppStore((s) => s.forkProjectToEditor);
  const project = useAppStore((s) => s.project);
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

  return (
    <div className="fixed top-4 right-4 z-20 flex items-center gap-2">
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
        onClick={() => {
          pause();
          forkProjectToEditor();
        }}
        className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-slate-900/90 px-3.5 py-2 text-sm font-medium text-amber-300 shadow-xl backdrop-blur-md transition hover:bg-slate-800"
      >
        <GitFork className="h-4 w-4" />
        이 지도를 기반으로 편집(포크)
      </button>
    </div>
  );
}
