/**
 * Section 5.1: 시간 표준화
 * - 내부 정렬/보간용 수치형 타임스탬프 (기원전 음수, 기원후 양수, 연 단위 소수점 허용)
 *   예: BC 37년 = -37, AD 475년 6월 = 475.5
 * - 화면 표시용 텍스트와 정밀도 등급을 별도로 보관
 */
export type TimePrecision = 'CENTURY' | 'YEAR' | 'MONTH' | 'DAY';

export type HistoricalTimestamp = number;

export interface HistoricalTimeLabel {
  timestamp: HistoricalTimestamp;
  displayText: string;
  precision: TimePrecision;
}

export interface TimeRange {
  start: HistoricalTimestamp;
  end: HistoricalTimestamp;
}
