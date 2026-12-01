import type { Polygon } from 'geojson';
import type { HistoricalTimestamp, TerritoryGeometry, TerritoryKeyframe } from '@/types';
import { LRUCache } from '@/services/cache/lruCache';
import type {
  MorphPairInput,
  MorphWorkerBatchRequest,
  MorphWorkerBatchResponse,
} from '@/engine/workers/morph.worker';

export interface PrecomputedMorphPair {
  fromSampled: [number, number][];
  toAligned: [number, number][];
}

const DEFAULT_SAMPLE_COUNT = 48;
const MORPH_TRANSITION_YEARS = 10;
const FADE_EDGE_YEARS = 4;

function extractOuterRing(geom: TerritoryGeometry): [number, number][] | null {
  if (geom.type === 'Polygon' && geom.coordinates[0]) {
    return geom.coordinates[0] as [number, number][];
  }
  if (geom.type === 'MultiPolygon' && geom.coordinates[0]?.[0]) {
    return geom.coordinates[0][0] as [number, number][];
  }
  return null;
}

export function getMorphPairKey(fromId: string, toId: string): string {
  return `${fromId}->${toId}`;
}

/**
 * Web Worker 기반 정점 매칭 사전 계산 매니저 (L1 LRU 캐시 연동)
 */
export class MorphPrecomputeManager {
  private worker: Worker | null = null;
  private cache = new LRUCache<string, PrecomputedMorphPair>(256);
  private pendingKeys = new Set<string>();
  private onReady?: () => void;

  constructor(onReady?: () => void) {
    this.onReady = onReady;
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(
          new URL('../workers/morph.worker.ts', import.meta.url),
          { type: 'module' }
        );
        this.worker.onmessage = (
          event: MessageEvent<MorphWorkerBatchResponse>
        ) => {
          for (const res of event.data.results) {
            this.cache.set(res.pairKey, {
              fromSampled: res.fromSampled,
              toAligned: res.toAligned,
            });
            this.pendingKeys.delete(res.pairKey);
          }
          this.onReady?.();
        };
      } catch {
        this.worker = null;
      }
    }
  }

  public precomputeForKeyframes(keyframes: TerritoryKeyframe[]): void {
    if (!this.worker) return;

    // 세력별로 startTime 기준 정렬 후 연속 MORPH 쌍을 추출
    const byEntity = new Map<string, TerritoryKeyframe[]>();
    for (const kf of keyframes) {
      if (kf.status !== 'CORE') continue;
      const list = byEntity.get(kf.entityId) ?? [];
      list.push(kf);
      byEntity.set(kf.entityId, list);
    }

    const batch: MorphPairInput[] = [];
    for (const list of byEntity.values()) {
      list.sort((a, b) => a.startTime - b.startTime);
      for (let i = 0; i < list.length - 1; i += 1) {
        const fromKf = list[i];
        const toKf = list[i + 1];
        if (toKf.transitionType !== 'MORPH') continue;

        const pairKey = getMorphPairKey(fromKf.id, toKf.id);
        if (this.cache.get(pairKey) || this.pendingKeys.has(pairKey)) continue;

        const fromRing = extractOuterRing(fromKf.geometry);
        const toRing = extractOuterRing(toKf.geometry);
        if (!fromRing || !toRing) continue;

        this.pendingKeys.add(pairKey);
        batch.push({
          pairKey,
          fromRing,
          toRing,
          sampleCount: DEFAULT_SAMPLE_COUNT,
        });
      }
    }

    if (batch.length > 0) {
      const req: MorphWorkerBatchRequest = { pairs: batch };
      this.worker.postMessage(req);
    }
  }

  public getPair(fromId: string, toId: string): PrecomputedMorphPair | undefined {
    return this.cache.get(getMorphPairKey(fromId, toId));
  }

  public destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    this.cache.clear();
    this.pendingKeys.clear();
  }
}

