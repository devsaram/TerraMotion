import type { HistoricalTimestamp, TimeRange } from './time';

export type ArrowStyle = 'ADVANCE' | 'RETREAT' | 'FLANK' | 'NAVAL';

export type UnitType = 'INFANTRY' | 'CAVALRY' | 'NAVAL' | 'DIVISION';

/**
 * 5. 전쟁/작전/교전 (3계층)
 */
export interface Campaign {
  id: string;
  name: string;
  timeRange: TimeRange;
  factions: string[]; // Entity IDs
  summary?: string;
}

export interface TacticalPath {
  id: string;
  campaignId: string;
  entityId: string;
  /** 곡선 경로를 구성하는 제어점 목록 [lng, lat][] */
  coordinates: [number, number][];
  startTime: HistoricalTimestamp;
  endTime: HistoricalTimestamp;
  arrowStyle: ArrowStyle;
  unitType: UnitType;
  commander?: string;
  troops?: number;
}

export interface BattleNode {
  id: string;
  campaignId: string;
  name: string;
  coordinate: [number, number]; // [lng, lat]
  startTime: HistoricalTimestamp;
  endTime: HistoricalTimestamp;
  winnerEntityId?: string;
  summary: string;
  commanderA?: string;
  commanderB?: string;
  externalTimelineEventId?: string;
}
