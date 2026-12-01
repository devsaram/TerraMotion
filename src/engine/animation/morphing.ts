import type { HistoricalTimestamp, TerritoryKeyframe } from '@/types';

/**
 * Section 3.3 & 6.2: 키프레임 기반 국경 보간(Morphing) 인터페이스
 * - 빠른 스크러빙(isScrubbing=true) 시 모핑을 생략하고 즉시 스냅샷 반환
 * - Phase 3에서 Web Worker(morph.worker.ts) + Flubber 사전 정점 매칭 결과 연동
 */
export function resolveKeyframesAtTime(
  keyframes: TerritoryKeyframe[],
  currentTime: HistoricalTimestamp,
  _options: { isScrubbing: boolean }
): TerritoryKeyframe[] {
  return keyframes.filter(
    (kf) => kf.startTime <= currentTime && currentTime <= kf.endTime
  );
}
