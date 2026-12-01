import { Award, CheckCircle2, RotateCcw, X, XCircle } from 'lucide-react';
import { useAppStore, useQuizStore, useTimelineStore } from '@/store';
import { calculateTerritoryIoU } from '@/engine/gis/spatialOps';
import type { MapController } from '@/engine/map/MapController';
import { formatHistoricalTime } from '@/utils/timeFormat';

interface QuizHUDProps {
  mapController: MapController | null;
}

/**
 * Section 3.5 & 4.1: 퀴즈 모드 HUD
 * - 탐색 UI 및 지정된 레이어(국명 라벨 등)를 숨기고 상단 HUD와 문제별 컨트롤 제공
 */
export function QuizHUD({ mapController }: QuizHUDProps) {
  const project = useAppStore((s) => s.project);
  const setMode = useAppStore((s) => s.setMode);

  const currentIndex = useQuizStore((s) => s.currentIndex);
  const results = useQuizStore((s) => s.results);
  const isFinished = useQuizStore((s) => s.isFinished);
  const guessedYear = useQuizStore((s) => s.guessedYear);
  const setGuessedYear = useQuizStore((s) => s.setGuessedYear);
  const recordResult = useQuizStore((s) => s.recordResult);
  const nextQuestion = useQuizStore((s) => s.nextQuestion);
  const resetQuiz = useQuizStore((s) => s.resetQuiz);

  const jumpToTime = useTimelineStore((s) => s.jumpToTime);

  const quizItems = project.quizItems;
  const activeQuiz = quizItems[currentIndex];
  const currentResult = activeQuiz
    ? results.find((r) => r.quizItemId === activeQuiz.id)
    : undefined;
  const totalScore = results.reduce((acc, r) => acc + r.score, 0);

  const handleExit = () => {
    mapController?.clearDrawnShapes();
    resetQuiz();
    setMode('viewer');
  };

  const handleGoNext = () => {
    mapController?.clearDrawnShapes();
    const nextIdx = currentIndex + 1;
    if (nextIdx < quizItems.length && quizItems[nextIdx].targetTime !== undefined) {
      jumpToTime(quizItems[nextIdx].targetTime!);
    }
    nextQuestion(quizItems.length);
  };

  const handleSubmitEra = () => {
    if (!activeQuiz || activeQuiz.targetTime === undefined) return;
    const diff = Math.abs(guessedYear - activeQuiz.targetTime);
    const passed = diff <= activeQuiz.passThreshold;
    const score = passed ? Math.max(50, 100 - diff) : 0;
    recordResult({
      quizItemId: activeQuiz.id,
      passed,
      score,
      feedback: passed
        ? `정답입니다! (정답: ${formatHistoricalTime(activeQuiz.targetTime)}, 오차 ${diff}년)`
        : `아쉽습니다. 정답은 ${formatHistoricalTime(activeQuiz.targetTime)}입니다. (오차 ${diff}년)`,
    });
  };

  const handleSubmitBattleChoice = (choiceId: string) => {
    if (!activeQuiz) return;
    const passed = choiceId === activeQuiz.targetKeyframeOrNodeId;
    recordResult({
      quizItemId: activeQuiz.id,
      passed,
      score: passed ? 100 : 0,
      feedback: passed ? '정답입니다!' : '오답입니다. 다시 확인해 보세요.',
    });
  };

  const handleSubmitDrawnBorder = () => {
    if (!activeQuiz) return;
    const drawn = mapController?.getLatestDrawnPolygon();
    const targetKf = project.territoryKeyframes.find(
      (k) => k.id === activeQuiz.targetKeyframeOrNodeId
    );
    if (!drawn || !targetKf) {
      alert('지도 위에 먼저 펜툴로 영토 폴리곤을 완성해 주세요.');
      return;
    }

    const iou = calculateTerritoryIoU(drawn, targetKf.geometry);
    const passed = iou >= activeQuiz.passThreshold;
    recordResult({
      quizItemId: activeQuiz.id,
      passed,
      score: Math.round(iou * 100),
      iou,
      feedback: `IoU 유사도 ${(iou * 100).toFixed(1)}% (통과 기준 ${(activeQuiz.passThreshold * 100).toFixed(0)}%)`,
    });
  };

  if (isFinished || !activeQuiz) {
    return (
      <div className="fixed inset-x-0 top-6 z-30 mx-auto max-w-lg rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-6 text-center shadow-2xl backdrop-blur-md">
        <Award className="mx-auto mb-2 h-10 w-10 text-amber-400" />
        <h2 className="text-xl font-bold text-white">퀴즈 완료!</h2>
        <p className="mt-1 text-sm text-slate-300">
          총점 <span className="font-bold text-amber-300">{totalScore}</span> /{' '}
          {quizItems.length * 100}점
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetQuiz();
              if (quizItems[0]?.targetTime !== undefined) {
                jumpToTime(quizItems[0].targetTime);
              }
            }}
            className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2 text-sm text-white hover:bg-slate-700"
          >
            <RotateCcw className="h-4 w-4" />
            다시 풀기
          </button>
          <button
            type="button"
            onClick={handleExit}
            className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300"
          >
            뷰어로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* 상단 퀴즈 HUD */}
      <div className="fixed inset-x-4 top-4 z-30 mx-auto max-w-2xl rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-4 shadow-2xl backdrop-blur-md">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-semibold text-emerald-400">
            문제 {currentIndex + 1} / {quizItems.length} · {activeQuiz.type}
          </span>
          <div className="flex items-center gap-3">
            <span>
              점수: <strong className="text-amber-300">{totalScore}</strong>
            </span>
            <button
              type="button"
              onClick={handleExit}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="퀴즈 종료"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <p className="mt-2 text-sm font-medium text-white">
          {activeQuiz.prompt}
        </p>

        {/* 유형별 컨트롤 */}
        {activeQuiz.type === 'GUESS_ERA' && !currentResult && (
          <div className="mt-3 flex items-center gap-3">
            <input
              type="range"
              min={project.timeRange.start}
              max={project.timeRange.end}
              value={guessedYear}
              onChange={(e) => setGuessedYear(Number(e.target.value))}
              className="flex-1 accent-emerald-400"
            />
            <span className="w-24 text-right font-mono text-sm text-emerald-300">
              {formatHistoricalTime(guessedYear)}
            </span>
            <button
              type="button"
              onClick={handleSubmitEra}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              제출
            </button>
          </div>
        )}

        {activeQuiz.type === 'GUESS_BATTLE' &&
          activeQuiz.choices &&
          !currentResult && (
            <div className="mt-3 flex flex-wrap gap-2">
              {activeQuiz.choices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => handleSubmitBattleChoice(choice.id)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-emerald-400 hover:bg-slate-700"
                >
                  {choice.label}
                </button>
              ))}
            </div>
          )}

        {activeQuiz.type === 'DRAW_BORDER' && !currentResult && (
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs text-slate-400">
              지도에 클릭하여 폴리곤을 그린 뒤 채점 버튼을 누르세요.
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => mapController?.clearDrawnShapes()}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
              >
                다시 그리기
              </button>
              <button
                type="button"
                onClick={handleSubmitDrawnBorder}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                IoU 채점하기
              </button>
            </div>
          </div>
        )}

        {/* 채점 피드백 */}
        {currentResult && (
          <div
            className={`mt-3 flex items-center justify-between rounded-xl px-3 py-2 text-xs ${
              currentResult.passed
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-red-500/15 text-red-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {currentResult.passed ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{currentResult.feedback}</span>
            </div>
            <button
              type="button"
              onClick={handleGoNext}
              className="rounded-md bg-white/15 px-3 py-1 font-semibold text-white hover:bg-white/25"
            >
              다음 문제
            </button>
          </div>
        )}
      </div>
    </>
  );
}
