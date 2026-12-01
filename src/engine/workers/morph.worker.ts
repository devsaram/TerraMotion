/**
 * Section 6.2: Web Worker — 폴리곤 둘레 리샘플링 및 최적 정점 회전 매칭 사전 계산
 * 메인 스레드(UI/렌더링)를 블로킹하지 않고 두 시점의 폴리곤 외곽선을 동일한 N개 정점으로 정렬.
 */

export interface MorphPairInput {
  pairKey: string;
  fromRing: [number, number][];
  toRing: [number, number][];
  sampleCount: number;
}

export interface MorphPairOutput {
  pairKey: string;
  fromSampled: [number, number][];
  toAligned: [number, number][];
}

export interface MorphWorkerBatchRequest {
  pairs: MorphPairInput[];
}

export interface MorphWorkerBatchResponse {
  results: MorphPairOutput[];
}

function resampleClosedRing(
  ring: [number, number][],
  sampleCount: number
): [number, number][] {
  if (ring.length < 3) return ring;

  // Ensure ring is closed
  const pts: [number, number][] =
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
      ? ring
      : [...ring, ring[0]];

  const cumDist: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    totalLength += Math.hypot(dx, dy);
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
    const segEnd = cumDist[segIdx + 1];
    const segLen = Math.max(1e-9, segEnd - segStart);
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

/**
 * 두 리샘플링 링 사이의 유클리드 거리 합이 최소가 되는 회전 오프셋을 탐색 (꼬임 방지)
 */
function alignRingByMinDistance(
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

self.onmessage = (event: MessageEvent<MorphWorkerBatchRequest>) => {
  const results: MorphPairOutput[] = event.data.pairs.map((pair) => {
    const fromSampled = resampleClosedRing(pair.fromRing, pair.sampleCount);
    const toSampled = resampleClosedRing(pair.toRing, pair.sampleCount);
    const toAligned = alignRingByMinDistance(fromSampled, toSampled);
    return {
      pairKey: pair.pairKey,
      fromSampled,
      toAligned,
    };
  });

  const response: MorphWorkerBatchResponse = { results };
  self.postMessage(response);
};
