import { useEffect } from 'react';
import {
  Award,
  CheckCircle2,
  Pencil,
  PenTool,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import { useAppStore, useQuizStore, useTimelineStore } from '@/store';
import { calculateTerritoryIoU } from '@/engine/gis/spatialOps';
import type { MapController } from '@/engine/map/MapController';
import type { QuizType } from '@/types';
import { formatHistoricalTime } from '@/utils/timeFormat';

const QUIZ_TYPE_LABELS: Record<QuizType, string> = {
  LOCATE_TERRITORY: '영토/위치 맞히기',
  GUESS_ERA: '시대 추론 퀴즈',
  GUESS_BATTLE: '전투 맞히기',
  DRAW_BORDER: '국경 그리기 챌린지 (IoU)',
};

interface QuizHUDProps {
  mapController: MapController | null;
}

/**
 * Section 3.5 & 4.1: 4종 인터랙티브 퀴즈 모드 HUD
 * - LOCATE_TERRITORY: 라벨 숨김 상태에서 영토 클릭
 * - GUESS_ERA: 국경선만 보고 타임라인 슬라이더로 연도 추론
 * - GUESS_BATTLE: 작전 화살표·유닛 이동 루프 애니메이션을 보고 전투명 맞히기
 * - DRAW_BORDER: 백지도 위에 펜툴/자유곡선으로 그린 뒤 Turf.js IoU 채점 + 정답 비교 오버레이
 */
export function QuizHUD({ mapController }: QuizHUDProps) {
  const project = useAppStore((s) => s.project);
  const setMode = useAppStore((s) => s.setMode);

  const currentIndex = useQuizStore((s) => s.currentIndex);
  const results = useQuizStore((s) => s.results);
  const isFinished = useQuizStore((s) => s.isFinished);
  const guessedYear = useQuizStore((s) => s.guessedYear);
  const drawTool = useQuizStore((s) => s.drawTool);
  const setGuessedYear = useQuizStore((s) => s.setGuessedYear);
  const setDrawTool = useQuizStore((s) => s.setDrawTool);
  const recordResult = useQuizStore((s) => s.recordResult);
  const nextQuestion = useQuizStore((s) => s.nextQuestion);
  const resetQuiz = useQuizStore((s) => s.resetQuiz);

  const jumpToTime = useTimelineStore((s) => s.jumpToTime);
  const setCurrentTime = useTimelineStore((s) => s.setCurrentTime);

  const quizItems = project.quizItems;
  const activeQuiz = quizItems[currentIndex];
  const currentResult = activeQuiz
    ? results.find((r) => r.quizItemId === activeQuiz.id)
    : undefined;
  const totalScore = results.reduce((acc, r) => acc + r.score, 0);

  // GUESS_BATTLE: 전투 화살표 & 유닛 이동 루프 애니메이션 자동 재생
  useEffect(() => {
    if (!activeQuiz || activeQuiz.type !== 'GUESS_BATTLE' || isFinished) return;
    const battle = project.battleNodes.find(
      (b) => b.id === activeQuiz.targetKeyframeOrNodeId
    );
    if (!battle) return;

    mapController?.flyTo(battle.coordinate, 6.2);
    const paths = project.tacticalPaths.filter(
      (p) => p.campaignId === battle.campaignId
    );
    const startT = paths[0]?.startTime ?? battle.startTime;
    const endT = paths[0]?.endTime ?? battle.endTime;
    const span = Math.max(1, endT - startT);

    let progress = 0;
    const timer = window.setInterval(() => {
      progress = (progress + 0.04) % 1;
      setCurrentTime(startT + span * progress);
    }, 80);

    return () => window.clearInterval(timer);
  }, [activeQuiz, isFinished, mapController, project.battleNodes, project.tacticalPaths, setCurrentTime]);

  const handleExit = () => {
    mapController?.clearDrawnShapes();
    mapController?.clearQuizComparison();
    resetQuiz();
    setMode('viewer');
  };

  const handleGoNext = () => {
    mapController?.clearDrawnShapes();
    mapController?.clearQuizComparison();
    const nextIdx = currentIndex + 1;
    if (
      nextIdx < quizItems.length &&
      quizItems[nextIdx].targetTime !== undefined
    ) {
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
      feedback: passed
        ? '정답입니다! 작전 경로와 교전 지점을 정확히 파악했습니다.'
        : '오답입니다. 다음 문제로 넘어가 보세요.',
    });
  };

  const handleSubmitDrawnBorder = () => {
    if (!activeQuiz) return;
    const drawn = mapController?.getLatestDrawnPolygon();
    const targetKf = project.territoryKeyframes.find(
      (k) => k.id === activeQuiz.targetKeyframeOrNodeId
    );
    if (!drawn || !targetKf) {
      alert('지도 위에 먼저 펜툴 또는 자유곡선으로 영토 폴리곤을 완성해 주세요.');
      return;
    }

    const iou = calculateTerritoryIoU(drawn, targetKf.geometry);
    const passed = iou >= activeQuiz.passThreshold;
    // 정답(초록) vs 사용자(주황) 폴리곤 비교 오버레이 표시
    mapController?.setQuizComparison(drawn, targetKf.geometry);
    mapController?.clearDrawnShapes();

    recordResult({
      quizItemId: activeQuiz.id,
      passed,
      score: Math.round(iou * 100),
      iou,
      feedback: `IoU 유사도 ${(iou * 100).toFixed(1)}% (통과 기준 ${(activeQuiz.passThreshold * 100).toFixed(0)}%) — 초록: 정답 / 주황: 내 영역`,
    });
  };

  if (isFinished || !activeQuiz) {
    const maxScore = Math.max(1, quizItems.length * 100);
    const ratio = totalScore / maxScore;
    const grade = ratio >= 0.85 ? 'S' : ratio >= 0.7 ? 'A' : ratio >= 0.5 ? 'B' : 'C';

    return (
      <div className="fixed inset-x-4 top-6 z-30 mx-auto max-w-lg rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-6 shadow-2xl backdrop-blur-md">
        <div className="text-center">
          <Award className="mx-auto mb-2 h-10 w-10 text-amber-400" />
          <h2 className="text-xl font-bold text-white">퀴즈 완료!</h2>
          <p className="mt-1 text-sm text-slate-300">
            총점 <span className="font-bold text-amber-300">{totalScore}</span> /{' '}
            {maxScore}점 · 등급{' '}
            <span className="rounded bg-amber-400 px-1.5 py-0.5 font-extrabold text-slate-950">
              {grade}
            </span>
          </p>
        </div>

        <div className="mt-4 space-y-1.5">
          {quizItems.map((item, idx) => {
            const r = results.find((res) => res.quizItemId === item.id);
            return (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
              >
                <span className="text-slate-200">
                  {idx + 1}. {QUIZ_TYPE_LABELS[item.type]}
                </span>
                <span
                  className={`font-semibold ${
                    r?.passed ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {r
                    ? `${r.score}점${r.iou !== undefined ? ` (IoU ${(r.iou * 100).toFixed(0)}%)` : ''}`
                    : '미응시'}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              mapController?.clearDrawnShapes();
              mapController?.clearQuizComparison();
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
    <div className="fixed inset-x-4 top-4 z-30 mx-auto max-w-2xl rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-4 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-semibold text-emerald-400">
          문제 {currentIndex + 1} / {quizItems.length} ·{' '}
          {QUIZ_TYPE_LABELS[activeQuiz.type]}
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

      {/* 진행률 바 */}
      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full bg-emerald-400 transition-all"
          style={{ width: `${((currentIndex + 1) / quizItems.length) * 100}%` }}
        />
      </div>

      <p className="mt-2.5 text-sm font-medium text-white">{activeQuiz.prompt}</p>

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
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDrawTool('pen')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                drawTool === 'pen'
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              펜툴
            </button>
            <button
              type="button"
              onClick={() => setDrawTool('freehand')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                drawTool === 'freehand'
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              자유곡선
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                mapController?.clearDrawnShapes();
                mapController?.clearQuizComparison();
              }}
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
            className="shrink-0 rounded-md bg-white/15 px-3 py-1 font-semibold text-white hover:bg-white/25"
          >
            {currentIndex + 1 >= quizItems.length ? '결과 보기' : '다음 문제'}
          </button>
        </div>
      )}
    </div>
  );
}
