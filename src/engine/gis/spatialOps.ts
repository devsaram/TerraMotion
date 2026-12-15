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

export interface NeighborSyncResult {
  updatedNeighbors: TerritoryKeyframe[];
  removedNeighborIds: string[];
}

/**
 * 인접 세력 국경 자동 연동 (Shared-Border Topology Sync)
 * - updatedKf가 확장되어 다른 세력의 동시대 CORE 영토와 겹치면 인접 세력 영토를 새 국경선대로 절단(difference)
 * - previousGeometry가 주어지고 국경이 후퇴(축소)한 경우, 원래 접경하던 단일 인접 세력이 후퇴한 공간을 자연스럽게 채움(union)
 */
export function syncAdjacentTerritoryBorders(
  updatedKf: TerritoryKeyframe,
  allKeyframes: TerritoryKeyframe[],
  options: {
    previousGeometry?: TerritoryGeometry;
    lockedEntityIds?: string[];
  } = {}
): NeighborSyncResult {
  if (updatedKf.status !== 'CORE') {
    return { updatedNeighbors: [], removedNeighborIds: [] };
  }

  const lockedSet = new Set(options.lockedEntityIds ?? []);
  const updatedNeighbors: TerritoryKeyframe[] = [];
  const removedNeighborIds: string[] = [];

  // 동일 시간 구간에 겹치는 타 세력의 CORE 키프레임 탐색
  const candidates = allKeyframes.filter(
    (kf) =>
      kf.id !== updatedKf.id &&
      kf.entityId !== updatedKf.entityId &&
      kf.status === 'CORE' &&
      !lockedSet.has(kf.entityId) &&
      kf.startTime <= updatedKf.endTime &&
      kf.endTime >= updatedKf.startTime
  );

  if (candidates.length === 0) {
    return { updatedNeighbors, removedNeighborIds };
  }

  const updatedFeat = turf.feature(updatedKf.geometry);
  const workingMap = new Map<string, TerritoryGeometry>();

  // 1) 확장/겹침 처리: updatedKf와 겹치는 모든 인접 세력에서 겹친 영역 차집합(difference)
  for (const neighbor of candidates) {
    try {
      const neighborFeat = turf.feature(neighbor.geometry);
      if (!turf.booleanIntersects(neighborFeat, updatedFeat)) continue;

      const diff = turf.difference(
        turf.featureCollection([neighborFeat, updatedFeat])
      );
      if (!diff || turf.area(diff) < 1_000_000) {
        removedNeighborIds.push(neighbor.id);
      } else if (
        diff.geometry.type === 'Polygon' ||
        diff.geometry.type === 'MultiPolygon'
      ) {
        workingMap.set(neighbor.id, diff.geometry);
      }
    } catch {
      // ignore invalid geometry pair
    }
  }

  // 2) 후퇴/축소 처리 (정점 편집 시): 원래 영토에서 빠진 영역(retreated)을 접경하던 인접 세력으로 자연스럽게 편입
  if (options.previousGeometry) {
    try {
      const prevFeat = turf.feature(options.previousGeometry);
      const retreated = turf.difference(
        turf.featureCollection([prevFeat, updatedFeat])
      );
      if (
        retreated &&
        turf.area(retreated) >= 1_000_000 &&
        (retreated.geometry.type === 'Polygon' ||
          retreated.geometry.type === 'MultiPolygon')
      ) {
        // 후퇴 영역을 살짝 버퍼링해 원래 맞닿아 있던 인접 세력 탐색
        const retreatedProbe = turf.buffer(retreated, 12, {
          units: 'kilometers',
          steps: 4,
        });
        if (retreatedProbe) {
          let bestNeighbor: TerritoryKeyframe | null = null;
          let bestOverlapArea = 0;

          for (const neighbor of candidates) {
            if (removedNeighborIds.includes(neighbor.id)) continue;
            const currentGeom =
              workingMap.get(neighbor.id) ?? neighbor.geometry;
            const nFeat = turf.feature(currentGeom);
            if (!turf.booleanIntersects(nFeat, retreatedProbe)) continue;

            const inter = turf.intersect(
              turf.featureCollection([nFeat, retreatedProbe])
            );
            const area = inter ? turf.area(inter) : 0;
            if (area > bestOverlapArea) {
              bestOverlapArea = area;
              bestNeighbor = neighbor;
            }
          }

          if (bestNeighbor) {
            const baseGeom =
              workingMap.get(bestNeighbor.id) ?? bestNeighbor.geometry;
            const expanded = turf.union(
              turf.featureCollection([turf.feature(baseGeom), retreated])
            );
            if (
              expanded &&
              (expanded.geometry.type === 'Polygon' ||
                expanded.geometry.type === 'MultiPolygon')
            ) {
              workingMap.set(bestNeighbor.id, expanded.geometry);
            }
          }
        }
      }
    } catch {
      // ignore retreat union error
    }
  }

  for (const neighbor of candidates) {
    const nextGeom = workingMap.get(neighbor.id);
    if (!nextGeom) continue;
    updatedNeighbors.push({
      ...neighbor,
      geometry: nextGeom,
      labelAnchor: computeLabelAnchor(nextGeom),
    });
  }

  return { updatedNeighbors, removedNeighborIds };
}

