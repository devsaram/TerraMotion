/**
 * Section 6.2: Web Worker — 무거운 폴리곤 정점 매칭 및 국경 모핑 연산 오프로딩 (Phase 3)
 */
export interface MorphWorkerRequest {
  id: string;
  fromCoords: [number, number][];
  toCoords: [number, number][];
  t: number;
}

export interface MorphWorkerResponse {
  id: string;
  interpolated: [number, number][];
}

self.onmessage = (event: MessageEvent<MorphWorkerRequest>) => {
  const { id, fromCoords, toCoords, t } = event.data;
  const count = Math.min(fromCoords.length, toCoords.length);
  const interpolated: [number, number][] = [];

  for (let i = 0; i < count; i += 1) {
    const [x1, y1] = fromCoords[i];
    const [x2, y2] = toCoords[i];
    interpolated.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  }

  const response: MorphWorkerResponse = { id, interpolated };
  self.postMessage(response);
};
