import * as turf from '@turf/turf';
import { feature as topojsonFeature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, Polygon, Position } from 'geojson';
import land50mUrl from 'world-atlas/land-50m.json?url';
import type { TerritoryGeometry } from '@/types';
import { LRUCache } from '@/services/cache/lruCache';
import { getCachedChunk, setCachedChunk } from '@/services/cache/indexedDbCache';

type BBox = [number, number, number, number]; // [minX, minY, maxX, maxY]

interface IndexedLandPolygon {
  bbox: BBox;
  feature: Feature<Polygon>;
}

const IDB_LAND_MASK_KEY = 'world-atlas:land-50m:v1';

let indexedLandPolygons: IndexedLandPolygon[] | null = null;
let loadPromise: Promise<boolean> | null = null;
const clippedCache = new LRUCache<string, TerritoryGeometry>(256);

function computePolygonBBox(rings: Position[][]): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of rings) {
    for (const pos of ring) {
      if (pos[0] < minX) minX = pos[0];
      if (pos[1] < minY) minY = pos[1];
      if (pos[0] > maxX) maxX = pos[0];
      if (pos[1] > maxY) maxY = pos[1];
    }
  }
  return [minX, minY, maxX, maxY];
}

function computeGeometryBBox(geom: TerritoryGeometry): BBox {
  if (geom.type === 'Polygon') {
    return computePolygonBBox(geom.coordinates);
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of geom.coordinates) {
    const [x1, y1, x2, y2] = computePolygonBBox(poly);
    if (x1 < minX) minX = x1;
    if (y1 < minY) minY = y1;
    if (x2 > maxX) maxX = x2;
    if (y2 > maxY) maxY = y2;
  }
  return [minX, minY, maxX, maxY];
}

function bboxesOverlap(a: BBox, b: BBox): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

/**
 * TopoJSON(world-atlas land-50m)을 개별 육지 Polygon + BBox 인덱스로 파싱
 */
export function loadLandMaskFromTopology(
  topology: Topology<{ land: GeometryCollection }>
): number {
  const geo = topojsonFeature(topology, topology.objects.land);
  const indexed: IndexedLandPolygon[] = [];

  const pushPolygon = (coords: Position[][]) => {
    if (!coords[0] || coords[0].length < 4) return;
    indexed.push({
      bbox: computePolygonBBox(coords),
      feature: turf.polygon(coords),
    });
  };

  for (const f of geo.features) {
    if (f.geometry.type === 'Polygon') {
      pushPolygon(f.geometry.coordinates);
    } else if (f.geometry.type === 'MultiPolygon') {
      for (const poly of f.geometry.coordinates) {
        pushPolygon(poly);
      }
    }
  }

  indexedLandPolygons = indexed;
  clippedCache.clear();
  return indexed.length;
}

export function isLandMaskReady(): boolean {
  return indexedLandPolygons !== null && indexedLandPolygons.length > 0;
}

export function getLoadedLandPolygons(): Feature<Polygon>[] {
  return indexedLandPolygons ? indexedLandPolygons.map((l) => l.feature) : [];
}

/**
 * 전 세계 1:50m Natural Earth 육지 마스크 비동기 로드 (IndexedDB L2 캐시 우선)
 */
export function ensureLandMaskLoaded(): Promise<boolean> {
  if (isLandMaskReady()) return Promise.resolve(true);
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      let topology: Topology<{ land: GeometryCollection }> | null = null;

      if (typeof indexedDB !== 'undefined') {
        topology = await getCachedChunk<Topology<{ land: GeometryCollection }>>(
          IDB_LAND_MASK_KEY
        ).catch(() => null);
      }

      if (!topology) {
        const res = await fetch(land50mUrl);
        if (!res.ok) return false;
        topology = (await res.json()) as Topology<{ land: GeometryCollection }>;
        if (typeof indexedDB !== 'undefined') {
          void setCachedChunk(IDB_LAND_MASK_KEY, topology).catch(() => {});
        }
      }

      loadLandMaskFromTopology(topology);
      return true;
    } catch {
      return false;
    } finally {
      loadPromise = null;
    }
  })();

  return loadPromise;
}

/**
 * 영토 폴리곤을 전 세계 실제 해안선(Natural Earth 50m 육지 마스크)에 맞춰 고속 클리핑
 * - BBox 사전 필터링으로 겹치는 대륙/섬만 골라 turf.intersect 수행
 * - cacheKey 제공 시 L1 LRU 캐시로 60fps 반복 호출 비용 제거
 */
export function clipTerritoryToCoastline(
  geometry: TerritoryGeometry,
  cacheKey?: string
): TerritoryGeometry {
  if (!indexedLandPolygons || indexedLandPolygons.length === 0) {
    return geometry;
  }

  if (cacheKey) {
    const hit = clippedCache.get(cacheKey);
    if (hit) return hit;
  }

  const targetBBox = computeGeometryBBox(geometry);
  const territoryFeature = turf.feature(geometry);
  const clippedPolygons: Position[][][] = [];

  for (const land of indexedLandPolygons) {
    if (!bboxesOverlap(targetBBox, land.bbox)) continue;

    try {
      // 유라시아·아메리카 같은 초대형 대륙 폴리곤은 대상 영토 BBox로 먼저 잘라 정점 수를 대폭 축소
      const localLand = turf.bboxClip(land.feature, targetBBox);
      if (
        (localLand.geometry.type !== 'Polygon' &&
          localLand.geometry.type !== 'MultiPolygon') ||
        localLand.geometry.coordinates.length === 0
      ) {
        continue;
      }

      const inter = turf.intersect(
        turf.featureCollection([
          territoryFeature,
          localLand as Feature<TerritoryGeometry>,
        ])
      );
      if (!inter) continue;

      if (inter.geometry.type === 'Polygon') {
        clippedPolygons.push(inter.geometry.coordinates);
      } else if (inter.geometry.type === 'MultiPolygon') {
        for (const poly of inter.geometry.coordinates) {
          clippedPolygons.push(poly);
        }
      }
    } catch {
      // 자가 교차 등 비정상 폴리곤 조각은 무시하고 계속 진행
    }
  }

  let result: TerritoryGeometry = geometry;
  if (clippedPolygons.length === 1) {
    result = { type: 'Polygon', coordinates: clippedPolygons[0] };
  } else if (clippedPolygons.length > 1) {
    result = { type: 'MultiPolygon', coordinates: clippedPolygons };
  }

  if (cacheKey) {
    clippedCache.set(cacheKey, result);
  }
  return result;
}

export function clearCoastlineClipCache(): void {
  clippedCache.clear();
}
