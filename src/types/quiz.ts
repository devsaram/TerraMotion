import type { HistoricalTimestamp } from './time';

export type QuizType =
  | 'LOCATE_TERRITORY' // 영토/위치 맞히기
  | 'GUESS_ERA'        // 시대 추론 퀴즈
  | 'GUESS_BATTLE'     // 전투 맞히기
  | 'DRAW_BORDER';     // 국경 그리기 챌린지 (IoU 채점)

export type QuizHiddenLayer = 'entityLabels' | 'eventPins' | 'battleLabels' | 'timelineYear';

/**
 * 7. 퀴즈 정의 (QuizItem)
 */
export interface QuizItem {
  id: string;
  type: QuizType;
  prompt: string;
  hiddenLayers: QuizHiddenLayer[];
  targetKeyframeOrNodeId: string;
  /** Era quiz 정답 연도 */
  targetTime?: HistoricalTimestamp;
  /** Era quiz 허용 오차(연) 또는 DRAW_BORDER IoU 통과 임계값 (예: 0.7) */
  passThreshold: number;
  choices?: { id: string; label: string }[];
}

export interface QuizAnswerResult {
  quizItemId: string;
  passed: boolean;
  score: number; // 0 ~ 100
  iou?: number;
  feedback: string;
}
