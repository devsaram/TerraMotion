import type { MultiPolygon, Polygon } from 'geojson';
import type { HistoricalTimestamp, TimeRange } from './time';

export type TerritoryStatus = 'CORE' | 'OCCUPIED' | 'DISPUTED' | 'UNCERTAIN';

export type TransitionType = 'MORPH' | 'FADE' | 'INSTANT';

export type TerritoryGeometry = Polygon | MultiPolygon;

/**
 * 1. 세력 마스터 (Entity)
 */
export interface Entity {
  id: string;
  name: string;
  shortName: string;
  color: string;
  emblemUrl?: string;
  lifespan: TimeRange;
  parentEntityId?: string | null; // 종주국/동맹 트리
  description?: string;
}

/**
 * 2. 영토 키프레임 (TerritoryKeyframe)
 */
export interface TerritoryKeyframe {
  id: string;
  entityId: string;
  startTime: HistoricalTimestamp;
  endTime: HistoricalTimestamp;
  geometry: TerritoryGeometry;
  status: TerritoryStatus;
  transitionType: TransitionType;
  labelAnchor: [number, number]; // [lng, lat]
  /** Optional opacity override (e.g., vassal/colony shading) */
  opacity?: number;
}