/**
 * 실시간 렌더링/모핑 시 서로 겹치는 CORE 영토들 사이의 중복 영역을 정리해
 * 한 세력의 국경이 밀고 들어오면 인접 세력의 국경도 동시에 밀려나도록 보정
 */
export function resolveOverlappingCoreKeyframes<
  T extends TerritoryKeyframe & { renderCacheKey?: string },
>(keyframes: T[]): T[] {
  const coreIndices: number[] = [];
  for (let i = 0; i < keyframes.length; i += 1) {
    if (keyframes[i].status === 'CORE') {
      coreIndices.push(i);
    }
  }
  if (coreIndices.length < 2) return keyframes;

  // 최신 startTime 또는 모핑 중인 키프레임이 우선권을 갖고, 이전/정적 인접 영토를 밀어냄
  const prioritized = [...coreIndices].sort((a, b) => {
    const kfA = keyframes[a];
    const kfB = keyframes[b];
    const morphA = kfA.renderCacheKey?.startsWith('morph:') ? 1 : 0;
    const morphB = kfB.renderCacheKey?.startsWith('morph:') ? 1 : 0;
    if (morphA !== morphB) return morphB - morphA;
    return kfB.startTime - kfA.startTime;
  });

  const out = [...keyframes];
  const higherFeatures: Feature<TerritoryGeometry>[] = [];
  const higherKeys: string[] = [];

  for (const idx of prioritized) {
    let kf = out[idx];
    let currentGeom: TerritoryGeometry = kf.geometry;
    let carved = false;

    for (const higherFeat of higherFeatures) {
      try {
        const curFeat = turf.feature(currentGeom);
        if (!turf.booleanIntersects(curFeat, higherFeat)) continue;
        const diff = turf.difference(
          turf.featureCollection([curFeat, higherFeat])
        );
        if (
          diff &&
          (diff.geometry.type === 'Polygon' ||
            diff.geometry.type === 'MultiPolygon')
        ) {
          currentGeom = diff.geometry;
          carved = true;
        }
      } catch {
        // ignore invalid ring
      }
    }

    if (carved) {
      kf = {
        ...kf,
        geometry: currentGeom,
        renderCacheKey: kf.renderCacheKey
          ? `${kf.renderCacheKey}|carved:${higherKeys.join(',')}`
          : undefined,
      };
      out[idx] = kf;
    }

    higherFeatures.push(turf.feature(kf.geometry));
    higherKeys.push(kf.renderCacheKey ?? kf.id);
  }

  return out;
}
