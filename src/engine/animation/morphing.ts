import type { Polygon } from 'geojson';
import type {
  HistoricalTimestamp,
  TerritoryGeometry,
  TerritoryKeyframe,
} from '@/types';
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

export interface ResolvedTerritoryKeyframe extends TerritoryKeyframe {
  /** L1 해안선 클리핑 캐시용 키 (모핑 단계별 캐싱 포함) */
  renderCacheKey?: string;
}

const DEFAULT_SAMPLE_COUNT = 48;
const MORPH_TRANSITION_YEARS = 10;
const MORPH_QUANTIZED_STEPS = 24;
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

/**
 * 지오메트리 편집 시 캐시가 자동 무효화되도록 경량 지문 생성
 */
export function geometrySignature(geom: TerritoryGeometry): string {
  const ring = extractOuterRing(geom);
  if (!ring || ring.length === 0) return geom.type;
  const first = ring[0];
  const mid = ring[Math.floor(ring.length / 2)];
  return `${geom.type}:${ring.length}:${first[0].toFixed(3)},${first[1].toFixed(3)}:${mid[0].toFixed(3)},${mid[1].toFixed(3)}`;
}

export function getMorphPairKey(
  fromKf: TerritoryKeyframe,
  toKf: TerritoryKeyframe
): string {
  return `${fromKf.id}[${geometrySignature(fromKf.geometry)}]->${toKf.id}[${geometrySignature(toKf.geometry)}]`;
}

function resampleClosedRingSync(
  ring: [number, number][],
  sampleCount: number
): [number, number][] {
  if (ring.length < 3) return ring;
  const pts: [number, number][] =
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
      ? ring
      : [...ring, ring[0]];

  const cumDist: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i < pts.length; i += 1) {
    totalLength += Math.hypot(
      pts[i][0] - pts[i - 1][0],
      pts[i][1] - pts[i - 1][1]
    );
    cumDist.push(totalLength);
  }
  if (totalLength === 0) {
    return Array.from({ length: sampleCount }, () => pts[0]);
  }

  const sampled: [number, number][] = [];
  let segIdx = 0;
  for (let s = 0; s < sampleCount; s += 1) {
    const targetDist = (s / sampleCount) * totalLength;
    while (segIdx < cumDist.length - 2 && cumDist[segIdx + 1] < targetDist) {
      segIdx += 1;
    }
    const segStart = cumDist[segIdx];
    const segLen = Math.max(1e-9, cumDist[segIdx + 1] - segStart);
    const localT = (targetDist - segStart) / segLen;
    const p1 = pts[segIdx];
    const p2 = pts[segIdx + 1];
    sampled.push([
      p1[0] + (p2[0] - p1[0]) * localT,
      p1[1] + (p2[1] - p1[1]) * localT,
    ]);
  }
  return sampled;
}

function alignRingByMinDistanceSync(
  fromRing: [number, number][],
  toRing: [number, number][]
): [number, number][] {
  const n = fromRing.length;
  if (n === 0 || toRing.length !== n) return toRing;
  let bestOffset = 0;
  let bestReverse = false;
  let bestCost = Infinity;
  const reversedTo = [...toRing].reverse();

  for (const [candidate, isRev] of [
    [toRing, false],
    [reversedTo, true],
  ] as const) {
    for (let offset = 0; offset < n; offset += 1) {
      let cost = 0;
      for (let i = 0; i < n; i += 1) {
        const a = fromRing[i];
        const b = candidate[(i + offset) % n];
        const dx = a[0] - b[0];
        const dy = a[1] - b[1];
        cost += dx * dx + dy * dy;
        if (cost >= bestCost) break;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestOffset = offset;
        bestReverse = isRev;
      }
    }
  }

  const chosen = bestReverse ? reversedTo : toRing;
  const aligned: [number, number][] = [];
  for (let i = 0; i < n; i += 1) {
    aligned.push(chosen[(i + bestOffset) % n]);
  }
  return aligned;
}