export function interpolateAlignedRings(
  fromRing: [number, number][],
  toRing: [number, number][],
  t: number
): Polygon {
  const clamped = Math.min(1, Math.max(0, t));
  // Smoothstep easing for organic border movement
  const smoothT = clamped * clamped * (3 - 2 * clamped);
  const ring: [number, number][] = [];
  const n = Math.min(fromRing.length, toRing.length);

  for (let i = 0; i < n; i += 1) {
    const [x1, y1] = fromRing[i];
    const [x2, y2] = toRing[i];
    ring.push([x1 + (x2 - x1) * smoothT, y1 + (y2 - y1) * smoothT]);
  }
  if (ring.length > 0) {
    ring.push([...ring[0]]);
  }

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

/**
 * Section 3.3 & 6.2: 현재 시점의 영토 키프레임 해결 (모핑 + 페이드 + 빠른 스크러빙 대응)
 * - isScrubbing=true: 모핑 생략, 즉시 스냅샷 반환
 * - transitionType='MORPH': 사전 계산된 정점 매칭 쌍을 이용해 전환 구간에서 60fps 좌표 보간
 * - transitionType='FADE': 진입/이탈 경계에서 투명도(opacity) 부드럽게 페이드 전환
 */
export function resolveKeyframesAtTime(
  keyframes: TerritoryKeyframe[],
  currentTime: HistoricalTimestamp,
  options: {
    isScrubbing: boolean;
    precompute?: MorphPrecomputeManager | null;
  }
): TerritoryKeyframe[] {
  const active = keyframes.filter(
    (kf) => kf.startTime <= currentTime && currentTime <= kf.endTime
  );

  if (options.isScrubbing) {
    return active;
  }

  // 세력별 CORE 키프레임의 다음 MORPH 대상 매핑
  const nextMorphMap = new Map<string, TerritoryKeyframe>();
  const byEntity = new Map<string, TerritoryKeyframe[]>();
  for (const kf of keyframes) {
    if (kf.status !== 'CORE') continue;
    const list = byEntity.get(kf.entityId) ?? [];
    list.push(kf);
    byEntity.set(kf.entityId, list);
  }
  for (const list of byEntity.values()) {
    list.sort((a, b) => a.startTime - b.startTime);
    for (let i = 0; i < list.length - 1; i += 1) {
      if (list[i + 1].transitionType === 'MORPH') {
        nextMorphMap.set(list[i].id, list[i + 1]);
      }
    }
  }

  return active.map((kf) => {
    // 1. FADE 전환 (급격한 합병/독립/점령지/분쟁지)
    if (kf.transitionType === 'FADE') {
      const duration = Math.max(1, kf.endTime - kf.startTime);
      const edge = Math.min(FADE_EDGE_YEARS, duration * 0.35);
      const fadeIn = Math.min(1, (currentTime - kf.startTime) / edge);
      const fadeOut = Math.min(1, (kf.endTime - currentTime) / edge);
      const factor = Math.max(0.08, Math.min(fadeIn, fadeOut));
      const baseOpacity = kf.opacity ?? 0.56;
      return {
        ...kf,
        opacity: baseOpacity * factor,
      };
    }

    // 2. MORPH 전환: 현재 키프레임 종료 직전 전환 윈도우에서 다음 키프레임 형태로 부드럽게 보간
    const nextKf = nextMorphMap.get(kf.id);
    if (nextKf && options.precompute) {
      const span = kf.endTime - kf.startTime;
      const morphWindow = Math.min(MORPH_TRANSITION_YEARS, span * 0.35);
      const morphStart = kf.endTime - morphWindow;

      if (currentTime >= morphStart && morphWindow > 0) {
        const pair = options.precompute.getPair(kf.id, nextKf.id);
        if (pair) {
          const t = (currentTime - morphStart) / morphWindow;
          const morphedGeom = interpolateAlignedRings(
            pair.fromSampled,
            pair.toAligned,
            t
          );
          const morphedAnchor: [number, number] = [
            kf.labelAnchor[0] + (nextKf.labelAnchor[0] - kf.labelAnchor[0]) * t,
            kf.labelAnchor[1] + (nextKf.labelAnchor[1] - kf.labelAnchor[1]) * t,
          ];
          return {
            ...kf,
            geometry: morphedGeom,
            labelAnchor: morphedAnchor,
          };
        }
      }
    }

    return kf;
  });
}
