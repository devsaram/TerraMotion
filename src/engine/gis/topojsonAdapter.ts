import type {
  Feature,
  FeatureCollection,
  MultiPolygon,
  Polygon,
  Position,
} from 'geojson';
import type { Project, TerritoryGeometry } from '@/types';

/**
 * Section 2 & 6.1: TopoJSON v1 양자화(Quantized) + 델타 인코딩 직렬화/역직렬화 어댑터
 * - 편집 시 GeoJSON, 저장·배포 시 TopoJSON으로 변환하여 좌표 정밀도 최적화 및 공유 국경선(arc) 중복 제거
 */
export interface TopoJSONTransform {
  scale: [number, number];
  translate: [number, number];
}

export interface TopoJSONGeometry {
  type: 'Polygon' | 'MultiPolygon';
  id?: string | number;
  properties?: Record<string, unknown>;
  arcs: number[][] | number[][][];
}

export interface TopoJSONTopology {
  type: 'Topology';
  bbox?: [number, number, number, number];
  transform: TopoJSONTransform;
  objects: {
    territories: {
      type: 'GeometryCollection';
      geometries: TopoJSONGeometry[];
    };
  };
  arcs: [number, number][][];
}

export interface TopoJSONCompressionStats {
  geojsonBytes: number;
  topojsonBytes: number;
  savedPercent: number;
  arcCount: number;
  deduplicatedArcs: number;
}

const DEFAULT_QUANTIZATION = 1e4;

function computeBBox(features: Feature<TerritoryGeometry>[]): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const visit = (pos: Position) => {
    if (pos[0] < minX) minX = pos[0];
    if (pos[1] < minY) minY = pos[1];
    if (pos[0] > maxX) maxX = pos[0];
    if (pos[1] > maxY) maxY = pos[1];
  };

  for (const f of features) {
    if (f.geometry.type === 'Polygon') {
      for (const ring of f.geometry.coordinates) ring.forEach(visit);
    } else if (f.geometry.type === 'MultiPolygon') {
      for (const poly of f.geometry.coordinates) {
        for (const ring of poly) ring.forEach(visit);
      }
    }
  }

  if (!Number.isFinite(minX)) return [0, 0, 1, 1];
  return [minX, minY, maxX, maxY];
}

/**
 * GeoJSON FeatureCollection -> Quantized Delta-Encoded TopoJSON Topology
 */
export function serializeToTopoJSON(
  geojson: FeatureCollection,
  quantization = DEFAULT_QUANTIZATION
): { topology: TopoJSONTopology; stats: TopoJSONCompressionStats } {
  const polyFeatures = geojson.features.filter(
    (f): f is Feature<TerritoryGeometry> =>
      f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'
  );

  const bbox = computeBBox(polyFeatures);
  const [minX, minY, maxX, maxY] = bbox;
  const kx = maxX - minX > 0 ? (maxX - minX) / (quantization - 1) : 1;
  const ky = maxY - minY > 0 ? (maxY - minY) / (quantization - 1) : 1;
  const transform: TopoJSONTransform = {
    scale: [kx, ky],
    translate: [minX, minY],
  };

  const quantize = (pos: Position): [number, number] => [
    Math.round((pos[0] - minX) / kx),
    Math.round((pos[1] - minY) / ky),
  ];

  const deltaEncode = (pts: [number, number][]): [number, number][] => {
    const encoded: [number, number][] = [];
    let prevX = 0;
    let prevY = 0;
    for (const [x, y] of pts) {
      const dx = x - prevX;
      const dy = y - prevY;
      if (encoded.length === 0 || dx !== 0 || dy !== 0) {
        encoded.push([dx, dy]);
        prevX = x;
        prevY = y;
      }
    }
    return encoded;
  };

  const arcs: [number, number][][] = [];
  const arcKeyToIndex = new Map<string, number>();
  let deduplicatedArcs = 0;

  const registerRingArc = (ring: Position[]): number => {
    const qPts = ring.map(quantize);
    const forwardKey = qPts.map(([x, y]) => `${x},${y}`).join(';');
    const existingFwd = arcKeyToIndex.get(forwardKey);
    if (existingFwd !== undefined) {
      deduplicatedArcs += 1;
      return existingFwd;
    }

    const reverseKey = [...qPts]
      .reverse()
      .map(([x, y]) => `${x},${y}`)
      .join(';');
    const existingRev = arcKeyToIndex.get(reverseKey);
    if (existingRev !== undefined) {
      deduplicatedArcs += 1;
      return ~existingRev; // TopoJSON reversed arc index convention
    }

    const idx = arcs.length;
    arcs.push(deltaEncode(qPts));
    arcKeyToIndex.set(forwardKey, idx);
    return idx;
  };

  const geometries: TopoJSONGeometry[] = polyFeatures.map((f) => {
    if (f.geometry.type === 'Polygon') {
      return {
        type: 'Polygon',
        id: f.id,
        properties: (f.properties ?? undefined) as
          | Record<string, unknown>
          | undefined,
        arcs: f.geometry.coordinates.map((ring) => [registerRingArc(ring)]),
      };
    }
    return {
      type: 'MultiPolygon',
      id: f.id,
      properties: (f.properties ?? undefined) as
        | Record<string, unknown>
        | undefined,
      arcs: f.geometry.coordinates.map((poly) =>
        poly.map((ring) => [registerRingArc(ring)])
      ),
    };
  });

  const topology: TopoJSONTopology = {
    type: 'Topology',
    bbox,
    transform,
    objects: {
      territories: {
        type: 'GeometryCollection',
        geometries,
      },
    },
    arcs,
  };

  const geojsonBytes = JSON.stringify(geojson).length;
  const topojsonBytes = JSON.stringify(topology).length;
  const savedPercent =
    geojsonBytes > 0
      ? Number((((geojsonBytes - topojsonBytes) / geojsonBytes) * 100).toFixed(1))
      : 0;

  return {
    topology,
    stats: {
      geojsonBytes,
      topojsonBytes,
      savedPercent,
      arcCount: arcs.length,
      deduplicatedArcs,
    },
  };
}

