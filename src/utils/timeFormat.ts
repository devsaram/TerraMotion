import type { HistoricalTimestamp, TimePrecision } from '@/types';

/**
 * 수치형 타임스탬프(BC 음수 / AD 양수)를 사람이 읽기 쉬운 연도 문자열로 변환
 */
export function formatHistoricalTime(
  timestamp: HistoricalTimestamp,
  precision: TimePrecision = 'YEAR'
): string {
  const year = Math.round(timestamp);
  const absYear = Math.abs(year);
  const eraPrefix = year < 0 ? '기원전 ' : '서기 ';

  if (precision === 'CENTURY') {
    const century = Math.max(1, Math.ceil(absYear / 100));
    return `${eraPrefix}${century}세기`;
  }

  if (precision === 'MONTH' || precision === 'DAY') {
    const wholeYear = Math.trunc(timestamp);
    const frac = Math.abs(timestamp - wholeYear);
    const month = Math.min(12, Math.max(1, Math.floor(frac * 12) + 1));
    const prefix = wholeYear < 0 ? 'BC ' : '';
    return `${prefix}${Math.abs(wholeYear)}년 ${month}월`;
  }

  return `${eraPrefix}${absYear}년`;
}

export function clampTime(time: number, start: number, end: number): number {
  return Math.min(end, Math.max(start, time));
}
