import * as turf from '@turf/turf';
import type { Feature, LineString, MultiPolygon, Point, Polygon } from 'geojson';
import type { TerritoryGeometry, TerritoryKeyframe } from '@/types';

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
 * Section 3.2: 영토 분할 (Boolean Split)
 * - 절단선(cutLine)을 미세 폭의 칼날 폴리곤으로 버퍼링 후 차집합(difference)을 계산해
 *   교차하는 영토를 2개 이상의 독립 Polygon으로 분리.
 */
export function splitTerritoryByLine(
  territory: Polygon | MultiPolygon,
  cutLine: LineString
): Polygon[] {
  if (cutLine.coordinates.length < 2) return [];

  const territoryFeature = turf.feature(territory);
  const lineFeature = turf.feature(cutLine);

  if (!turf.booleanIntersects(territoryFeature, lineFeature)) {
    return [];
  }

  // 절단선 양끝을 약간 연장해 경계선 부근에서 깔끔하게 잘리도록 처리
  const blade = turf.buffer(lineFeature, 0.25, {
    units: 'kilometers',
    steps: 4,
  });
  if (!blade) return [];

  const diff = turf.difference(
    turf.featureCollection([territoryFeature, blade])
  );
  if (!diff) return [];

  if (diff.geometry.type === 'Polygon') {
    return [diff.geometry];
  }
  if (diff.geometry.type === 'MultiPolygon') {
    return diff.geometry.coordinates
      .map(
        (coords): Polygon => ({
          type: 'Polygon',
          coordinates: coords,
        })
      )
      .filter((poly) => turf.area(turf.feature(poly)) > 1_000_000); // 1 km² 미만 미세 파편 제거
  }
  return [];
}

/**
 * 활성 영토 키프레임들의 외곽 국경선을 LineString 목록으로 추출 (스내핑 기준선용)
 */
export function extractBorderLines(
  keyframes: TerritoryKeyframe[],
  excludeKeyframeId?: string
): Feature<LineString>[] {
  const lines: Feature<LineString>[] = [];
  for (const kf of keyframes) {
    if (kf.id === excludeKeyframeId) continue;
    const converted = turf.polygonToLine(turf.feature(kf.geometry));
    if (converted.type === 'Feature') {
      if (converted.geometry.type === 'LineString') {
        lines.push(converted as Feature<LineString>);
      } else if (converted.geometry.type === 'MultiLineString') {
        for (const coords of converted.geometry.coordinates) {
          lines.push(turf.lineString(coords));
        }
      }
    } else if (converted.type === 'FeatureCollection') {
      for (const f of converted.features) {
        if (f.geometry.type === 'LineString') {
          lines.push(f as Feature<LineString>);
        } else if (f.geometry.type === 'MultiLineString') {
          for (const coords of f.geometry.coordinates) {
            lines.push(turf.lineString(coords));
          }
        }
      }
    }
  }
  return lines;
}

/**
 * Section 3.2: 자석 스내핑(Snapping) — 단일 좌표를 인접 국경선/해안선/강줄기에 스냅
 */
export function snapCoordinateToLines(
  cursor: [number, number],
  referenceLines: Feature<LineString>[],
  thresholdKm = 22
): { coord: [number, number]; snapped: boolean } {
  const pt: Feature<Point> = turf.point(cursor);
  let bestCoord: [number, number] = cursor;
  let minDistance = thresholdKm;
  let snapped = false;

  for (const line of referenceLines) {
    const nearest = turf.nearestPointOnLine(line, pt, { units: 'kilometers' });
    const dist = nearest.properties.dist ?? Infinity;
    if (dist < minDistance) {
      minDistance = dist;
      bestCoord = nearest.geometry.coordinates as [number, number];
      snapped = true;
    }
  }

  return { coord: bestCoord, snapped };
}

/**
 * 새로 그린 폴리곤의 모든 정점을 인접 국경선에 자석 스내핑하여 틈새/겹침 방지
 */
export function snapPolygonToLines(
  polygon: Polygon,
  referenceLines: Feature<LineString>[],
  thresholdKm = 22
): { polygon: Polygon; snappedCount: number } {
  if (referenceLines.length === 0) {
    return { polygon, snappedCount: 0 };
  }

  let snappedCount = 0;
  const newCoordinates = polygon.coordinates.map((ring) => {
    const snappedRing = ring.slice(0, -1).map((pos) => {
      const res = snapCoordinateToLines(
        [pos[0], pos[1]],
        referenceLines,
        thresholdKm
      );
      if (res.snapped) snappedCount += 1;
      return res.coord;
    });
    if (snappedRing.length > 0) {
      snappedRing.push([...snappedRing[0]]);
    }
    return snappedRing;
  });

  return {
    polygon: { type: 'Polygon', coordinates: newCoordinates },
    snappedCount,
  };
}

/**
 * Section 3.2 & 6.1: 자유곡선 정점 단순화 및 LOD 경량화
 */
export function simplifyTerritory(
  geometry: TerritoryGeometry,
  tolerance = 0.025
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

export function countPolygonVertices(geometry: TerritoryGeometry): number {
  if (geometry.type === 'Polygon') {
    return geometry.coordinates.reduce(
      (sum, ring) => sum + Math.max(0, ring.length - 1),
      0
    );
  }
  return geometry.coordinates.reduce(
    (sum, poly) =>
      sum + poly.reduce((s, ring) => s + Math.max(0, ring.length - 1), 0),
    0
  );
}