/**
 * TopoJSON Topology -> GeoJSON FeatureCollection 복원
 */
export function deserializeFromTopoJSON(
  topology: TopoJSONTopology
): FeatureCollection {
  const { scale, translate } = topology.transform;
  const decodedArcs: [number, number][][] = topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  });

  const decodeRing = (arcIndices: number[]): Position[] => {
    const ring: Position[] = [];
    for (const rawIdx of arcIndices) {
      const isReversed = rawIdx < 0;
      const idx = isReversed ? ~rawIdx : rawIdx;
      const arcCoords = decodedArcs[idx] ?? [];
      const ordered = isReversed ? [...arcCoords].reverse() : arcCoords;
      for (let i = 0; i < ordered.length; i += 1) {
        if (ring.length > 0 && i === 0) continue;
        ring.push(ordered[i]);
      }
    }
    if (
      ring.length > 0 &&
      (ring[0][0] !== ring[ring.length - 1][0] ||
        ring[0][1] !== ring[ring.length - 1][1])
    ) {
      ring.push([...ring[0]]);
    }
    return ring;
  };

  const features: Feature<TerritoryGeometry>[] =
    topology.objects.territories.geometries.map((geom) => {
      if (geom.type === 'Polygon') {
        const rings = (geom.arcs as number[][]).map(decodeRing);
        return {
          type: 'Feature',
          id: geom.id,
          properties: geom.properties ?? {},
          geometry: { type: 'Polygon', coordinates: rings } as Polygon,
        };
      }
      const polys = (geom.arcs as number[][][]).map((poly) =>
        poly.map(decodeRing)
      );
      return {
        type: 'Feature',
        id: geom.id,
        properties: geom.properties ?? {},
        geometry: { type: 'MultiPolygon', coordinates: polys } as MultiPolygon,
      };
    });

  return {
    type: 'FeatureCollection',
    features,
  };
}

/**
 * Project의 모든 TerritoryKeyframe을 TopoJSON 배포 번들로 변환
 */
export function exportProjectTerritoriesAsTopoJSON(project: Project) {
  const fc: FeatureCollection = {
    type: 'FeatureCollection',
    features: project.territoryKeyframes.map((kf) => ({
      type: 'Feature',
      id: kf.id,
      geometry: kf.geometry,
      properties: {
        entityId: kf.entityId,
        startTime: kf.startTime,
        endTime: kf.endTime,
        status: kf.status,
        transitionType: kf.transitionType,
        labelAnchor: kf.labelAnchor,
      },
    })),
  };

  return serializeToTopoJSON(fc);
}
