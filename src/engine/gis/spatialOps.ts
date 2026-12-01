import * as turf from '@turf/turf';
import type { Feature, LineString, MultiPolygon, Point, Polygon } from 'geojson';
import type { TerritoryGeometry } from '@/types';

/**
 * Section 3.5: 국경 그리기 챌린지 IoU (Intersection over Union) 채점
 * 반환값: 0.0 ~ 1.0
 */
export function calculateTerritoryIoU(
  drawn: TerritoryGeometry,
  target: TerritoryGeometry
): number {
  const f1 = turf.feature(drawn);
  const f2 = turf.feature(target);
  const pair = turf.featureCollection([f1, f2]);

  const intersection = turf.intersect(pair);
  if (!intersection) return 0;

  const union = turf.union(pair);
  if (!union) return 0;

  const interArea = turf.area(intersection);
  const unionArea = turf.area(union);
  if (unionArea <= 0) return 0;

  return Math.min(1, Math.max(0, interArea / unionArea));
}

/**
 * Section 3.2: 영토 병합 (Boolean Union)
 */
export function mergeTerritories(
  a: TerritoryGeometry,
  b: TerritoryGeometry
): TerritoryGeometry | null {
  const merged = turf.union(
    turf.featureCollection([turf.feature(a), turf.feature(b)])
  );
  return (merged?.geometry as TerritoryGeometry | undefined) ?? null;
}

/**
 * Section 3.2: 영토 분할 (Boolean Split) — Phase 2 고도화 예정
 * 기준선(cutLine)을 얇은 버퍼로 변환하여 차집합(difference)으로 폴리곤을 분리하는 기본 구현.
 */
export function splitTerritoryByLine(
  territory: Polygon | MultiPolygon,
  cutLine: LineString
): Polygon[] {
  const blade = turf.buffer(turf.feature(cutLine), 0.001, {
    units: 'kilometers',
  });
  if (!blade) return [];

  const diff = turf.difference(
    turf.featureCollection([turf.feature(territory), blade])
  );
  if (!diff) return [];

  if (diff.geometry.type === 'Polygon') {
    return [diff.geometry];
  }
  if (diff.geometry.type === 'MultiPolygon') {
    return diff.geometry.coordinates.map((coords) => ({
      type: 'Polygon',
      coordinates: coords,
    }));
  }
  return [];
}

/**
 * Section 3.2: 자석 스내핑(Snapping) — 커서 좌표를 인접 국경선/해안선/강줄기에 스냅
 */
export function snapCoordinateToLines(
  cursor: [number, number],
  referenceLines: Feature<LineString>[],
  thresholdKm = 15
): [number, number] {
  const pt: Feature<Point> = turf.point(cursor);
  let bestCoord: [number, number] = cursor;
  let minDistance = thresholdKm;

  for (const line of referenceLines) {
    const snapped = turf.nearestPointOnLine(line, pt, { units: 'kilometers' });
    const dist = snapped.properties.dist ?? Infinity;
    if (dist < minDistance) {
      minDistance = dist;
      bestCoord = snapped.geometry.coordinates as [number, number];
    }
  }

  return bestCoord;
}

/**
 * Section 3.2 & 6.1: 자유곡선 정점 단순화 및 LOD 경량화
 */
export function simplifyTerritory(
  geometry: TerritoryGeometry,
  tolerance = 0.01
): TerritoryGeometry {
  const simplified = turf.simplify(turf.feature(geometry), {
    tolerance,
    highQuality: true,
  });
  return simplified.geometry;
}

/**
 * Section 3.1: 영토 중심점(Centroid) 계산 — 스마트 라벨링 기본 앵커
 */
export function computeLabelAnchor(
  geometry: TerritoryGeometry
): [number, number] {
  const center = turf.centroid(turf.feature(geometry));
  return center.geometry.coordinates as [number, number];
}