/**
 * Web Worker 기반 정점 매칭 사전 계산 매니저 (L1 LRU 캐시 + 동기 폴백 연동)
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

        const pairKey = getMorphPairKey(fromKf, toKf);
        if (this.cache.get(pairKey) || this.pendingKeys.has(pairKey)) continue;

        const fromRing = extractOuterRing(fromKf.geometry);
        const toRing = extractOuterRing(toKf.geometry);
        if (!fromRing || !toRing) continue;

        if (this.worker) {
          this.pendingKeys.add(pairKey);
          batch.push({
            pairKey,
            fromRing,
            toRing,
            sampleCount: DEFAULT_SAMPLE_COUNT,
          });
        } else {
          // Worker 미지원 환경에서는 즉시 동기 계산 후 캐싱
          const fromSampled = resampleClosedRingSync(
            fromRing,
            DEFAULT_SAMPLE_COUNT
          );
          const toSampled = resampleClosedRingSync(
            toRing,
            DEFAULT_SAMPLE_COUNT
          );
          const toAligned = alignRingByMinDistanceSync(fromSampled, toSampled);
          this.cache.set(pairKey, { fromSampled, toAligned });
        }
      }
    }

    if (batch.length > 0 && this.worker) {
      const req: MorphWorkerBatchRequest = { pairs: batch };
      this.worker.postMessage(req);
    }
  }

  public getPairOrCompute(
    fromKf: TerritoryKeyframe,
    toKf: TerritoryKeyframe
  ): PrecomputedMorphPair | undefined {
    const pairKey = getMorphPairKey(fromKf, toKf);
    const cached = this.cache.get(pairKey);
    if (cached) return cached;

    // Worker 응답이 아직 도착하지 않은 첫 프레임에서도 즉시 모핑되도록 동기 폴백
    const fromRing = extractOuterRing(fromKf.geometry);
    const toRing = extractOuterRing(toKf.geometry);
    if (!fromRing || !toRing) return undefined;

    const fromSampled = resampleClosedRingSync(fromRing, DEFAULT_SAMPLE_COUNT);
    const toSampled = resampleClosedRingSync(toRing, DEFAULT_SAMPLE_COUNT);
    const toAligned = alignRingByMinDistanceSync(fromSampled, toSampled);
    const computed = { fromSampled, toAligned };
    this.cache.set(pairKey, computed);
    this.pendingKeys.delete(pairKey);
    return computed;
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
 * Section 3.3 & 6.2: 현재 시점의 영토 키프레임 해결 (모핑 + 갭 브릿지 + 페이드 + 빠른 스크러빙)
 * - isScrubbing=true: 모핑 생략, 즉시 스냅샷 반환 (인접 1년 갭에서는 깜빡임 방지)
 * - transitionType='MORPH': 사전 계산된 정점 매칭 쌍을 이용해 전환 구간 및 키프레임 사이 갭에서도 부드럽게 보간
 * - transitionType='FADE': 진입/이탈 경계에서 투명도(opacity) 부드럽게 페이드 전환
 */
