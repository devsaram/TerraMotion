import type { FeatureCollection } from 'geojson';

/**
 * Section 2 & 6.1: TopoJSON 직렬화/역직렬화 어댑터 (Phase 4 구현 대상)
 * - 편집 시 GeoJSON, 저장·배포 시 TopoJSON으로 변환하여 공유 국경선 압축 및 틈새(gap) 방지
 */
export interface TopoJSONTopology {
  type: 'Topology';
  objects: Record<string, unknown>;
  arcs: number[][][];
}

export function serializeToTopoJSON(
  _geojson: FeatureCollection
): TopoJSONTopology {
  // TODO(Phase 4): topojson-server 연동
  return {
    type: 'Topology',
    objects: {},
    arcs: [],
  };
}

export function deserializeFromTopoJSON(
  _topology: TopoJSONTopology
): FeatureCollection {
  // TODO(Phase 4): topojson-client 연동
  return {
    type: 'FeatureCollection',
    features: [],
  };
}