export function resolveKeyframesAtTime(
  keyframes: TerritoryKeyframe[],
  currentTime: HistoricalTimestamp,
  options: {
    isScrubbing: boolean;
    precompute?: MorphPrecomputeManager | null;
  }
): ResolvedTerritoryKeyframe[] {
  const active: ResolvedTerritoryKeyframe[] = keyframes
    .filter((kf) => kf.startTime <= currentTime && currentTime <= kf.endTime)
    .map((kf) => ({
      ...kf,
      renderCacheKey: `${kf.id}:${geometrySignature(kf.geometry)}`,
    }));

  // 세력별 CORE 키프레임 정렬 후 연속 MORPH 쌍 추출
  const byEntity = new Map<string, TerritoryKeyframe[]>();
  for (const kf of keyframes) {
    if (kf.status !== 'CORE') continue;
    const list = byEntity.get(kf.entityId) ?? [];
    list.push(kf);
    byEntity.set(kf.entityId, list);
  }

  const nextMorphMap = new Map<string, TerritoryKeyframe>();
  const gapMorphCandidates: { fromKf: TerritoryKeyframe; toKf: TerritoryKeyframe }[] = [];

  for (const list of byEntity.values()) {
    list.sort((a, b) => a.startTime - b.startTime);
    for (let i = 0; i < list.length - 1; i += 1) {
      const fromKf = list[i];
      const toKf = list[i + 1];
      if (toKf.transitionType === 'MORPH') {
        nextMorphMap.set(fromKf.id, toKf);
        if (fromKf.endTime < currentTime && currentTime < toKf.startTime) {
          gapMorphCandidates.push({ fromKf, toKf });
        }
      }
    }
  }

  // 빠른 스크러빙 중에는 모핑을 생략하되, 1년 이하 인접 갭(예: 426~427)에서 깜빡이지 않도록 가장 가까운 스냅샷 유지
  if (options.isScrubbing) {
    for (const { fromKf, toKf } of gapMorphCandidates) {
      if (toKf.startTime - fromKf.endTime <= 1.5) {
        const chosen =
          currentTime - fromKf.endTime <= toKf.startTime - currentTime
            ? fromKf
            : toKf;
        active.push({
          ...chosen,
          renderCacheKey: `${chosen.id}:${geometrySignature(chosen.geometry)}`,
        });
      }
    }
    return active;
  }

  const buildMorphed = (
    fromKf: TerritoryKeyframe,
    toKf: TerritoryKeyframe,
    rawT: number
  ): ResolvedTerritoryKeyframe | null => {
    const pair = options.precompute?.getPairOrCompute(fromKf, toKf);
    if (!pair) return null;

    // 24단계 양자화로 해안선 클리핑 L1 캐시 적중률 극대화 (재재생 시 0ms)
    const stepIdx = Math.round(
      Math.min(1, Math.max(0, rawT)) * MORPH_QUANTIZED_STEPS
    );
    const t = stepIdx / MORPH_QUANTIZED_STEPS;

    const morphedGeom = interpolateAlignedRings(
      pair.fromSampled,
      pair.toAligned,
      t
    );
    const morphedAnchor: [number, number] = [
      fromKf.labelAnchor[0] + (toKf.labelAnchor[0] - fromKf.labelAnchor[0]) * t,
      fromKf.labelAnchor[1] + (toKf.labelAnchor[1] - fromKf.labelAnchor[1]) * t,
    ];
    return {
      ...fromKf,
      geometry: morphedGeom,
      labelAnchor: morphedAnchor,
      renderCacheKey: `morph:${getMorphPairKey(fromKf, toKf)}:s${stepIdx}`,
    };
  };

  const resolved: ResolvedTerritoryKeyframe[] = active.map((kf) => {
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

    // 2. MORPH 전환: 인접 키프레임(갭 <= 2년)은 종료 직전 윈도우부터 다음 키프레임 시작까지 연속 보간
    const nextKf = nextMorphMap.get(kf.id);
    if (nextKf && options.precompute) {
      const gap = nextKf.startTime - kf.endTime;
      if (gap <= 2) {
        const span = kf.endTime - kf.startTime;
        const morphWindow = Math.min(MORPH_TRANSITION_YEARS, span * 0.35);
        const morphStart = kf.endTime - morphWindow;
        const morphEnd = Math.max(kf.endTime, nextKf.startTime);
        const totalMorphSpan = Math.max(0.001, morphEnd - morphStart);

        if (currentTime >= morphStart) {
          const t = (currentTime - morphStart) / totalMorphSpan;
          const morphed = buildMorphed(kf, nextKf, t);
          if (morphed) return morphed;
        }
      }
    }

    return kf;
  });

  // 3. 연속 MORPH 키프레임 사이의 갭 구간(예: 426.0~427.0 또는 사용자 정의 갭) 보간 브릿지
  for (const { fromKf, toKf } of gapMorphCandidates) {
    const gap = toKf.startTime - fromKf.endTime;
    let t: number;
    if (gap <= 2) {
      const span = fromKf.endTime - fromKf.startTime;
      const morphWindow = Math.min(MORPH_TRANSITION_YEARS, span * 0.35);
      const morphStart = fromKf.endTime - morphWindow;
      t = (currentTime - morphStart) / Math.max(0.001, toKf.startTime - morphStart);
    } else {
      t = (currentTime - fromKf.endTime) / Math.max(0.001, gap);
    }

    const morphed = buildMorphed(fromKf, toKf, t);
    if (morphed) {
      resolved.push(morphed);
    }
  }

  return resolved;
}
